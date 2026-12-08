import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sheet = readFileSync(join(__dirname, "map.css"), "utf8");

const bodyOf = (selector: string) => {
  const at = sheet.indexOf(`${selector} {`);
  if (at < 0) return "";
  const open = sheet.indexOf("{", at);
  return sheet.slice(open + 1, sheet.indexOf("}", open));
};

const squash = (css: string) => css.replace(/\s+/g, " ").trim();

describe("the wire-row glow", () => {
  it("fades only its background, in 150ms", () => {
    expect(squash(bodyOf(".civ-skin .civ-wire li"))).toContain(
      "transition: background-color 0.15s ease;",
    );
  });

  it("switches its inset ring without animating it", () => {
    expect(bodyOf(".civ-skin .civ-wire li")).not.toContain("box-shadow");
  });

  it("keeps its timing in one rule, not a hover override", () => {
    expect(bodyOf(".civ-skin .civ-wire li.wire-shared")).not.toContain(
      "transition",
    );
  });
});
