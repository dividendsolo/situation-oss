import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { parse } from "yaml";
import { situationsConfigPath } from "@/config/situations";
import { mapsDir } from "./countries";

type FlagFeature = {
  properties: { name: string; color?: string; colors?: string[] };
  geometry: { type: "MultiPolygon"; coordinates: [number, number][][][] };
};

type FlaggedMap = {
  flags?: { name: string; colors: string[] }[];
  places?: {
    name: string;
    kind?: string;
    lat: number;
    lng: number;
    aliases?: string[];
  }[];
};

const flagsPath = join(mapsDir, "flags.geojson");
const SIZE_LIMIT_BYTES = 700_000;
const HEX = /^#[0-9a-f]{6}$/;

const collection = JSON.parse(readFileSync(flagsPath, "utf8")) as {
  attribution: string;
  features: FlagFeature[];
};

const colorsByName = new Map<string, string[]>();
for (const feature of collection.features) {
  const colors = colorsByName.get(feature.properties.name) ?? [];
  colors.push(feature.properties.color as string);
  colorsByName.set(feature.properties.name, colors);
}

const situations =
  (
    parse(readFileSync(situationsConfigPath, "utf8")) as {
      situations: { map?: FlaggedMap }[];
    }
  ).situations ?? [];

const overrides = new Map<string, string[]>();
for (const situation of situations)
  for (const flag of situation.map?.flags ?? [])
    overrides.set(flag.name, flag.colors);

const rosterPlaces = situations.flatMap((situation) =>
  (situation.map?.places ?? []).filter(
    (place) => place.kind === "country" && overrides.has(place.name),
  ),
);

const insideRing = ([lng, lat]: [number, number], ring: [number, number][]) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    )
      inside = !inside;
  }
  return inside;
};

const covers = (feature: FlagFeature, point: [number, number]) =>
  feature.geometry.coordinates.some(
    ([outer, ...holes]) =>
      insideRing(point, outer) &&
      !holes.some((hole) => insideRing(point, hole)),
  );

const bandOf = (feature: FlagFeature) => {
  const lats = feature.geometry.coordinates.flat(2).map((point) => point[1]);
  return { north: Math.max(...lats), south: Math.min(...lats) };
};

it("carries a flag color for every country on the map", () => {
  expect(collection.features.length).toBeGreaterThan(240);
  for (const feature of collection.features) {
    const { name, color, colors } = feature.properties;
    expect(name.length).toBeGreaterThan(0);
    expect(
      color === undefined || colors === undefined,
      `${name} is a band or a country, never both`,
    ).toBe(true);
    expect(color ?? colors?.[0]).toMatch(HEX);
    expect(feature.geometry.coordinates.length).toBeGreaterThan(0);
    if (colors !== undefined)
      expect(colors.length, `${name} carries its colors`).toBeGreaterThan(1);
  }
  for (const name of [
    "Iran",
    "Saudi Arabia",
    "Ukraine",
    "Russia",
    "Brazil",
    "Japan",
    "Nigeria",
    "Canada",
    "France",
    "Germany",
    "India",
    "China",
    "United States of America",
    "Antarctica",
  ])
    expect(colorsByName.has(name), name).toBe(true);
});

it("draws the countries the config names as that flag's bands, north to south", () => {
  expect(overrides.size).toBe(17);
  for (const [name, colors] of overrides) {
    const features = collection.features.filter(
      (feature) => feature.properties.name === name,
    );
    expect(
      features.map((feature) => feature.properties.color),
      name,
    ).toEqual(colors);
    const bands = features.map(bandOf);
    for (let i = 0; i < bands.length - 1; i += 1)
      expect(bands[i].south, `${name} band ${i}`).toBeGreaterThanOrEqual(
        bands[i + 1].north,
      );
  }
});

it("names every country once, but the config's flags in one band each", () => {
  for (const [name, colors] of colorsByName)
    if (colors.length > 1) expect(overrides.get(name), name).toBeDefined();
});

it("draws no second shape under a config country's other name, and keeps its own bands on top", () => {
  const drawnUnder = new Set<string>();
  for (const place of rosterPlaces) {
    for (const alias of place.aliases ?? [])
      expect(colorsByName.has(alias), `${place.name} as ${alias}`).toBe(false);
    const under = collection.features.filter((feature) =>
      covers(feature, [place.lng, place.lat]),
    );
    if (!under.some((feature) => feature.properties.name === place.name))
      continue;
    drawnUnder.add(place.name);
    expect(under.at(-1)?.properties.name, place.name).toBe(place.name);
  }
  expect(drawnUnder).toContain("UAE");
  expect(drawnUnder.size).toBeGreaterThanOrEqual(15);
});

it("names the shapes' source and its license, and stays small enough to load", () => {
  expect(collection.attribution).toContain("Natural Earth");
  expect(collection.attribution).toContain("public domain");
  expect(collection.attribution).toContain("flag-icons");
  expect(collection.attribution).toContain("MIT");
  expect(statSync(flagsPath).size).toBeLessThanOrEqual(SIZE_LIMIT_BYTES);
});
