import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type Block = { selector: string; body: string; inner: Block[] };

const css = readFileSync(join(__dirname, "map.css"), "utf8");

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
const media = (header: string) =>
  blocks.find((block) => block.selector === header)?.inner ?? [];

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

const desktop = media("@media (min-width: 801px)");
const shortened = media("@media (prefers-reduced-motion: reduce)");
const shown = ".civ-skin .civ-stats-panel:not([hidden]) ~ .civ-map";

describe("the home and zoom buttons when the stats panel opens", () => {
  it("rides the panel's 312px with translate, so left never leaves its rest", () => {
    expect(declared(desktop, `${shown} .civ-home`, "left")).toEqual(["12px"]);
    expect(declared(desktop, `${shown} .civ-home`, "translate")).toEqual([
      "312px 0",
    ]);
    expect(declared(desktop, `${shown} .civ-zoom`, "left")).toEqual(["50px"]);
    expect(declared(desktop, `${shown} .civ-zoom`, "translate")).toEqual([
      "312px 0",
    ]);
  });

  it("eases the translate on the panel's own 200ms, and leaves transform for the press", () => {
    expect(declared(topLevel, ".civ-skin .civ-home", "transition")).toEqual([
      "transform 160ms var(--ease-out), translate 200ms var(--ease-out)",
    ]);
    expect(declared(topLevel, ".civ-skin .civ-zoom", "transition")).toEqual([
      "translate 200ms var(--ease-out)",
    ]);
  });

  it("arrives in one frame for a reader who asked for less motion", () => {
    expect(declared(shortened, ".civ-skin .civ-home", "transition")).toEqual([
      "none",
    ]);
    expect(declared(shortened, ".civ-skin .civ-zoom", "transition")).toEqual([
      "none",
    ]);
  });
});
