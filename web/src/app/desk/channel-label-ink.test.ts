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

const declared = (body: string, property: string): string[] =>
  [...body.matchAll(/(?:^|;)\s*([a-z-]+)\s*:\s*([^;]+)/g)]
    .filter(([, name]) => name === property)
    .map(([, , value]) => value.trim());

describe("the label row in a desk channel footer", () => {
  it("reserves a whole line, so its clip cannot bite the badge's trimmed caps", () => {
    const row = rulesFor(".desk-channel-label").join(";");
    expect(declared(row, "overflow")).toEqual(["hidden"]);
    expect(declared(row, "min-height")).toEqual(["1em"]);
  });
});
