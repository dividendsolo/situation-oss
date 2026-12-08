import { and, desc, eq, gte, lte } from "drizzle-orm";
import { type Access, readerNow } from "@/access/access";
import type { Situation } from "@/config/situations";
import { loadMapSituation, type MapConfig } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { headlines } from "@/db/schema";
import { Board, hittablePlaces, readLine, replaySounds } from "@/map/board";
import { held, type LlmReading, withReading } from "@/wire/classifier";
import { homeFor } from "@/wire/home";
import { wireSound } from "@/wire/sound";

export const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const FRESH_MS = 15 * 60 * 1000;
export const EDIT_MS = 60 * 1000;
export const MAX_PER_PANEL = 100;

export type DeskLine = {
  id: number;
  url: string;
  title: string;
  source: string;
  postedAt: Date;
  editedAt: Date | null;
  fresh: boolean;
  sounds: string[];
  replay: string | null;
  mediaType: string | null;
  mediaUrl: string | null;
  quoteAuthor: string | null;
  quoteText: string | null;
  llm?: LlmReading | null;
};

export function playWireSound(
  lines: Iterable<DeskLine>,
  situationKey: string,
  readerAt: Date,
) {
  const sound = wireSound(situationKey);
  if (!sound) return;
  for (const line of lines) {
    line.sounds = [sound];
    line.replay = line.postedAt > readerAt ? null : sound;
  }
}

export type Column = { visible: DeskLine[]; locked: DeskLine[] };

export type HeadlineRow = typeof headlines.$inferSelect;

export function deskLine(
  row: HeadlineRow,
  map: MapConfig | null = null,
): DeskLine {
  const edited =
    row.editedAt && row.editedAt.getTime() - row.postedAt.getTime() > EDIT_MS
      ? row.editedAt
      : null;
  const reading = withReading(row);
  return {
    id: row.id,
    url: row.url,
    title: row.title,
    source: row.source,
    postedAt: row.postedAt,
    editedAt: edited,
    fresh:
      Math.abs(row.fetchedAt.getTime() - row.postedAt.getTime()) <= FRESH_MS,
    sounds: readLine(reading, hittablePlaces(map)).event.sounds,
    replay: null,
    mediaType: row.mediaType,
    mediaUrl: row.mediaUrl,
    quoteAuthor: row.quoteAuthor,
    quoteText: row.quoteText,
    llm: reading.llm,
  };
}

export async function deskColumns(
  db: AnyDatabase,
  situations: Situation[],
  access: Pick<Access, "live">,
  now: Date,
  sharedId: number | null = null,
): Promise<Map<string, Column>> {
  const readerAt = readerNow(access, now);
  const rows = await db
    .select()
    .from(headlines)
    .where(
      and(
        gte(headlines.postedAt, new Date(readerAt.getTime() - WINDOW_MS)),
        lte(headlines.postedAt, now),
      ),
    )
    .orderBy(desc(headlines.postedAt), desc(headlines.id));
  const maps = new Map<string, MapConfig | null>();
  const mapOf = (key: string) => {
    if (!maps.has(key)) maps.set(key, loadMapSituation(key)?.map ?? null);
    return maps.get(key) ?? null;
  };
  const columns = new Map<string, Column>(
    situations.map((situation) => [situation.key, { visible: [], locked: [] }]),
  );
  const kept = new Map<string, number>();
  const everyPanelFull = () =>
    situations.every(
      (situation) => (kept.get(situation.key) ?? 0) >= MAX_PER_PANEL,
    );
  for (const row of rows) {
    if (everyPanelFull()) break;
    if (held(row, now)) continue;
    const home = homeFor(situations, row);
    const column = home && columns.get(home.key);
    if (!home || !column) continue;
    const taken = kept.get(home.key) ?? 0;
    if (taken >= MAX_PER_PANEL) continue;
    kept.set(home.key, taken + 1);
    const line = deskLine(row, mapOf(home.key));
    if (line.postedAt > readerAt) column.locked.push(line);
    else column.visible.push(line);
  }
  await keepShared(db, sharedId, situations, columns, mapOf, readerAt, now);
  for (const situation of situations) {
    const column = columns.get(situation.key);
    if (!column) continue;
    stampReplays(column, mapOf(situation.key), readerAt, now);
    playWireSound(
      [...column.visible, ...column.locked],
      situation.key,
      readerAt,
    );
  }
  return columns;
}

const seconds = (at: Date) => Math.floor(at.getTime() / 1000);

function boardFor(
  map: MapConfig,
  lines: DeskLine[],
  readerAt: Date,
  now: Date,
) {
  return new Board(
    map,
    lines.map((line) => ({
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
    null,
  );
}

function stampReplays(
  column: Column,
  map: MapConfig | null,
  readerAt: Date,
  now: Date,
) {
  const lines = [...column.visible, ...column.locked];
  const replays = map
    ? replaySounds(boardFor(map, lines, readerAt, now))
    : new Map(
        column.visible
          .filter((line) => line.sounds.length > 0)
          .map((line) => [line.id, line.sounds.join(" ")]),
      );
  for (const line of lines) line.replay = replays.get(line.id) ?? null;
}

async function keepShared(
  db: AnyDatabase,
  sharedId: number | null,
  situations: Situation[],
  columns: Map<string, Column>,
  mapOf: (key: string) => MapConfig | null,
  readerAt: Date,
  now: Date,
) {
  if (sharedId === null) return;
  const shown = [...columns.values()].some((column) =>
    [...column.visible, ...column.locked].some((line) => line.id === sharedId),
  );
  if (shown) return;
  const [row] = await db
    .select()
    .from(headlines)
    .where(and(eq(headlines.id, sharedId), lte(headlines.postedAt, now)));
  if (!row || held(row, now)) return;
  const home = homeFor(situations, row);
  const column = home && columns.get(home.key);
  if (!home || !column) return;
  const line = deskLine(row, mapOf(home.key));
  if (line.postedAt > readerAt) column.locked.push(line);
  else column.visible.push(line);
}

export function sharedIdOf(value: string | string[] | null | undefined) {
  const id = Array.isArray(value) ? value[0] : value;
  return id && /^\d{1,15}$/.test(id) ? Number(id) : null;
}
