import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import "@/app/desk/desk.css";
import "./map-frame.css";

const app = join(__dirname, "..", "..");
const thisFile = join(__dirname, "wire-translation.test.ts");
const SOURCE = /\.(ts|tsx|js|jsx|mjs|css)$/;

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return SOURCE.test(entry.name) ? [path] : [];
  });
}

const frame = readFileSync(join(__dirname, "map-frame.css"), "utf8");
const desk = readFileSync(join(__dirname, "../desk/desk.css"), "utf8");

describe("the wire row's translation", () => {
  it("is gone from the map frame stylesheet", () => {
    expect(frame).not.toMatch(/wire-tr/);
  });

  it("is gone from the desk stylesheet", () => {
    expect(desk).not.toMatch(/wire-tr/);
  });

  it("is named nowhere else in the app's source", () => {
    const named = walk(app).filter(
      (path) => path !== thisFile && /wire-tr/.test(readFileSync(path, "utf8")),
    );

    expect(named).toEqual([]);
  });
});
