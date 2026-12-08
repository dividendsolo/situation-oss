import { readFileSync } from "node:fs";
import { join } from "node:path";

type Point = [number, number];
type Geometry =
  | { type: "Polygon"; coordinates: Point[][] }
  | { type: "MultiPolygon"; coordinates: Point[][][] };
type Feature = { properties: { name: string }; geometry: Geometry };

export const mapsDir = join(
  import.meta.dirname ?? join(process.cwd(), "src/map"),
  "../../public/maps",
);

let outlines: Map<
  string,
  [Point[][], [number, number, number, number]]
> | null = null;

function load() {
  const geo = JSON.parse(
    readFileSync(join(mapsDir, "countries.geojson"), "utf8"),
  ) as { features: Feature[] };
  const out = new Map<string, [Point[][], [number, number, number, number]]>();
  for (const f of geo.features) {
    const g = f.geometry;
    const rings =
      g.type === "MultiPolygon" ? g.coordinates.flat() : g.coordinates;
    const points = rings.flat();
    const lngs = points.map((p) => p[0]);
    const lats = points.map((p) => p[1]);
    out.set(f.properties.name, [
      rings,
      [
        Math.min(...lngs),
        Math.min(...lats),
        Math.max(...lngs),
        Math.max(...lats),
      ],
    ]);
  }
  return out;
}

export function countryOutline(name: string) {
  outlines ??= load();
  return outlines.get(name) ?? null;
}
