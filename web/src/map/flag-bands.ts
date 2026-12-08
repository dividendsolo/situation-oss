import polygonClipping from "polygon-clipping";
import type { Point } from "./board";

export type Ring = Point[];

export type Geometry =
  | { type: "Polygon"; coordinates: Ring[] }
  | { type: "MultiPolygon"; coordinates: Ring[][] };

export type FlagFeature = {
  properties: {
    name: string;
    color?: string;
    colors?: string[];
    label?: string;
    code?: string;
  };
  geometry: Geometry;
};

const SLIVER = 1e-9;

const enclosedArea = (ring: Ring) => {
  let total = 0;
  for (let i = 0; i < ring.length - 1; i += 1)
    total += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return Math.abs(total) / 2;
};

const polygonsOf = (geometry: Geometry) =>
  geometry.type === "MultiPolygon"
    ? geometry.coordinates
    : [geometry.coordinates];

export const bandLatitudes = (band: Ring[]) => {
  const flat = band.flat();
  return {
    north: Math.max(...flat.map((point) => point[1])),
    south: Math.min(...flat.map((point) => point[1])),
  };
};

const bandBox = (polygons: Ring[][], north: number, south: number) => {
  const longitudes = polygons.flat(2).map((point) => point[0]);
  const west = Math.min(...longitudes) - 1;
  const east = Math.max(...longitudes) + 1;
  return [
    [
      [west, north],
      [east, north],
      [east, south],
      [west, south],
      [west, north],
    ],
  ] as Ring[];
};

const spansOf = (polygons: Ring[][]) =>
  polygons
    .map((polygon) => {
      const lats = polygon.flatMap((ring) => ring.map((point) => point[1]));
      return { north: Math.max(...lats), south: Math.min(...lats), polygon };
    })
    .toSorted((a, b) => b.north - a.north);

const clustersOf = (polygons: Ring[][]) => {
  const clusters: { north: number; south: number; polygons: Ring[][] }[] = [];
  for (const span of spansOf(polygons)) {
    const cluster = clusters.at(-1);
    if (cluster && span.north >= cluster.south) {
      cluster.south = Math.min(cluster.south, span.south);
      cluster.polygons.push(span.polygon);
      continue;
    }
    clusters.push({
      north: span.north,
      south: span.south,
      polygons: [span.polygon],
    });
  }
  return clusters;
};

export function countryBands(feature: FlagFeature): FlagFeature[] {
  const colors = feature.properties.colors ?? [];
  if (colors.length === 0) return [];
  return clustersOf(polygonsOf(feature.geometry)).flatMap((cluster) => {
    const step = (cluster.north - cluster.south) / colors.length;
    return colors.flatMap((color, index) => {
      const top = cluster.north - index * step;
      const bottom = cluster.north - (index + 1) * step;
      const coordinates = polygonClipping
        .intersection(cluster.polygons, bandBox(cluster.polygons, top, bottom))
        .filter(
          (polygon) => polygon.length > 0 && enclosedArea(polygon[0]) > SLIVER,
        );
      if (coordinates.length === 0) return [];
      return [
        {
          properties: {
            name: feature.properties.name,
            color,
            label: feature.properties.label,
            code: feature.properties.code,
          },
          geometry: { type: "MultiPolygon" as const, coordinates },
        },
      ];
    });
  });
}

export function countryOutlines(features: FlagFeature[]): FlagFeature[] {
  return features.filter((feature) => feature.properties.colors !== undefined);
}

export function flagShapes(features: FlagFeature[]): FlagFeature[] {
  return features.flatMap((feature) =>
    feature.properties.colors === undefined ? [feature] : countryBands(feature),
  );
}
