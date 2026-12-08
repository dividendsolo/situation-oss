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
const startingStyle = at("@starting-style");
const reduced = at("@media (prefers-reduced-motion: reduce)");

const chip = ".desk .went-live";
const pressed = `${chip}:active`;

describe("the went-live chip", () => {
  it("fades and scales onto the video over a notice's 200ms", () => {
    const motion = rulesFor(topLevel, chip).filter(
      (rule) => "transition" in style(rule.body),
    );
    expect(motion).toHaveLength(1);
    const transition = style(motion[0].body).transition;
    expect(transition).toMatch(/opacity 200ms var\(--ease-out\)/);
    expect(transition).toMatch(/transform 200ms var\(--ease-out\)/);
    expect(transition).not.toMatch(/\ball\b/);
  });

  it("grows out of its bottom edge and holds its centring offset", () => {
    const rules = rulesFor(topLevel, chip);
    const origin = rules.filter(
      (rule) => "transform-origin" in style(rule.body),
    );
    expect(origin).toHaveLength(1);
    expect(style(origin[0].body)["transform-origin"]).toBe("bottom center");
    expect(style(rules[0].body).transform).toBe("translateX(-50%)");
  });

  it("starts below its resting state, so its first frame animates too", () => {
    expect(startingStyle.length).toBeGreaterThan(0);
    const from = startingStyle.flatMap((block) => rulesFor([block], chip));
    expect(from).toHaveLength(1);
    const start = style(from[0].body);
    expect(start.opacity).toBe("0");
    expect(start.transform).toBe("translateX(-50%) scale(0.97)");
  });

  it("presses in while held, without sliding off centre", () => {
    const held = rulesFor(topLevel, pressed);
    expect(held).toHaveLength(1);
    const press = style(held[0].body);
    expect(press.transform).toBe("translateX(-50%) scale(0.97)");
    expect(press.transition).toBe("transform 160ms var(--ease-out)");
  });

  it("keeps the fade and drops the scale for a reader who asked for less motion", () => {
    expect(reduced.length).toBeGreaterThan(0);
    const from = reduced.flatMap((block) => rulesFor(block.inner, chip));
    expect(from).toHaveLength(1);
    expect(style(from[0].body).transform).toBe("translateX(-50%)");
    expect(style(from[0].body).opacity).toBeUndefined();
    const held = reduced.flatMap((block) => rulesFor(block.inner, pressed));
    expect(held).toHaveLength(1);
    expect(style(held[0].body).transform).toBe("translateX(-50%)");
    expect(style(held[0].body).filter).toBe("brightness(0.92)");
  });
});
