import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import sharp from "sharp";
import { parse } from "yaml";

const webDir = join(import.meta.dirname, "..");
const flagsPath = join(webDir, "public/maps/flags.geojson");
const configPath = join(webDir, "../config/situations.yml");

const TIMEOUT_MS = 30_000;

const shapesUrl =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson";
const flagUrl = (code) =>
  `https://raw.githubusercontent.com/lipis/flag-icons/v7.6.0/flags/4x3/${code}.svg`;
const get = (url) => fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
const attribution =
  "country outlines Natural Earth 1:50m admin-0 (public domain); flag colors read from lipis/flag-icons v7.6.0 (MIT)";

const FLAG_DECIMALS = 3;
const FLAG_DECIMALS_SMALL = 4;
const SMALL_DEGREES = 0.02;
const TOLERANCE_SHARE = 25;
const TOLERANCE_MAX = 0.15;
const TOLERANCE_MIN = 0.0005;
const RING_FLOOR_DEGREES = 0.005;
const PIXEL_SIZE = 1000;
const COLOR_BITS = 5;
const PALETTE_SHARE = 0.02;
const PALETTE_MAX = 6;
const EDGE_DRIFT = 2;
const SIZE_LIMIT_BYTES = 700_000;

const fail = (line) => {
  console.error(`build-map-flags: FAIL ${line}`);
  process.exit(1);
};

const codesByName = {
  Taiwan: "tw",
  Norway: "no",
  France: "fr",
  Kosovo: "xk",
  "N. Cyprus": "cy",
  Somaliland: "so",
  "Indian Ocean Ter.": "io",
  "Ashmore and Cartier Is.": "au",
};
const flagless = new Set(["Siachen Glacier"]);

const round = (value, decimals) => Number(value.toFixed(decimals));

const boundingDiagonal = (ring) => {
  const xs = ring.map((point) => point[0]);
  const ys = ring.map((point) => point[1]);
  return Math.hypot(
    Math.max(...xs) - Math.min(...xs),
    Math.max(...ys) - Math.min(...ys),
  );
};

const ringArea = (ring) => {
  let total = 0;
  for (let i = 0; i < ring.length - 1; i += 1)
    total += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return Math.abs(total) / 2;
};

const segmentDistance = (point, from, to) => {
  const [px, py] = point;
  const [ax, ay] = from;
  const [bx, by] = to;
  const dx = bx - ax;
  const dy = by - ay;
  const length = Math.hypot(dx, dy);
  if (length === 0) return Math.hypot(px - ax, py - ay);
  return Math.abs(dy * px - dx * py + bx * ay - by * ax) / length;
};

const douglasPeucker = (points, tolerance) => {
  const keep = new Array(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [from, to] = stack.pop();
    let worst = -1;
    let at = -1;
    for (let i = from + 1; i < to; i += 1) {
      const distance = segmentDistance(points[i], points[from], points[to]);
      if (distance > worst) {
        worst = distance;
        at = i;
      }
    }
    if (worst > tolerance) {
      keep[at] = true;
      stack.push([from, at], [at, to]);
    }
  }
  return points.filter((_, index) => keep[index]);
};

const withoutRepeats = (ring) => {
  const out = [];
  for (const point of ring) {
    const last = out[out.length - 1];
    if (last && last[0] === point[0] && last[1] === point[1]) continue;
    out.push(point);
  }
  return out;
};

const closed = (ring) => {
  const [first] = ring;
  const [last] = ring.slice(-1);
  if (first[0] === last[0] && first[1] === last[1]) return ring;
  return [...ring, [first[0], first[1]]];
};

const roundedRing = (ring, decimals) =>
  closed(
    withoutRepeats(
      ring.map(([lng, lat]) => [round(lng, decimals), round(lat, decimals)]),
    ),
  );

const simplifiedRing = (ring) => {
  const diagonal = boundingDiagonal(ring);
  const decimals =
    diagonal < SMALL_DEGREES ? FLAG_DECIMALS_SMALL : FLAG_DECIMALS;
  const tolerance = Math.min(
    TOLERANCE_MAX,
    Math.max(TOLERANCE_MIN, diagonal / TOLERANCE_SHARE),
  );
  return roundedRing(douglasPeucker(ring, tolerance), decimals);
};

const polygonRings = (polygon) =>
  polygon
    .map(simplifiedRing)
    .filter((ring) => ring.length >= 4 && ringArea(ring) >= RING_FLOOR_DEGREES);

const worldPolygons = (geometry) => {
  const polygons =
    geometry.type === "MultiPolygon"
      ? geometry.coordinates
      : [geometry.coordinates];
  const rings = polygons.map(polygonRings).filter((kept) => kept.length > 0);
  if (rings.length > 0) return rings;
  const [largest] = polygons
    .flat()
    .toSorted((a, b) => ringArea(b) - ringArea(a));
  return [[roundedRing(largest, FLAG_DECIMALS_SMALL)]];
};

const snap = (value) =>
  value <= EDGE_DRIFT ? 0 : value >= 255 - EDGE_DRIFT ? 255 : value;

const hexOf = ([r, g, b]) =>
  `#${[snap(r), snap(g), snap(b)].map((value) => value.toString(16).padStart(2, "0")).join("")}`;

