import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "desk.css"), "utf8");

const blockFor = (selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const found = new RegExp(`(?:^|[},])\\s*${escaped}\\s*\\{([^{}]*)\\}`).exec(
    css,
  );
  if (!found) throw new Error(`no rule for ${selector}`);
  return found[1];
};

const declared = (selector: string, property: string) =>
  blockFor(selector)
    .split(";")
    .map((declaration) => declaration.replace(/\s+/g, " ").trim())
    .filter((declaration) => declaration.startsWith(`${property}:`))
    .map((declaration) => declaration.slice(property.length + 1).trim());

describe("the markets strip's row of tiles", () => {
  it("drops a tile that does not fit out of the row instead of drawing it partway", () => {
    expect(declared(".strip-items", "flex-wrap")).toEqual(["wrap"]);
    expect(declared(".strip-items", "overflow")).toEqual(["hidden"]);
  });

  it("keeps every tile on the row the full height of the strip", () => {
    expect(declared(".desk .tile", "height")).toEqual(["100%"]);
  });

  it("leaves MY TICKERS one line that scrolls, because the reader picked those", () => {
    const tickers = ".desk .strip-page-tickers .strip-items";
    expect(declared(tickers, "flex-wrap")).toEqual(["nowrap"]);
    expect(declared(tickers, "overflow-x")).toEqual(["auto"]);
  });
});
