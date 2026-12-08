import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "desk.css"), "utf8");

const rule = (count: number) =>
  new RegExp(
    `\\.desk\\.order-pending\\s+\\.panel:nth-child\\(n \\+ ${count}\\)\\s*\\{[^}]*display:\\s*none`,
  );

const blockAt = (query: string) => {
  const start = css.indexOf(`@media (${query})`);
  if (start < 0) return "";
  const next = css.indexOf("@media", start + 1);
  return css.slice(start, next < 0 ? css.length : next);
};

const hidesWithin = (query: string, count: number) =>
  rule(count).test(blockAt(query));

describe("the desk's first paint at a tablet width", () => {
  it("hides the panels past the three-panel window before the order script runs", () => {
    expect(hidesWithin("min-width: 1101px", 4)).toBe(true);
  });

  it("hides the panels past the two-panel window before the order script runs", () => {
    expect(hidesWithin("min-width: 641px) and (max-width: 1100px", 3)).toBe(
      true,
    );
  });
});
