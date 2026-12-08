import { and, desc, eq, gte, lt, lte, sql } from "drizzle-orm";
import { readerNow } from "@/access/access";
import type { AnyDatabase } from "@/db/database";
import { headlines, trafficCounts } from "@/db/schema";
import {
  DATASETS,
  type DataPoint,
  type Dataset,
  type DatasetSlug,
  datasetDefinition,
} from "./datasets";
import { DAY_MS, dayLabel, hourLabel, utcDayKey } from "./series";

export const WIRE_DAYS = 30;
export const TRAFFIC_DAYS = 7;
export const ROSTER_DAYS = 7;
export const TOP_MEMBERS = 15;
export const TRAFFIC_SITUATION = "hormuz";

const dayKey = sql<string>`to_char(date_trunc('day', ${headlines.postedAt} AT TIME ZONE 'UTC'), 'YYYY-MM-DD')`;

const hourKey = sql<string>`to_char(date_trunc('hour', ${trafficCounts.minute} AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:00"Z"')`;

const utcMidnight = (at: Date) =>
  new Date(`${utcDayKey(at)}T00:00:00Z`).getTime();

const HOUR_MS = 60 * 60 * 1000;

const hourStart = (at: Date) => Math.floor(at.getTime() / HOUR_MS) * HOUR_MS;

export async function wireVolume(
  db: AnyDatabase,
  cutoff: Date,
): Promise<DataPoint[]> {
  const end = utcMidnight(cutoff);
  const first = end - WIRE_DAYS * DAY_MS;
  const rows = await db
    .select({ key: dayKey, lines: sql<number>`count(*)::int` })
    .from(headlines)
    .where(
      and(
        gte(headlines.postedAt, new Date(first)),
        lt(headlines.postedAt, new Date(end)),
      ),
    )
    .groupBy(dayKey)
    .orderBy(dayKey);
  if (rows.length === 0) return [];
  const counted = new Map(rows.map((row) => [row.key, row.lines]));
  return Array.from({ length: WIRE_DAYS }, (_, index) => {
    const at = new Date(first + index * DAY_MS);
    const key = utcDayKey(at);
    return { key, label: dayLabel(key), at, value: counted.get(key) ?? 0 };
  });
}

export async function airTraffic(
  db: AnyDatabase,
  cutoff: Date,
): Promise<DataPoint[]> {
  const end = hourStart(cutoff);
  const rows = await db
    .select({
      key: hourKey,
      aircraft: sql<number>`round(avg(${trafficCounts.count}))::int`,
    })
    .from(trafficCounts)
    .where(
      and(
        eq(trafficCounts.situationKey, TRAFFIC_SITUATION),
        gte(trafficCounts.minute, new Date(end - TRAFFIC_DAYS * DAY_MS)),
        lt(trafficCounts.minute, new Date(end)),
      ),
    )
    .groupBy(hourKey)
    .orderBy(hourKey);
  return rows.map((row) => ({
    key: row.key,
    label: hourLabel(row.key),
    at: new Date(row.key),
    value: row.aircraft,
  }));
}

export async function rosterMembers(
  db: AnyDatabase,
  cutoff: Date,
): Promise<DataPoint[]> {
  const rows = await db
    .select({
      key: headlines.source,
      lines: sql<number>`count(*)::int`,
      newest: sql<string>`to_char(max(${headlines.postedAt}) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`,
    })
    .from(headlines)
    .where(
      and(
        gte(
          headlines.postedAt,
          new Date(cutoff.getTime() - ROSTER_DAYS * DAY_MS),
        ),
        lte(headlines.postedAt, cutoff),
      ),
    )
    .groupBy(headlines.source)
    .orderBy(desc(sql<number>`count(*)`), headlines.source)
    .limit(TOP_MEMBERS);
  return rows.map((row) => ({
    key: row.key,
    label: row.key,
    at: new Date(row.newest),
    value: row.lines,
  }));
}

const READERS: Record<
  DatasetSlug,
  (db: AnyDatabase, cutoff: Date) => Promise<DataPoint[]>
> = {
  "wire-volume": wireVolume,
  "hormuz-air-traffic": airTraffic,
  "roster-members": rosterMembers,
};

const newest = (points: DataPoint[]) =>
  points.reduce<Date | null>(
    (latest, point) => (!latest || point.at > latest ? point.at : latest),
    null,
  );

export async function loadDataset(
  db: AnyDatabase,
  slug: string,
  now: Date,
): Promise<Dataset | null> {
  const definition = datasetDefinition(slug);
  if (!definition) return null;
  const points = await READERS[definition.slug](
    db,
    readerNow({ live: false }, now),
  );
  return { ...definition, points, to: newest(points) };
}

export async function loadDatasets(
  db: AnyDatabase,
  now: Date,
): Promise<Dataset[]> {
  const datasets = await Promise.all(
    DATASETS.map((definition) => loadDataset(db, definition.slug, now)),
  );
  return datasets.filter((dataset): dataset is Dataset => dataset !== null);
}
