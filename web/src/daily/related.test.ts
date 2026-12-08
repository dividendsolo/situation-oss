import { describe, expect, it } from "vitest";
import type { IssuedDay } from "./archive";
import {
  NEARBY_ISSUES,
  nearbyIssues,
  SHARING_ISSUES,
  sharingIssues,
} from "./related";

const day = (at: string, ...situations: string[]): IssuedDay => ({
  day: at,
  sentAt: new Date(`${at}T12:00:00Z`),
  sections: situations.map((situation) => ({ situation, entries: [] })),
});

const archive = [
  day("2026-11-26", "weather"),
  day("2026-11-25", "plague"),
  day("2026-11-24", "hormuz", "ukraine"),
  day("2026-11-23", "weather"),
  day("2026-11-22", "plague"),
  day("2026-11-21", "ukraine"),
  day("2026-11-20", "hormuz"),
  day("2026-11-19", "hormuz"),
  day("2026-11-18", "ukraine"),
];

const days = (issues: IssuedDay[]) => issues.map((issue) => issue.day);

describe("the issues before and after one", () => {
  it("takes two each side, oldest first", () => {
    expect(days(nearbyIssues(archive, "2026-11-24"))).toEqual([
      "2026-11-22",
      "2026-11-23",
      "2026-11-25",
      "2026-11-26",
    ]);
  });

  it("takes what the archive holds at the newest and the oldest end", () => {
    expect(days(nearbyIssues(archive, "2026-11-26"))).toEqual([
      "2026-11-24",
      "2026-11-25",
    ]);
    expect(days(nearbyIssues(archive, "2026-11-18"))).toEqual([
      "2026-11-19",
      "2026-11-20",
    ]);
  });

  it("answers nothing for a day the archive never held", () => {
    expect(nearbyIssues(archive, "2026-11-17")).toEqual([]);
  });
});

describe("the issues that share a situation with one", () => {
  it("takes the nearest three outside the issues before and after it", () => {
    expect(NEARBY_ISSUES).toBe(2);
    expect(SHARING_ISSUES).toBe(3);
    expect(days(sharingIssues(archive, "2026-11-24"))).toEqual([
      "2026-11-21",
      "2026-11-20",
      "2026-11-19",
    ]);
  });

  it("takes no more than the limit it is given", () => {
    expect(days(sharingIssues(archive, "2026-11-24", { limit: 1 }))).toEqual([
      "2026-11-21",
    ]);
  });

  it("answers nothing when no other issue touches its situations", () => {
    expect(sharingIssues([day("2026-11-24", "us_debt")], "2026-11-24")).toEqual(
      [],
    );
    expect(sharingIssues(archive, "2026-11-17")).toEqual([]);
  });
});
