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

const controls = [
  ":is(.desk, .civ-skin) .desk-chip",
  ".desk-icon",
  ".desk .desk-tool",
  ".desk .strip-pin",
  ".desk .strip-next",
  ".desk .ticker-plus",
  ".desk .ticker-go",
  ":is(.desk, .civ-skin) .wire-copy",
  ".desk .desk-body aside.desk-rail button:not(:disabled)",
  ":is(.desk, .civ-skin) .wire-media",
  ".wire-original",
  ":is(.desk, .civ-skin) .wire-replay:not(:disabled)",
];

describe.each(controls)("the desk control %s", (control) => {
  it("eases its transform over a press's 160ms", () => {
    expect(declared(topLevel, control, "transition")).toEqual([
      "transform 160ms var(--ease-out)",
    ]);
  });

  it("presses down to 0.97 while held", () => {
    expect(declared(topLevel, `${control}:active`, "transform")).toEqual([
      "scale(0.97)",
    ]);
  });

  it("shows the press without moving for a reader who asked for less motion", () => {
    expect(declared(reduced, control, "transition")).toEqual(["none"]);
    expect(declared(reduced, `${control}:active`, "transform")).toEqual([
      "none",
    ]);
    expect(declared(reduced, `${control}:active`, "filter")).toEqual([
      "brightness(0.92)",
    ]);
  });
});
