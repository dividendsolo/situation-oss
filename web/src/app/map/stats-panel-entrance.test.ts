import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sheet = readFileSync(join(__dirname, "map.css"), "utf8");
const baseSheet = readFileSync(join(__dirname, "map-base.css"), "utf8");

const atRule = (css: string, header: string) => {
  const at = css.indexOf(header);
  if (at < 0) return "";
  let depth = 0;
  for (let i = css.indexOf("{", at); i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    else if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(at, i + 1);
    }
  }
  return "";
};

const bodyOf = (css: string, selector: string) => {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) return "";
  const open = css.indexOf("{", at);
  return css.slice(open + 1, css.indexOf("}", open));
};

const declarations = (body: string) =>
  Object.fromEntries(
    body
      .split(";")
      .filter((declaration) => declaration.includes(":"))
      .map((declaration) => {
        const [name, value] = declaration.split(":");
        return [name.trim(), value.trim()];
      }),
  );

const easeOut = /var\(--ease-out\)/;
const over200ms = (property: string) =>
  new RegExp(`${property} 200ms ${easeOut.source}`);

const shortened = "@media (prefers-reduced-motion: reduce)";

describe("the key and stats panel the chip opens", () => {
  it("grows in from 0.97, faded out, out of the chip's own corner", () => {
    const entry = atRule(sheet, "@starting-style");
    expect(entry).toContain(".civ-skin .civ-stats-panel:not([hidden])");
    const style = declarations(
      bodyOf(entry, ".civ-skin .civ-stats-panel:not([hidden])"),
    );
    expect(style.opacity).toBe("0");
    expect(style.transform).toBe("scale(0.97)");
  });

  it("fades and scales for 200ms on the strong ease-out, from the bottom left", () => {
    const panel = declarations(bodyOf(sheet, ".civ-skin .civ-stats-panel"));
    expect(panel["transform-origin"]).toBe("bottom left");
    expect(panel.transition).toMatch(over200ms("opacity"));
    expect(panel.transition).toMatch(over200ms("transform"));
    expect(panel.transition).toMatch(/display 200ms allow-discrete/);
    expect(panel.transition).not.toMatch(/transition:\s*all/);
  });

  it("closes back into the corner instead of vanishing in one frame", () => {
    const hidden = declarations(
      bodyOf(sheet, ".civ-skin .civ-stats-panel[hidden]"),
    );
    expect(hidden.display).toBe("none");
    expect(hidden.opacity).toBe("0");
    expect(hidden.transform).toBe("scale(0.97)");
    expect(hidden.transition).toBeUndefined();
  });

  it("keeps its phone size and colour while it closes, so it shrinks into the corner without a jump", () => {
    const phone = "@media (max-width: 800px)";
    for (const css of [sheet, baseSheet]) {
      const shapes = [...css.matchAll(/@media \(max-width: 800px\)/g)]
        .map((match) => atRule(css.slice(match.index), phone))
        .flatMap((block) => [
          ...block
            .slice(block.indexOf("{") + 1)
            .matchAll(/([^{}]+)\{([^{}]*)\}/g),
        ])
        .filter(
          ([, selector, body]) =>
            selector.includes(".civ-stats-panel") &&
            !selector.includes("~") &&
            "width" in declarations(body),
        );
      expect(shapes.length).toBeGreaterThan(0);
      for (const [, selector] of shapes) {
        expect(selector).not.toContain(":not([hidden])");
      }
    }
  });

  it("keeps the fade and drops the movement when motion is reduced", () => {
    expect(sheet.indexOf(shortened)).toBeGreaterThan(
      sheet.indexOf("@starting-style"),
    );
    const reduced = atRule(sheet, shortened);
    expect(reduced).toContain(".civ-skin .civ-stats-panel");
    const closed = declarations(
      bodyOf(reduced, ".civ-skin .civ-stats-panel[hidden]"),
    );
    expect(closed.transform).toBe("none");
    expect(closed.opacity).toBeUndefined();
    const opened = declarations(
      bodyOf(reduced, ".civ-skin .civ-stats-panel:not([hidden])"),
    );
    expect(opened.transform).toBe("none");
    expect(opened.opacity).toBeUndefined();
  });
});
