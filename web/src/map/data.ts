import { and, asc, count, desc, gte, inArray, lte } from "drizzle-orm";
import { type Access, readerNow } from "@/access/access";
import type { MapSituation, Situation } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { aircraft, headlines, oilStats, trafficCounts } from "@/db/schema";
import {
  type DeskLine,
  deskLine,
  playWireSound,
  WINDOW_MS,
} from "@/desk/lines";
import { AIRCRAFT_KEPT_MS, boxFor, CIVIL_ALT_FT } from "@/jobs/aircraft";
import { held, llmReading } from "@/wire/classifier";
import { homeFor } from "@/wire/home";
import { Board, mayClose, mayHit, replaySounds } from "./board";
import {
  mergedWire,
  plainWire,
  type SituationBoard,
  unionBounds,
} from "./merge";
import { trafficMedian, trafficState } from "./traffic";

const STRAIT = "Strait of Hormuz";

const seconds = (at: Date) => Math.floor(at.getTime() / 1000);

export type MapEntry = SituationBoard;

export type MapReadings = {
  entries: MapEntry[];
  lines: Map<number, DeskLine>;
  wire: ReturnType<typeof mergedWire>;
  aircraft: Record<string, unknown>[];
  traffic: Record<string, Record<string, unknown>>;
  bounds: [[number, number], [number, number]];
};

export type MapReading = {
  board: Board;
  lines: Map<number, DeskLine>;
  aircraft: Record<string, unknown>[];
  traffic: Record<string, unknown> | null;
};

function windowFrom(rows: (typeof headlines.$inferSelect)[], now: Date) {
  return rows.filter((row) => !held(row, now));
}

async function windowRows(db: AnyDatabase, readerAt: Date, now: Date) {
  return windowFrom(
    await db
      .select()
      .from(headlines)
      .where(
        and(
          gte(headlines.postedAt, new Date(readerAt.getTime() - WINDOW_MS)),
          lte(headlines.postedAt, now),
        ),
      )
      .orderBy(desc(headlines.postedAt), desc(headlines.id)),
    now,
  );
}

const aloftSince = (now: Date) =>
  gte(aircraft.seenAt, new Date(now.getTime() - AIRCRAFT_KEPT_MS));

function linesFor(
  situations: Situation[],
  rows: (typeof headlines.$inferSelect)[],
  key: string,
  map: MapSituation["map"] | null,
): Map<number, DeskLine> {
  const lines = new Map<number, DeskLine>();
  for (const row of rows) {
    const home = homeFor(situations, row);
    if (home?.key !== key) continue;
    const line = deskLine(row, map);
    lines.set(line.id, line);
  }
  return lines;
}

function boardFor(
  situation: MapSituation,
  lines: Map<number, DeskLine>,
  readerAt: Date,
  now: Date,
  keep: string | null,
) {
  const board = new Board(
    situation.map,
    [...lines.values()].map((line) => ({
      id: line.id,
      title: line.title,
      quoteAuthor: line.quoteAuthor,
      quoteText: line.quoteText,
      source: line.source,
      at: seconds(line.postedAt),
      mediaType: line.mediaType,
      llm: line.llm ?? null,
    })),
    seconds(readerAt),
    seconds(now),
    keep,
  );
  const replays = replaySounds(board);
  for (const line of lines.values()) {
    line.replay = replays.get(line.id) ?? null;
  }
  playWireSound(lines.values(), situation.key, readerAt);
  return board;
}

function aroundText(situation: MapSituation) {
  return (situation.map.places ?? []).some((p) => p.name === STRAIT)
    ? `the ${STRAIT}`
    : `the center of the ${situation.short} map`;
}

function trafficFor(
  situation: MapSituation,
  rows: { minute: Date; count: number }[],
  readerAt: Date,
) {
  const pairs = rows.map((c): [Date, number] => [c.minute, c.count]);
  const box = boxFor(situation.map);
  return {
    count: pairs.at(-1)?.[1] ?? 0,
    state: trafficState(pairs),
    median: trafficMedian(pairs, readerAt.getUTCHours()),
    box: {
      lat: box.lat,
      lng: box.lng,
      nm: box.nm,
      around: aroundText(situation),
      floor: CIVIL_ALT_FT,
    },
  };
}

