import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import "./landing.css";

const css = readFileSync(
  fileURLToPath(new URL("./landing.css", import.meta.url)),
  "utf8",
);

const selectorsOf = (sheet: string) =>
  [...sheet.matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap((rule) =>
    rule[1].split(",").map((selector) => selector.trim()),
  );

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const ruleBody = (sheet: string, selector: string) =>
  sheet.match(
    new RegExp(`(?:^|[{}])\\s*${literal(selector)}\\s*\\{([^{}]*)\\}`),
  )?.[1] ?? "";

const atBlocks = (sheet: string, head: string) => {
  const found: string[] = [];
  for (let start = sheet.indexOf(`${head} {`); start >= 0; ) {
    const open = sheet.indexOf("{", start);
    let depth = 0;
    let i = open;
    for (; i < sheet.length; i += 1) {
      if (sheet[i] === "{") depth += 1;
      else if (sheet[i] === "}" && --depth === 0) break;
    }
    found.push(sheet.slice(open + 1, i));
    start = sheet.indexOf(`${head} {`, i);
  }
  return found.join("\n}\n");
};

type Box = { tag: string; classes: string[] };

const compoundMatches = (compound: string, box: Box, hovered: boolean) => {
  const parts = compound.match(/^([a-z]+)?((?:\.[\w-]+)*)((?::[\w-]+)*)$/);
  if (!parts) return false;
  const [, tag, classes, pseudos] = parts;
  if (tag && tag !== box.tag) return false;
  const wanted = classes.split(".").filter(Boolean);
  if (!wanted.every((name) => box.classes.includes(name))) return false;
  const states = pseudos.split(":").filter(Boolean);
  return states.every((state) => state === "hover" && hovered);
};

const selectorMatches = (selector: string, path: Box[], hovered: boolean) => {
  const compounds = selector.split(/\s+/);
  const target = compounds.pop();
  if (!target || !compoundMatches(target, path[path.length - 1], hovered)) {
    return false;
  }
  let depth = path.length - 2;
  for (const compound of compounds.reverse()) {
    while (depth >= 0 && !compoundMatches(compound, path[depth], hovered)) {
      depth -= 1;
    }
    if (depth < 0) return false;
    depth -= 1;
  }
  return true;
};

const specificity = (selector: string) => [
  (selector.match(/[.:][\w-]+/g) ?? []).length,
  (selector.match(/(?:^|\s)[a-z]+/g) ?? []).length,
];

const winningColour = (sheet: string, path: Box[], hovered: boolean) => {
  let best: { rank: number[]; colour: string } | undefined;
  for (const rule of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const colour = rule[2].match(/(?<![-\w])color:\s*([^;]+);/)?.[1].trim();
    if (!colour) continue;
    for (const selector of rule[1].split(",").map((part) => part.trim())) {
      if (!selectorMatches(selector, path, hovered)) continue;
      const rank = specificity(selector);
      const beats =
        !best ||
        rank[0] > best.rank[0] ||
        (rank[0] === best.rank[0] && rank[1] >= best.rank[1]);
      if (beats) best = { rank, colour };
    }
  }
  return best?.colour;
};

describe("landing.css", () => {
  it("the header's map button reads in the ground colour on amber, at rest and on hover, like the hero's", () => {
    const site = { tag: "div", classes: ["site"] };
    const header: Box[] = [
      site,
      { tag: "header", classes: ["site-head"] },
      { tag: "nav", classes: ["site-nav", "site-mono"] },
      { tag: "a", classes: ["site-hide-sm", "site-cta", "is-sm"] },
    ];
    const hero: Box[] = [site, { tag: "a", classes: ["site-cta"] }];
    for (const hovered of [false, true]) {
      expect(winningColour(css, hero, hovered)).toBe("var(--s-ground)");
      expect(winningColour(css, header, hovered)).toBe("var(--s-ground)");
    }
  });

  it("the header's plain nav links stay muted", () => {
    const link: Box[] = [
      { tag: "div", classes: ["site"] },
      { tag: "header", classes: ["site-head"] },
      { tag: "nav", classes: ["site-nav", "site-mono"] },
      { tag: "a", classes: ["site-hide-sm", "site-navlink"] },
    ];
    expect(winningColour(css, link, false)).toBe("var(--s-muted)");
  });

  it("the footer's link colours reach only the legal nav, so the share buttons and the CTA keep their own", () => {
    const footerAnchors = selectorsOf(css).filter((selector) =>
      /\.site-foot\b.*\sa(:[\w-]+)?$/.test(selector),
    );
    expect(footerAnchors.length).toBeGreaterThan(0);
    for (const selector of footerAnchors) {
      expect(selector).toMatch(/\.site-foot\s+nav\s+a/);
    }
  });

  it("the wire headline and the sub's bold run carry their weight, from the skin's own values", () => {
    for (const selector of ["\\.site-lede strong", "\\.brief-lines \\.what"]) {
      const rule = css.match(new RegExp(`${selector}\\s*\\{([^}]*)\\}`));
      expect(rule?.[1], selector).toMatch(/font-weight:\s*700/);
      expect(rule?.[1], selector).not.toMatch(/#[0-9a-f]{3,8}/i);
    }
  });

  it("an outline link is drawn amber like an outline button, above the page's plain link colour", () => {
    const outline = selectorsOf(css).filter((selector) =>
      /^\.site \.site-outline$/.test(selector),
    );
    expect(outline).toHaveLength(1);
    const rule = css.match(/\.site \.site-outline\s*\{([^}]*)\}/);
    expect(rule?.[1]).toMatch(/color:\s*var\(--s-amber\)/);
  });

  it("no text on the landing page is set under the 16px reading floor, at any width", () => {
    const sizes = [...css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map(
      (match) => Number(match[1]),
    );
    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes.filter((size) => size < 16)).toEqual([]);
  });

  it("the free-week pane that comes in fades and scales from 0.97 over 200ms, and the one that goes leaves at once", () => {
    const pane = ruleBody(css, ".brief-pane");
    expect(pane).toMatch(/opacity 200ms var\(--ease-out\)/);
    expect(pane).toMatch(/transform 200ms var\(--ease-out\)/);
    expect(pane).not.toMatch(/\ball\b|allow-discrete/);
    expect(ruleBody(css, ".brief-pane[hidden]")).toMatch(/display:\s*none/);
    const start = ruleBody(atBlocks(css, "@starting-style"), ".brief-pane");
    expect(start).toMatch(/opacity:\s*0;/);
    expect(start).toMatch(/transform:\s*scale\(0\.97\)/);
  });

  it("a reader who asked for less motion keeps the pane's fade and loses its scale", () => {
    const quiet = atBlocks(css, "@media (prefers-reduced-motion: reduce)");
    const start = ruleBody(atBlocks(quiet, "@starting-style"), ".brief-pane");
    expect(start).toMatch(/transform:\s*none/);
    expect(start).not.toMatch(/opacity/);
  });

  it("the proof wall sets the review and the still side by side, one over the other on a phone, and the count rides the heading", () => {
    const wall = ruleBody(css, ".brief-proof-wall");
    expect(wall).toMatch(/display:\s*grid/);
    expect(wall).toMatch(
      /grid-template-columns:\s*minmax\(0, 2fr\) minmax\(0, 3fr\)/,
    );
    const phone = ruleBody(
      atBlocks(css, "@media (max-width: 860px)"),
      ".brief-proof-wall",
    );
    expect(phone).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\);/);
    expect(css).not.toMatch(/\.brief-proof-number\b/);
    expect(css).not.toMatch(/\.brief-proof-say\b/);
  });

  it("the scroll hint leaves on the site's ease-out, at the story's own 200ms", () => {
    const hint = ruleBody(css, ".brief-hint");
    expect(hint).toMatch(/transition:\s*opacity 200ms var\(--ease-out\)/);
    expect(ruleBody(css, ".brief-hint.is-gone")).toMatch(/opacity:\s*0/);
  });

  it("the monitor's stat cells take the width their words need and the row wraps whole cells, with no box for a reading of zero", () => {
    const row = ruleBody(css, ".brief-stats");
    expect(row).toMatch(/display:\s*flex/);
    expect(row).toMatch(/flex-wrap:\s*wrap/);
    const cell = ruleBody(css, ".brief-stats > span");
    expect(cell).toMatch(/flex:\s*1 1 auto/);
    expect(cell).not.toMatch(/white-space:\s*nowrap/);
    expect(css).not.toMatch(/\.brief-stat-empty/);
  });

  it("the share button's answer is a word of its own that eases in over 150ms, so the swap has a bridge", () => {
    const say = ruleBody(css, ".site-copy-say");
    expect(say).toMatch(/display:\s*inline-block/);
    expect(say.replace(/\s+/g, " ")).toMatch(
      /transition: opacity 150ms var\(--ease-out\), transform 150ms var\(--ease-out\)/,
    );
  });

  it("the share button's word starts just under its full size and out of sight", () => {
    const start = ruleBody(atBlocks(css, "@starting-style"), ".site-copy-say");
    expect(start).toMatch(/opacity:\s*0;/);
    expect(start).toMatch(/transform:\s*scale\(0\.97\)/);
  });

  it("the share button's word fades in place for a reader who asked for less motion", () => {
    const quiet = atBlocks(css, "@media (prefers-reduced-motion: reduce)");
    const start = ruleBody(
      atBlocks(quiet, "@starting-style"),
      ".site-copy-say",
    );
    expect(start).toMatch(/transform:\s*none/);
    expect(start).not.toMatch(/opacity/);
  });

  it("the header's clocks give way before the nav and its map link can drop under the wordmark at 1440 wide: the spares go first, then the rest", () => {
    const mediaHeads = [...css.matchAll(/@media[^{]+\{/g)].map((match) =>
      match[0].slice(0, -1).trim(),
    );
    const hiddenBelow = (selector: string) =>
      mediaHeads
        .filter((head) =>
          /display:\s*none/.test(ruleBody(atBlocks(css, head), selector)),
        )
        .map((head) => Number(head.match(/max-width:\s*(\d+)px/)?.[1]));

    const spares = hiddenBelow(".site .site-clocks > span:nth-child(n + 3)");
    const all = hiddenBelow(".site .site-clocks");
    expect(spares).toHaveLength(1);
    expect(all).toHaveLength(1);
    expect(spares[0]).toBeGreaterThanOrEqual(1440);
    expect(all[0]).toBeGreaterThanOrEqual(920);
    expect(all[0]).toBeLessThan(spares[0]);
  });
});
