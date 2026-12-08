import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sheet = readFileSync(join(__dirname, "map.css"), "utf8");

const picker = ".map-corner-picker";
const reducedMotion = "@media (prefers-reduced-motion: reduce)";

function blocks(css: string, header: string) {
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
}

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

const held = blocks(sheet, reducedMotion).filter((block) =>
  block.css.includes(picker),
);
const insideHeld = (at: number) =>
  held.some((block) => at > block.at && at < block.at + block.css.length);
const entrances = blocks(sheet, "@starting-style").filter(
  (block) => block.css.includes(picker) && !insideHeld(block.at),
);

describe("the watch-live picker the corner button opens", () => {
  it("grows in from 0.97, faded out, out of the button it hangs above", () => {
    expect(entrances).toHaveLength(1);
    const style = declarations(bodyOf(entrances[0].css, picker));
    expect(style.opacity).toBe("0");
    expect(style.transform).toBe("scale(0.97)");
  });

  it("fades and scales for 150ms on the app's ease-out, from the bottom middle", () => {
    const style = declarations(bodyOf(sheet, picker));
    expect(style["transform-origin"]).toBe("bottom center");
    expect(style.transition).toContain("opacity 150ms var(--ease-out)");
    expect(style.transition).toContain("transform 150ms var(--ease-out)");
    expect(style.transition).not.toMatch(/\ball\b/);
  });

  it("keeps the fade and drops the scale when motion is reduced", () => {
    expect(held).toHaveLength(1);
    expect(held[0].at).toBeGreaterThan(sheet.indexOf(picker));
    const style = declarations(bodyOf(held[0].css, picker));
    expect(style.transform).toBe("none");
    expect(style.opacity).toBeUndefined();
  });
});
