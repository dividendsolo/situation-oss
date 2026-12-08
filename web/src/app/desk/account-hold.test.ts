import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HOLDING_CLASS,
  holdFinished,
  holdProperty,
  holdStarts,
  prefersReducedMotion,
  pressStarts,
} from "./account-hold";

const sheet = readFileSync(
  join(import.meta.dirname, "..", "account.css"),
  "utf8",
);

afterEach(() => vi.unstubAllGlobals());

describe("holding a key row to revoke it", () => {
  it("starts on Enter or Space, never on a repeated key", () => {
    expect(holdStarts("Enter", false)).toBe(true);
    expect(holdStarts(" ", false)).toBe(true);
    expect(holdStarts("Enter", true)).toBe(false);
    expect(holdStarts(" ", true)).toBe(false);
  });

  it("leaves every other key alone", () => {
    for (const key of [
      "ArrowDown",
      "ArrowUp",
      "Escape",
      "Tab",
      "r",
      "Backspace",
    ])
      expect(holdStarts(key, false)).toBe(false);
  });

  it("watches the property the fill animates in each motion mode", () => {
    expect(holdProperty(false)).toBe("clip-path");
    expect(holdProperty(true)).toBe("opacity");
  });

  it("holds only for a primary press of the first button", () => {
    expect(pressStarts(0, true)).toBe(true);
    expect(pressStarts(1, true)).toBe(false);
    expect(pressStarts(2, true)).toBe(false);
    expect(pressStarts(0, false)).toBe(false);
  });

  it("counts a finished fill as a revoke only while the row still holds", () => {
    expect(holdFinished("clip-path", true, false)).toBe(true);
    expect(holdFinished("opacity", true, true)).toBe(true);
    expect(holdFinished("clip-path", false, false)).toBe(false);
    expect(holdFinished("opacity", false, true)).toBe(false);
  });

  it("ignores a transition the fill does not animate", () => {
    expect(holdFinished("opacity", true, false)).toBe(false);
    expect(holdFinished("clip-path", true, true)).toBe(false);
    expect(holdFinished("background-color", true, false)).toBe(false);
  });

  it("names the holding class the CSS fill reads", () => {
    expect(HOLDING_CLASS).toBe("is-holding");
  });

  it("watches the property the sheet actually transitions", () => {
    expect(sheet).toContain(`transition: ${holdProperty(false)} 2s linear`);
    expect(sheet).toContain(`transition: ${holdProperty(true)} 2s linear`);
  });

  it("reads the reader's motion setting, and says no where there is no browser", () => {
    expect(prefersReducedMotion()).toBe(false);
    vi.stubGlobal("window", {
      matchMedia: (query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
      }),
    });
    expect(prefersReducedMotion()).toBe(true);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    expect(prefersReducedMotion()).toBe(false);
  });
});
