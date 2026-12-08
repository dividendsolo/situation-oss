import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "desk.css"), "utf8");

const rulesFor = (selector: string): string[] =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, head]) =>
      head
        .split(",")
        .map((part) => part.trim())
        .includes(selector),
    )
    .map(([, , body]) => body);

describe("the channel bar under a desk map preview", () => {
  it("sits in the flow below the map, never over its labels and attribution button", () => {
    const rules = rulesFor(".desk .desk-slot:has(.panel-map) .desk-channel");
    expect(rules.length).toBeGreaterThan(0);
    expect(rules.join(";")).toMatch(/position:\s*static/);
  });
});