const planeJson = (a: typeof aircraft.$inferSelect) => ({
  hex: a.hex,
  flight: a.flight,
  registration: a.registration,
  type: a.type,
  lat: a.lat,
  lng: a.lng,
  alt: a.alt,
  gs: a.gs,
  track: a.track,
});

export async function readMaps(
  db: AnyDatabase,
  situations: Situation[],
  maps: MapSituation[],
  plain: Situation[],
  access: Pick<Access, "live">,
  now: Date,
  keep: string | null,
): Promise<MapReadings> {
  const readerAt = readerNow(access, now);
  const rows = await windowRows(db, readerAt, now);
  const keys = [
    ...maps.map((situation) => situation.key),
    ...plain.map((situation) => situation.key),
  ];
  const counts =
    keys.length === 0
      ? []
      : await db
          .select()
          .from(trafficCounts)
          .where(inArray(trafficCounts.situationKey, keys))
          .orderBy(asc(trafficCounts.minute));
  const planes = await db
    .select()
    .from(aircraft)
    .where(aloftSince(now))
    .orderBy(asc(aircraft.hex));
  const all = new Map<number, DeskLine>();
  const entries: MapEntry[] = [];
  const traffic: Record<string, Record<string, unknown>> = {};
  for (const situation of maps) {
    const lines = linesFor(situations, rows, situation.key, situation.map);
    for (const [id, line] of lines) all.set(id, line);
    entries.push({
      situation,
      lines,
      board: boardFor(situation, lines, readerAt, now, keep),
    });
    if (situation.map.airliners !== false)
      traffic[situation.key] = trafficFor(
        situation,
        counts.filter((row) => row.situationKey === situation.key),
        readerAt,
      );
  }
  const plainWires = plain.map((situation) => {
    const lines = linesFor(situations, rows, situation.key, null);
    for (const [id, line] of lines) all.set(id, line);
    return plainWire(lines, situation.key, readerAt);
  });
  return {
    entries,
    lines: all,
    wire: mergedWire(entries, plainWires),
    aircraft: planes.map(planeJson),
    traffic,
    bounds:
      maps.length > 0
        ? unionBounds(maps.map((situation) => situation.map))
        : ([
            [0, 0],
            [0, 0],
          ] as [[number, number], [number, number]]),
  };
}

export async function readMap(
  db: AnyDatabase,
  situations: Situation[],
  situation: MapSituation,
  access: Pick<Access, "live">,
  now: Date,
  keep: string | null,
): Promise<MapReading> {
  const readings = await readMaps(
    db,
    situations,
    [situation],
    [],
    access,
    now,
    keep,
  );
  const entry = readings.entries[0];
  return {
    board: entry.board,
    lines: entry.lines,
    aircraft: readings.aircraft,
    traffic: readings.traffic[situation.key] ?? null,
  };
}

export type MapCounts = { aircraft: number; hits: number; closed: number };

export async function readMapCounts(
  db: AnyDatabase,
  situations: Situation[],
  situation: MapSituation,
  access: Pick<Access, "live">,
  now: Date,
): Promise<MapCounts> {
  const readerAt = readerNow(access, now);
  const [rows, [planes]] = await Promise.all([
    windowRows(db, readerAt, now),
    db.select({ n: count() }).from(aircraft).where(aloftSince(now)),
  ]);
  const lines = rows
    .filter(
      (row) =>
        (mayHit(row) || mayClose(row)) &&
        homeFor(situations, row)?.key === situation.key,
    )
    .map((row) => ({
      id: row.id,
      title: row.title,
      quoteAuthor: row.quoteAuthor,
      quoteText: row.quoteText,
      source: row.source,
      at: seconds(row.postedAt),
      mediaType: row.mediaType,
      llm: llmReading(row),
    }));
  const board = new Board(
    situation.map,
    lines,
    seconds(readerAt),
    seconds(now),
    null,
  );
  return {
    aircraft: planes?.n ?? 0,
    hits: board.heat.length,
    closed: board.closures.length,
  };
}

export async function readOilStats(db: AnyDatabase) {
  return db.select().from(oilStats);
}
