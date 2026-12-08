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
const say = ":is(.desk, .civ-skin) .wire-copy-say";
const starting = blocks
  .filter((block) => block.selector === "@starting-style")
  .flatMap((block) => block.inner);
const reduced = blocks
  .filter(
    (block) => block.selector === "@media (prefers-reduced-motion: reduce)",
  )
  .flatMap((block) => block.inner)
  .filter((block) => block.selector === "@starting-style")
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

const flat = (value: string) => value.replace(/\s+/g, " ").trim();

describe("the copy button's COPIED confirmation", () => {
  it("is a word of its own, so a rule can hold it while it arrives", () => {
    expect(declared(blocks, say, "display")).toEqual(["inline-block"]);
  });

  it("eases its fade and its scale in over 150ms on the site's ease-out", () => {
    expect(
      declared(blocks, say, "transition").map((value) => flat(value)),
    ).toEqual([
      "opacity 150ms var(--ease-out), transform 150ms var(--ease-out)",
    ]);
  });

  it("starts at nothing and just under full size, never from nothing", () => {
    expect(declared(starting, say, "opacity")).toEqual(["0"]);
    expect(declared(starting, say, "transform")).toEqual(["scale(0.97)"]);
  });

  it("fades in place for a reader who asked for less motion", () => {
    expect(declared(reduced, say, "transform")).toEqual(["none"]);
    expect(declared(reduced, say, "transition")).toEqual([]);
  });

  it("holds the icon still on every other element of the row", () => {
    expect(
      blocks
        .flatMap((block) => names(block.selector))
        .filter((selector) => selector.includes(".wire-copy >")),
    ).toEqual([]);
    expect(
      new Set(
        blocks
          .flatMap((block) => names(block.selector))
          .filter((selector) => selector.includes(".wire-copy-say")),
      ),
    ).toEqual(new Set([say]));
  });
});

describe("the copy button itself", () => {
  it("keeps its press, its colour and its instant return to the icon", () => {
    expect(
      declared(blocks, ":is(.desk, .civ-skin) .wire-copy", "transition"),
    ).toEqual(["transform 160ms var(--ease-out)"]);
    expect(
      declared(blocks, ":is(.desk, .civ-skin) .wire-copy.copied", "color"),
    ).toEqual(["var(--color-amber)"]);
  });
});
