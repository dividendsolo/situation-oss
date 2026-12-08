import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { accessFor } from "@/access/access";
import {
  loadMapSituations,
  loadOneMapCenter,
  loadOneMapSituations,
  loadSituations,
} from "@/config/situations";
import type { Visitor } from "@/desk/visitor";
import { ALL, frames as framesOf } from "@/map/merge";
import { IRAN_WAR_MAP, UKRAINE_WAR_MAP } from "@/search-pages/pages";
import { testDatabase } from "@/test/database";
import MapEmbed from "./[key]/embed/page";
import OneMap, { metadata } from "./page";

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "localhost:3472" }),
  cookies: async () => ({ has: () => false }),
}));

vi.mock("@/db/server", () => ({ getDb: () => db }));

vi.mock("@/desk/visitor", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desk/visitor")>()),
  readVisitor: async () => ({ visitor, renewed: [] }),
}));

let db: Awaited<ReturnType<typeof testDatabase>>;
let visitor: Visitor;

beforeAll(async () => {
  db = await testDatabase();
  const at = new Date("2026-10-28T09:00:00Z");
  visitor = {
    person: null,
    access: accessFor(null, at),
    tester: false,
    viewAs: null,
  };
});

const oneMap = async () =>
  renderToStaticMarkup(await OneMap({ searchParams: Promise.resolve({}) }));

const embed = async (key: string) =>
  renderToStaticMarkup(
    await MapEmbed({
      params: Promise.resolve({ key }),
      searchParams: Promise.resolve({}),
    }),
  );

describe("/map", () => {
  it("opens on the map, with no line above it saying what the map draws", async () => {
    const html = await oneMap();
    expect(html).not.toContain('class="map-shows"');
    expect(html).not.toContain("plague in Siberia");
    expect(html).not.toContain("read from live flight data.");
  });

  it("measures each situation's sun where its own desk clock sits", async () => {
    const html = await oneMap();
    const raw = /data-map-sun-value="([^"]*)"/.exec(html)?.[1] ?? "";
    const sun = JSON.parse(raw.replace(/&quot;/g, '"')) as Record<
      string,
      [number, number]
    >;
    for (const situation of loadSituations()) {
      const clock = situation.clocks[0];
      if (!clock || clock.lat === undefined || clock.lng === undefined)
        continue;
      expect(sun[situation.key]).toEqual([clock.lat, clock.lng]);
    }
    const all = framesOf(loadOneMapSituations(), loadOneMapCenter()).find(
      (frame) => frame.key === ALL,
    )?.center;
    expect(all).toBeTruthy();
    expect(sun[ALL]).toEqual([all?.[1], all?.[0]]);
  });

  it("answers the map's questions in a title a search result can show, naming no situation", () => {
    const title = String(metadata.title);
    expect(title.length).toBeLessThanOrEqual(60);
    expect(title.toLowerCase().indexOf("live")).toBeLessThan(40);
    expect(title.toLowerCase().indexOf("map")).toBeLessThan(40);
    const named = loadMapSituations().flatMap((situation) => [
      situation.name,
      situation.short,
    ]);
    expect(named.length).toBeGreaterThan(0);
    for (const name of named) {
      expect(title.toLowerCase(), name).not.toContain(name.toLowerCase());
    }
    expect(metadata.description).toContain("Strait of Hormuz");
    expect(metadata.description).toContain("war in Ukraine");
    expect(metadata.description).toContain("missile and drone attacks");
    expect(metadata.description).toContain("free to look");
    expect(String(metadata.description).length).toBeLessThanOrEqual(160);
  });

  it("links the war search pages from its own HTML, so the crawler that lands here reaches them", async () => {
    const html = await oneMap();
    for (const page of [UKRAINE_WAR_MAP, IRAN_WAR_MAP]) {
      expect(html).toContain(`href="${page.path}"`);
    }
    expect(await embed("hormuz")).not.toContain('href="/ukraine-war-map"');
  });

  it("keeps the desk's map player free of the page's line", async () => {
    expect(await embed("hormuz")).not.toContain('class="map-shows"');
  });

  it("leaves the AIRLINERS ALOFT chip in the document on ALL, hidden, for a situation to fill", async () => {
    const chip = /<span[^>]*data-map-target="trafficChip"[^>]*>/.exec(
      await oneMap(),
    )?.[0];
    expect(chip).toContain('class="map-chip civ-traffic"');
    expect(chip).toContain("hidden");
    expect(await embed("hormuz")).not.toContain(
      'data-map-target="trafficChip"',
    );
  });

  it("stamps the reader state the page was drawn for, so a poll can tell", async () => {
    expect(await oneMap()).toContain('data-reader-state="out:guest"');
    expect(await embed("hormuz")).toContain('data-reader-state="out:guest"');
  });

  it("says the guest bar is where a Get it live click came from", async () => {
    expect(await oneMap()).toContain('data-get-it-live="map-bar"');
  });
});
