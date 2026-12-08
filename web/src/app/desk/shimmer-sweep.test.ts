import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "desk.css"), "utf8").replace(
  /\s+/g,
  " ",
);

const declarations = (text: string) =>
  Object.fromEntries(
    text
      .slice(text.indexOf("{") + 1, text.lastIndexOf("}"))
      .split(";")
      .map((declaration) => declaration.trim())
      .filter((declaration) => declaration.includes(":"))
      .map((declaration) => [
        declaration.slice(0, declaration.indexOf(":")).trim(),
        declaration.slice(declaration.indexOf(":") + 1).trim(),
      ]),
  );

const ruleFrom = (selector: string, from = 0) => {
  const at = css.indexOf(selector, from);
  const open = at < 0 ? -1 : css.indexOf("{", at);
  if (open < 0) return { at, style: {} as Record<string, string> };
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    if (css[i] === "}") {
      depth -= 1;
      if (depth === 0)
        return { at, style: declarations(css.slice(open, i + 1)) };
    }
  }
  return { at, style: {} as Record<string, string> };
};

const frames = (name: string) => {
  const at = css.indexOf(`@keyframes ${name} {`);
  if (at < 0) return "";
  let depth = 0;
  for (let i = at + `@keyframes ${name} `.length; i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(at, i + 1);
    }
  }
  return "";
};

const millis = (duration: string) =>
  duration.endsWith("ms")
    ? Number.parseFloat(duration)
    : Number.parseFloat(duration) * 1000;

const sweep = ruleFrom(".desk-shimmer span");
const [sweepName, sweepDuration, sweepCurve, sweepCount, sweepFill] = (
  sweep.style.animation ?? ""
).split(" ");

const quietAt = css.indexOf("@media (prefers-reduced-motion: reduce) {");
const quietSweep = ruleFrom(".desk-shimmer span", quietAt);

describe("the fresh-deploy sweep under the masthead", () => {
  it("sweeps once in 250ms, inside the 300ms UI budget", () => {
    expect(sweep.at).toBeGreaterThan(-1);
    expect(sweep.style.animation).toBe("desk-shimmer 250ms ease-in-out 1 both");
    expect(sweepName).toBe("desk-shimmer");
    expect(millis(sweepDuration ?? "0ms")).toBe(250);
    expect(millis(sweepDuration ?? "0ms")).toBeLessThanOrEqual(300);
  });

  it("keeps the same curve and plays once with its start state held", () => {
    expect(sweepCurve).toBe("ease-in-out");
    expect(sweepCount).toBe("1");
    expect(sweepFill).toBe("both");
  });

  it("keeps the sweep running from the left edge to the right", () => {
    const keyframes = frames("desk-shimmer");
    expect(keyframes).toContain("from { transform: translateX(-100%); }");
    expect(keyframes).toContain("to { transform: translateX(100%); }");
  });

  it("still turns the sweep off for a reader who asked for less motion", () => {
    expect(quietAt).toBeGreaterThan(sweep.at);
    expect(quietSweep.at).toBeGreaterThan(quietAt);
    expect(quietSweep.style.animation).toBe("none");
  });
});
