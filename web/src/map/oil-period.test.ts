import { describe, expect, it } from "vitest";
import { isOilPeriodStale, parseOilPeriod } from "./oil-period";

const at = (iso: string) => new Date(iso);

describe("the hand-typed EIA period", () => {
  it("reads the quarter and the year", () => {
    expect(parseOilPeriod("2Q 2026")).toEqual({
      year: 2026,
      quarter: 2,
      staleAfter: at("2026-10-01T00:00:00Z"),
    });
    expect(parseOilPeriod("4Q 2025")).toEqual({
      year: 2025,
      quarter: 4,
      staleAfter: at("2026-04-01T00:00:00Z"),
    });
    expect(parseOilPeriod("1Q 2027")?.staleAfter).toEqual(
      at("2027-07-01T00:00:00Z"),
    );
  });

  it("is in date through the period and the quarter after it", () => {
    expect(isOilPeriodStale("2Q 2026", at("2026-04-01T00:00:00Z"))).toBe(false);
    expect(isOilPeriodStale("2Q 2026", at("2026-06-30T23:59:59Z"))).toBe(false);
    expect(isOilPeriodStale("2Q 2026", at("2026-09-30T23:59:59Z"))).toBe(false);
  });

  it("goes stale a full quarter after the quarter ends", () => {
    expect(isOilPeriodStale("2Q 2026", at("2026-10-01T00:00:00Z"))).toBe(true);
    expect(isOilPeriodStale("2Q 2026", at("2026-10-15T12:00:00Z"))).toBe(true);
    expect(isOilPeriodStale("4Q 2025", at("2026-03-31T23:59:59Z"))).toBe(false);
    expect(isOilPeriodStale("4Q 2025", at("2026-04-01T00:00:00Z"))).toBe(true);
    expect(isOilPeriodStale("1Q 2027", at("2026-10-15T00:00:00Z"))).toBe(false);
  });

  it("calls nothing stale when the period cannot be read", () => {
    const unreadable = [
      "",
      "2Q",
      "Q2 2026",
      "2Q 26",
      "5Q 2026",
      "spring 2026",
      "2026-2",
    ];
    for (const period of unreadable) {
      expect(parseOilPeriod(period)).toBeNull();
      expect(isOilPeriodStale(period, at("2030-01-01T00:00:00Z"))).toBe(false);
    }
  });
});
