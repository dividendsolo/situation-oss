import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sheet = readFileSync(join(__dirname, "map-base.css"), "utf8");
const skin = readFileSync(join(__dirname, "map.css"), "utf8");
const globals = readFileSync(join(__dirname, "../globals.css"), "utf8");

const token = "--ease-out";
const strongEaseOut = /cubic-bezier\(\s*0\.23,\s*1,\s*0\.32,\s*1\s*\)/;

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

const tooltip = ".civ-traffic::after";
const hovered = ".civ-traffic:hover::after";
const focused = ".civ-traffic:focus-visible::after";
const shown = `${hovered}, ${focused}`;
const motion = "@media (prefers-reduced-motion: reduce)";

const reduced = blocks(sheet, motion).filter((block) =>
  block.css.includes(tooltip),
);
const still = sheet.slice(0, sheet.indexOf(motion));

describe("the map's traffic tooltip", () => {
  it("grows out of the badge's own corner instead of fading in from nowhere", () => {
    const hidden = style(still, tooltip);
    expect(hidden.opacity).toBe("0");
    expect(hidden.visibility).toBe("hidden");
    expect(hidden.transform).toBe("scale(0.97)");
    expect(hidden["transform-origin"]).toBe("top right");
  });

  it("fades and scales for 150ms on the strong ease-out", () => {
    expect(globals).toMatch(new RegExp(`${token}:\\s*${strongEaseOut.source}`));
    const transition = style(still, tooltip).transition;
    expect(transition).toContain(`opacity 150ms var(${token})`);
    expect(transition).toContain(`transform 150ms var(${token})`);
    expect(transition).not.toMatch(/transition:\s*all/);
    expect(transition).not.toMatch(/\b(150ms|0\.15s)\s+ease\b/);
    expect(transition).not.toMatch(/\bease-in\b/);
  });

  it("fades away on mouse-out instead of vanishing in one frame", () => {
    expect(style(still, tooltip).transition).toContain("visibility 0s 150ms");
  });

  it("comes back at full size at once, without holding the badge empty", () => {
    const open = style(still, shown);
    expect(open.opacity).toBe("1");
    expect(open.visibility).toBe("visible");
    expect(open.transform).toBe("none");
    expect(open.transition).toContain(`opacity 150ms var(${token})`);
    expect(open.transition).not.toContain("visibility");
  });

  it("shows the tooltip at once when the keyboard moves focus to the badge", () => {
    expect(
      still.lastIndexOf(focused),
      "map-base.css has no focus rule after the hover one",
    ).toBeGreaterThan(still.lastIndexOf(hovered));
    expect(style(still, focused).transition).toBe("none");
  });

  it("keeps the fade and drops the scale when motion is reduced", () => {
    expect(reduced).toHaveLength(1);
    const held = style(reduced[0].css, tooltip);
    expect(held.transform).toBe("none");
    expect(held.opacity).toBeUndefined();
  });

  it("grows out of the badge's top left corner where the skin hangs the tooltip above it", () => {
    const skinned = style(skin, `.civ-skin ${tooltip}`);
    expect(skinned.top).toBe("auto");
    expect(skinned.bottom).toBe("calc(100% + 6px)");
    expect(skinned.right).toBe("auto");
    expect(skinned.left).toBe("0");
    expect(skinned["transform-origin"]).toBe("bottom left");
    expect(skinned.transition).toBeUndefined();
    expect(skinned.transform).toBeUndefined();
  });
});
