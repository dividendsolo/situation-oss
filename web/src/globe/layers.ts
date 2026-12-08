import type { LandFeature, LatLng } from "@/globe/grid";
import type { GlobePalette } from "@/globe/palette";
import { type GlobeStyleId, globeStyle } from "@/globe/styles";

export const NO_FILL = "rgba(0,0,0,0)";

export type GlobeLayers = {
  points: LatLng[];
  polygons: LandFeature[];
  pointColor: () => string;
  capColor: () => string;
  sideColor: () => string;
  strokeColor: () => string | null;
};

const sameColor = (color: string) => () => color;

const sameStroke = (color: string | null) => () => color;

export function globeLayers(
  id: GlobeStyleId,
  palette: GlobePalette,
  dots: LatLng[],
  land: LandFeature[],
): GlobeLayers {
  const { land: kind } = globeStyle(id);
  const dotted = kind === "dots";
  const fill = kind === "solid" ? palette["--color-ring"] : NO_FILL;
  return {
    points: dotted ? dots : [],
    polygons: dotted || !land.length ? [] : land,
    pointColor: sameColor(palette["--color-muted"]),
    capColor: sameColor(fill),
    sideColor: sameColor(fill),
    strokeColor: sameStroke(
      kind === "coastline" ? palette["--color-amber"] : null,
    ),
  };
}
