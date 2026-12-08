import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as SITEMAP } from "@/app/sitemap/route";
import { GET as SITEMAP_XML } from "@/app/sitemap.xml/route";
import { readChangelog } from "@/changelog/log";
import { dailyIssues, headlines, shareHits } from "@/db/schema";
import { MCP_PATH } from "@/mcp/copy";
import { SEARCH_PAGES } from "@/search-pages/pages";
import { testDatabase } from "@/test/database";
import { VS_PAGES } from "@/vs/pages";
import { sitemapDocument, sitemapUrls, sitemapXml } from "./sitemap";

vi.mock("@/db/server", () => ({ getDb: () => db }));

let db: Awaited<ReturnType<typeof testDatabase>>;

beforeAll(async () => {
  db = await testDatabase();
});

beforeEach(async () => {
  await db.delete(shareHits);
  await db.delete(headlines);
  await db.delete(dailyIssues);
});

const filed = (day: string) => ({
  day,
  sentAt: new Date(`${day}T12:00:00Z`),
  sections: [
    {
      situation: "hormuz",
      entries: [
        {
          id: 1,
          source: "@PressTV",
          postedAt: `${day}T10:30:00.000Z`,
          displayText: "Iran launches missiles at Haifa",
        },
      ],
    },
  ],
});

const shared = async (title: string, at: string, hits: number) => {
  const [row] = await db
    .insert(headlines)
    .values({
      url: `https://example.com/${encodeURIComponent(title)}`,
      title,
      source: "@PressTV",
      postedAt: new Date(at),
      fetchedAt: new Date(at),
    })
    .returning({ id: headlines.id });
  for (let hit = 0; hit < hits; hit += 1)
    await db.insert(shareHits).values({ headlineId: row.id });
  return row.id;
};

const HOST = "https://situation.dividendsolo.com";
const NAMESPACE = "http://www.sitemaps.org/schemas/sitemap/0.9";

const locs = (xml: string) =>
  [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]);

const robots = readFileSync(
  new URL("../../public/robots.txt", import.meta.url),
  "utf8",
);

describe("the sitemap", () => {
  it("returns the public pages as a sitemaps.org urlset", async () => {
    const response = await SITEMAP_XML();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "application/xml; charset=utf-8",
    );

    const xml = await response.text();
    expect(xml).toContain(`xmlns="${NAMESPACE}"`);

    for (const path of [
      "/",
      "/desk",
      "/changelog",
      "/about",
      "/clock",
      "/map",
      "/situation-daily",
      "/privacy",
      "/terms",
      ...SEARCH_PAGES.map((page) => page.path),
      ...VS_PAGES.map((page) => page.path),
    ]) {
      expect(xml).toContain(`<loc>${HOST}${path}</loc>`);
    }
  });

  it("omits the private and thin pages", async () => {
    const xml = await (await SITEMAP_XML()).text();
    for (const path of [
      "/welcome",
      "/strip",
      "/up",
      "/manifest",
      "/service-worker",
      "/panel",
      "/embed",
    ]) {
      expect(xml).not.toContain(path);
    }
  });

  it("keeps a path that redirects to another page out of the sitemap", async () => {
    const xml = await (await SITEMAP_XML()).text();
    for (const path of ["/map/hormuz", "/map/ukraine", "/map/iran"]) {
      expect(xml, path).not.toContain(`<loc>${HOST}${path}</loc>`);
    }
  });

  it("writes every URL absolute under the site's own origin", () => {
    for (const loc of locs(sitemapDocument({}))) {
      expect(loc.startsWith(HOST)).toBe(true);
    }

    const local = locs(
      sitemapDocument({
        BETTER_AUTH_URL: "http://localhost:3478/x",
      }),
    );
    expect(local.length).toBeGreaterThan(0);
    for (const loc of local) {
      expect(loc.startsWith("http://localhost:3478/")).toBe(true);
    }
  });

  it("dates the changelog with its newest entry, and every day page with its day", async () => {
    const newest = readChangelog()[0].day;
    await db.insert(dailyIssues).values(filed("2026-11-24"));

    const xml = await (await SITEMAP_XML()).text();

    expect(xml).toContain(`<lastmod>${newest}</lastmod>`);
    expect(xml).toContain("<lastmod>2026-11-24</lastmod>");
    expect([...xml.matchAll(/<lastmod>/g)]).toHaveLength(2);
  });

  it("lists a day page for every briefing that went out, newest first, under the daily page", async () => {
    await db
      .insert(dailyIssues)
      .values([filed("2026-11-24"), filed("2026-11-23")]);

    const xml = await (await SITEMAP_XML()).text();

    expect(locs(xml).filter((loc) => loc.includes("/situation-daily"))).toEqual(
      [
        `${HOST}/situation-daily`,
        `${HOST}/situation-daily/2026-11-24`,
        `${HOST}/situation-daily/2026-11-23`,
      ],
    );
  });

  it("answers /sitemap and /sitemap.xml with the same document, as Rails did", async () => {
    expect(await (await SITEMAP()).text()).toBe(
      await (await SITEMAP_XML()).text(),
    );
  });

  it("writes each URL the way the Rails builder did", () => {
    expect(
      sitemapXml([{ loc: `${HOST}/changelog`, lastmod: "2026-10-16" }]),
    ).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        `<urlset xmlns="${NAMESPACE}">`,
        "  <url>",
        `    <loc>${HOST}/changelog</loc>`,
        "    <lastmod>2026-10-16</lastmod>",
        "  </url>",
        "</urlset>",
        "",
      ].join("\n"),
    );

    expect(
      sitemapXml(sitemapUrls(HOST, "2026-10-16")).endsWith(
        "  </url>\n</urlset>\n",
      ),
    ).toBe(true);
  });
});

describe("the share pages", () => {
  it("stay out of the sitemap, though a guest can open them, and the war maps stay in it", async () => {
    await shared("Tanker hit in the strait", "2026-11-08T10:00:00Z", 3);
    const xml = await (await SITEMAP_XML()).text();
    for (const loc of locs(xml)) expect(loc).not.toMatch(/\/s\/\d+$/);
    for (const page of SEARCH_PAGES) {
      expect(xml).toContain(`<loc>${HOST}${page.path}</loc>`);
    }
  });

  it("keeps the same eighteen pages, in the same order, as the sitemap it draws", () => {
    expect(sitemapUrls(HOST, "2026-10-16").map(({ loc }) => loc)).toEqual([
      `${HOST}/`,
      `${HOST}/desk`,
      `${HOST}/changelog`,
      `${HOST}/about`,
      `${HOST}/clock`,
      `${HOST}/map`,
      `${HOST}/data`,
      `${HOST}/situation-daily`,
      ...SEARCH_PAGES.map((page) => `${HOST}${page.path}`),
      ...VS_PAGES.map((page) => `${HOST}${page.path}`),
      `${HOST}${MCP_PATH}`,
      `${HOST}/privacy`,
      `${HOST}/terms`,
    ]);
  });
});

describe("robots.txt", () => {
  it("names the sitemap and blocks only the named scraper bots", () => {
    expect(robots).toContain(
      "Sitemap: https://situation.dividendsolo.com/sitemap.xml",
    );
    expect(robots).not.toContain("User-agent: *");
    expect(robots).toContain("Disallow: /");
  });

  it("never blocks an AI crawler", () => {
    const blocked = robots
      .split("\n")
      .filter((line) => line.startsWith("User-agent:"))
      .map((line) => line.replace("User-agent:", "").trim());
    expect(blocked).toEqual([
      "Bytespider",
      "Reflectionbot",
      "ElevenlabsCrawler",
    ]);
  });
});
