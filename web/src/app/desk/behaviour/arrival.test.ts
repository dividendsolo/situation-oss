import { describe, expect, it } from "vitest";
import { arrivalOf } from "./arrival";

const rows = (...keys: string[]) => keys.map((key) => ({ key, fresh: true }));
const quiet = {
  glow: [],
  refill: false,
  atOnce: [],
  cascade: [],
};
const decide = (
  over: Partial<Parameters<typeof arrivalOf>[0]> = {},
): ReturnType<typeof arrivalOf> =>
  arrivalOf({
    known: new Set(["1", "2"]),
    incoming: rows("1", "2"),
    first: false,
    reduceMotion: false,
    ...over,
  });

describe("a wire column's arrival", () => {
  it("the first load glows and announces nothing", () => {
    expect(
      decide({ known: new Set(), incoming: rows("3", "2", "1"), first: true }),
    ).toEqual(quiet);
  });

  it("no new rows: nothing to glow or announce", () => {
    expect(decide()).toEqual(quiet);
  });

  it("one new row glows and cascades", () => {
    expect(decide({ incoming: rows("3", "1", "2") })).toEqual({
      ...quiet,
      glow: ["3"],
      cascade: ["3"],
    });
  });

  it("several new rows cascade in arrival order, oldest new row first", () => {
    expect(decide({ incoming: rows("4", "3", "1", "2") })).toEqual({
      ...quiet,
      glow: ["4", "3"],
      cascade: ["3", "4"],
    });
  });

  it("a refill glows but announces nothing", () => {
    expect(decide({ known: new Set(), incoming: rows("2", "1") })).toEqual({
      ...quiet,
      glow: ["2", "1"],
      refill: true,
    });
  });

  it("one new row into an empty column is not a refill", () => {
    expect(decide({ known: new Set(), incoming: rows("1") }).refill).toBe(
      false,
    );
  });

  it("every new row of a long cascade is announced", () => {
    expect(decide({ incoming: rows("5", "4", "3", "1") })).toEqual({
      ...quiet,
      glow: ["5", "4", "3"],
      cascade: ["3", "4", "5"],
    });
  });

  it("reduced motion announces every new row at once, with no cascade", () => {
    expect(
      decide({ incoming: rows("5", "4", "3", "1"), reduceMotion: true }),
    ).toEqual({
      ...quiet,
      glow: ["5", "4", "3"],
      atOnce: ["3", "4", "5"],
    });
  });

  it("a new row that is not fresh neither glows nor is announced", () => {
    expect(
      decide({ incoming: [{ key: "3", fresh: false }, ...rows("1", "2")] }),
    ).toEqual(quiet);
  });
});
