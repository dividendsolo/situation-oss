import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sheet = readFileSync(join(__dirname, "map.css"), "utf8");

const rulesNaming = (css: string, className: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(([, selector, body]) => ({ selector: selector.trim(), body }))
    .filter(({ selector }) =>
      selector
        .split(",")
        .some((part) => part.trim().split(/\s+/).at(-1) === `.${className}`),
    );

describe("map live dots", () => {
  for (const dot of ["map-live-dot", "map-corner-dot"]) {
    it(`${dot} rests at full opacity with no animation`, () => {
      const rules = rulesNaming(sheet, dot);
      expect(rules.length).toBeGreaterThan(0);
      for (const rule of rules) {
        expect(rule.body).not.toMatch(/animation|opacity/);
      }
    });
  }
});
