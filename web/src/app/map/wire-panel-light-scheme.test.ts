import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sheet = readFileSync(join(__dirname, "map.css"), "utf8");

const rules = [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(([, selector, body]) => ({ selector: selector.trim(), body }))
  .filter(
    (rule) => !rule.selector.startsWith("@") && !rule.selector.includes("%"),
  );

function declaration(body: string, name: string) {
  const found = body
    .split(";")
    .map((one) => one.split(":"))
    .find(([property]) => property?.trim() === name);
  return found ? found.slice(1).join(":").trim() : undefined;
}

const panel = rules.find((rule) => rule.selector === ".civ-skin .civ-log");
const tokens = rules.find((rule) => rule.selector === ".civ-skin");
const scheme = (name: string) =>
  rules.find((rule) =>
    rule.selector
      .split(",")
      .map((one) => one.trim())
      .includes(`.civ-skin[data-scheme="${name}"]`),
  );

describe("the wire panel's background", () => {
  it("takes its colour from the panel token", () => {
    expect(panel).toBeTruthy();
    expect(declaration(panel?.body ?? "", "background")).toBe("var(--m-panel)");
  });

  it("stays translucent over the dark map", () => {
    expect(tokens).toBeTruthy();
    expect(declaration(tokens?.body ?? "", "--m-panel")).toContain("color-mix");
    expect(scheme("night")).toBeUndefined();
  });

  it("goes solid on the light schemes, so the map does not show through the rows", () => {
    for (const light of ["dawn", "day", "dusk"]) {
      const rule = scheme(light);
      expect(rule, `${light} sets the panel token`).toBeTruthy();
      expect(declaration(rule?.body ?? "", "--m-panel")).toBe(
        "var(--color-ground)",
      );
    }
  });
});
