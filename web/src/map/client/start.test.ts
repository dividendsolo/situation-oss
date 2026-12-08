import { getWorkerUrl } from "maplibre-gl";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@hotwired/stimulus", () => ({
  Controller: class {},
  Application: { start: () => ({ register() {}, stop() {} }) },
}));

import { startMap } from "./start";

const published = () =>
  (globalThis as Record<string, unknown>).maplibregl as
    | Record<string, unknown>
    | undefined;

describe("the map client", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).maplibregl;
  });

  it("publishes the maplibre constructors the controllers call", () => {
    const stop = startMap({} as HTMLElement);
    const maplibregl = published();
    for (const name of ["Map", "Marker", "Popup"]) {
      expect(typeof maplibregl?.[name], name).toBe("function");
    }
    stop();
  });

  it("points maplibre at the worker bundle", () => {
    const stop = startMap({} as HTMLElement);
    expect(getWorkerUrl()).toMatch(/maplibre-gl-worker\.mjs$/);
    stop();
  });
});
