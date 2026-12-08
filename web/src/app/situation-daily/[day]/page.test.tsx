import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTHOR_NAME, AUTHOR_PATH, authorId } from "@/about/author";
import { storeIssue } from "@/daily/archive";
import { issueOn } from "@/daily/issue";
import { dailyIssues, headlines } from "@/db/schema";
import { forgetGuestCopies } from "@/guest-cache/guest";
import { SITE_ID } from "@/landing/seo";
import { testDatabase } from "@/test/database";
import SituationDailyDay, { generateMetadata } from "./page";

const NOT_FOUND = "NEXT_NOT_FOUND";
const ORIGIN = "https://situation.dividendsolo.com";

let db: Awaited<ReturnType<typeof testDatabase>>;
let seq = 0;

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw Object.assign(new Error(NOT_FOUND), { digest: NOT_FOUND });
  },
  usePathname: () => null,
}));

vi.mock("@/db/server", () => ({ getDb: () => db }));

const line = async (title: string, postedAt: string) => {
  seq += 1;
  await db.insert(headlines).values({
    url: `https://example.com/day/${seq}`,
    title,
    source: "@PressTV",
    postedAt: new Date(postedAt),
    fetchedAt: new Date(postedAt),
  });
};

const sent = async (day: string) => {
  const issue = await issueOn(db, day);
  if (!issue) throw new Error(`${day} held no issue`);
  await storeIssue(db, issue);
};

const render = async (day: string) =>
  renderToStaticMarkup(
    await SituationDailyDay({ params: Promise.resolve({ day }) }),
  );

const head = (day: string) =>
  generateMetadata({ params: Promise.resolve({ day }) });

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const jsonLd = (html: string) =>
  JSON.parse(
    html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)?.[1] ??
      "{}",
  );

const blocks = (html: string) =>
  [
    ...html.matchAll(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
    ),
  ].map((match) => JSON.parse(match[1]));

beforeAll(async () => {
  db = await testDatabase();
});

beforeEach(async () => {
  forgetGuestCopies();
  await db.delete(headlines);
  await db.delete(dailyIssues);
});

describe("a day of Situation Daily", () => {
  it("dates the page in its title and its H1, and names what it held", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-24T10:30:00Z");
    await line("Russia launches missiles at Kyiv", "2026-11-24T09:00:00Z");
    await sent("2026-11-24");

    const html = await render("2026-11-24");
    const page = await head("2026-11-24");

    expect(text(html)).toContain(
      "Situation Daily, November 24, 2026: Iran, Ukraine",
    );
    expect(String(page.title)).toBe(
      "Situation Daily, November 24, 2026: Iran and Ukraine",
    );
    expect(String(page.title).length).toBeLessThanOrEqual(60);
    expect(String(page.description)).toContain("November 24, 2026");
    expect(String(page.description)).toContain("2 events");
    expect(String(page.description).length).toBeLessThan(160);
  });

  it("shows the day's briefing as it went out, line by line", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-24T10:30:00Z");
    await line("Iran says tanker traffic is normal", "2026-11-24T09:00:00Z");
    await sent("2026-11-24");

    const html = await render("2026-11-24");

    expect(html).toContain("Iran launches missiles at Haifa");
    expect(html).not.toContain("tanker traffic");
    expect(text(html)).toContain("10:30 UTC");
    expect(text(html)).toContain("@PressTV");
    expect(html).not.toMatch(/href="\/map\/[a-z_]+/);
    expect(html).toMatch(/href="\/iran-war-map\?h=\d+"/);
    expect(html).toMatch(/href="\/iran-war-map"/);
    expect(text(html)).toContain(
      "sent at 7:00 AM Eastern on November 24, 2026",
    );
  });

  it("leaves a day the wire held no event on to the map, not a page", async () => {
    for (const day of [
      "2026-11-23",
      "2026-11-24",
      "the-24th",
      "2026-02-31",
      "2027-01-01",
    ]) {
      await expect(render(day), day).rejects.toThrow(NOT_FOUND);
    }

    await line("Iran says tanker traffic is normal", "2026-11-24T10:30:00Z");
    await sent("2026-11-24");
    expect(await db.select().from(headlines)).toHaveLength(1);
    await expect(render("2026-11-24")).rejects.toThrow(NOT_FOUND);
  });

  it("names itself to a search engine, dated the morning it went out", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-24T10:30:00Z");
    await line("Russia launches missiles at Kyiv", "2026-11-24T09:00:00Z");
    await sent("2026-11-24");

    const html = await render("2026-11-24");
    const article = jsonLd(html);

    expect((await head("2026-11-24")).alternates?.canonical).toBe(
      "/situation-daily/2026-11-24",
    );
    expect(article["@type"]).toBe("NewsArticle");
    expect(article.headline).toBe(
      "Situation Daily, November 24, 2026: Iran, Ukraine",
    );
    expect(article.url).toBe(`${ORIGIN}/situation-daily/2026-11-24`);
    expect(article.datePublished).toBe("2026-11-24T12:00:00.000Z");
    expect(article.isPartOf).toEqual({ "@id": SITE_ID });
  });

  it("signs the issue with the author the markup names", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-24T10:30:00Z");
    await sent("2026-11-24");

    const html = await render("2026-11-24");
    const article = jsonLd(html);
    const h1End = html.indexOf("</h1>");
    const lede = html.indexOf("The free copy of the", h1End);
    const signed = html.slice(h1End, lede);
    const byline = signed.indexOf(`href="${AUTHOR_PATH}"`);

    expect(article.author).toEqual({ "@id": authorId(ORIGIN) });
    expect(byline).toBeGreaterThan(-1);
    expect(text(signed)).toBe(`By ${AUTHOR_NAME}`);
  });

  it("shows the way back to the archive, and marks up the way it shows", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-24T10:30:00Z");
    await sent("2026-11-24");

    const html = await render("2026-11-24");
    const list = blocks(html).find(
      (block) => block["@type"] === "BreadcrumbList",
    );
    const nav =
      html.match(/<nav aria-label="Breadcrumb"[\s\S]*?<\/nav>/)?.[0] ?? "";

    expect(text(nav)).toBe("Situation Daily / November 24, 2026");
    expect(nav).toContain('href="/situation-daily"');
    expect(nav).not.toContain('href="/situation-daily/2026-11-24"');
    expect(list).toEqual({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Situation Daily",
          item: `${ORIGIN}/situation-daily`,
        },
        {
          "@type": "ListItem",
          position: 2,
          name: "November 24, 2026",
          item: `${ORIGIN}/situation-daily/2026-11-24`,
        },
      ],
    });
  });

  it("sends a reader to the free week and back to the archive", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-24T10:30:00Z");
    await sent("2026-11-24");

    const html = await render("2026-11-24");

    expect(html).toContain('href="/#week"');
    expect(html).toContain('href="/situation-daily"');
  });

  it("links the issues around it: the ones before, the ones after, and the ones that share its situations", async () => {
    for (const day of [
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]) {
      await line("Iran launches missiles at a target", `${day}T10:30:00Z`);
      await sent(day);
    }
    await line("Russia launches missiles at Kyiv", "2026-12-03T09:00:00Z");
    await sent("2026-12-03");

    const html = await render("2026-12-01");

    expect(html).toContain('href="/situation-daily/2026-11-30"');
    expect(html).toContain('href="/situation-daily/2026-12-02"');
    expect(html).toContain('href="/situation-daily/2026-11-29"');
    expect(html).toContain('href="/situation-daily/2026-12-03"');
  });
});
