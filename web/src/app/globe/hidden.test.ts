import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sitemapUrls } from "@/sitemap/sitemap";
import { metadata } from "./page";

const site = "https://situation.dividendsolo.com";

const globesOwn = ["/app/globe/", "/globe/"];

const walk = (dir: string): string[] => {
  const paths: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) paths.push(...walk(path));
    else paths.push(path);
  }
  return paths;
};

const linkToGlobe = /\/globe(?![.\w-])/;

describe("the hidden route", () => {
  it("is in no sitemap", () => {
    const urls = sitemapUrls(site).map((url) => url.loc);
    expect(urls.length).toBeGreaterThan(5);
    expect(urls.filter((loc) => linkToGlobe.test(loc))).toEqual([]);
  });

  it("is linked from no page", () => {
    const linked = walk(join(import.meta.dirname, "../../"))
      .filter((path) => !globesOwn.some((own) => path.includes(own)))
      .filter((path) => linkToGlobe.test(readFileSync(path, "utf8")));
    expect(linked).toEqual([]);
  });

  it("asks for no index", () => {
    expect(metadata.robots).toEqual({ index: false });
  });
});
