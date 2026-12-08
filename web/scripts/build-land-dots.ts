import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  GRID_STEP_DEGREES,
  type LandFeature,
  landDots,
  landPolygons,
} from "../src/globe/grid";

const webDir = join(import.meta.dirname, "..");
const landPath = join(webDir, "public/maps/land.geojson");
const dotsPath = join(webDir, "public/maps/land-dots.json");
const TIMEOUT_MS = 30_000;
const sourceUrl =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_110m_land.geojson";
const attribution = "land Natural Earth 1:110m (public domain)";

const fail = (line: string) => {
  console.error(`build-land-dots: FAIL ${line}`);
  process.exit(1);
};

const response = await fetch(sourceUrl, {
  signal: AbortSignal.timeout(TIMEOUT_MS),
});
if (!response.ok) fail(`Natural Earth answered ${response.status}`);
const land = (await response.json()) as { features: LandFeature[] };
if (!land.features?.length) fail("Natural Earth sent no land features");

const polygons = landPolygons(land.features);
const dots = landDots(polygons, GRID_STEP_DEGREES);
if (dots.length < 500)
  fail(
    `the ${GRID_STEP_DEGREES} degree grid found ${dots.length} dots on land`,
  );

writeFileSync(
  landPath,
  JSON.stringify({ attribution, features: land.features }),
);
writeFileSync(
  dotsPath,
  JSON.stringify({
    attribution,
    step: GRID_STEP_DEGREES,
    points: dots.map((dot) => [dot.lat, dot.lng]),
  }),
);

console.log(
  `build-land-dots: ${land.features.length} features, ${polygons.length} polygons, ${dots.length} dots at ${GRID_STEP_DEGREES} degrees`,
);
