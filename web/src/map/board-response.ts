import {
  loadMapSituations,
  loadSituations,
  type MapSituation,
} from "@/config/situations";
import { getDb } from "@/db/server";
import { BUILD } from "@/desk/build";
import { readerState, type Visitor } from "@/desk/visitor";
import { readMaps } from "@/map/data";
import { boardHtml } from "@/map/render";

export async function boardPayload(
  visitor: Visitor,
  now: Date,
  situation: MapSituation | null,
  keep: string | null,
  moves: string | null = null,
) {
  const { access } = visitor;
  const on = moves === "trucks";
  const maps = situation ? [situation] : loadMapSituations();
  const drawn = new Set(maps.map((map) => map.key));
  const readings = await readMaps(
    getDb(),
    loadSituations(),
    maps,
    situation ? [] : loadSituations().filter((one) => !drawn.has(one.key)),
    access,
    now,
    keep,
  );
  const shared = keep && /^\d+$/.test(keep) ? Number(keep) : null;
  const html = boardHtml(
    readings,
    { live: access.live, ask: access.ask, now },
    { build: BUILD, shared, moves: on },
  );
  return {
    panels: { board: html },
    build: BUILD,
    reader: readerState(visitor),
  };
}
