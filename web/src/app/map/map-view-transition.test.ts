import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sheet = readFileSync(join(__dirname, "map.css"), "utf8");

describe("the map pages and the browser's own navigation crossfade", () => {
  it("opts out of the default cross-document view transition", () => {
    expect(sheet).not.toContain("@view-transition");
  });

  it("leaves no navigation: auto behind, which would crossfade the whole document", () => {
    expect(sheet).not.toMatch(/navigation:\s*auto/);
  });
});
