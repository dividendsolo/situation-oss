import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import "./desk.css";

const sheet = readFileSync(join(__dirname, "desk.css"), "utf8");
const globals = readFileSync(join(__dirname, "..", "globals.css"), "utf8");

const token = "--ease-out";
const strongEaseOut = /cubic-bezier\(\s*0\.23,\s*1,\s*0\.32,\s*1\s*\)/;

const style = (css: string, selector: string) =>
  Object.fromEntries(
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, found]) => found.trim().replace(/\s+/g, " ") === selector)
      .flatMap(([, , inner]) =>
        inner
          .split(";")
          .filter((declaration) => declaration.includes(":"))
          .map((declaration) => {
            const [name, value] = declaration.split(":");
            return [name.trim(), value.trim()];
          }),
      ),
  );

const cta = ":is(.desk, .civ-skin) .desk-locked-cta";
const hovered = ":is(.desk, .civ-skin) .desk-locked-row:hover .desk-locked-cta";
const focused =
  ":is(.desk, .civ-skin) .desk-locked-row:focus-visible .desk-locked-cta";
const revealing = `${hovered}, ${focused}`;

describe("the locked-line call to action on the desk", () => {
  it("reveals on the site's strong ease-out instead of a weak built-in curve", () => {
    expect(globals).toMatch(new RegExp(`${token}:\\s*${strongEaseOut.source}`));
    expect(style(sheet, cta).transition).toBe(`opacity 150ms var(${token})`);
  });

  it("keeps the reveal itself: hidden at rest, shown on hover and on focus", () => {
    expect(style(sheet, cta).opacity).toBe("0");
    expect(style(sheet, revealing).opacity).toBe("1");
  });

  it("shows the call to action at once on keyboard focus and keeps the hover fade", () => {
    expect(
      sheet.lastIndexOf(focused),
      "desk.css has no focus rule after the hover one",
    ).toBeGreaterThan(sheet.lastIndexOf(hovered));
    expect(style(sheet, focused).transition).toBe("none");
    expect(style(sheet, hovered).transition).toBeUndefined();
  });
});
