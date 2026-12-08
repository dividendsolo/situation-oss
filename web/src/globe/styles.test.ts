import { describe, expect, it } from "vitest";
import {
  DEFAULT_GLOBE_STYLE,
  GLOBE_STYLES,
  type GlobeStyleId,
  globeStyle,
} from "./styles";

describe("the globe's three styles", () => {
  it("shows three, and Dotted is the one it opens on", () => {
    expect(GLOBE_STYLES).toHaveLength(3);
    expect(GLOBE_STYLES[0].id).toBe("dotted");
    expect(DEFAULT_GLOBE_STYLE).toBe("dotted");
    expect(GLOBE_STYLES.map((style) => style.label)).toEqual([
      "Dotted",
      "Outlined",
      "Solid",
    ]);
  });

  it("draws the same land three different ways", () => {
    expect(GLOBE_STYLES.map((style) => style.land)).toEqual([
      "dots",
      "coastline",
      "solid",
    ]);
    expect(new Set(GLOBE_STYLES.map((style) => style.land)).size).toBe(3);
    expect(new Set(GLOBE_STYLES.map((style) => style.id)).size).toBe(3);
  });

  it("refuses a style it does not have", () => {
    expect(() => globeStyle("shaded" as GlobeStyleId)).toThrow();
    expect(globeStyle("dotted").land).toBe("dots");
    expect(globeStyle("outlined").land).toBe("coastline");
  });
});
