import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GLOBE_TOKENS, globePalette } from "./palette";

const srcDir = join(import.meta.dirname, "..");

const values: Record<string, string> = {
  "--color-raised": " #121417 ",
  "--color-muted": " #8b919a ",
  "--color-amber": " #f5b842 ",
  "--color-ring": " #5b616a ",
};

describe("the globe's colors", () => {
  it("takes each one from the skin's own tokens", () => {
    const palette = globePalette((token) => values[token]);
    for (const token of GLOBE_TOKENS) {
      expect(palette[token]).toBe(values[token].trim());
    }
  });

  it("names tokens the skin has", () => {
    const skin = readFileSync(join(srcDir, "app/globals.css"), "utf8");
    for (const token of GLOBE_TOKENS) {
      expect(skin, token).toContain(`${token}:`);
    }
  });

  it("hard-codes no color of its own in the page's own styles", () => {
    const styles = readFileSync(join(srcDir, "app/globe/globe.css"), "utf8");
    expect(styles).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});
