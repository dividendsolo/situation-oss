import type { MapSituation } from "@/config/situations";
import { frameFor } from "./client/one-map";
import { countryOutline } from "./countries";
import type { Frame } from "./merge";

export type StillPoint = [number, number];
export type StillBounds = [[number, number], [number, number]];
export type StillHeat = [number, number, number][];
export type StillColumn = { center: StillPoint; zoom: number };

export type StillCamera =
  | { bounds: StillBounds }
  | { center: StillPoint; zoom: number };

export type StillDot = { x: number; y: number; weight: number };

export type MapStill = {
  fit: boolean;
  width: number;
  height: number;
  land: string[];
  dots: StillDot[];
};

export const TILE_PX = 512;
export const CAMERA_WIDTH = 3200;
export const CAMERA_HEIGHT = 2000;
export const FIT_WIDTH = 1000;

const MIN_FIT_HEIGHT = 1;
const POINT_GAP = 2.5;
const DOT_MIN_RADIUS = 1.6;
const DOT_MAX_RADIUS = 5.5;
const DOT_FLOOR = 0.25;
const MERCATOR_LIMIT = 85.0511;

export function openingCamera(
  frames: Frame[],
  situation: string,
  bounds: StillBounds,
  column: StillColumn | null,
): StillCamera {
  const camera = frameFor(frames, situation, bounds, column ?? {});
  if (camera.center) return { center: camera.center, zoom: camera.zoom };
  return { bounds: camera.bounds };
}

const worldOf = (scale: number, [lng, lat]: StillPoint): StillPoint => {
  const clamped = Math.min(Math.max(lat, -MERCATOR_LIMIT), MERCATOR_LIMIT);
  const flat = Math.log(Math.tan(Math.PI / 4 + (clamped * Math.PI) / 360));
  return [((lng + 180) / 360) * scale, ((1 - flat / Math.PI) / 2) * scale];
};

type Sheet = {
  fit: boolean;
  width: number;
  height: number;
  scale: number;
  origin: StillPoint;
  reach: number;
};

function sheetOf(camera: StillCamera): Sheet {
  if ("center" in camera) {
    const scale = TILE_PX * 2 ** camera.zoom;
    const [x, y] = worldOf(scale, camera.center);
    return {
      fit: false,
      width: CAMERA_WIDTH,
      height: CAMERA_HEIGHT,
      scale,
      origin: [x - CAMERA_WIDTH / 2, y - CAMERA_HEIGHT / 2],
      reach: 0,
    };
  }
  const [[west, south], [east, north]] = camera.bounds;
  const scale = (FIT_WIDTH * 360) / Math.max(east - west, 0.001);
  const origin = worldOf(scale, [west, north]);
  const height = Math.max(
    worldOf(scale, [west, south])[1] - origin[1],
    MIN_FIT_HEIGHT,
  );
  return {
    fit: true,
    width: FIT_WIDTH,
    height,
    scale,
    origin,
    reach: Math.max(FIT_WIDTH, height),
  };
}

const project = (sheet: Sheet, point: StillPoint): StillPoint => {
  const [x, y] = worldOf(sheet.scale, point);
  return [x - sheet.origin[0], y - sheet.origin[1]];
};

const offSheet = (sheet: Sheet, points: StillPoint[]) => {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return (
    Math.max(...xs) < -sheet.reach ||
    Math.min(...xs) > sheet.width + sheet.reach ||
    Math.max(...ys) < -sheet.reach ||
    Math.min(...ys) > sheet.height + sheet.reach
  );
};

export function decimate(points: StillPoint[], gap: number): StillPoint[] {
  const kept: StillPoint[] = [];
  for (const [index, point] of points.entries()) {
    const last = kept.at(-1);
    const distance = last
      ? Math.hypot(point[0] - last[0], point[1] - last[1])
      : Number.POSITIVE_INFINITY;
    if (distance >= gap || index === points.length - 1) kept.push(point);
  }
  return kept;
}

const round = (value: number) => Math.round(value * 10) / 10;

const SHEET_MARGIN = 50;

const clampTo = (sheet: Sheet, [x, y]: StillPoint): StillPoint => {
  const edge = sheet.reach + SHEET_MARGIN;
  return [
    Math.min(Math.max(x, -edge), sheet.width + edge),
    Math.min(Math.max(y, -edge), sheet.height + edge),
  ];
};

const onOneBorder = (a: StillPoint, b: StillPoint, c: StillPoint) =>
  (a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1]);

export function dropBorderRuns(points: StillPoint[]): StillPoint[] {
  return points.filter((point, index) => {
    const before = points[index - 1];
    const after = points[index + 1];
    return !before || !after || !onOneBorder(before, point, after);
  });
}

const pathOf = (sheet: Sheet, ring: StillPoint[]) => {
  if (ring.length < 4) return null;
  const points = ring.slice(0, -1).map((point) => project(sheet, point));
  if (offSheet(sheet, points)) return null;
  const kept = decimate(
    dropBorderRuns(points.map((point) => clampTo(sheet, point))),
    POINT_GAP,
  );
  if (kept.length < 3) return null;
  const drawn = kept.map(([x, y]) => `${round(x)},${round(y)}`).join("L");
  return `M${drawn}Z`;
};

const countriesOf = (maps: MapSituation[]) => [
  ...new Set(
    maps.flatMap((situation) =>
      (situation.map.places ?? [])
        .filter((place) => place.kind === "country")
        .map((place) => place.country ?? place.name),
    ),
  ),
];

const landOf = (sheet: Sheet, maps: MapSituation[]) =>
  countriesOf(maps).flatMap((name) => {
    const outline = countryOutline(name);
    if (!outline) return [];
    return outline[0]
      .map((ring) => pathOf(sheet, ring))
      .filter((path): path is string => path !== null);
  });

const dotsOf = (sheet: Sheet, heat: StillHeat): StillDot[] => {
  const found = new Map<string, StillDot>();
  for (const [lng, lat, weight] of heat) {
    const point = project(sheet, [lng, lat]);
    if (offSheet(sheet, [point])) continue;
    const dot = {
      x: round(point[0]),
      y: round(point[1]),
      weight: Math.min(Math.max(weight, DOT_FLOOR), 1),
    };
    const key = `${dot.x},${dot.y}`;
    const seen = found.get(key);
    if (!seen || seen.weight < dot.weight) found.set(key, dot);
  }
  return [...found.values()];
};

export const stillRadius = (dot: StillDot) =>
  DOT_MIN_RADIUS + (DOT_MAX_RADIUS - DOT_MIN_RADIUS) * dot.weight;

export function mapStill(
  maps: MapSituation[],
  heat: StillHeat,
  camera: StillCamera,
): MapStill {
  const sheet = sheetOf(camera);
  return {
    fit: sheet.fit,
    width: sheet.width,
    height: round(sheet.height),
    land: landOf(sheet, maps),
    dots: dotsOf(sheet, heat),
  };
}
