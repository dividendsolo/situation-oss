import type { LatLng } from "@/globe/grid";

export const LAND_PATH = "/maps/land.geojson";
export const LAND_DOTS_PATH = "/maps/land-dots.json";

type LandDotsPayload = {
  attribution?: string;
  step?: number;
  points?: unknown;
};

export function readLandDots(payload: unknown): LatLng[] {
  const points = (payload as LandDotsPayload)?.points;
  if (!Array.isArray(points)) {
    throw new Error("the land dots carry no points");
  }
  return points.map((point) => {
    const [lat, lng] = Array.isArray(point) ? point : [];
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      throw new Error(
        `the land dots carry a point that is not a place: ${point}`,
      );
    }
    return { lat, lng };
  });
}
