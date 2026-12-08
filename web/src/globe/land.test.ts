import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LAND_DOTS_PATH, LAND_PATH, readLandDots } from "./land";

const dotsPath = join(import.meta.dirname, "../../public/maps/land-dots.json");

describe("the land the globe fetches", () => {
  it("reads the dots the app ships", () => {
    const payload = JSON.parse(readFileSync(dotsPath, "utf8"));
    const dots = readLandDots(payload);
    expect(dots.length).toBeGreaterThan(1000);
    for (const dot of dots.slice(0, 50)) {
      expect(Number.isFinite(dot.lat)).toBe(true);
      expect(Number.isFinite(dot.lng)).toBe(true);
    }
  });

  it("refuses a payload that is not a place", () => {
    expect(() => readLandDots({})).toThrow();
    expect(() => readLandDots({ points: [[95, 0]] })).toThrow();
    expect(() => readLandDots({ points: [["52", "104"]] })).toThrow();
    expect(() => readLandDots({ points: [[Number.NaN, 104]] })).toThrow();
  });

  it("fetches the land and the dots from this site", () => {
    expect(LAND_DOTS_PATH.startsWith("/")).toBe(true);
    expect(LAND_PATH.startsWith("/")).toBe(true);
    expect(LAND_DOTS_PATH).not.toBe(LAND_PATH);
  });
});
