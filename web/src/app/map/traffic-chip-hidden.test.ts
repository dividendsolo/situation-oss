import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const skin = readFileSync(join(__dirname, "map.css"), "utf8");

describe("the map's AIRLINERS ALOFT chip", () => {
  it("goes when the client marks it hidden, though the skin lays a chip out as a box", () => {
    expect(skin).toMatch(
      /\.civ-skin \.map-chip\s*\{[^}]*display:\s*inline-flex/,
    );
    expect(skin).toMatch(
      /\.civ-skin \.map-chip\[hidden\]\s*\{[^}]*display:\s*none/,
    );
  });
});
