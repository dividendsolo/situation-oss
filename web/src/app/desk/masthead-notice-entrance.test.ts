import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NOTICE_FADE_MS } from "./behaviour/mast";

const css = readFileSync(join(import.meta.dirname, "desk.css"), "utf8").replace(
  /\s+/g,
  " ",
);

const rule = (selector: string, from = 0) => {
  const start = css.indexOf(`${selector} {`, from);
  if (start < 0) return undefined;
  return css.slice(start + selector.length + 2, css.indexOf("}", start));
};

const style = (body: string | undefined) =>
  Object.fromEntries(
    (body ?? "")
      .split(";")
      .map((declaration) => declaration.trim())
      .filter((declaration) => declaration.includes(":"))
      .map((declaration) => [
        declaration.slice(0, declaration.indexOf(":")).trim(),
        declaration.slice(declaration.indexOf(":") + 1).trim(),
      ]),
  );

const millis = (duration: string) =>
  duration.endsWith("ms")
    ? Number.parseFloat(duration)
    : Number.parseFloat(duration) * 1000;

const notices = ".desk .notice-item";
const noticesAt = css.indexOf(`${notices} {`);
const entry = style(rule(notices, noticesAt));
const entryMs = millis(
  (entry.transition?.match(/opacity (\S+)/) ?? [])[1] ?? "0ms",
);
const exitMs = millis(
  (style(rule(`${notices}.fading`))?.transition?.match(/opacity (\S+)/) ??
    [])[1] ?? "0ms",
);

const quietAt = css.lastIndexOf("@media (prefers-reduced-motion: reduce) {");
const entryStartAt = css.indexOf("@starting-style {", noticesAt);
const entryStart = style(rule(notices, entryStartAt));
const quietStart = style(rule(notices, quietAt));

describe("a masthead notice arriving on the desk", () => {
  it("bridges in on the 200ms ease-out instead of cutting", () => {
    expect(noticesAt).toBeGreaterThan(-1);
    expect(noticesAt).toBeLessThan(quietAt);
    expect(entry.transition).toMatch(/opacity 200ms var\(--ease-out\)/);
    expect(entry.transition).toMatch(/transform 200ms var\(--ease-out\)/);
    expect(entry.transition).not.toMatch(/\ball\b/);
    expect(entry.animation).toBeUndefined();
  });

  it("grows from its left edge, where the row of notices starts", () => {
    expect(entry["transform-origin"]).toBe("left center");
  });

  it("starts faded and slightly small, so the first paint animates too", () => {
    expect(entryStartAt).toBeGreaterThan(noticesAt);
    expect(entryStartAt).toBeLessThan(quietAt);
    expect(entryStart?.opacity).toBe("0");
    expect(entryStart?.transform).toBe("scale(0.97)");
  });

  it("keeps its own slower fade on the way out", () => {
    const exit = style(rule(`${notices}.fading`));
    expect(exit.opacity).toBe("0");
    expect(exit.animation).toBeUndefined();
    expect(exit.transition).toMatch(/^opacity \S+ var\(--ease-out\)$/);
    expect(exit.transition).not.toContain("transform");
    expect(exitMs).toBeGreaterThan(entryMs);
    expect(entryMs).toBe(200);
  });

  it("leaves on the desk's own ease-out curve, not the weak built-in ease", () => {
    const exit = style(rule(`${notices}.fading`));
    expect(exit.transition).toContain("var(--ease-out)");
    expect(exit.transition).not.toMatch(/(^|\s)ease(\s|$)/);
  });

  it("clears in the desk's own 250ms instead of five times the 300ms budget", () => {
    expect(exitMs).toBe(250);
    expect(exitMs).toBeLessThanOrEqual(300);
  });

  it("waits exactly its fade before taking the notice off the desk", () => {
    expect(NOTICE_FADE_MS).toBe(exitMs);
  });

  it("keeps the fade and drops the scale for a reader who asked for less motion", () => {
    expect(quietAt).toBeGreaterThan(entryStartAt);
    expect(quietStart?.transform).toBe("none");
    expect(quietStart?.opacity).toBeUndefined();
  });
});
