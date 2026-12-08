import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import "./map.css";

const sheet = readFileSync(join(__dirname, "map.css"), "utf8");
const theme = readFileSync(join(__dirname, "..", "globals.css"), "utf8");

const atRule = (css: string, header: string) => {
  const at = css.indexOf(header);
  if (at < 0) return "";
  let depth = 0;
  for (let i = css.indexOf("{", at); i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    else if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(at, i + 1);
    }
  }
  return "";
};

const bodyOf = (css: string, selector: string) => {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) return "";
  const open = css.indexOf("{", at);
  return css.slice(open + 1, css.indexOf("}", open));
};

const declarations = (body: string) =>
  Object.fromEntries(
    body
      .split(";")
      .filter((declaration) => declaration.includes(":"))
      .map((declaration) => {
        const [name, value] = declaration.split(":");
        return [name.trim(), value.trim()];
      }),
  );

const ruleFor = (css: string, selector: string) => {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const found = rules.find(([, selectors]) =>
    selectors.split(",").some((one) => one.trim() === selector),
  );
  return found ? found[2] : "";
};

const blocks = (css: string, header: string) => {
  const found: string[] = [];
  let from = 0;
  for (;;) {
    const next = atRule(css.slice(from), header);
    if (!next) return found;
    found.push(next);
    from += css.slice(from).indexOf(next) + next.length;
  }
};

const reduced = (css: string) =>
  blocks(css, "@media (prefers-reduced-motion: reduce)").find((block) =>
    block.includes(".map-switch.opening i"),
  );

describe("the tile cover over the 2D/3D switch", () => {
  it("flips each tile away on the site's strong ease-out, fast at the start and settling at the end", () => {
    const opening = declarations(bodyOf(sheet, ".map-switch.opening i"));
    expect(opening.animation).toBe(
      "map-tile-out 200ms var(--ease-out) var(--d) both",
    );
  });

  it("takes that curve from the shared token, which is the strong ease-out", () => {
    expect(theme).toMatch(/--ease-out: cubic-bezier\(0\.23, 1, 0\.32, 1\)/);
  });

  it("leaves no ease-in curve, which starts slow at the moment the user is watching", () => {
    expect(sheet).not.toMatch(
      /cubic-bezier\(\s*0\.4,\s*0,\s*0\.7,\s*0\.2\s*\)/,
    );
  });

  it("keeps the flip itself: a half turn from flat to edge-on, fading as it goes", () => {
    const flip = atRule(sheet, "@keyframes map-tile-out");
    expect(flip).toContain("transform: perspective(300px) rotateY(0)");
    expect(flip).toContain("transform: perspective(300px) rotateY(90deg)");
    expect(flip).toContain("opacity: 1");
    expect(flip).toContain("opacity: 0");
  });

  it("fades the cover as one group in a single 200ms step when motion is reduced", () => {
    const switchReduced = reduced(sheet);
    expect(switchReduced).toBeDefined();
    expect(
      declarations(ruleFor(String(switchReduced), ".map-switch.opening i"))
        .animation,
    ).toBe("none");
    expect(
      declarations(ruleFor(String(switchReduced), ".map-switch.opening"))
        .animation,
    ).toBe("map-switch-fade 200ms reverse both");
  });

  it("closes each tile in on the site's strong ease-out, flat almost at once", () => {
    const closing = declarations(bodyOf(sheet, ".map-switch.closing i"));
    expect(closing.animation).toBe(
      "map-tile-in 200ms var(--ease-out) var(--d) both",
    );
  });

  it("closes on the same curve it opens on, from the shared token", () => {
    const closing = declarations(
      bodyOf(sheet, ".map-switch.closing i"),
    ).animation;
    const opening = declarations(
      bodyOf(sheet, ".map-switch.opening i"),
    ).animation;
    expect(closing.split(" ")[2]).toBe("var(--ease-out)");
    expect(closing.split(" ")[2]).toBe(opening.split(" ")[2]);
  });

  it("leaves no hand-typed curve on the cover, which would drift from the token", () => {
    expect(sheet).not.toContain("cubic-bezier(0.3, 0, 0.2, 1)");
  });

  it("keeps the closing flip itself: a half turn from edge-on to flat", () => {
    const flip = atRule(sheet, "@keyframes map-tile-in");
    expect(flip).toContain("transform: perspective(300px) rotateY(-90deg)");
    expect(flip).toContain("transform: perspective(300px) rotateY(0)");
  });

  it("keeps the stagger, so the closing tiles still arrive one after another", () => {
    const closing = declarations(
      bodyOf(sheet, ".map-switch.closing i"),
    ).animation;
    expect(closing).toContain("var(--d)");
    expect(closing).toContain("both");
  });
});

describe("the SWITCHING TO label over the 2D/3D switch", () => {
  it("leaves on the same strong ease-out the tiles beside it flip on", () => {
    const label = declarations(
      bodyOf(sheet, ".map-switch.opening .map-switch-label"),
    ).animation;
    const tiles = declarations(
      bodyOf(sheet, ".map-switch.opening i"),
    ).animation;
    expect(label).toBe("map-switch-label-out 200ms var(--ease-out) both");
    expect(label.split(" ")[2]).toBe(tiles.split(" ")[2]);
  });

  it("keeps the fade itself: the label still goes out to nothing", () => {
    expect(atRule(sheet, "@keyframes map-switch-label-out")).toContain(
      "opacity: 0",
    );
  });
});
