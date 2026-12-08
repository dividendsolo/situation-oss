import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sheet = readFileSync(join(__dirname, "account.css"), "utf8");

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

const pop = rules(sheet).filter((rule) => rule.selector === ".account-pop")[0];
const closed = rules(sheet).filter(
  (rule) => rule.selector === ".account-pop[hidden]",
)[0];
const starting = blocks(sheet, "@starting-style")
  .flatMap((block) => rules(block.css))
  .filter(
    (rule) =>
      rule.selector === ".account-pop:not([hidden])" &&
      rule.body.includes("opacity"),
  );
const reduced = blocks(sheet, "@media (prefers-reduced-motion: reduce)").filter(
  (block) => block.css.includes(".account-pop"),
);

describe("the account menu the avatar opens", () => {
  it("scales out of the avatar corner, not out of thin air", () => {
    expect(pop).toBeDefined();
    const style = declarations(pop.body);
    expect(style["transform-origin"]).toBe("top right");
    expect(style.transition).toMatch(/opacity 150ms var\(--ease-out\)/);
    expect(style.transition).toMatch(/transform 150ms var\(--ease-out\)/);
    expect(style.transition).toMatch(/display 150ms allow-discrete/);
    expect(style.transition).not.toMatch(/(^|\s)all\s/);
  });

  it("fades and settles back into the avatar when it closes", () => {
    expect(closed).toBeDefined();
    const style = declarations(closed.body);
    expect(style.display).toBe("none");
    expect(style.opacity).toBe("0");
    expect(style.transform).toBe("scale(0.97)");
  });

  it("enters from a 0.97 scale and no opacity", () => {
    expect(starting).toHaveLength(1);
    const style = declarations(starting[0].body);
    expect(style.opacity).toBe("0");
    expect(style.transform).toBe("scale(0.97)");
  });

  it("keeps the fade and drops the scale when motion is reduced", () => {
    expect(reduced.length).toBeGreaterThan(0);
    const held = rules(reduced.map((block) => block.css).join(" "));
    const hiddenRule = held.filter(
      (rule) => rule.selector === ".account-pop[hidden]",
    )[0];
    expect(hiddenRule).toBeDefined();
    expect(declarations(hiddenRule.body).transform).toBe("none");
    expect(declarations(hiddenRule.body).opacity).toBeUndefined();
    const reducedStarting = reduced
      .flatMap((block) => blocks(block.css, "@starting-style"))
      .flatMap((block) => rules(block.css))
      .filter((rule) => rule.selector === ".account-pop:not([hidden])");
    expect(reducedStarting).toHaveLength(1);
    const style = declarations(reducedStarting[0].body);
    expect(style.transform).toBe("none");
    expect(style.opacity).toBeUndefined();
  });

  it("fills the revoke row while it is held, and snaps back fast", () => {
    const item = rules(sheet).filter(
      (rule) => rule.selector === ".account .account-pop .account-item",
    )[0];
    expect(item).toBeDefined();
    const row = declarations(item.body);
    expect(row.position).toBe("relative");
    expect(row.overflow).toBe("hidden");

    const fill = rules(sheet).filter(
      (rule) => rule.selector === ".account-hold",
    )[0];
    expect(fill).toBeDefined();
    const rest = declarations(fill.body);
    expect(rest.position).toBe("absolute");
    expect(rest.inset).toBe("0");
    expect(rest.background).toMatch(
      /color-mix\(in srgb, var\(--color-alert\) 22%, transparent\)/,
    );
    expect(rest["clip-path"]).toBe("inset(0 100% 0 0)");
    expect(rest.transition).toBe("clip-path 200ms var(--ease-out)");
    expect(rest["pointer-events"]).toBe("none");
    expect(rest["transition"]).not.toMatch(/(^|\s)all\s/);

    const held = rules(sheet).filter(
      (rule) => rule.selector === ".account-item.is-holding .account-hold",
    )[0];
    expect(held).toBeDefined();
    const heldStyle = declarations(held.body);
    expect(heldStyle["clip-path"]).toBe("inset(0 0 0 0)");
    expect(heldStyle.transition).toBe("clip-path 2s linear");
  });

  it("keeps the hold and drops the clip when motion is reduced", () => {
    const held = rules(
      blocks(sheet, "@media (prefers-reduced-motion: reduce)")
        .filter((block) => block.css.includes(".account-hold"))
        .map((block) => block.css)
        .join(" "),
    );
    const fill = held.filter((rule) => rule.selector === ".account-hold")[0];
    expect(fill).toBeDefined();
    const rest = declarations(fill.body);
    expect(rest["clip-path"]).toBe("none");
    expect(rest.opacity).toBe("0");
    expect(rest.transition).toBe("opacity 200ms var(--ease-out)");

    const holding = held.filter(
      (rule) => rule.selector === ".account-item.is-holding .account-hold",
    )[0];
    expect(holding).toBeDefined();
    const heldStyle = declarations(holding.body);
    expect(heldStyle.opacity).toBe("1");
    expect(heldStyle.transition).toBe("opacity 2s linear");
  });

  it("never staggers the menu items", () => {
    const items = rules(sheet).filter((rule) =>
      rule.selector.includes(".account-item"),
    );
    for (const item of items) {
      expect(item.body).not.toMatch(/transition-delay/);
      expect(item.body).not.toMatch(/animation-delay/);
    }
  });
});

