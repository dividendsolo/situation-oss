import type { MapSituation } from "@/config/situations";
import type { DeskLine } from "@/desk/lines";
import type { Board, Headline, Place } from "./board";
import { ROWS_SHOWN } from "./board";

export const ALL = "";

export const ALL_NAME = "Every situation";

export type SituationBoard = {
  situation: MapSituation;
  board: Board;
  lines: Map<number, DeskLine>;
};

export type WireRef = {
  line: DeskLine;
  situation: string;
  place: Place | null;
  mapped: boolean;
};

export type Wire = {
  rows: WireRef[];
  withheld: WireRef[];
  counts: Record<string, number>;
  total: number;
};

export type PlainWire = {
  situation: string;
  rows: WireRef[];
  withheld: WireRef[];
};

export type Frame = {
  key: string;
  label: string;
  name: string;
  bounds: [[number, number], [number, number]] | null;
  center: [number, number] | null;
  zoom: number | null;
  wind: number | null;
  stats: boolean;
};

const byNewest = (a: WireRef, b: WireRef) =>
  b.line.postedAt.getTime() - a.line.postedAt.getTime() ||
  b.line.id - a.line.id;

function refs(
  board: Board,
  key: string,
  lines: Map<number, DeskLine>,
  items: Headline[],
): WireRef[] {
  return items.flatMap((headline) => {
    const line = lines.get(headline.id);
    if (!line) return [];
    return [
      {
        line,
        situation: key,
        place: board.placeFor(headline),
        mapped: board.mappedIds.has(headline.id),
      },
    ];
  });
}

export function plainWire(
  lines: Map<number, DeskLine>,
  key: string,
  readerAt: Date,
): PlainWire {
  const ref = (line: DeskLine): WireRef => ({
    line,
    situation: key,
    place: null,
    mapped: false,
  });
  const all = [...lines.values()];
  const read = (line: DeskLine) => line.postedAt <= readerAt;
  return {
    situation: key,
    rows: all.filter(read).slice(0, ROWS_SHOWN).map(ref),
    withheld: all.filter((line) => !read(line)).map(ref),
  };
}

export function mergedWire(
  entries: SituationBoard[],
  plain: PlainWire[],
): Wire {
  const rows = [
    ...entries.flatMap((entry) =>
      refs(entry.board, entry.situation.key, entry.lines, entry.board.rows),
    ),
    ...plain.flatMap((group) => group.rows),
  ].sort(byNewest);
  const withheld = [
    ...entries.flatMap((entry) =>
      refs(entry.board, entry.situation.key, entry.lines, entry.board.withheld),
    ),
    ...plain.flatMap((group) => group.withheld),
  ].sort(byNewest);
  const counts: Record<string, number> = {};
  for (const entry of entries) {
    counts[entry.situation.key] =
      entry.board.rows.length + entry.board.withheld.length;
  }
  for (const group of plain) {
    counts[group.situation] = group.rows.length + group.withheld.length;
  }
  counts[ALL] = rows.length + withheld.length;
  return { rows, withheld, counts, total: counts[ALL] };
}

export function unionBounds(
  maps: Pick<MapSituation["map"], "lon" | "lat">[],
): [[number, number], [number, number]] {
  const lon = maps.map((map) => map.lon);
  const lat = maps.map((map) => map.lat);
  return [
    [Math.min(...lon.map((l) => l[0])), Math.min(...lat.map((l) => l[0]))],
    [Math.max(...lon.map((l) => l[1])), Math.max(...lat.map((l) => l[1]))],
  ];
}

export function centerOf(
  bounds: [[number, number], [number, number]],
): [number, number] {
  return [(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2];
}

export const ALL_ZOOM = 4.5;

export const HALF_THE_GLOBE = 180;

function spansTheWorld(situation: MapSituation): boolean {
  const [west, east] = situation.map.lon;
  return east - west >= HALF_THE_GLOBE;
}

function anchorSituations(toggle: MapSituation[]): MapSituation[] {
  const regional = toggle.filter((situation) => !spansTheWorld(situation));
  return regional.length > 0 ? regional : toggle;
}

function rectOf(
  map: Pick<MapSituation["map"], "lon" | "lat">,
): [[number, number], [number, number]] {
  return [
    [map.lon[0], map.lat[0]],
    [map.lon[1], map.lat[1]],
  ];
}

function frameOf(situation: MapSituation): Frame {
  const camera = situation.map.column ?? null;
  return {
    key: situation.key,
    label: situation.short.toUpperCase(),
    name: situation.name,
    bounds: camera ? null : rectOf(situation.map),
    center: camera?.center ?? null,
    zoom: camera?.zoom ?? null,
    wind: situation.map.wind ?? null,
    stats: Boolean(situation.stats),
  };
}

export function frames(
  toggle: MapSituation[],
  center: [number, number] | null = null,
): Frame[] {
  const anchor = anchorSituations(toggle);
  const bounds =
    anchor.length > 0
      ? unionBounds(anchor.map((situation) => situation.map))
      : null;
  return [
    {
      key: ALL,
      label: "ALL",
      name: ALL_NAME,
      bounds: null,
      center: center ?? (bounds ? centerOf(bounds) : null),
      zoom: ALL_ZOOM,
      wind: anchor[0]?.map.wind ?? null,
      stats: false,
    },
    ...toggle.map(frameOf),
  ];
}
