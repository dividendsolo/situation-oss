import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadSituations, type Situation } from "@/config/situations";
import { deskHref, globePlaces } from "./places";

const deskPath = join(import.meta.dirname, "../app/desk/page.tsx");

const situations = loadSituations();

const withoutAnchor: Situation = {
  ...situations[0],
  key: "nowhere",
  globe: null,
};

describe("the globe's hotspots", () => {
  it("puts one on every situation the desk has", () => {
    const places = globePlaces(situations);
    expect(situations.length).toBeGreaterThan(1);
    expect(places.map((place) => place.key)).toEqual(
      situations.map((situation) => situation.key),
    );
    for (const place of places) {
      const situation = situations.find((one) => one.key === place.key);
      expect(place.name).toBe(situation?.name);
      expect(place.short).toBe(situation?.short);
      expect(place.lat).toBe(situation?.globe?.lat);
      expect(place.lng).toBe(situation?.globe?.lng);
    }
  });

  it("opens the desk panel that carries the situation's own key", () => {
    const places = globePlaces(situations);
    for (const place of places) {
      expect(place.href).toBe(`/desk#${place.key}`);
    }
    expect(deskHref("hormuz")).toBe("/desk#hormuz");
    expect(readFileSync(deskPath, "utf8")).toContain("id={situation.key}");
  });

  it("draws nothing for a situation with no place", () => {
    expect(globePlaces([withoutAnchor])).toEqual([]);
    expect(globePlaces([withoutAnchor, situations[0]])).toHaveLength(1);
  });
});
