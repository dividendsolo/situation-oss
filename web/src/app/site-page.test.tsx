import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SitePage } from "./site-page";

const css = readFileSync(
  fileURLToPath(new URL("./globals.css", import.meta.url)),
  "utf8",
);

const faceBlock = (sheet: string, family: string) => {
  const blocks = [...sheet.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(
    (match) => match[1],
  );
  return blocks.find((block) =>
    new RegExp(`font-family:\\s*"${family}"\\s*;`).test(block),
  );
};

const declaration = (sheet: string, name: string) =>
  sheet
    .match(new RegExp(`${name}:\\s*([^;}]+)`))?.[1]
    .replace(/\s+/g, " ")
    .trim();

const html = renderToStaticMarkup(
  <SitePage bar="TEST BAR">
    <p>a public page</p>
  </SitePage>,
);

describe("SitePage", () => {
  it("preloads every face its chrome and body paint with, so the first paint is already Barlow", () => {
    for (const face of [
      "barlow-400",
      "barlow-500",
      "barlow-condensed-600",
      "jetbrains-mono",
    ]) {
      expect(html).toContain(
        `<link rel="preload" href="/fonts/${face}.woff2" as="font" type="font/woff2" crossorigin="anonymous"/>`,
      );
    }
  });
});

describe("the font stack", () => {
  it("sets a Barlow-shaped fallback so the swap does not re-wrap a line", () => {
    const barlow = faceBlock(css, "Barlow Fallback") ?? "";
    expect(barlow).toContain('local("Arial")');
    expect(barlow).toContain("size-adjust:");
    expect(barlow).toContain("ascent-override:");
    expect(barlow).toContain("descent-override:");
    expect(barlow).toContain("line-gap-override:");
  });

  it("sets a JetBrains Mono-shaped fallback at the same advance width", () => {
    const mono = faceBlock(css, "JetBrains Mono Fallback") ?? "";
    expect(mono).toContain('local("Courier New")');
    expect(mono).toContain("size-adjust:");
    expect(mono).toContain("ascent-override:");
  });

  it("puts each fallback in the family before the system font", () => {
    const sans = declaration(css, "--font-sans") ?? "";
    expect(sans.indexOf('"Barlow Fallback"')).toBeGreaterThan(-1);
    expect(sans.indexOf('"Barlow Fallback"')).toBeLessThan(
      sans.indexOf("system-ui"),
    );
    const mono = declaration(css, "--font-mono") ?? "";
    expect(mono.indexOf('"JetBrains Mono Fallback"')).toBeGreaterThan(-1);
    expect(mono.indexOf('"JetBrains Mono Fallback"')).toBeLessThan(
      mono.indexOf("ui-monospace"),
    );
  });
});
