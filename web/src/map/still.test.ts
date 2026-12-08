import { describe, expect, it } from "vitest";
import { loadMapSituations, type MapSituation } from "@/config/situations";
import { frameFor } from "./client/one-map";
import { countryOutline } from "./countries";
import { ALL, ALL_ZOOM, frames, unionBounds } from "./merge";
import {
  CAMERA_HEIGHT,
  CAMERA_WIDTH,
  decimate,
  dropBorderRuns,
  FIT_WIDTH,
  mapStill,
  openingCamera,
  type StillCamera,
  stillRadius,
  TILE_PX,
} from "./still";

type Point = [number, number];

const MAPS = loadMapSituations();
const FRAMES = frames(MAPS);
const WORLD = unionBounds(MAPS.map((situation) => situation.map));
const WIRE_PX = 352;
const TEHRAN: Point = [51.39, 35.69];
const HORMUZ: Point = [56.25, 26.57];

const mapFor = (key: string): MapSituation => {
  const found = MAPS.find((situation) => situation.key === key);
  if (!found) throw new Error(`no ${key} map in the config`);
  return found;
};

const hormuz = mapFor("hormuz");
const boundsOf = (situation: MapSituation): [Point, Point] => [
  [situation.map.lon[0], situation.map.lat[0]],
  [situation.map.lon[1], situation.map.lat[1]],
];
const plain: MapSituation = {
  ...hormuz,
  map: { ...hormuz.map, column: undefined },
};

const cameraFor = (situation: MapSituation | null): StillCamera =>
  openingCamera(
    situation === plain ? frames([plain]) : FRAMES,
    situation?.key ?? ALL,
    situation ? boundsOf(situation) : WORLD,
    situation?.map.column ?? null,
  );

const countriesOf = (situation: MapSituation) =>
  (situation.map.places ?? [])
    .filter((place) => place.kind === "country")
    .map((place) => place.country ?? place.name);

const dotAt = (camera: StillCamera, point: Point) => {
  const [dot] = mapStill([], [[point[0], point[1], 1]], camera).dots;
  return dot;
};

const onScreen = (camera: StillCamera, point: Point, width: number) => {
  const dot = dotAt(camera, point);
  const wire = width > 800 ? WIRE_PX : 0;
  return dot.x - CAMERA_WIDTH / 2 + (width - wire) / 2;
};

describe("the frame the still is drawn on", () => {
  it("is the frame the client opens every situation on", () => {
    const camera = cameraFor(null);
    expect(camera).toEqual(frameFor(FRAMES, ALL, WORLD, {}));
    expect(camera).toEqual({ center: FRAMES[0].center, zoom: ALL_ZOOM });
  });

  it("is the column camera the client opens a situation with one on", () => {
    const camera = cameraFor(hormuz);
    expect(camera).toEqual(
      frameFor(FRAMES, hormuz.key, boundsOf(hormuz), hormuz.map.column),
    );
    expect(camera).toEqual(hormuz.map.column);
  });

  it("is the bounds the client fits a situation with no column to", () => {
    expect(cameraFor(plain)).toEqual({ bounds: boundsOf(plain) });
  });

  it("puts the camera's centre in the middle of the sheet, at the camera's zoom", () => {
    const camera = cameraFor(null);
    if (!("center" in camera)) throw new Error("ALL opens on a centre");
    const [lng, lat] = camera.center;
    const middle = dotAt(camera, [lng, lat]);
    expect(middle.x).toBeCloseTo(CAMERA_WIDTH / 2, 0);
    expect(middle.y).toBeCloseTo(CAMERA_HEIGHT / 2, 0);
    const east = dotAt(camera, [lng + 1, lat]);
    expect(east.x - middle.x).toBeCloseTo((TILE_PX * 2 ** ALL_ZOOM) / 360, 0);
  });

  it("shows the Tehran and Hormuz hits left of the wire on every situation at 1440", () => {
    const camera = cameraFor(null);
    for (const point of [TEHRAN, HORMUZ]) {
      const x = onScreen(camera, point, 1440);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(1440 - WIRE_PX);
    }
  });

  it("shows the Hormuz hit on the phone's width", () => {
    const x = onScreen(cameraFor(hormuz), HORMUZ, 425);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(425);
  });

  it("fits a bounds frame corner to corner, as fitBounds does", () => {
    const camera = cameraFor(plain);
    const [[west, south], [east, north]] = boundsOf(plain);
    const still = mapStill([plain], [], camera);
    expect(still.fit).toBe(true);
    expect(still.width).toBe(FIT_WIDTH);
    expect(dotAt(camera, [west, north])).toMatchObject({ x: 0, y: 0 });
    const far = dotAt(camera, [east, south]);
    expect(Math.abs(far.x - still.width)).toBeLessThan(1);
    expect(Math.abs(far.y - still.height)).toBeLessThan(1);
  });
});

