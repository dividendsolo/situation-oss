import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadMapSituation, loadMapSituations } from "@/config/situations";
import {
  addStoredPlaces,
  placesPath,
  type StoredPlace,
  storedPlaces,
} from "./store";

const temp = () => join(mkdtempSync(join(tmpdir(), "places-")), "places.json");

const place = (over: Partial<StoredPlace> = {}): StoredPlace => ({
  situation: "ukraine",
  name: "Tver",
  lat: 56.86,
  lng: 35.9,
  kind: "city",
  country: "Russia",
  source: "https://nominatim.openstreetmap.org/search",
  added: "2026-10-26T12:00:00.000Z",
  ...over,
});

describe("the places the weekly job writes", () => {
  it("adds one and reads it back", () => {
    const path = temp();
    expect(addStoredPlaces([place()], path)).toHaveLength(1);
    expect(storedPlaces(path)).toHaveLength(1);
    expect(storedPlaces(path)[0]?.name).toBe("Tver");
  });

  it("never adds the same name for one map twice", () => {
    const path = temp();
    addStoredPlaces([place()], path);
    expect(addStoredPlaces([place({ lat: 1 })], path)).toEqual([]);
    expect(storedPlaces(path)).toHaveLength(1);
    expect(storedPlaces(path)[0]?.lat).toBe(56.86);
    expect(
      addStoredPlaces([place({ situation: "hormuz", name: "Tver" })], path),
    ).toHaveLength(1);
  });

  it("reads an empty list from no file, garbage and a bad shape", () => {
    expect(storedPlaces(temp())).toEqual([]);
    expect(storedPlaces(null)).toEqual([]);
    const path = temp();
    writeFileSync(path, "{not json");
    expect(storedPlaces(path)).toEqual([]);
    writeFileSync(path, JSON.stringify([{ name: "Tver" }, place()]));
    expect(storedPlaces(path)).toHaveLength(1);
  });

  it("refuses to write with no path", () => {
    expect(() => addStoredPlaces([place()], null)).toThrow("PLACES_PATH");
  });

  it("takes the path from PLACES_PATH", () => {
    expect(placesPath({ PLACES_PATH: "/data/places.json" })).toBe(
      "/data/places.json",
    );
    expect(placesPath({})).toBeNull();
  });
});

describe("a map's place list", () => {
  it("reads the config alone with no PLACES_PATH", () => {
    const before = loadMapSituation("ukraine")?.map.places?.length ?? 0;
    expect(before).toBeGreaterThan(0);
  });

  it("reads the written places beside the config's", () => {
    const path = temp();
    addStoredPlaces(
      [
        place({ name: "Kotlas", lat: 61.26, lng: 46.65 }),
        place({ name: "Kyiv", lat: 1, lng: 2 }),
      ],
      path,
    );
    process.env.PLACES_PATH = path;
    try {
      const ukraine = loadMapSituation("ukraine");
      expect(ukraine?.map.places?.some((one) => one.name === "Kotlas")).toBe(
        true,
      );
      const hormuz = loadMapSituations().find((one) => one.key === "hormuz");
      expect(hormuz?.map.places?.some((one) => one.name === "Kotlas")).toBe(
        false,
      );
      expect(
        ukraine?.map.places?.filter((one) => one.name === "Kyiv"),
      ).toHaveLength(1);
    } finally {
      delete process.env.PLACES_PATH;
    }
  });
});
