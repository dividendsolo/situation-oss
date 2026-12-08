import { describe, expect, it } from "vitest";
import { loadSituations, loadStandingWar } from "@/config/situations";
import { streamSituations } from "./streams";

const situations = loadSituations();
const standingWar = loadStandingWar();

const keys = (title: string, war: string | null = standingWar) =>
  streamSituations(title, situations, war).map((situation) => situation.key);

describe("streamSituations", () => {
  it("a stream that names a situation goes to that panel", () => {
    expect(keys("Russian drone strikes on Kyiv overnight")).toEqual([
      "ukraine",
    ]);
    expect(keys("Red Sea shipping lanes reopen")).toEqual(["hormuz"]);
  });

  it("an unnamed war goes to the standing war", () => {
    expect(keys("WAR — live coverage")).toEqual(["hormuz"]);
    expect(keys("US troops move into position")).toEqual(["hormuz"]);
  });

  it("the standing war setting is what routes an unnamed war", () => {
    expect(keys("WAR — live coverage", "ukraine")).toEqual(["ukraine"]);
    expect(keys("WAR — live coverage", null)).toEqual([]);
    expect(keys("WAR — live coverage", "atlantis")).toEqual([]);
  });

  it("the standing war still shares a title that names another situation", () => {
    expect(keys("War in Ukraine: strikes on Kyiv")).toEqual([
      "hormuz",
      "ukraine",
    ]);
  });

  it("a stream that names nothing shows nowhere", () => {
    expect(keys("World chess championship, round 9")).toEqual([]);
    expect(keys("")).toEqual([]);
  });

  it("the config's standing war names a situation", () => {
    expect(standingWar).toBe("hormuz");
    expect(
      loadSituations().some((situation) => situation.key === standingWar),
    ).toBe(true);
  });
});
