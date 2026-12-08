import { describe, expect, it } from "vitest";
import type { PlaceHit } from "@/map/places-hit";
import { changeNote, updatedOn, wireNote } from "./today";

const READER_AT = new Date("2026-11-17T14:05:00Z");

const hit = (name: string, at: string): PlaceHit => ({
  name,
  kind: "city",
  atSea: false,
  reports: 1,
  at: new Date(at),
});

describe("the dated note of what changed on a search page's map", () => {
  it("dates the update to the reader's minute, in UTC", () => {
    expect(updatedOn(READER_AT)).toBe("Updated 17 November 2026, 14:05 UTC");
  });

  it("names the places hit in the last 24 hours, newest first", () => {
    const note = changeNote(
      [
        hit("Kharkiv", "2026-11-17T12:00:00Z"),
        hit("Odesa", "2026-11-17T03:30:00Z"),
        hit("Kyiv", "2026-11-16T09:00:00Z"),
      ],
      READER_AT,
    );
    expect(note).toBe(
      "In the last 24 hours the wire reported 2 places hit: Kharkiv and Odesa. The newest is Kharkiv, at 12:00 UTC.",
    );
  });

  it("names one place without a list", () => {
    expect(
      changeNote([hit("Isfahan", "2026-11-17T08:15:00Z")], READER_AT),
    ).toBe(
      "In the last 24 hours the wire reported 1 place hit: Isfahan, at 08:15 UTC.",
    );
  });

  it("names the first five and counts the rest", () => {
    const places = ["A", "B", "C", "D", "E", "F", "G"].map((name) =>
      hit(name, "2026-11-17T13:00:00Z"),
    );
    expect(changeNote(places, READER_AT)).toBe(
      "In the last 24 hours the wire reported 7 places hit: A, B, C, D, E and 2 more. The newest is A, at 13:00 UTC.",
    );
  });

  it("says when nothing new was hit today, and when the last one was", () => {
    expect(changeNote([hit("Kyiv", "2026-11-15T09:00:00Z")], READER_AT)).toBe(
      "No new place was reported hit in the last 24 hours; the last was Kyiv, on 15 November 2026.",
    );
  });

  it("says when nothing was hit all week", () => {
    expect(changeNote([], READER_AT)).toBe(
      "No place was reported hit in the last 7 days.",
    );
  });
});

describe("the dated note of what changed on a search page with no map", () => {
  const line = (at: string) => ({ at: new Date(at) });

  it("counts the lines of the last 24 hours and names the newest", () => {
    expect(
      wireNote(
        "severe weather wire",
        [
          line("2026-11-17T13:40:00Z"),
          line("2026-11-17T09:05:00Z"),
          line("2026-11-16T02:00:00Z"),
        ],
        READER_AT,
      ),
    ).toBe(
      "In the last 24 hours the severe weather wire carried 2 lines; the newest is 17 November 2026, at 13:40 UTC.",
    );
  });

  it("counts one line as one line", () => {
    expect(
      wireNote(
        "severe weather wire",
        [line("2026-11-17T13:40:00Z")],
        READER_AT,
      ),
    ).toBe(
      "In the last 24 hours the severe weather wire carried 1 line; the newest is 17 November 2026, at 13:40 UTC.",
    );
  });

  it("says when nothing was filed today, and when the last was", () => {
    expect(
      wireNote(
        "severe weather wire",
        [line("2026-11-15T09:00:00Z")],
        READER_AT,
      ),
    ).toBe(
      "No line on the severe weather wire in the last 24 hours; the newest is 15 November 2026, at 09:00 UTC.",
    );
  });

  it("says when the wire held nothing all week", () => {
    expect(wireNote("severe weather wire", [], READER_AT)).toBe(
      "No line on the severe weather wire in the last 7 days.",
    );
  });
});
