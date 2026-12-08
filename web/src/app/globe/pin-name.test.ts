import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sheet = readFileSync(join(import.meta.dirname, "globe.css"), "utf8");
const globals = readFileSync(
  join(import.meta.dirname, "../globals.css"),
  "utf8",
);

const HOVER_GATE = "@media (hover: hover) and (pointer: fine)";
const REDUCED = "@media (prefers-reduced-motion: reduce)";

const hidden = '.globe-pin[data-side="none"] .globe-pin-name';
const hovered = '.globe-pin[data-side="none"]:hover .globe-pin-name';
const shown = `${hovered}, .globe-pin[data-side="none"]:focus-visible .globe-pin-name`;
const focused = '.globe-pin[data-side="none"]:focus-visible .globe-pin-name';

const blocks = (css: string, header: string) => {
  const found: { at: number; css: string }[] = [];
  let from = 0;
  for (;;) {
    const at = css.indexOf(header, from);
    if (at < 0) return found;
    let depth = 0;
    let end = css.indexOf("{", at);
    for (let i = end; i < css.length; i += 1) {
      if (css[i] === "{") depth += 1;
      else if (css[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    found.push({ at, css: css.slice(at, end + 1) });
    from = end + 1;
  }
};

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

const flat = (text: string | undefined) =>
  (text ?? "").replace(/\s+/g, " ").trim();

const gate = blocks(sheet, HOVER_GATE);
const reduced = blocks(sheet, REDUCED);
const still = [gate[0], reduced[0]].reduce(
  (css, block) => (block ? css.replace(block.css, "") : css),
  sheet,
);

const fade = "opacity 150ms var(--ease-out), scale 150ms var(--ease-out)";

describe("the crowded globe pin's name", () => {
  it("holds the name out of sight until the pin is under the pointer", () => {
    const held = style(still, hidden);
    expect(held.visibility).toBe("hidden");
    expect(held.opacity).toBe("0");
    expect(held.scale).toBe("0.97");
    expect(held["transform-origin"]).toBe("left center");
  });

  it("shows the name at full size on hover and on keyboard focus", () => {
    const open = style(still, shown);
    expect(open.visibility).toBe("visible");
    expect(open.opacity).toBe("1");
    expect(open.scale).toBe("1");
    expect(open["z-index"]).toBe("1");
  });

  it("leaves the pin's own centring transform alone", () => {
    expect(style(still, hidden).transform).toBeUndefined();
    expect(style(still, ".globe-pin-name").transform).toBe("translateY(-50%)");
  });

  it("fades and grows the name in over 150ms on the strong ease-out", () => {
    expect(globals).toMatch(/--ease-out:\s*cubic-bezier\(0\.23, 1, 0\.32, 1\)/);
    expect(flat(style(gate[0]?.css ?? "", hidden).transition)).toBe(
      `${fade}, visibility 0s 150ms`,
    );
    expect(style(gate[0]?.css ?? "", hidden).transition).not.toMatch(/\ball\b/);
  });

  it("comes back at full size at once, with no fade left to undo", () => {
    expect(flat(style(gate[0]?.css ?? "", shown).transition)).toBe(fade);
  });

  it("shows the name at once when the keyboard moves focus to the pin", () => {
    const gateCss = gate[0]?.css ?? "";
    expect(
      gateCss.lastIndexOf(focused),
      "globe.css has no focus rule after the hover one",
    ).toBeGreaterThan(gateCss.lastIndexOf(hovered));
    expect(flat(style(gateCss, focused).transition)).toBe("none");
  });

  it("gates the fade to pointers that hover, so a tap leaves no false hover", () => {
    expect(gate).toHaveLength(1);
    expect(style(still, hidden).transition).toBeUndefined();
    expect(style(still, shown).transition).toBeUndefined();
  });

  it("fades in place when motion is reduced, with no growth", () => {
    expect(reduced).toHaveLength(1);
    const held = style(reduced[0].css, hidden);
    expect(held.scale).toBe("1");
    expect(held.opacity).toBeUndefined();
  });
});
