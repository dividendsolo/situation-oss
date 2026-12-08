import { describe, expect, it } from "vitest";
import { cascadeStart } from "./typing";

describe("a cascade of new wire rows", () => {
  it("starts each line 250 ms after the one before", () => {
    const starts = Array.from({ length: 8 }, (_, i) => cascadeStart(i));
    expect(starts[0]).toBe(0);
    expect(starts[1]).toBe(250);
    expect(starts[7]).toBe(1750);
  });
});
