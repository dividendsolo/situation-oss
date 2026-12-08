import { describe, expect, it } from "vitest";
import { loadMapSituation } from "@/config/situations";
import { hittablePlaces } from "@/map/board";
import { distanceKm, type MapEvent, mapEvents } from "./events";
import type { RosterLine } from "./lines";
import { groupStories } from "./stories";

const RULES = { windowMs: 30 * 60 * 1000, areaKm: 50 };

const at = (minutes: number) => new Date(Date.UTC(2026, 9, 11, 12, minutes));

const line = (
  id: number,
  memberId: string,
  minutes: number,
  events: MapEvent[],
  situation: string | null = "ukraine",
): RosterLine => ({
  id,
  memberId,
  title: `line ${id}`,
  source: memberId,
  postedAt: at(minutes),
  situation,
  events,
  quoteAuthor: null,
  quoteText: null,
});

const stub = (answer: boolean | null) => {
  const calls: [string, string][] = [];
  const sameStory = async (a: string, b: string) => {
    calls.push([a, b]);
    return answer;
  };
  return { calls, sameStory };
};

const kyiv: MapEvent = {
  place: "Kyiv",
  kind: "capital",
  lat: 50.45,
  lng: 30.52,
};
const boryspil: MapEvent = {
  place: "Boryspil",
  kind: "site",
  lat: 50.35,
  lng: 30.96,
};
const kharkiv: MapEvent = {
  place: "Kharkiv",
  kind: "city",
  lat: 49.99,
  lng: 36.23,
};

describe("story matching", () => {
  it("derives a place and its kind from a real line on a situation's map", () => {
    const places = hittablePlaces(loadMapSituation("ukraine")?.map ?? null);
    expect(mapEvents("Explosions heard in Kyiv", places)).toEqual([kyiv]);
  });

  it("puts two entries close together in one area and a far one outside it", () => {
    const places = hittablePlaces(loadMapSituation("ukraine")?.map ?? null);
    const [near] = mapEvents("Explosions at Boryspil airport", places);
    const [kyivLine] = mapEvents("Explosions heard in Kyiv", places);
    expect(near.place).toBe("Kyiv");
    expect(distanceKm(kyivLine, near)).toBeLessThan(RULES.areaKm);
    expect(distanceKm(kyivLine, kharkiv)).toBeGreaterThan(RULES.areaKm);
  });

  it("gives a line that names no place on the map no event", () => {
    const places = hittablePlaces(loadMapSituation("ukraine")?.map ?? null);
    expect(mapEvents("Talks resume next week, officials say", places)).toEqual(
      [],
    );
  });

  it("joins the same place within 30 minutes, crediting the earlier source", async () => {
    const { calls, sameStory } = stub(null);
    const stories = await groupStories(
      [line(1, "feed:Al Jazeera", 0, [kyiv]), line(2, "x:loud", 10, [kyiv])],
      { sameStory, ...RULES },
    );
    expect(stories).toHaveLength(1);
    expect(stories[0].lines.map((row) => row.memberId)).toEqual([
      "feed:Al Jazeera",
      "x:loud",
    ]);
    expect(calls).toEqual([]);
  });

  it("keeps two stories when the same place falls outside the window", async () => {
    const { calls, sameStory } = stub(true);
    const stories = await groupStories(
      [line(1, "feed:Al Jazeera", 0, [kyiv]), line(2, "x:loud", 45, [kyiv])],
      { sameStory, ...RULES },
    );
    expect(stories).toHaveLength(2);
    expect(calls).toEqual([]);
  });

  it("keeps two stories when the places are different", async () => {
    const { calls, sameStory } = stub(true);
    const stories = await groupStories(
      [line(1, "feed:Al Jazeera", 0, [kyiv]), line(2, "x:loud", 5, [kharkiv])],
      { sameStory, ...RULES },
    );
    expect(stories).toHaveLength(2);
    expect(calls).toEqual([]);
  });

  it("sends two lines on the same area but different kinds to the Jev stub", async () => {
    const { calls, sameStory } = stub(true);
    const stories = await groupStories(
      [line(1, "feed:Al Jazeera", 0, [boryspil]), line(2, "x:loud", 5, [kyiv])],
      { sameStory, ...RULES },
    );
    expect(calls).toEqual([["line 2", "line 1"]]);
    expect(stories).toHaveLength(1);
  });

  it("sends a line with no map event to the Jev stub", async () => {
    const { calls, sameStory } = stub(true);
    const stories = await groupStories(
      [line(1, "feed:Al Jazeera", 0, [kyiv]), line(2, "x:loud", 5, [])],
      { sameStory, ...RULES },
    );
    expect(calls).toEqual([["line 2", "line 1"]]);
    expect(stories).toHaveLength(1);
  });

  it("treats a failed Jev answer as not the same story", async () => {
    const { sameStory } = stub(null);
    const stories = await groupStories(
      [line(1, "feed:Al Jazeera", 0, [boryspil]), line(2, "x:loud", 5, [kyiv])],
      { sameStory, ...RULES },
    );
    expect(stories).toHaveLength(2);
  });

  it("never makes one story of lines in different situations", async () => {
    const { calls, sameStory } = stub(true);
    const stories = await groupStories(
      [
        line(1, "feed:Al Jazeera", 0, [kyiv], "ukraine"),
        line(2, "x:loud", 5, [kyiv], "hormuz"),
      ],
      { sameStory, ...RULES },
    );
    expect(stories).toHaveLength(2);
    expect(calls).toEqual([]);
  });

  it("leaves a line with no home situation out of every story", async () => {
    const { sameStory } = stub(true);
    const stories = await groupStories([line(1, "x:loud", 0, [kyiv], null)], {
      sameStory,
      ...RULES,
    });
    expect(stories).toHaveLength(0);
  });
});
