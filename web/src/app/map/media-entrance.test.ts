import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sheet = readFileSync(join(__dirname, "map-base.css"), "utf8");

const rules = (css: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: selector.trim(),
    body: body.trim(),
  }));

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

const declaring = (css: string, declaration: string) =>
  rules(css).filter((rule) => rule.body.includes(declaration));

const blocks = (css: string, header: string) => {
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
};

function targets(selector: string, classes: string[]) {
  const excluded = [...selector.matchAll(/:not\(\.([\w-]+)\)/g)].map(
    ([, name]) => name,
  );
  const positive = selector.replace(/:not\([^)]*\)/g, "");
  const required = [...positive.matchAll(/\.([\w-]+)/g)].map(
    ([, name]) => name,
  );
  return (
    required.every((name) => classes.includes(name)) &&
    excluded.every((name) => !classes.includes(name))
  );
}

const easeOut = /var\(--ease-out\)/;
const over200ms = (property: string) =>
  new RegExp(`${property} 200ms ${easeOut.source}`);
const entrance = declaring(sheet, "transform: scale(0.97)").filter((rule) =>
  rule.selector.includes(".civ-media"),
);
const opened = entrance[0]?.selector ?? "";
const onOpened = (css: string, declaration: string) =>
  declaring(css, declaration).filter((rule) => rule.selector === opened);

describe("the media box a wire row opens", () => {
  it("scales in from 0.97 and fades in from nothing", () => {
    expect(entrance).toHaveLength(1);
    const style = declarations(entrance[0].body);
    expect(style.opacity).toBe("0");
    expect(style.transform).toBe("scale(0.97)");
  });

  it("is the box, not the corner's stream", () => {
    expect(targets(opened, ["civ-media"])).toBe(true);
    expect(targets(opened, ["civ-media", "civ-corner"])).toBe(false);
  });

  it("fades and scales for 200ms on the strong ease-out, from the wire's side", () => {
    const motion = onOpened(sheet, "transition:");
    expect(motion).toHaveLength(1);
    const style = declarations(motion[0].body);
    expect(style.transition).toMatch(over200ms("opacity"));
    expect(style.transition).toMatch(over200ms("transform"));
    expect(style.transition).not.toMatch(/transition:\s*all/);
    expect(style["transform-origin"]).toBe("bottom right");
  });

  it("grows from the bottom middle on a phone", () => {
    const phone = blocks(sheet, "@media (max-width: 800px)").filter((block) =>
      block.css.includes(".civ-media"),
    );
    expect(phone).toHaveLength(1);
    const origin = onOpened(phone[0].css, "transform-origin:");
    expect(origin).toHaveLength(1);
    expect(declarations(origin[0].body)["transform-origin"]).toBe(
      "bottom center",
    );
  });

  it("keeps the fade and drops the scale when motion is reduced", () => {
    const reduced = blocks(
      sheet,
      "@media (prefers-reduced-motion: reduce)",
    ).filter((block) => block.css.includes(".civ-media"));
    expect(reduced).toHaveLength(1);
    expect(reduced[0].at).toBeGreaterThan(
      sheet.indexOf("transform: scale(0.97)"),
    );
    const held = onOpened(reduced[0].css, "transform:");
    expect(held).toHaveLength(1);
    expect(declarations(held[0].body).transform).toBe("none");
    expect(declarations(held[0].body).opacity).toBeUndefined();
  });
});
