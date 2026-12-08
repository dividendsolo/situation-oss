import { describe, expect, it } from "vitest";
import { loadSituations } from "@/config/situations";
import { SEARCH_PAGES } from "@/search-pages/pages";
import {
  DAILY_DESCRIPTION,
  DAILY_TITLE,
  dailyDayDescription,
  dailyDayLong,
  dailyDayTitle,
  dailyLinePath,
  dailyMapPath,
} from "./page-copy";
import { dayPlaces } from "./view";

const livePage = (situation: string) =>
  SEARCH_PAGES.find((page) => page.situation === situation)?.path;

const TITLE_LIMIT = 60;
const DESCRIPTION_LIMIT = 160;
const DAYS = ["2026-09-30", "2026-11-24", "2026-12-31"];
const EVENTS = [1, 2, 137];

const situations = loadSituations();

const placesFor = (mask: number) =>
  dayPlaces(
    situations
      .filter((_, at) => mask & (1 << at))
      .map(({ key }) => ({ situation: key })),
  );

describe("the links a Situation Daily page draws", () => {
  it("sends a reader to the situation's live page, and to the desk when it has none", () => {
    const situations = loadSituations();
    expect(situations.length).toBeGreaterThan(0);
    for (const { key } of situations) {
      const page = livePage(key);
      expect(dailyMapPath(key), key).toBe(page ?? `/desk#${key}`);
      expect(dailyLinePath(key, 42), key).toBe(`${page ?? "/desk"}?h=42`);
    }
  });

  it("names no /map/<key> URL, which answers 404, or 307 to /map", () => {
    for (const { key } of loadSituations()) {
      expect(dailyMapPath(key), key).not.toBe(`/map/${key}`);
      expect(dailyLinePath(key, 42), key).not.toMatch(/^\/map\//);
    }
  });
});

describe("what a Situation Daily page tells a search engine", () => {
  it("keeps a day page's title inside the search result, whichever situations the day held", () => {
    expect(situations.length).toBeGreaterThan(0);
    for (let mask = 1; mask < 1 << situations.length; mask += 1) {
      const places = placesFor(mask);
      for (const day of DAYS) {
        const title = dailyDayTitle(day, places);
        expect(title.length, `${day} ${title}`).toBeLessThanOrEqual(
          TITLE_LIMIT,
        );
        expect(title, day).toContain(dailyDayLong(day));
        expect(title, day).toContain(places.split(", ")[0]);
      }
    }
  });

  it("keeps a day page's description inside the search result, whichever situations the day held", () => {
    for (let mask = 1; mask < 1 << situations.length; mask += 1) {
      const places = placesFor(mask);
      for (const day of DAYS) {
        for (const events of EVENTS) {
          const description = dailyDayDescription(day, events, places);
          expect(description.length, `${day} ${description}`).toBeLessThan(
            DESCRIPTION_LIMIT,
          );
          expect(description, day).toContain(dailyDayLong(day));
          expect(description, day).toContain(places.split(", ")[0]);
          expect(description, day).toContain(
            events === 1 ? "1 event" : `${events} events`,
          );
        }
      }
    }
  });

  it("keeps the index page's own title and description inside the search result", () => {
    expect(DAILY_TITLE.length).toBeLessThanOrEqual(TITLE_LIMIT);
    expect(DAILY_DESCRIPTION.length).toBeLessThan(DESCRIPTION_LIMIT);
    expect(DAILY_TITLE).toContain("Situation Daily");
    expect(DAILY_TITLE.toLowerCase()).toContain("geopolitical briefing");
    expect(DAILY_DESCRIPTION).toContain("Situation Daily");
  });
});
