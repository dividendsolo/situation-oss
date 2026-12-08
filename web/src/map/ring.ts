import type { Point } from "./board";

const samePoint = (a: Point | undefined, b: Point | undefined) =>
  a !== undefined && b !== undefined && a[0] === b[0] && a[1] === b[1];

export function ringVertices(points: Point[]): Point[] {
  return points.length > 1 && samePoint(points[0], points.at(-1))
    ? points.slice(0, -1)
    : points;
}

export function closedRing(points: Point[]): Point[] | null {
  const vertices = ringVertices(points);
  const distinct = new Set(vertices.map((p) => `${p[0]},${p[1]}`));
  if (distinct.size < 3) return null;
  return [...vertices, vertices[0] as Point];
}