const ruleIn = (css: string, selector: string) => {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return undefined;
  return css.slice(start + selector.length + 2, css.indexOf("}", start)).trim();
};

const startsFor = (selector: string) =>
  blocks(sheet, "@starting-style")
    .map((block) => ({ at: block.at, body: ruleIn(block.css, selector) }))
    .filter((found): found is { at: number; body: string } =>
      Boolean(found.body),
    );

const keyRule = ruleIn(sheet, ".account-key");
const keyStarts = startsFor(".account-key");
const keyEntry = keyStarts.filter((found) => found.body.includes("opacity"))[0];
const keyQuiet = keyStarts.filter(
  (found) => !found.body.includes("opacity"),
)[0];
const keyQuietBlock = blocks(
  sheet,
  "@media (prefers-reduced-motion: reduce)",
).filter((block) => block.css.includes(".account-key"));

describe("the key a person has just made with Connect an agent", () => {
  it("bridges in on the 200ms ease-out instead of landing flat", () => {
    expect(keyRule).toBeDefined();
    const style = declarations(keyRule ?? "");
    expect(style.color).toBe("var(--a-amber)");
    expect(style.transition).toMatch(/opacity 200ms var\(--ease-out\)/);
    expect(style.transition).toMatch(/transform 200ms var\(--ease-out\)/);
    expect(style.transition).not.toMatch(/(^|\s)all(\s|$)/);
  });

  it("grows from the corner the pressed row stood in, not out of thin air", () => {
    expect(declarations(keyRule ?? "")["transform-origin"]).toBe("top left");
  });

  it("starts faded and slightly small, so the first paint animates too", () => {
    expect(keyEntry).toBeDefined();
    const style = declarations(keyEntry?.body ?? "");
    expect(style.opacity).toBe("0");
    expect(style.transform).toBe("scale(0.97)");
  });

  it("keeps the fade and drops the scale for a reader who asked for less motion", () => {
    expect(keyQuiet).toBeDefined();
    const style = declarations(keyQuiet?.body ?? "");
    expect(style.transform).toBe("none");
    expect(style.opacity).toBeUndefined();
    expect(keyQuietBlock).toHaveLength(1);
    expect(keyQuietBlock[0].at).toBeGreaterThan(keyEntry?.at ?? 0);
  });

  it("leaves the menu rows themselves still, so one entrance never stacks on another", () => {
    const rows = rules(sheet).filter((rule) =>
      rule.selector.startsWith(".account .account-pop .account-item"),
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.body).not.toMatch(/transition:/);
      expect(row.body).not.toMatch(/transform-origin/);
    }
  });
});
