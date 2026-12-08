import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sheet = readFileSync(join(__dirname, "map-base.css"), "utf8");

const bodyOf = (selector: string) => {
  const at = sheet.indexOf(`${selector} {`);
  if (at < 0) return "";
  const open = sheet.indexOf("{", at);
  return sheet.slice(open + 1, sheet.indexOf("}", open));
};

describe("the map base's leftover Rails motion", () => {
  it("switches off no loop on the behind badge's dot, which has none to stop", () => {
    const body = bodyOf(".civ-behind .live-dot");
    expect(body, "map-base.css has no .civ-behind .live-dot rule").not.toBe("");
    expect(
      body,
      "the rule still switches off an animation the dot does not carry",
    ).not.toMatch(/animation/);
  });

  it("keeps the colour the behind badge's dot reads from its badge", () => {
    expect(bodyOf(".civ-behind .live-dot")).toMatch(/color: inherit;/);
  });
});