const flagColors = async (code) => {
  const response = await get(flagUrl(code));
  if (!response.ok) fail(`${code}.svg answered ${response.status}`);
  const { data, info } = await sharp(Buffer.from(await response.arrayBuffer()))
    .resize(PIXEL_SIZE, (PIXEL_SIZE / 4) * 3, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const shift = 8 - COLOR_BITS;
  const buckets = new Map();
  let opaque = 0;
  let at = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    const index = at;
    at += 1;
    if (data[i + 3] < 128) continue;
    opaque += 1;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const key = `${r >> shift}-${g >> shift}-${b >> shift}`;
    const hex = hexOf([r, g, b]);
    const bucket = buckets.get(key) ?? { count: 0, index, hexes: new Map() };
    bucket.count += 1;
    bucket.hexes.set(hex, (bucket.hexes.get(hex) ?? 0) + 1);
    buckets.set(key, bucket);
  }
  if (opaque === 0) fail(`${code}.svg drew no pixels`);
  const ranked = [...buckets.values()]
    .map((bucket) => ({
      hex: [...bucket.hexes.entries()].sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
      )[0][0],
      count: bucket.count,
      index: bucket.index,
    }))
    .sort((a, b) => b.count - a.count || a.index - b.index);
  const banded = ranked.filter(
    (color) => color.count / opaque >= PALETTE_SHARE,
  );
  return (banded.length >= 2 ? banded : ranked.slice(0, 2))
    .slice(0, PALETTE_MAX)
    .sort((a, b) => a.index - b.index)
    .map((color) => color.hex);
};

const situations = parse(readFileSync(configPath, "utf8")).situations ?? [];
const overrides = new Map();
for (const situation of situations)
  for (const flag of situation.map?.flags ?? []) {
    const seen = overrides.get(flag.name);
    if (seen && seen.join() !== flag.colors.join())
      fail(`${flag.name} carries two color lists in config/situations.yml`);
    overrides.set(flag.name, flag.colors);
  }
if (overrides.size === 0) fail("config/situations.yml names no flag country");

const rosterNameOf = new Map([...overrides.keys()].map((name) => [name, name]));
for (const situation of situations)
  for (const place of situation.map?.places ?? []) {
    if (place.kind !== "country" || !overrides.has(place.name)) continue;
    for (const alias of place.aliases ?? [])
      rosterNameOf.set(alias, place.name);
  }

const written = JSON.parse(readFileSync(flagsPath, "utf8")).features;
const roster = new Map();
for (const feature of written) {
  if (!overrides.has(feature.properties.name)) continue;
  const list = roster.get(feature.properties.name) ?? [];
  list.push(feature);
  roster.set(feature.properties.name, list);
}

for (const [name, colors] of overrides) {
  const features = roster.get(name);
  if (!features)
    fail(`${name} is named in config/situations.yml and not in flags.geojson`);
  const drawn = features.map((feature) => feature.properties.color);
  if (drawn.join().toLowerCase() !== colors.join().toLowerCase())
    fail(
      `${name} draws ${drawn.join(", ")} in flags.geojson and ${colors.join(", ")} in config/situations.yml`,
    );
}

const shapes = await get(shapesUrl);
if (!shapes.ok) fail(`the Natural Earth shapes answered ${shapes.status}`);
const countries = (await shapes.json()).features;
const palettes = new Map();
const world = [];
let points = 0;
const matched = new Set();
for (const country of countries.toSorted((a, b) =>
  a.properties.NAME < b.properties.NAME ? -1 : 1,
)) {
  const name = country.properties.NAME;
  if (rosterNameOf.has(name)) {
    matched.add(rosterNameOf.get(name));
    continue;
  }
  if (flagless.has(name)) continue;
  const code =
    codesByName[name] ?? String(country.properties.ISO_A2).toLowerCase();
  if (!/^[a-z]{2}$/.test(code)) fail(`${name} has no flag code`);
  palettes.set(code, palettes.get(code) ?? (await flagColors(code)));
  const palette = palettes.get(code);
  if (palette.length === 0)
    fail(`${code}.svg has no color over ${PALETTE_SHARE * 100}%`);
  const geometry = worldPolygons(country.geometry);
  if (geometry.length === 0) fail(`${name} simplified to nothing`);
  for (const polygon of geometry)
    for (const ring of polygon) points += ring.length;
  world.push({
    type: "Feature",
    properties: {
      name,
      colors: palette,
      label: String(country.properties.NAME_EN ?? name),
      code: code.toUpperCase(),
    },
    geometry: { type: "MultiPolygon", coordinates: geometry },
  });
}

for (const name of overrides.keys())
  if (!matched.has(name))
    fail(
      `${name} matches no Natural Earth country by name or by its aliases in config/situations.yml`,
    );

const rosterShapes = [...overrides.keys()].flatMap((name) =>
  roster.get(name).map((feature) => ({
    type: "Feature",
    properties: {
      name: feature.properties.name,
      color: feature.properties.color,
    },
    geometry: feature.geometry,
  })),
);
for (const feature of rosterShapes)
  for (const polygon of feature.geometry.coordinates)
    for (const ring of polygon) points += ring.length;

const collection = {
  type: "FeatureCollection",
  attribution,
  features: [...world, ...rosterShapes],
};

const body = JSON.stringify(collection);
if (body.length > SIZE_LIMIT_BYTES)
  fail(`${body.length} bytes is over ${SIZE_LIMIT_BYTES}`);
writeFileSync(flagsPath, body);

const named = new Set(
  collection.features.map((feature) => feature.properties.name),
);
console.log(
  `flags: ${named.size} countries, ${collection.features.length} shapes, ${rosterShapes.length} from the roster, ${world.length} from Natural Earth`,
);
console.log(
  `flags: ${body.length} bytes, ${gzipSync(body).length} gzipped, ${points} points`,
);
