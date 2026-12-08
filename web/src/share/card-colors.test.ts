import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CARD_COLORS } from "./card-colors";

const theme = readFileSync(join(__dirname, "../app/globals.css"), "utf8");

describe("CARD_COLORS", () => {
  for (const [name, value] of Object.entries(CARD_COLORS)) {
    it(`${name} matches --color-${name} in globals.css`, () => {
      expect(theme).toMatch(new RegExp(`--color-${name}:\\s*${value};`, "i"));
    });
  }
});
