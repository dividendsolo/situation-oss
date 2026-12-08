import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sheet = readFileSync(join(__dirname, "map.css"), "utf8");
const theme = readFileSync(join(__dirname, "..", "globals.css"), "utf8");

function blocks(css: string, header: string) {
  const found: { at: number; css: string }[] = [];
  let from = 0;
  for (;;) {
    const at = css.indexOf(header, from);
    if (at < 0) return found;
    let depth = 0;
    let end = css.indexOf("{", at);
    for (let i = end; i < css.length; i += 1) {
      if (css[i] === "{") depth += 1;
      else if (css[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    found.push({ at, css: css.slice(at, end + 1) });
    from = end + 1;
  }
}

function style(css: string, selector: string) {
  const body = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, found]) => found.trim() === selector)
    .map(([, , inner]) => inner)
    .join(";");
  return Object.fromEntries(
    body
      .split(";")
      .filter((declaration) => declaration.includes(":"))
      .map((declaration) => {
        const [name, value] = declaration.split(":");
        return [name.trim(), value.trim()];
      }),
  );
}

const closed = ".civ-skin .civ-log";
const opened = ".civ-skin .civ-desk.wire-open .civ-log";
const withoutEntrances = (css: string) => {
  const at = css.indexOf("@starting-style");
  return at < 0 ? css : css.slice(0, at);
};
const phone = blocks(sheet, "@media (max-width: 800px)").filter((block) =>
  block.css.includes(closed),
);
const reduced = blocks(sheet, "@media (prefers-reduced-motion: reduce)").filter(
  (block) => block.css.includes(closed),
);

describe("the wire sheet on a phone", () => {
  it("stays hidden until the wire chip opens it", () => {
    expect(phone).toHaveLength(1);
    const hidden = style(phone[0].css, closed);
    expect(hidden.opacity).toBe("0");
    expect(hidden.transform).toBe("translateY(16px)");
  });

  it("rises and fades over 300ms on the drawer curve", () => {
    const motion = style(phone[0].css, closed).transition;
    expect(motion).toContain("opacity 300ms var(--ease-drawer)");
    expect(motion).toContain("transform 300ms var(--ease-drawer)");
    expect(motion).not.toMatch(/transition:\s*all/);
  });

  it("takes that curve from the shared drawer token", () => {
    expect(theme).toMatch(/--ease-drawer: cubic-bezier\(0\.32, 0\.72, 0, 1\)/);
  });

  it("holds the box on screen while it leaves toward the chrome", () => {
    expect(style(phone[0].css, closed).transition).toContain(
      "display 300ms allow-discrete",
    );
  });

  it("enters from below, not at full size", () => {
    const open = style(withoutEntrances(phone[0].css), opened);
    expect(open.opacity).toBe("1");
    expect(open.transform).toBe("none");

    const entrances = blocks(phone[0].css, "@starting-style");
    expect(entrances).toHaveLength(1);
    const entrance = style(entrances[0].css, opened);
    expect(entrance.opacity).toBe("0");
    expect(entrance.transform).toBe("translateY(16px)");
  });

  it("keeps the fade and drops the rise when motion is reduced", () => {
    expect(reduced).toHaveLength(1);
    const held = style(reduced[0].css, closed);
    expect(held.transform).toBe("none");
    expect(held.opacity).toBeUndefined();

    const entrances = blocks(reduced[0].css, "@starting-style");
    expect(entrances).toHaveLength(1);
    const entrance = style(entrances[0].css, opened);
    expect(entrance.transform).toBe("none");
    expect(entrance.opacity).toBeUndefined();
  });
});
