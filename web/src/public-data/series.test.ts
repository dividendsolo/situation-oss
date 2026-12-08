import { describe, expect, it } from "vitest";
import type { Dataset } from "./datasets";
import {
  csvFor,
  csvName,
  DAY_MS,
  dayLabel,
  hourLabel,
  stamp,
  utcDayKey,
  utcHourKey,
} from "./series";

const dataset: Dataset = {
  slug: "wire-volume",
  heading: "Lines on the wire, per day",
  about:
    "Every line Situation's roster filed, counted by the day it was posted.",
  unit: "lines",
  keyColumn: "day_utc",
  kind: "line",
  sourceName: "Situation's own roster",
  sourceUrl: "https://situation.dividendsolo.com/desk",
  window: "The last 30 days",
  points: [
    {
      key: "2026-10-31",
      label: "31 Oct",
      at: new Date("2026-10-31T00:00:00Z"),
      value: 3,
    },
    {
      key: "2026-11-01",
      label: "1 Nov",
      at: new Date("2026-11-01T00:00:00Z"),
      value: 12,
    },
  ],
  to: new Date("2026-11-01T00:00:00Z"),
};

describe("the reading labels", () => {
  it("keys a day and an hour in UTC, the way the queries write them", () => {
    expect(DAY_MS).toBe(24 * 60 * 60 * 1000);
    expect(utcDayKey(new Date("2026-11-01T23:59:00Z"))).toBe("2026-11-01");
    expect(utcHourKey(new Date("2026-11-01T14:34:00Z"))).toBe(
      "2026-11-01T14:00Z",
    );
  });

  it("reads a day and an hour back for a chart axis", () => {
    expect(dayLabel("2026-11-01")).toBe("1 Nov");
    expect(hourLabel("2026-11-01T14:00Z")).toBe("1 Nov 14:00");
  });

  it("stamps a reading with its own date, in UTC", () => {
    expect(stamp(new Date("2026-11-01T14:34:00Z"))).toBe(
      "2026-11-01 14:34 UTC",
    );
  });
});

describe("the CSV of a chart", () => {
  it("writes the key column, the unit and one row per reading, in order", () => {
    expect(csvFor(dataset)).toBe(
      ["day_utc,lines", "2026-10-31,3", "2026-11-01,12", ""].join("\n"),
    );
  });

  it("writes the header alone when a chart has no readings yet", () => {
    expect(csvFor({ ...dataset, points: [], to: null })).toBe(
      "day_utc,lines\n",
    );
  });

  it("quotes a member name a spreadsheet would read as two columns", () => {
    expect(
      csvFor({
        ...dataset,
        keyColumn: "member",
        points: [
          {
            key: `Reuters, "World"`,
            label: `Reuters, "World"`,
            at: new Date("2026-11-01T00:00:00Z"),
            value: 3,
          },
        ],
      }),
    ).toBe('member,lines\n"Reuters, ""World""",3\n');
  });

  it("names the file after the chart", () => {
    expect(csvName("wire-volume")).toBe("situation-wire-volume.csv");
  });
});
