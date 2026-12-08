import { statSync } from "node:fs";
import { join } from "node:path";
import { cookies } from "next/headers";
import {
  loadMapSituations,
  loadOneMapCenter,
  loadOneMapSituations,
  loadSituations,
  loadSunPlaces,
  type MapSituation,
} from "@/config/situations";
import { getDb } from "@/db/server";
import { BUILD } from "@/desk/build";
import { readVisitor, type Visitor } from "@/desk/visitor";
import { guestCopy } from "@/guest-cache/guest";
import { guestCopyKey, MAP_QUERY_KEYS } from "@/guest-cache/routes";
import { cornerStream, cornerStreams } from "@/map/corner";
import { mapsDir } from "@/map/countries";
import { readMaps, readOilStats } from "@/map/data";
import { frames as framesOf } from "@/map/merge";
import { lastKnownStatuses } from "@/youtube/store";
import type { MapViewProps } from "./map-view";

export type Search = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value) || null;

const labEmails = () =>
  (process.env.LAB_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);

export function mapStamp() {
  return Math.max(
    ...[
      ...["countries", "flags"].map((name) =>
        Math.floor(statSync(join(mapsDir, `${name}.geojson`)).mtimeMs / 1000),
      ),
    ],
  );
}

export async function guestMapCopy<T>(
  copyKey: string,
  query: Search,
  readKeys: readonly string[],
  build: (visitor: Visitor, now: Date) => Promise<T>,
): Promise<{ copy: T; renewed: string[] }> {
  const now = new Date();
  const { visitor, renewed } = await readVisitor(now);
  const jar = await cookies();
  const copy = await guestCopy(
    copyKey,
    now,
    {
      method: "GET",
      live: visitor.access.live,
      signedIn: visitor.person !== null,
      query,
      readKeys,
      cookies: jar,
    },
    () => build(visitor, now),
  );
  return { copy, renewed };
}

export function mapPageFor(
  key: string | null,
): MapSituation | null | undefined {
  if (key === null) return null;
  return loadMapSituations().find((situation) => situation.key === key);
}

export async function loadMapPage(
  key: string | null,
  search: Search,
  embed: boolean,
  ownFrame = false,
): Promise<MapViewProps | null> {
  const selected = mapPageFor(key);
  if (selected === undefined) return null;
  const copyKey = guestCopyKey(
    selected === null ? "/map" : `/map/${selected.key}${embed ? "/embed" : ""}`,
    ownFrame,
  );
  const { copy } = await guestMapCopy(
    copyKey,
    search,
    MAP_QUERY_KEYS,
    (visitor, now) =>
      mapViewProps(selected, search, embed, ownFrame, visitor, now),
  );
  return copy;
}

async function mapViewProps(
  selected: MapSituation | null,
  search: Search,
  embed: boolean,
  ownFrame: boolean,
  visitor: Visitor,
  now: Date,
): Promise<MapViewProps> {
  const key = selected?.key ?? null;
  const db = getDb();
  const { access } = visitor;
  const view = one(search.view);
  const lab = Boolean(
    visitor.person && labEmails().includes(visitor.person.email),
  );
  const threeD = view === "3d" ? true : view === "2d" ? false : lab;
  const v = one(search.v);
  const maps = embed && selected ? [selected] : loadMapSituations();
  const drawn = new Set(maps.map((situation) => situation.key));
  const [readings, oil, liveNow] = await Promise.all([
    readMaps(
      db,
      loadSituations(),
      maps,
      embed
        ? []
        : loadSituations().filter((situation) => !drawn.has(situation.key)),
      access,
      now,
      one(search.h),
    ),
    readOilStats(db),
    lastKnownStatuses(db),
  ]);
  const frames = embed
    ? []
    : framesOf(loadOneMapSituations(), loadOneMapCenter());
  return {
    visitor,
    readings,
    maps,
    frames,
    sun: loadSunPlaces(),
    selected: selected ?? null,
    oil,
    embed,
    ownFrame,
    live: access.live,
    weekOver: access.state === "week_over",
    tester: visitor.tester,
    threeD,
    moves: one(search.moves) === "trucks",
    switching: one(search.switch) !== null,
    cornerParam: v,
    corner: embed ? null : cornerStream(v, access, liveNow),
    cornerStreams: embed ? [] : cornerStreams(access, liveNow),
    stamp: mapStamp(),
    path: embed ? `/map/${key}/embed` : "/map",
    board: embed ? `/map/${key}/board` : "/map/board",
    build: BUILD,
    context: { live: access.live, ask: access.ask, now },
    shared:
      one(search.h) && /^\d+$/.test(one(search.h) ?? "")
        ? Number(one(search.h))
        : null,
  };
}
