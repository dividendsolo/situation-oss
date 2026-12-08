import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type Block = { selector: string; body: string; inner: Block[] };

const css = readFileSync(join(import.meta.dirname, "desk.css"), "utf8");

function parse(text: string): Block[] {
  const found: Block[] = [];
  let head = "";
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (char === "{") {
      let depth = 1;
      let j = i + 1;
      while (j < text.length && depth > 0) {
        if (text[j] === "{") depth += 1;
        else if (text[j] === "}") depth -= 1;
        j += 1;
      }
      const body = text.slice(i + 1, j - 1);
      const selector = head.trim();
      const atRule = selector.startsWith("@");
      found.push({
        selector,
        body: atRule ? "" : body,
        inner: atRule ? parse(body) : [],
      });
      head = "";
      i = j;
      continue;
    }
    if (char === "}") {
      head = "";
      i += 1;
      continue;
    }
    head += char;
    i += 1;
  }
  return found;
}

const blocks = parse(css);
const topLevel = blocks.filter((block) => !block.selector.startsWith("@"));
const reduced = blocks
  .filter(
    (block) => block.selector === "@media (prefers-reduced-motion: reduce)",
  )
  .flatMap((block) => block.inner);

const names = (selector: string) =>
  selector.split(/,(?![^(]*\))/).map((part) => part.trim());

const style = (body: string) =>
  Object.fromEntries(
    body
      .split(";")
      .map((declaration) => declaration.replace(/\s+/g, " ").trim())
      .filter((declaration) => declaration.includes(":"))
      .map((declaration) => [
        declaration.slice(0, declaration.indexOf(":")).trim(),
        declaration.slice(declaration.indexOf(":") + 1).trim(),
      ]),
  );

const declared = (list: Block[], selector: string, property: string) =>
  list
    .filter((block) => names(block.selector).includes(selector))
    .map((block) => style(block.body)[property])
    .filter((value) => value !== undefined);

const millis = (duration: string) =>
  duration.trim().endsWith("ms")
    ? Number.parseFloat(duration)
    : Number.parseFloat(duration) * 1000;

const button = ".desk-sound.nudge";
const animation = declared(topLevel, button, "animation")[0] ?? "";
const [name, duration, timing, beats] = animation.split(/\s+/);

describe("the desk sound button nudging a reader on first visit", () => {
  it("pulses three times inside the 300ms UI beat budget", () => {
    expect(button).toBeTruthy();
    expect(timing).toBe("ease-out");
    expect(Number.parseFloat(beats)).toBe(3);
    expect(millis(duration)).toBe(250);
    expect(millis(duration)).toBeLessThanOrEqual(300);
  });

  it("keeps the same three-beat desk-nudge bump to 1.14", () => {
    const keyframes = blocks.find(
      (block) => block.selector === "@keyframes desk-nudge",
    );
    expect(name).toBe("desk-nudge");
    expect(
      keyframes?.inner.map((frame) => style(frame.body).transform),
    ).toEqual(["scale(1.14)"]);
    expect(keyframes?.inner.map((frame) => frame.selector)).toEqual(["35%"]);
  });

  it("still points at the unset control in amber", () => {
    expect(declared(topLevel, button, "border-color")).toEqual([
      "var(--color-amber)",
    ]);
    expect(declared(topLevel, button, "color")).toEqual(["var(--color-text)"]);
  });

  it("holds still for a reader who asked for less motion", () => {
    expect(declared(reduced, button, "animation")).toEqual(["none"]);
  });
});