describe("the still of the map", () => {
  it("outlines every country the map names, so the area is a place and not a grid", () => {
    const still = mapStill([hormuz], [], cameraFor(hormuz));
    expect(countriesOf(hormuz).length).toBeGreaterThan(10);
    expect(still.land.length).toBeGreaterThan(10);
    expect(still.land.every((path) => path.startsWith("M"))).toBe(true);
  });

  it("draws one closed shape per ring of a country, the coast and its islands", () => {
    const still = mapStill([hormuz], [], cameraFor(hormuz));
    for (const path of still.land) {
      expect(path.endsWith("Z")).toBe(true);
      expect(path.match(/M/g)).toHaveLength(1);
    }
  });

  it("draws a country two situations name only once", () => {
    const still = mapStill(MAPS, [], cameraFor(null));
    const named = MAPS.flatMap(countriesOf);
    expect(new Set(named).size).toBeLessThan(named.length);
    expect(new Set(still.land).size).toBe(still.land.length);
  });

  it("takes the outline of every map's countries in view, for the page that shows every one", () => {
    const still = mapStill(MAPS, [], cameraFor(null));
    const iran = mapStill(
      MAPS.filter((situation) => countriesOf(situation).includes("Iran")),
      [],
      cameraFor(null),
    );
    expect(countryOutline("Iran")).not.toBeNull();
    expect(still.land.length).toBeGreaterThanOrEqual(iran.land.length);
    expect(still.land.length).toBeGreaterThan(10);
  });

  it("leaves out a hit the opening view cannot show", () => {
    const still = mapStill([hormuz], [[-120, 40, 1]], cameraFor(hormuz));
    expect(still.dots).toHaveLength(0);
  });

  it("draws a heavier hit as a bigger dot", () => {
    expect(stillRadius({ x: 0, y: 0, weight: 1 })).toBeGreaterThan(
      stillRadius({ x: 0, y: 0, weight: 0.4 }),
    );
  });
});

describe("the shapes a slow connection has to download", () => {
  it("drops points that lie on a straight line, so a coast is a few dozen points and not thousands", () => {
    const straight = Array.from(
      { length: 200 },
      (_, i): Point => [i * 0.01, 10],
    );
    const simplified = decimate(straight, 1);
    expect(simplified.length).toBeLessThan(6);
    expect(simplified[0]).toEqual([0, 10]);
    expect(simplified.at(-1)?.[0]).toBeCloseTo(1.99, 6);
    expect(simplified.at(-1)?.[1]).toBe(10);
  });

  it("keeps a point that leaves the line", () => {
    expect(
      decimate(
        [
          [0, 0],
          [1, 0],
          [2, 5],
          [3, 0],
        ],
        1.5,
      ),
    ).toEqual([
      [0, 0],
      [2, 5],
      [3, 0],
    ]);
  });

  it("pins a coast far off the sheet to its edge, so a country the size of Russia is not sent whole", () => {
    const still = mapStill(MAPS, [], cameraFor(null));
    const points = still.land.flatMap((path) =>
      path
        .slice(1, -1)
        .split("L")
        .map((pair) => pair.split(",").map(Number)),
    );
    expect(points.length).toBeGreaterThan(100);
    for (const [x, y] of points) {
      expect(x).toBeGreaterThanOrEqual(-50);
      expect(x).toBeLessThanOrEqual(CAMERA_WIDTH + 50);
      expect(y).toBeGreaterThanOrEqual(-50);
      expect(y).toBeLessThanOrEqual(CAMERA_HEIGHT + 50);
    }
  });

  it("keeps only the ends of a run along one edge", () => {
    expect(
      dropBorderRuns([
        [0, 5],
        [-50, 5],
        [-50, 9],
        [-50, 20],
        [-50, 30],
        [0, 30],
      ]),
    ).toEqual([
      [0, 5],
      [-50, 5],
      [-50, 30],
      [0, 30],
    ]);
  });
});
