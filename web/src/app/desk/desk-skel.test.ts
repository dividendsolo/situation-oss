import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import "./desk.css";

const src = join(__dirname, "..", "..");
const thisFile = join(__dirname, "desk-skel.test.ts");
const SOURCE = /\.(ts|tsx|js|jsx|mjs|css)$/;
const SKELETON = /skel-bar|strip-skel|wire-skel|desk-skel/;

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return SOURCE.test(entry.name) ? [path] : [];
  });
}

const desk = readFileSync(join(__dirname, "desk.css"), "utf8");

describe("the desk's loading skeleton", () => {
  it("leaves no skeleton rule in the desk stylesheet", () => {
    expect(desk).not.toMatch(SKELETON);
  });

  it("is named nowhere else in the app's source", () => {
    const named = walk(src).filter(
      (path) => path !== thisFile && SKELETON.test(readFileSync(path, "utf8")),
    );

    expect(named).toEqual([]);
  });
});
