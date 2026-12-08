import { describe, expect, it } from "vitest";
import { loadMapSituation } from "@/config/situations";
import { hittablePlaces } from "@/map/board";
import { type AddsInformation, isEcho } from "./echo";
import type { RosterLine } from "./lines";

const places = hittablePlaces(loadMapSituation("hormuz")?.map ?? null);

const rules = (addsInformation: AddsInformation) => ({
  maxWords: 3,
  addsInformation,
});

const asked: [string, string][] = [];
const never: AddsInformation = async (a, b) => {
  asked.push([a, b]);
  return null;
};

const quote = (comment: string, quoted: string): RosterLine => ({
  id: 1,
  memberId: "x:quoter",
  title: comment,
  source: "@quoter",
  postedAt: new Date("2026-10-11T12:00:00Z"),
  situation: "hormuz",
  events: [],
  quoteAuthor: "someoneelse",
  quoteText: quoted,
});

describe("echo detection", () => {
  it("calls a bare quote an echo without asking Jev", async () => {
    asked.length = 0;
    expect(
      await isEcho(
        quote("", "Iran says it will respond to any attack"),
        places,
        rules(never),
      ),
    ).toBe(true);
    expect(asked).toEqual([]);
  });

  it("calls a three word quote an echo without asking Jev", async () => {
    asked.length = 0;
    expect(
      await isEcho(
        quote("This is huge", "Iran says it will respond"),
        places,
        rules(never),
      ),
    ).toBe(true);
    expect(asked).toEqual([]);
  });

  it("sends a longer comment with no facts to Jev", async () => {
    asked.length = 0;
    const adds: AddsInformation = async (a, b) => {
      asked.push([a, b]);
      return true;
    };
    await isEcho(
      quote("This is very important", "Iran says it will respond"),
      places,
      rules(adds),
    );
    expect(asked).toEqual([
      ["This is very important", "Iran says it will respond"],
    ]);
  });

  it("calls a quote that adds numbers a report without asking Jev", async () => {
    asked.length = 0;
    expect(
      await isEcho(
        quote(
          "Air defenses active, 3 explosions heard over the city tonight",
          "Iran says it will respond to any attack on its territory",
        ),
        places,
        rules(never),
      ),
    ).toBe(false);
    expect(asked).toEqual([]);
  });

  it("calls a quote that names a new place a report without asking Jev", async () => {
    asked.length = 0;
    expect(
      await isEcho(
        quote(
          "Air defenses are firing over Tehran right now, according to residents",
          "Iran says it will respond to any attack on its territory",
        ),
        places,
        rules(never),
      ),
    ).toBe(false);
    expect(asked).toEqual([]);
  });

  it("leaves a line that quotes nothing alone", async () => {
    asked.length = 0;
    const plain = { ...quote("Something said outright", "x"), quoteText: null };
    expect(await isEcho(plain, places, rules(never))).toBe(false);
    expect(asked).toEqual([]);
  });

  it("sends the gray middle to Jev and takes a report answer", async () => {
    asked.length = 0;
    const adds = async (a: string, b: string) => {
      asked.push([a, b]);
      return true;
    };
    expect(
      await isEcho(
        quote(
          "This is exactly what everyone has been warning about for months now",
          "Iran says it will respond to any attack on its territory",
        ),
        places,
        rules(adds),
      ),
    ).toBe(false);
    expect(asked).toEqual([
      [
        "This is exactly what everyone has been warning about for months now",
        "Iran says it will respond to any attack on its territory",
      ],
    ]);
  });

  it("sends the gray middle to Jev and takes an echo answer", async () => {
    const saysEcho: AddsInformation = async () => false;
    expect(
      await isEcho(
        quote(
          "This is exactly what everyone has been warning about for months now",
          "Iran says it will respond to any attack on its territory",
        ),
        places,
        rules(saysEcho),
      ),
    ).toBe(true);
  });

  it("never marks a quote an echo when Jev fails", async () => {
    expect(
      await isEcho(
        quote(
          "This is exactly what everyone has been warning about for months now",
          "Iran says it will respond to any attack on its territory",
        ),
        places,
        rules(never),
      ),
    ).toBe(false);
  });
});
