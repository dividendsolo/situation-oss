import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  GRID_STEP_DEGREES,
  type LandFeature,
  landDots,
  landPolygons,
  onLand,
  type Point,
} from "./grid";

const mapsDir = join(import.meta.dirname, "../../public/maps");

type Land = { attribution: string; features: LandFeature[] };
type Dots = { attribution: string; step: number; points: [number, number][] };

const read = <T>(name: string) =>
  JSON.parse(readFileSync(join(mapsDir, name), "utf8")) as T;

const land = read<Land>("land.geojson");
const dots = read<Dots>("land-dots.json");

const square = (west: number, south: number, east: number, north: number) =>
  [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ] as Point[];

describe("the land the globe draws", () => {
  it("is Natural Earth land, in the public domain", () => {
    expect(land.attribution).toContain("Natural Earth");
    expect(land.attribution).toContain("public domain");
    expect(land.features.length).toBeGreaterThan(100);
  });

  it("reads a place as on land only inside its outline", () => {
    const island: LandFeature[] = [
      {
        geometry: {
          type: "Polygon",
          coordinates: [square(-10, -10, 10, 10)],
        },
      },
    ];
    const polygons = landPolygons(island);
    expect(onLand(polygons, [0, 0])).toBe(true);
    expect(onLand(polygons, [-9.9, 9.9])).toBe(true);
    expect(onLand(polygons, [10.1, 0])).toBe(false);
    expect(onLand(polygons, [0, -10.1])).toBe(false);
  });

  it("reads a lake as water, not land", () => {
    const atoll: LandFeature[] = [
      {
        geometry: {
          type: "Polygon",
          coordinates: [square(-10, -10, 10, 10), square(-2, -2, 2, 2)],
        },
      },
    ];
    const polygons = landPolygons(atoll);
    expect(onLand(polygons, [0, 0])).toBe(false);
    expect(onLand(polygons, [5, 5])).toBe(true);
  });

  it("reads every island of a multipolygon", () => {
    const pair: LandFeature[] = [
      {
        geometry: {
          type: "MultiPolygon",
          coordinates: [[square(-30, -30, -20, -20)], [square(20, 20, 30, 30)]],
        },
      },
    ];
    const polygons = landPolygons(pair);
    expect(onLand(polygons, [-25, -25])).toBe(true);
    expect(onLand(polygons, [25, 25])).toBe(true);
    expect(onLand(polygons, [0, 0])).toBe(false);
  });
});

describe("the dot grid the globe draws", () => {
  it("is the grid this land reads, point for point", () => {
    const reading = landDots(landPolygons(land.features), dots.step);
    expect(reading.length).toBeGreaterThan(1000);
    expect(reading.map((dot) => [dot.lat, dot.lng])).toEqual(dots.points);
  });

  it("sits on the step, within the world", () => {
    for (const [lat, lng] of dots.points) {
      expect(Math.abs(lat % dots.step)).toBe(0);
      expect(Math.abs(lng % dots.step)).toBe(0);
      expect(Math.abs(lat)).toBeLessThanOrEqual(84);
      expect(Math.abs(lng)).toBeLessThanOrEqual(180);
    }
    expect(dots.step).toBe(GRID_STEP_DEGREES);
    expect(dots.attribution).toContain("Natural Earth");
  });
});
