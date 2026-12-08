import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type Block = { selector: string; body: string; inner: Block[]; at: number };

const css = readFileSync(join(import.meta.dirname, "desk.css"), "utf8");

function parse(text: string, offset: number): Block[] {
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
        at: offset + i,
        inner: atRule ? parse(body, offset + i + 1) : [],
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

const blocks = parse(css, 0);

const names = (selector: string) =>
  selector.split(",").map((part) => part.trim());

const rulesFor = (list: Block[], selector: string): Block[] =>
  list.flatMap((block) => [
    ...(names(block.selector).includes(selector) ? [block] : []),
    ...rulesFor(block.inner, selector),
  ]);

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

const at = (selector: string) =>
  blocks.filter((block) => block.selector === selector);

const topLevel = blocks.filter((block) => !block.selector.startsWith("@"));

const menu = ".desk .wire-filter-menu";
const closed = ".desk .wire-filter-menu[hidden]";
const entering = ".desk .wire-filter-menu:not([hidden])";
const reduced = "@media (prefers-reduced-motion: reduce)";

describe("the wire source-filter menu", () => {
  it("opens from the corner of the button it hangs off", () => {
    const anchored = rulesFor(topLevel, menu).filter(
      (rule) => "transform-origin" in style(rule.body),
    );
    expect(anchored).toHaveLength(1);
    expect(style(anchored[0].body)["transform-origin"]).toBe("top right");
  });

  it("fades and scales over a dropdown's 150ms, and moves no row", () => {
    const motion = rulesFor(topLevel, menu).filter(
      (rule) => "transition" in style(rule.body),
    );
    expect(motion).toHaveLength(1);
    const transition = style(motion[0].body).transition;
    expect(transition).toMatch(/opacity 150ms var\(--ease-out\)/);
    expect(transition).toMatch(/transform 150ms var\(--ease-out\)/);
    expect(transition).toMatch(/display 150ms allow-discrete/);
    expect(transition).not.toMatch(/\ball\b/);
  });

  it("leaves the rows it filters alone", () => {
    const rows = rulesFor(topLevel, ".desk .wire-filter-item");
    expect(rows.length).toBeGreaterThan(0);
    for (const rule of rows) {
      const stale = [
        "transition",
        "animation",
        "animation-delay",
        "transform",
      ].filter((property) => property in style(rule.body));
      expect(stale).toEqual([]);
    }
  });

  it("leaves the layout while it is closed", () => {
    const state = rulesFor(topLevel, closed);
    expect(state).toHaveLength(1);
    const out = style(state[0].body);
    expect(out.display).toBe("none");
    expect(out.opacity).toBe("0");
    expect(out.transform).toBe("scale(0.97)");
  });

  it("starts from the closed state, so its first open animates too", () => {
    const from = at("@starting-style").flatMap((block) =>
      rulesFor([block], entering),
    );
    expect(from).toHaveLength(1);
    const start = style(from[0].body);
    expect(start.opacity).toBe("0");
    expect(start.transform).toBe("scale(0.97)");
  });

  it("keeps the fade and drops the scale for a reader who asked for less motion", () => {
    const quiet = at(reduced);
    expect(quiet.length).toBeGreaterThan(0);
    const entrance = rulesFor(topLevel, closed).find((rule) =>
      /scale\(0\.97\)/.test(rule.body),
    );
    expect(entrance).toBeDefined();
    const held = quiet.flatMap((block) => rulesFor(block.inner, closed));
    expect(held).toHaveLength(1);
    expect(held[0].at).toBeGreaterThan(entrance?.at ?? 0);
    expect(style(held[0].body).transform).toBe("none");
    expect(style(held[0].body).opacity).toBeUndefined();
    const start = quiet.flatMap((block) => rulesFor(block.inner, entering));
    expect(start).toHaveLength(1);
    expect(style(start[0].body).transform).toBe("none");
    expect(style(start[0].body).opacity).toBeUndefined();
  });

  it("skips the fade and the shrink for a press from the keyboard, open or closed", () => {
    const entrance = rulesFor(topLevel, closed)[0];
    const keyed = rulesFor(topLevel, ".desk .wire-filter-menu.is-keyed");
    expect(keyed).toHaveLength(1);
    expect(keyed[0].at).toBeGreaterThan(entrance.at);
    const held = style(keyed[0].body);
    expect(held.transition).toBe("none");
    expect(held.transform).toBe("none");
  });
});
