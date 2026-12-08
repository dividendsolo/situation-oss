import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FEATURE_KEYS, MAIL_KEYS, SERVER_KEYS } from "./env";

const example = readFileSync(
  fileURLToPath(new URL("../../../.env.example", import.meta.url)),
  "utf8",
);

const lines = example
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line.length > 0);

const keys = lines.map((line) => line.slice(0, line.indexOf("=")));
const values = lines.map((line) => line.slice(line.indexOf("=") + 1));
const readKeys = [...SERVER_KEYS, ...MAIL_KEYS, ...FEATURE_KEYS];

describe("the root .env.example", () => {
  it("names every key the app reads", () => {
    for (const key of readKeys) expect(keys).toContain(key);
  });

  it("names no key the app does not read", () => {
    expect([...keys].sort()).toEqual([...readKeys].sort());
  });

  it("names each key once", () => {
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("carries placeholder values, never a credential", () => {
    for (const value of values) {
      expect(value).not.toMatch(/^(sk_|re_|polar_|ghp_|gho_|AKIA|xoxb|Bearer)/);
      expect(value.length).toBeLessThanOrEqual(64);
    }
  });
});
