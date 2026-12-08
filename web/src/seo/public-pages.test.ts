import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Metadata } from "next";
import { beforeAll, describe, expect, it } from "vitest";
import {
  dailyDayDescription,
  dailyDayHeading,
  dailyDayJsonLd,
  dailyDayMetadata,
  dailyDayPath,
} from "@/daily/page-copy";
import { sitemapUrls } from "@/sitemap/sitemap";

const PAGES = import.meta.glob("../app/**/page.tsx");

const HOST = "https://situation.dividendsolo.com";
const PUBLIC_DIR = fileURLToPath(new URL("../../public/", import.meta.url));

const TITLE_MIN = 30;
const TITLE_MAX = 60;
const DESCRIPTION_MIN = 70;
const DESCRIPTION_MAX = 160;

type Page = { path: string; metadata: Metadata };

const pathOf = (loc: string) => new URL(loc).pathname;

const moduleKeyFor = (path: string) => {
  if (path === "/") return "../app/page.tsx";
  const direct = `../app${path}/page.tsx`;
  if (direct in PAGES) return direct;
  const segments = path.split("/").filter(Boolean);
  return Object.keys(PAGES).find((key) => {
    const parts = key
      .replace(/^\.\.\/app/, "")
      .replace(/\/page\.tsx$/, "")
      .split("/")
      .filter(Boolean);
    return (
      parts.length === segments.length &&
      parts.every(
        (part, index) => part.startsWith("[") || part === segments[index],
      )
    );
  });
};

const metadataFor = async (path: string) => {
  const key = moduleKeyFor(path);
  if (key === undefined) {
    throw new Error(
      `${path} is in the sitemap and no page module serves it: add src/app${path}/page.tsx`,
    );
  }
  const module = (await (
    PAGES[key] as () => Promise<{ metadata?: Metadata }>
  )()) as { metadata?: Metadata };
  if (module.metadata === undefined) {
    throw new Error(
      `${path} has no metadata export: build it with publicPageMetadata in src/app${path}/page.tsx`,
    );
  }
  return module.metadata;
};

const imageOf = (metadata: Metadata) => {
  const images = metadata.openGraph?.images;
  const [first] = images === undefined ? [] : [images].flat();
  if (first === undefined) return undefined;
  if (typeof first === "string") return first;
  const url = first instanceof URL ? first : first.url;
  return url instanceof URL ? url.pathname : url;
};

let pages: Page[] = [];

beforeAll(async () => {
  const paths = sitemapUrls(HOST).map(({ loc }) => pathOf(loc));
  pages = await Promise.all(
    paths.map(async (path) => ({ path, metadata: await metadataFor(path) })),
  );
});

describe("the title of every page the sitemap lists", () => {
  it("is there, and 30 to 60 characters", () => {
    const problems: string[] = [];
    for (const { path, metadata } of pages) {
      const title = metadata.title;
      if (typeof title !== "string") {
        problems.push(`${path} has no title`);
        continue;
      }
      const { length } = title;
      if (length < TITLE_MIN || length > TITLE_MAX) {
        problems.push(`${path} title is ${length} characters: ${title}`);
      }
    }
    expect(problems).toEqual([]);
  });
});

describe("the meta description of every page the sitemap lists", () => {
  it("is there, and 70 to 160 characters", () => {
    const problems: string[] = [];
    for (const { path, metadata } of pages) {
      const description = metadata.description;
      if (typeof description !== "string") {
        problems.push(`${path} has no description`);
        continue;
      }
      const { length } = description;
      if (length < DESCRIPTION_MIN || length > DESCRIPTION_MAX) {
        problems.push(
          `${path} description is ${length} characters: ${description}`,
        );
      }
    }
    expect(problems).toEqual([]);
  });
});

describe("the Open Graph tags of every page the sitemap lists", () => {
  it("has a share title, a share description, an image and a url", () => {
    const problems: string[] = [];
    for (const { path, metadata } of pages) {
      const openGraph = metadata.openGraph ?? {};
      if (openGraph.title !== metadata.title) {
        problems.push(`${path} og:title is ${openGraph.title}, not its title`);
      }
      if (String(openGraph.description ?? "").length === 0) {
        problems.push(`${path} has no og:description`);
      }
      if (openGraph.url !== path) {
        problems.push(`${path} og:url is ${openGraph.url}, not ${path}`);
      }
      const image = imageOf(metadata);
      if (!image) problems.push(`${path} has no og:image`);
      else if (!existsSync(join(PUBLIC_DIR, image))) {
        problems.push(`${path} og:image ${image} is not in public/`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("points every page at itself with its canonical link", () => {
    for (const { path, metadata } of pages) {
      expect(metadata.alternates?.canonical, path).toBe(path);
    }
  });
});

describe("a day of Situation Daily, an article", () => {
  const day = "2026-11-24";
  const shown = { places: "Iran and Ukraine", events: 12 };
  const sentAt = new Date(`${day}T12:00:00Z`);
  const metadata = dailyDayMetadata(day, shown);

  it("keeps its own title, description and Open Graph, and they fit a search result", () => {
    const title = String(metadata.title);
    const description = String(metadata.description);
    expect(title.length).toBeGreaterThanOrEqual(TITLE_MIN);
    expect(title.length, title).toBeLessThanOrEqual(TITLE_MAX);
    expect(description.length).toBeGreaterThanOrEqual(DESCRIPTION_MIN);
    expect(description.length, description).toBeLessThanOrEqual(
      DESCRIPTION_MAX,
    );
    expect(metadata.openGraph?.title).toBe(metadata.title);
    expect(metadata.openGraph?.url).toBe(dailyDayPath(day));
    expect(metadata.alternates?.canonical).toBe(dailyDayPath(day));
    expect(imageOf(metadata)).toBe("/og.png");
  });

  it("dates the article in its JSON-LD", () => {
    const jsonLd = dailyDayJsonLd({
      site: HOST,
      url: `${HOST}${dailyDayPath(day)}`,
      heading: dailyDayHeading(day, shown.places),
      description: dailyDayDescription(day, shown.events, shown.places),
      sentAt,
    });
    expect(jsonLd["@type"]).toBe("NewsArticle");
    expect(jsonLd.datePublished).toBe(sentAt.toISOString());
    expect(jsonLd.dateModified).toBe(sentAt.toISOString());
  });
});
