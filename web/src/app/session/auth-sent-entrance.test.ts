import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "auth.css"), "utf8");

const block = (text: string, selector: string) => {
  const start = text.indexOf(selector);
  if (start < 0) return null;
  const open = text.indexOf("{", start);
  let depth = 1;
  let i = open + 1;
  while (i < text.length && depth > 0) {
    if (text[i] === "{") depth += 1;
    else if (text[i] === "}") depth -= 1;
    i += 1;
  }
  return text.slice(open + 1, i - 1);
};

const style = (body: string | null) =>
  Object.fromEntries(
    (body ?? "")
      .split(";")
      .map((part) => part.replace(/\s+/g, " ").trim())
      .filter((part) => part.includes(":"))
      .map((part) => [
        part.slice(0, part.indexOf(":")).trim(),
        part.slice(part.indexOf(":") + 1).trim(),
      ]),
  );

const reduced = block(css, "@media (prefers-reduced-motion: reduce)") ?? "";

describe("the check-your-inbox entrance", () => {
  it("keeps the heading and the note in the card's 18px flex gap", () => {
    expect(style(block(css, ".auth2-body {")).gap).toBe("18px");
    expect(style(block(css, ".auth2-sent {"))).toEqual({
      display: "contents",
    });
  });

  it("brings the heading up from below with the page's ease-out", () => {
    expect(style(block(css, ".auth2-sent > *")).animation).toBe(
      "auth2-sent-in var(--dur, 600ms) var(--ease-out) var(--delay, 0ms) both",
    );
  });

  it("starts the note 80ms later, with a shorter rise", () => {
    expect(style(block(css, ".auth2-sent > p"))).toEqual({
      "--delay": "80ms",
      "--rise": "8px",
      "--dur": "500ms",
    });
  });

  it("fades in and rises from 12px by default", () => {
    const frames = block(css, "@keyframes auth2-sent-in") ?? "";
    expect(frames).toMatch(/from\s*\{\s*opacity: 0;/);
    expect(frames).toContain("transform: translateY(var(--rise, 12px))");
  });

  it("keeps only the fade for a reader who asked for less motion", () => {
    expect(style(block(reduced, ".auth2-sent > *"))).toEqual({
      "animation-name": "auth2-sent-fade",
      "animation-delay": "0ms",
    });
    expect(block(css, "@keyframes auth2-sent-fade") ?? "").toMatch(
      /from\s*\{\s*opacity: 0;/,
    );
  });
});
