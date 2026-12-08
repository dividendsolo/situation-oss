import { type QuotedLine, storedTitle } from "@/wire/quote";
import { sentences } from "@/wire/sound";
import type { Board, Headline, Place, Point } from "./board";
import { countryOutline } from "./countries";
import { matchFrom } from "./ruby";

export type Move = {
  key: string;
  id: number;
  from: Point;
  to: Point;
  at: number;
};

export type MoveData = Move & { situation: string };

const HOUR = 60 * 60;
const RETAIN = 24 * HOUR;
const REACH = 80;
const LEG_KM = 160;
const STEP_KM = 10;
const PLACES_MAX = 6;
const KM_PER_DEGREE = 111.32;

const MOVED =
  /\b(?:deliver(?:y|ies|ed|ing)?|transfers?|transferred|transferring|moved?|mov(?:es|ing|ement)|staged?|staging|shipped?|shipping|supplied?|supplying|handed over|offloaded?)\b/i;
const LOADED =
  /\b(?:missiles?|drones?|rockets?|jets?|warplanes?|balloons?|launchers?|systems?)\b/i;
const TOWARD = /\b(?:to|toward|towards|into)\s+(?:the\s+)?/i;
const FIRED =
  /\b(?:launch\w*|fir(?:e|es|ed|ing)|strikes?|struck|striking|attack\w*|bomb\w*|shelling|intercept\w*)\b/i;

const pointOf = (place: Place): Point => [place.lng, place.lat];

export const lands = (place: Place) =>
  place.kind !== "waters" && place.waters === null;

const project = (
  [lng, lat]: Point,
  heading: number,
  distance: number,
): Point => {
  const rad = (heading * Math.PI) / 180;
  const scale = Math.cos((lat * Math.PI) / 180);
  return [
    lng + (Math.sin(rad) * distance) / (KM_PER_DEGREE * scale),
    lat + (Math.cos(rad) * distance) / KM_PER_DEGREE,
  ];
};

const headingTo = ([x0, y0]: Point, [x1, y1]: Point) =>
  (Math.atan2((x1 - x0) * Math.cos((y0 * Math.PI) / 180), y1 - y0) * 180) /
  Math.PI;

const inside = (rings: Point[][], [x, y]: Point) => {
  let hit = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i] as Point;
      const [xj, yj] = ring[j] as Point;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        hit = !hit;
      }
    }
  }
  return hit;
};

const middle = (points: Point[]): Point => [
  points.reduce((sum, p) => sum + p[0], 0) / points.length,
  points.reduce((sum, p) => sum + p[1], 0) / points.length,
];

const countryMiddle = (place: Place): Point | null => {
  const outline = place.country ? countryOutline(place.country) : null;
  if (!outline) return null;
  const [, [w, s, e, n]] = outline;
  return [(w + e) / 2, (s + n) / 2];
};

function openingFrom(place: Place, heading: number): Point | null {
  const start = pointOf(place);
  const outline = place.country ? countryOutline(place.country) : null;
  if (!outline) return project(start, heading, LEG_KM);
  const [rings] = outline;
  let opened = start;
  for (let distance = STEP_KM; distance <= LEG_KM; distance += STEP_KM) {
    const at = project(start, heading, distance);
    if (!inside(rings, at)) break;
    opened = at;
  }
  return opened === start ? null : opened;
}

export function movedPlaces(line: QuotedLine, places: Place[]): Place[] {
  const found = new Map<string, Place>();
  for (const sentence of sentences(storedTitle(line))) {
    const moved = matchFrom(sentence, MOVED);
    if (moved === null) continue;
    const loaded = matchFrom(sentence, LOADED, moved.end);
    if (loaded === null || loaded.index - moved.end > REACH) continue;
    const toward = matchFrom(sentence, TOWARD, loaded.end);
    if (toward === null) continue;
    if (FIRED.test(sentence.slice(moved.index, toward.index))) continue;
    const tail = sentence.slice(toward.end);
    const named = places
      .flatMap((place) => {
        const at = matchFrom(tail, place.pattern);
        return at === null ? [] : [[place, at.index] as const];
      })
      .sort((a, b) => a[1] - b[1]);
    for (const [place] of named) {
      if (found.size >= PLACES_MAX) break;
      if (!found.has(place.name)) found.set(place.name, place);
    }
  }
  return [...found.values()];
}

function convoy(headline: Headline, places: Place[]): Move[] {
  const points = places.map(pointOf);
  return places.flatMap((place, index) => {
    const others = points.filter((_, i) => i !== index);
    const toward = others.length > 0 ? middle(others) : countryMiddle(place);
    if (toward === null) return [];
    const target = points[index] as Point;
    const from = openingFrom(place, headingTo(target, toward));
    if (from === null) return [];
    return [
      {
        key: `${headline.id}#${place.name}`,
        id: headline.id,
        from,
        to: target,
        at: headline.at,
      },
    ];
  });
}

export function movesFor(board: Board): Move[] {
  const cutoff = board.now - RETAIN;
  const land = board.hittable.filter(lands);
  const out: Move[] = [];
  for (const headline of board.log) {
    if (headline.at < cutoff || headline.event.suppressed) continue;
    const places = movedPlaces(headline, land);
    if (places.length === 0) continue;
    out.push(...convoy(headline, places));
  }
  return out;
}

export function movesData(
  entries: { situation: string; board: Board }[],
): MoveData[] {
  return entries.flatMap((entry) =>
    movesFor(entry.board).map((move) => ({
      ...move,
      situation: entry.situation,
    })),
  );
}
