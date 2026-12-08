import { describe, expect, it } from "vitest";
import type { LandFeature, LatLng } from "./grid";
import { globeLayers } from "./layers";
import type { GlobePalette } from "./palette";

const palette: GlobePalette = {
  "--color-raised": "#121417",
  "--color-muted": "#8b919a",
  "--color-amber": "#f5b842",
  "--color-ring": "#5b616a",
};

const dots: LatLng[] = [
  { lat: 50.45, lng: 30.52 },
  { lat: 26.57, lng: 56.45 },
];

const land: LandFeature[] = [
  { geometry: { type: "Polygon", coordinates: [[[0, 0]]] } },
];

const NO_FILL = "rgba(0,0,0,0)";

describe("what the globe is told to draw", () => {
  it("gives three-globe an accessor for every color, never a bare string", () => {
    for (const id of ["dotted", "outlined", "solid"] as const) {
      const layers = globeLayers(id, palette, dots, land);
      for (const paint of [
        layers.pointColor,
        layers.capColor,
        layers.sideColor,
        layers.strokeColor,
      ]) {
        expect(typeof paint).toBe("function");
      }
    }
  });

  it("draws Dotted as the land's dots and no shapes at all", () => {
    const layers = globeLayers("dotted", palette, dots, land);
    expect(layers.points).toBe(dots);
    expect(layers.polygons).toEqual([]);
    expect(layers.pointColor()).toBe(palette["--color-muted"]);
    expect(layers.strokeColor()).toBeNull();
  });

  it("outlines the land with shapes and the amber stroke, unfilled", () => {
    const layers = globeLayers("outlined", palette, dots, land);
    expect(layers.points).toEqual([]);
    expect(layers.polygons).toBe(land);
    expect(layers.capColor()).toBe(NO_FILL);
    expect(layers.sideColor()).toBe(NO_FILL);
    expect(layers.strokeColor()).toBe(palette["--color-amber"]);
  });

  it("fills the land solid with the ring color and no stroke", () => {
    const layers = globeLayers("solid", palette, dots, land);
    expect(layers.points).toEqual([]);
    expect(layers.polygons).toBe(land);
    expect(layers.capColor()).toBe(palette["--color-ring"]);
    expect(layers.sideColor()).toBe(palette["--color-ring"]);
    expect(layers.strokeColor()).toBeNull();
  });

  it("draws no shape when the land did not arrive, and the dots still stand", () => {
    expect(globeLayers("solid", palette, dots, []).polygons).toEqual([]);
    expect(globeLayers("outlined", palette, dots, []).polygons).toEqual([]);
    expect(globeLayers("dotted", palette, dots, []).points).toBe(dots);
  });
});
