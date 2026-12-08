import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sheet = readFileSync(join(__dirname, "data.css"), "utf8");
const globals = readFileSync(join(__dirname, "../globals.css"), "utf8");

const token = "--ease-out";
const strongEaseOut = /cubic-bezier\(\s*0\.23,\s*1,\s*0\.32,\s*1\s*\)/;

const style = (css: string, selector: string) =>
  Object.fromEntries(
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, found]) => found.trim().replace(/\s+/g, " ") === selector)
      .flatMap(([, , inner]) =>
        inner
          .split(";")
          .filter((declaration) => declaration.includes(":"))
          .map((declaration) => {
            const [name, value] = declaration.split(":");
            return [name.trim(), value.trim().replace(/\s+/g, " ")];
          }),
      ),
  );

const motion = "@media (prefers-reduced-motion: reduce)";

const reduced = (() => {
  const at = sheet.indexOf(motion);
  if (at < 0) return undefined;
  let depth = 0;
  for (let i = sheet.indexOf("{", at); i < sheet.length; i += 1) {
    if (sheet[i] === "{") depth += 1;
    else if (sheet[i] === "}") {
      depth -= 1;
      if (depth === 0) return sheet.slice(at, i + 1);
    }
  }
  return undefined;
})();

const still =
  reduced === undefined ? sheet : sheet.slice(0, sheet.indexOf(motion));

const pitch = ".data-pitch";
const content = ".data-pitch::details-content";
const open = ".data-pitch[open]::details-content";

describe("the data page's journalist pitch", () => {
  it("keeps the draft collapsed and out of sight until it is opened", () => {
    expect(style(still, pitch)["interpolate-size"]).toBe("allow-keywords");
    const closed = style(still, content);
    expect(closed.height).toBe("0");
    expect(closed.overflow).toBe("clip");
    expect(closed.opacity).toBe("0");
  });

  it("opens and closes the draft over a quarter second, on the desk's own ease", () => {
    expect(globals).toMatch(new RegExp(`${token}:\\s*${strongEaseOut.source}`));
    const transition = style(still, content).transition;
    expect(transition).toContain(`height 250ms var(${token})`);
    expect(transition).toContain(`opacity 200ms var(${token})`);
    expect(transition).toContain("content-visibility 250ms allow-discrete");
    expect(transition).not.toMatch(/\ball\b/);
    expect(transition).not.toMatch(/\bease-in\b/);
  });

  it("rests at its full height and its full light once the draft is open", () => {
    const shown = style(still, open);
    expect(shown.height).toBe("auto");
    expect(shown.opacity).toBe("1");
    expect(shown.transition).toBeUndefined();
  });

  it("keeps the fade and drops the height for a reader who asks for less motion", () => {
    expect(reduced).toBeDefined();
    const held = style(reduced ?? "", content);
    expect(held.transition).toContain(`opacity 200ms var(${token})`);
    expect(held.transition).toContain(
      "content-visibility 200ms allow-discrete",
    );
    expect(held.transition).not.toContain("height");
    expect(held.height).toBeUndefined();
  });
});
