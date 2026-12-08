import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type Block = { selector: string; body: string; inner: Block[] };

const css = readFileSync(join(import.meta.dirname, "desk.css"), "utf8");

function parse(text: string): Block[] {
  const blocks: Block[] = [];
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
      blocks.push({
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
  return blocks;
}

const blocks = parse(css);

const withSelector = (list: Block[], selector: string): Block[] =>
  list.flatMap((block) => [
    ...(block.selector
      .split(",")
      .map((part) => part.trim())
      .includes(selector)
      ? [block]
      : []),
    ...withSelector(block.inner, selector),
  ]);

const paused = withSelector(blocks, ".desk-paused");
const overlay = withSelector(blocks, ".desk-paused::after");

const reducedMotion = blocks.filter(
  (block) => block.selector === "@media (prefers-reduced-motion: reduce)",
);

describe("the X WIRE PAUSED bar", () => {
  it("carries no animation of its own, so nothing repaints it frame by frame", () => {
    expect(paused.length).toBeGreaterThan(0);
    for (const rule of paused) {
      expect(rule.body).not.toMatch(/animation\s*:/);
      expect(rule.body).not.toMatch(/transition\s*:/);
    }
  });

  it("lays one still tint over the bar, anchored to it", () => {
    expect(overlay).toHaveLength(1);
    const [tint] = overlay;
    expect(tint.body).toMatch(/content:\s*""/);
    expect(tint.body).toMatch(/position:\s*absolute/);
    expect(tint.body).toMatch(/inset:\s*0/);
    expect(tint.body).toMatch(/pointer-events:\s*none/);
    expect(paused.some((rule) => /position:\s*relative/.test(rule.body))).toBe(
      true,
    );
  });

  it("fills the tint with the alert colour and the inset glow", () => {
    const [tint] = overlay;
    expect(tint.body).toMatch(
      /background:\s*color-mix\(in srgb, var\(--color-alert\)/,
    );
    expect(tint.body).toMatch(
      /box-shadow:\s*inset 0 0 \d+px\s*color-mix\(in srgb, var\(--color-alert\)/,
    );
  });

  it("holds the tint still, at the opacity the bar used to end every pulse on", () => {
    const [tint] = overlay;
    expect(tint.body).toMatch(/opacity:\s*0\.7/);
    expect(tint.body).not.toMatch(/animation\s*:/);
    expect(
      blocks.some((block) => block.selector === "@keyframes desk-redpulse"),
    ).toBe(false);
    expect(css).not.toMatch(/desk-redpulse/);
  });

  it("keeps the copy above the overlay", () => {
    for (const selector of [".desk-paused-tag", ".desk-paused-note"]) {
      const rule = withSelector(blocks, selector).find((block) =>
        /z-index/.test(block.body),
      );
      expect(rule).toBeDefined();
      expect(rule?.body).toMatch(/position:\s*relative/);
      expect(rule?.body).toMatch(/z-index:\s*1/);
    }
  });

  it("needs no reduced-motion rule, because the tint never moves", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    const stopped = reducedMotion.flatMap((block) =>
      withSelector(block.inner, ".desk-paused::after"),
    );
    expect(stopped).toHaveLength(0);
  });
});
