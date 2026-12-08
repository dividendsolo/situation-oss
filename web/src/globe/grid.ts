export type Point = [number, number];

export type LandGeometry =
  | { type: "Polygon"; coordinates: Point[][] }
  | { type: "MultiPolygon"; coordinates: Point[][][] };

export type LandFeature = { geometry: LandGeometry };

export type LatLng = { lat: number; lng: number };

export type Bounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export type LandRing = { points: Point[]; bounds: Bounds };

export type LandPolygon = { outer: LandRing; holes: LandRing[] };

export const GRID_STEP_DEGREES = 3;

const LAT_LIMIT = 84;

const ringOf = (points: Point[]): LandRing => {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const [lng, lat] of points) {
    if (lng < west) west = lng;
    if (lng > east) east = lng;
    if (lat < south) south = lat;
    if (lat > north) north = lat;
  }
  return { points, bounds: { west, south, east, north } };
};

export function landPolygons(features: LandFeature[]): LandPolygon[] {
  const polygons: LandPolygon[] = [];
  for (const feature of features) {
    const geometry = feature.geometry;
    const shape =
      geometry.type === "MultiPolygon"
        ? geometry.coordinates
        : [geometry.coordinates];
    for (const [outer, ...holes] of shape) {
      if (!outer || outer.length < 3) continue;
      polygons.push({
        outer: ringOf(outer),
        holes: holes.filter((hole) => hole.length >= 3).map(ringOf),
      });
    }
  }
  return polygons;
}

function inRing(ring: LandRing, [x, y]: Point) {
  const { west, south, east, north } = ring.bounds;
  if (x < west || x > east || y < south || y > north) return false;
  let inside = false;
  const points = ring.points;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function onLand(polygons: LandPolygon[], point: Point) {
  return polygons.some(
    (polygon) =>
      inRing(polygon.outer, point) &&
      !polygon.holes.some((hole) => inRing(hole, point)),
  );
}

export function gridPoints(step = GRID_STEP_DEGREES): Point[] {
  const points: Point[] = [];
  for (let lat = -LAT_LIMIT; lat <= LAT_LIMIT; lat += step) {
    for (let lng = -180; lng < 180; lng += step) {
      points.push([lng, lat]);
    }
  }
  return points;
}

export function landDots(
  polygons: LandPolygon[],
  step = GRID_STEP_DEGREES,
): LatLng[] {
  return gridPoints(step)
    .filter((point) => onLand(polygons, point))
    .map(([lng, lat]) => ({ lat, lng }));
}
