import { accessFor, readerNow } from "@/access/access";
import {
  loadMapSituation,
  loadMarkets,
  loadSituations,
} from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { WINDOW_MS } from "@/desk/lines";
import { wireColumns } from "@/desk/wire-columns";
import { ANONYMOUS_GET, guestCopy } from "@/guest-cache/guest";
import { type TapeEntry, tapeFor } from "@/landing/landing";
import { readMap } from "@/map/data";
import { type PlaceHit, placesHit } from "@/map/places-hit";
import { airTraffic } from "@/public-data/read";
import { storedTitle } from "@/wire/quote";
import type { SearchPage, Where } from "./pages";
import { changeNote, wireNote } from "./today";

export const PLACES_SHOWN = 15;
export const LINES_SHOWN = 10;
const OIL = ["BRENT", "WTI"];

export type PageLine = { id: number; at: Date; source: string; title: string };

export type Aircraft = { count: number; hour: string };

export type SearchPageData = {
  readerAt: Date;
  places: PlaceHit[];
  change: string;
  lines: PageLine[];
  aircraft: Aircraft | null;
  oil: TapeEntry[];
};

const wanted = (where: Where, place: PlaceHit) =>
  where === "all" || (where === "sea") === place.atSea;

async function oilAndAir(db: AnyDatabase, readerAt: Date, now: Date) {
  const [hours, tape] = await Promise.all([
    airTraffic(db, readerAt),
    tapeFor(db, loadMarkets(), now),
  ]);
  const last = hours.at(-1);
  return {
    aircraft: last ? { count: last.value, hour: last.label } : null,
    oil: tape.filter((entry) => OIL.includes(entry.label)),
  };
}

async function placesFor(
  db: AnyDatabase,
  page: SearchPage,
  readerAt: Date,
  now: Date,
) {
  const situation = loadMapSituation(page.situation);
  if (!situation) return [];
  const { board } = await readMap(
    db,
    loadSituations(),
    situation,
    accessFor(null, now),
    now,
    null,
  );
  return placesHit(board, new Date(readerAt.getTime() - WINDOW_MS)).filter(
    (place) => wanted(page.where, place),
  );
}

async function build(
  db: AnyDatabase,
  page: SearchPage,
  now: Date,
): Promise<SearchPageData> {
  const access = accessFor(null, now);
  const readerAt = readerNow(access, now);
  const [columns, hits, extra] = await Promise.all([
    wireColumns(db, access, now),
    page.places ? placesFor(db, page, readerAt, now) : [],
    page.oilAndAir ? oilAndAir(db, readerAt, now) : { aircraft: null, oil: [] },
  ]);
  const column = columns.get(page.situation)?.visible ?? [];
  const lines = column.slice(0, LINES_SHOWN).map((line) => ({
    id: line.id,
    at: line.postedAt,
    source: line.source,
    title: storedTitle(line),
  }));
  return {
    readerAt,
    places: hits.slice(0, PLACES_SHOWN),
    change: page.places
      ? changeNote(hits, readerAt)
      : wireNote(
          page.wire,
          column.map((line) => ({ at: line.postedAt })),
          readerAt,
        ),
    lines,
    ...extra,
  };
}

export const searchPageData = (
  db: AnyDatabase,
  page: SearchPage,
  now: Date,
): Promise<SearchPageData> =>
  guestCopy(`/search${page.path}`, now, ANONYMOUS_GET, () =>
    build(db, page, now),
  );
