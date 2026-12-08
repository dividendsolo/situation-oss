import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const HERE = import.meta.dirname;

type Sheet = { sheet: string; prefix: "desk" | "clock" };

const SHEETS: Sheet[] = [
  { sheet: "desk/desk.css", prefix: "desk" },
  { sheet: "clock/clock.css", prefix: "clock" },
];

const read = ({ sheet }: Sheet) => readFileSync(join(HERE, sheet), "utf8");

const bodyOf = (css: string, selector: string) => {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no rule for ${selector}`);
  const open = css.indexOf("{", at);
  return css.slice(open + 1, css.indexOf("}", open));
};

const atRuleBodies = (css: string, query: string) => {
  const bodies: string[] = [];
  let from = 0;
  for (;;) {
    const at = css.indexOf(query, from);
    if (at < 0) return bodies;
    let depth = 0;
    const open = css.indexOf("{", at);
    let i = open;
    for (; i < css.length; i += 1) {
      if (css[i] === "{") depth += 1;
      else if (css[i] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    bodies.push(css.slice(open + 1, i));
    from = i;
  }
};

describe.each(SHEETS)("the scope mark in $sheet", (entry: Sheet) => {
  const { prefix } = entry;
  const css = read(entry);
  const reduced = atRuleBodies(css, "@media (prefers-reduced-motion: reduce)");

  it("sweeps in place, with no animation on the sweep", () => {
    expect(bodyOf(css, `.${prefix}-scope-sweep`)).not.toMatch(/animation/);
  });

  it("leaves the blips still, with no animation and no delay", () => {
    for (const blip of ["b0", "b1", "b2", "b3"]) {
      expect(bodyOf(css, `.${prefix}-scope-blip.${blip}`)).not.toMatch(
        /animation/,
      );
    }
  });

  it("carries neither keyframe, so nothing loops", () => {
    expect(css).not.toMatch(
      new RegExp(`@keyframes\\s+${prefix}-(sweep|blip)\\b`),
    );
    expect(css).not.toMatch(new RegExp(`${prefix}-(sweep|blip)\\s+\\d`));
  });

  it("shows the first blip by default, as the reduced-motion reader saw it", () => {
    expect(bodyOf(css, `.${prefix}-scope-blip.b0`)).toMatch(/opacity:\s*1/);
  });

  it("keeps no reduced-motion block for a mark that no longer moves", () => {
    for (const block of reduced) {
      expect(block).not.toMatch(new RegExp(`${prefix}-scope`));
    }
  });
});
