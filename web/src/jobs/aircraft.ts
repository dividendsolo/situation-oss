import { lt, sql } from "drizzle-orm";
import type { MapConfig } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { aircraft, trafficCounts } from "@/db/schema";
import { getJson, HttpError } from "./http";

export const ENDPOINT = "https://api.adsb.lol/v2/point";
export const MAX_NM = 250;
export const CIVIL_ALT_FT = 5000;
export const AIRCRAFT_KEPT_MS = 15 * 60 * 1000;
export const COUNTS_KEPT_MS = 8 * 24 * 60 * 60 * 1000;
export const READS_PER_DAY = 500;
export const POLL_INTERVAL_MS = 7 * 60 * 1000;
export const BACKOFF_MAX_MS = 15 * 60 * 1000;
const CARRY_MS = POLL_INTERVAL_MS + 60 * 1000;

const MILITARY_FLAG = 1;

type Plane = {
  hex: string;
  flight?: string;
  r?: string;
  t?: string;
  lat?: unknown;
  lon?: unknown;
  alt_baro?: unknown;
  gs?: number;
  track?: number;
  dbFlags?: number;
};

export function km([x0, y0]: [number, number], [x1, y1]: [number, number]) {
  const r = Math.PI / 180;
  const h =
    Math.sin(((y1 - y0) * r) / 2) ** 2 +
    Math.cos(y0 * r) * Math.cos(y1 * r) * Math.sin(((x1 - x0) * r) / 2) ** 2;
  return Math.max(2 * 6371 * Math.asin(Math.sqrt(h)), 1);
}

export function boxFor(map: MapConfig) {
  if (map.adsb) return map.adsb;
  const center: [number, number] = [
    (map.lon[0] + map.lon[1]) / 2,
    (map.lat[0] + map.lat[1]) / 2,
  ];
  const nm = Math.min(km(center, [map.lon[1], map.lat[1]]) / 1.852, MAX_NM);
  return { lat: center[1], lng: center[0], nm: Math.round(nm * 10) / 10 };
}

const trimmed = (value: string | undefined) => value?.trim() || null;
const isNumber = (value: unknown): value is number => typeof value === "number";

export function parsePlanes(payload: { ac?: Plane[] }, now: Date) {
  const military: (typeof aircraft.$inferInsert)[] = [];
  let civil = 0;
  for (const plane of payload.ac ?? []) {
    const { lat, lon } = plane;
    if (
      !isNumber(lat) ||
      !isNumber(lon) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180
    )
      continue;
    const alt = plane.alt_baro;
    if ((plane.dbFlags ?? 0) & MILITARY_FLAG) {
      military.push({
        hex: plane.hex,
        flight: trimmed(plane.flight),
        registration: trimmed(plane.r),
        type: trimmed(plane.t),
        lat,
        lng: lon,
        alt: isNumber(alt) ? alt : null,
        gs: plane.gs ?? null,
        track: plane.track ?? null,
        seenAt: now,
      });
    } else if (isNumber(alt) && alt > CIVIL_ALT_FT) {
      civil++;
    }
  }
  return { military, civil };
}

const minuteOf = (now: Date) =>
  new Date(Math.floor(now.getTime() / 60000) * 60000);

export type AircraftPace = {
  readAt: Map<string, number>;
  readCount: Map<string, number>;
  nextReadAt: Map<string, number>;
  holdUntil: number;
  backoffMs: number;
};

export const aircraftPace = (): AircraftPace => ({
  readAt: new Map(),
  readCount: new Map(),
  nextReadAt: new Map(),
  holdUntil: 0,
  backoffMs: 0,
});

function waitAfter(error: unknown, pace: AircraftPace) {
  if (!(error instanceof HttpError) || error.status !== 429) return null;
  if (error.retryAfterMs !== null) return error.retryAfterMs;
  return Math.min(
    pace.backoffMs ? pace.backoffMs * 2 : POLL_INTERVAL_MS,
    BACKOFF_MAX_MS,
  );
}

export async function snapshotAircraft(
  db: AnyDatabase,
  maps: { key: string; map: MapConfig }[],
  now: Date,
  pace: AircraftPace,
  fetcher: typeof fetch = fetch,
  warn: (message: string) => void = console.warn,
) {
  const counts: Record<string, { military: number; civil: number }> = {};
  const at = now.getTime();
  for (const { key, map } of maps) {
    if (map.airliners === false) continue;
    if (at < pace.holdUntil) continue;
    if (at < (pace.nextReadAt.get(key) ?? 0)) continue;
    const { lat, lng, nm } = boxFor(map);
    pace.nextReadAt.set(key, at + POLL_INTERVAL_MS);
    try {
      const payload = await getJson<{ ac?: Plane[] }>(
        `${ENDPOINT}/${lat}/${lng}/${nm}`,
        fetcher,
        {
          timeoutMs: 10000,
        },
      );
      const { military, civil } = parsePlanes(payload, now);
      if (military.length) {
        await db
          .insert(aircraft)
          .values(military)
          .onConflictDoUpdate({
            target: aircraft.hex,
            set: Object.fromEntries(
              [
                "flight",
                "registration",
                "type",
                "lat",
                "lng",
                "alt",
                "gs",
                "track",
                "seen_at",
              ].map((column) => [
                column === "seen_at" ? "seenAt" : column,
                sql.raw(`excluded.${column}`),
              ]),
            ),
          });
      }
      pace.readAt.set(key, at);
      pace.readCount.set(key, civil);
      pace.backoffMs = 0;
      pace.holdUntil = 0;
      counts[key] = { military: military.length, civil };
    } catch (error) {
      const wait = waitAfter(error, pace);
      if (wait === null) {
        warn(`aircraft: ${key} snapshot failed: ${String(error)}`);
        continue;
      }
      pace.backoffMs = wait;
      pace.holdUntil = at + wait;
      warn(
        `aircraft: ${key} snapshot failed: ${String(error)}, reads held ${Math.round(wait / 60000)} min`,
      );
      break;
    }
  }
  for (const { key, map } of maps) {
    if (map.airliners === false) continue;
    const readAt = pace.readAt.get(key);
    const count = pace.readCount.get(key);
    if (readAt === undefined || count === undefined) continue;
    if (at - readAt > CARRY_MS) continue;
    await db
      .insert(trafficCounts)
      .values({ situationKey: key, minute: minuteOf(now), count })
      .onConflictDoUpdate({
        target: [trafficCounts.situationKey, trafficCounts.minute],
        set: { count },
      });
  }
  await db
    .delete(aircraft)
    .where(lt(aircraft.seenAt, new Date(at - AIRCRAFT_KEPT_MS)));
  await db
    .delete(trafficCounts)
    .where(lt(trafficCounts.minute, new Date(at - COUNTS_KEPT_MS)));
  return counts;
}
