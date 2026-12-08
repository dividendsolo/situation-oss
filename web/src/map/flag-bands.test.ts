import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { mapsDir } from "@/map/countries";
import {
  countryBands,
  countryOutlines,
  type FlagFeature,
  flagShapes,
  type Geometry,
} from "./flag-bands";

const read = (name: string) =>
  JSON.parse(readFileSync(join(mapsDir, `${name}.geojson`), "utf8")) as {
    features: FlagFeature[];
  };

const flags = read("flags");
const outlines = read("countries");

const FLAG_COLORS: Record<string, string[]> = {
  Brazil: ["#229e45", "#f8e509", "#2b49a3"],
  Japan: ["#ffffff", "#bc002d"],
  Nigeria: ["#008753", "#ffffff"],
  Canada: ["#d52b1e", "#ffffff"],
  Germany: ["#000000", "#ff0000", "#ffcc00"],
  France: ["#000091", "#ffffff", "#e1000f"],
  India: ["#ff9933", "#ffffff", "#128807"],
  China: ["#ee1c25", "#ffff00"],
  "United States of America": ["#192f5d", "#bd3d44", "#ffffff"],
  Mexico: ["#006847", "#ffffff", "#ce1126"],
  "South Africa": [
    "#007847",
    "#ffffff",
    "#e1392d",
    "#ffb915",
    "#000000",
    "#000c8a",
  ],
};

const countriesWithBands = flags.features.filter(
  (feature) => feature.properties.colors !== undefined,
);

const bandsOf = (name: string) =>
  flags.features.filter((feature) => feature.properties.name === name);

const rings = (geometry: Geometry) =>
  geometry.type === "MultiPolygon"
    ? geometry.coordinates.flat()
    : geometry.coordinates;

const latitudes = (feature: FlagFeature) =>
  rings(feature.geometry)
    .flat()
    .map((point) => point[1]);

const extentOf = (feature: FlagFeature) => {
  const lats = latitudes(feature);
  return { north: Math.max(...lats), south: Math.min(...lats) };
};

const areaOf = (feature: FlagFeature) =>
  rings(feature.geometry).reduce((total, ring) => {
    let sum = 0;
    for (let i = 0; i < ring.length - 1; i += 1)
      sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    return total + Math.abs(sum) / 2;
  }, 0);

it("carries every country's flag colors in the flag's own order", () => {
  for (const [name, colors] of Object.entries(FLAG_COLORS)) {
    const feature = countriesWithBands.find(
      (candidate) => candidate.properties.name === name,
    );
    expect(feature?.properties.colors, name).toEqual(colors);
  }
  for (const feature of countriesWithBands)
    expect(
      new Set(feature.properties.colors).size,
      feature.properties.name,
    ).toBe(feature.properties.colors?.length);
});

it("draws every flag color for every country, north to south", () => {
  expect(countriesWithBands.length).toBeGreaterThan(220);
  for (const feature of countriesWithBands) {
    const name = feature.properties.name;
    const colors = feature.properties.colors ?? [];
    const bands = countryBands(feature);
    const drawn = bands.map((band) => band.properties.color);
    expect(drawn.length, name).toBeGreaterThanOrEqual(colors.length);
    expect(drawn.length % colors.length, name).toBe(0);
    expect(drawn, name).toEqual(
      Array.from({ length: drawn.length / colors.length }, () => colors).flat(),
    );
    for (const band of bands)
      expect(bandsHaveGeometry(band), `${name} ${band.properties.color}`).toBe(
        true,
      );
    for (const [index, band] of bands.entries()) {
      expect(areaOf(band), `${name} band ${index}`).toBeGreaterThan(0);
      if (index % colors.length === 0) continue;
      expect(extentOf(band).north, `${name} band ${index}`).toBeCloseTo(
        extentOf(bands[index - 1]).south,
        6,
      );
    }
    const country = extentOf(feature);
    expect(
      Math.max(...bands.map((band) => extentOf(band).north)),
      name,
    ).toBeCloseTo(country.north, 6);
    expect(
      Math.min(...bands.map((band) => extentOf(band).south)),
      name,
    ).toBeCloseTo(country.south, 6);
  }
});

it("cuts a roster country into the bands the file already carries for it", () => {
  for (const name of ["Iran", "Ukraine", "Jordan", "Kuwait", "Egypt", "Iraq"]) {
    const outline = outlines.features.find(
      (feature) => feature.properties.name === name,
    );
    const written = bandsOf(name);
    const mine = countryBands({
      properties: {
        name,
        colors: written.map((band) => band.properties.color as string),
      },
      geometry: outline?.geometry as Geometry,
    });
    expect(mine.length, name).toBe(written.length);
    for (const [index, band] of written.entries()) {
      const reported = {
        north: Math.max(...latitudes(band)),
        south: Math.min(...latitudes(band)),
      };
      expect(extentOf(mine[index]).north, `${name} band ${index}`).toBeCloseTo(
        reported.north,
        4,
      );
      expect(extentOf(mine[index]).south, `${name} band ${index}`).toBeCloseTo(
        reported.south,
        4,
      );
      expect(areaOf(mine[index]), `${name} band ${index}`).toBeCloseTo(
        areaOf(band),
        3,
      );
    }
  }
});

it("draws a band for every flag color and leaves the roster's own bands alone", () => {
  const roster = flags.features.filter(
    (feature) => feature.properties.colors === undefined,
  );
  const bands = countriesWithBands.reduce(
    (total, feature) => total + countryBands(feature).length,
    0,
  );
  expect(flagShapes(flags.features).length).toBe(roster.length + bands);
  expect(flagShapes(roster)).toEqual(roster);
  for (const feature of countriesWithBands)
    expect(flagShapes([feature])).toEqual(countryBands(feature));
  expect(countryOutlines(flags.features)).toEqual(countriesWithBands);
  expect(countryOutlines(roster)).toEqual([]);
});

function bandsHaveGeometry(feature: FlagFeature) {
  const polygons =
    feature.geometry.type === "MultiPolygon"
      ? feature.geometry.coordinates
      : [feature.geometry.coordinates];
  return polygons.every(
    (polygon) =>
      polygon.length > 0 &&
      polygon[0].length >= 4 &&
      polygon[0][0][0] === polygon[0].at(-1)?.[0] &&
      polygon[0][0][1] === polygon[0].at(-1)?.[1],
  );
}

const dippingShape: FlagFeature = {
  properties: { name: "U", colors: ["#ff0000", "#0000ff"] },
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [7, 10],
        [7, 2],
        [3, 2],
        [3, 10],
        [0, 10],
        [0, 0],
      ],
    ],
  },
};

it("cuts a shape that dips below a band edge into separate pieces, with no seam along the edge (#784)", () => {
  const [top, bottom] = countryBands(dippingShape);
  const piecesOf = (band: FlagFeature) =>
    band.geometry.type === "MultiPolygon" ? band.geometry.coordinates : [];
  expect(piecesOf(bottom)).toHaveLength(1);
  const arms = piecesOf(top);
  expect(arms).toHaveLength(2);
  for (const arm of arms)
    for (const point of arm[0])
      expect(point[0] <= 3 || point[0] >= 7).toBe(true);
});
