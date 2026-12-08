import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { loadFeeds, loadSituations } from "@/config/situations";
import { headlines } from "@/db/schema";
import { testDatabase } from "@/test/database";
import { homeFor } from "./home";
import { ingestLine, isForeign } from "./ingest";
import { refreshWire } from "./refresh";
import { fetchFeed } from "./rss";

let db: Awaited<ReturnType<typeof testDatabase>>;

beforeAll(async () => {
  db = await testDatabase();
});

const t = (iso: string) => new Date(`2026-10-11T${iso}Z`);

const row = async (url: string) =>
  (await db.select().from(headlines).where(eq(headlines.url, url)))[0];

const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>T</title>
<item><title> Strike reported near Kyiv </title><link>https://example.com/kyiv</link><pubDate>Sun, 11 Oct 2026 11:50:00 GMT</pubDate></item>
<item><title>No date here</title><link>https://example.com/nodate</link></item>
</channel></rss>`;

describe("the wire ingest", () => {
  it("a new line keeps its source time and records when we fetched it", async () => {
    await ingestLine(
      db,
      { title: "A", url: "u1", source: "S", postedAt: t("11:40:00") },
      t("12:00:00"),
    );
    expect(await row("u1")).toMatchObject({
      postedAt: t("11:40:00"),
      fetchedAt: t("12:00:00"),
      editedAt: null,
    });
  });

  it("a line with no source time takes the fetch time", async () => {
    await ingestLine(
      db,
      { title: "B", url: "u2", source: "S", postedAt: null },
      t("12:00:00"),
    );
    expect((await row("u2")).postedAt).toEqual(t("12:00:00"));
  });

  it("a later source time marks the edit and never moves the line", async () => {
    await ingestLine(
      db,
      { title: "A2", url: "u1", source: "S", postedAt: t("11:55:00") },
      t("12:05:00"),
    );
    expect(await row("u1")).toMatchObject({
      title: "A2",
      postedAt: t("11:40:00"),
      editedAt: t("11:55:00"),
      fetchedAt: t("12:00:00"),
    });
  });

  it("a source time within a minute is not an edit", async () => {
    await ingestLine(
      db,
      { title: "C", url: "u3", source: "S", postedAt: t("11:00:00") },
      t("12:00:00"),
    );
    await ingestLine(
      db,
      { title: "C", url: "u3", source: "S", postedAt: t("11:00:30") },
      t("12:01:00"),
    );
    expect((await row("u3")).editedAt).toBeNull();
  });

  it("skips a line with no url or a non-Latin title", async () => {
    expect(
      await ingestLine(
        db,
        { title: "x", url: "", source: "S", postedAt: null },
        t("12:00:00"),
      ),
    ).toBe("skipped");
    expect(isForeign({ title: "Удар по Києву" })).toBe(true);
    expect(isForeign({ title: "Strike on Kyiv" })).toBe(false);
  });

  it("drops an opinion line before it reaches the wire", async () => {
    const outcome = await ingestLine(
      db,
      {
        title:
          "The US sent over 5000 fighter jets & drained their missile and AD stockpiles to attack Iran and still lost. US Hegemony is officially over.",
        url: "u-opinion",
        source: "@DailyIranNews",
        postedAt: t("12:00:00"),
      },
      t("12:00:00"),
    );
    expect(outcome).toBe("skipped");
    expect(await row("u-opinion")).toBeUndefined();
  });
});

describe("the RSS refresh", () => {
  it("parses a feed: trimmed title, link, source time or none", async () => {
    const fetcher = (async () => new Response(rss)) as unknown as typeof fetch;
    const items = await fetchFeed(
      { name: "Example", url: "https://example.com/rss" },
      fetcher,
    );
    expect(items).toEqual([
      {
        title: "Strike reported near Kyiv",
        url: "https://example.com/kyiv",
        source: "Example",
        postedAt: t("11:50:00"),
      },
      {
        title: "No date here",
        url: "https://example.com/nodate",
        source: "Example",
        postedAt: null,
      },
    ]);
  });

  it("a failing feed is logged and skipped while the others land", async () => {
    const warnings: string[] = [];
    const result = await refreshWire(
      db,
      [
        { name: "Down", url: "d" },
        { name: "Up", url: "u" },
      ],
      async (feed) => {
        if (feed.name === "Down") throw new Error("HTTP 503");
        return [
          {
            title: "Up line",
            url: "up-1",
            source: "Up",
            postedAt: t("12:09:00"),
          },
        ];
      },
      t("12:10:00"),
      (message) => warnings.push(message),
    );
    expect(result).toEqual({ newLines: 1, failed: ["Down"] });
    expect(warnings).toEqual(["wire: Down failed: Error: HTTP 503"]);
    expect(await row("up-1")).toBeDefined();
  });

  it("reads the feeds from config/situations.yml", () => {
    expect(loadFeeds().map((feed) => feed.name)).toContain("BBC World");
  });
});

describe("Meduza on the global wire", () => {
  const meduza = `<?xml version="1.0"?><rss version="2.0"><channel><title>Meduza</title>
<item><title>Plague quarantine declared in Russia's Irkutsk region</title><link>https://meduza.io/en/plague</link><pubDate>Wed, 14 Oct 2026 09:00:00 GMT</pubDate></item>
<item><title>Russia launches a drone attack on Kyiv</title><link>https://meduza.io/en/kyiv</link><pubDate>Wed, 14 Oct 2026 09:05:00 GMT</pubDate></item>
<item><title>Meduza marks its anniversary with a new design</title><link>https://meduza.io/en/design</link><pubDate>Wed, 14 Oct 2026 09:10:00 GMT</pubDate></item>
</channel></rss>`;

  it("is one more feed in the global list", () => {
    expect(loadFeeds()).toContainEqual({
      name: "Meduza",
      url: "https://meduza.io/rss/en/all",
    });
  });

  it("routes a plague line to Plague, a Ukraine line to Ukraine, and drops an off-topic line", async () => {
    const feed = loadFeeds().find((candidate) => candidate.name === "Meduza");
    if (!feed) throw new Error("Meduza is not in the feeds");
    const fetcher = (async () =>
      new Response(meduza)) as unknown as typeof fetch;
    const items = await fetchFeed(feed, fetcher);
    const situations = loadSituations();
    const homes = items.map((item) => homeFor(situations, item)?.key ?? null);
    expect(items.map((item) => item.source)).toEqual([
      "Meduza",
      "Meduza",
      "Meduza",
    ]);
    expect(homes).toEqual(["plague", "ukraine", null]);
  });
});

describe("The Moscow Times on the global wire", () => {
  const moscowTimes = `<?xml version="1.0"?><rss version="2.0"><channel><title>The Moscow Times</title>
<item><title>Plague quarantine declared in Russia's Irkutsk region</title><link>https://www.themoscowtimes.com/2026/10/15/plague</link><pubDate>Thu, 15 Oct 2026 09:00:00 GMT</pubDate></item>
<item><title>Russia launches a drone attack on Kyiv</title><link>https://www.themoscowtimes.com/2026/10/15/kyiv</link><pubDate>Thu, 15 Oct 2026 09:05:00 GMT</pubDate></item>
<item><title>Our reporters pick their favourite books of the year</title><link>https://www.themoscowtimes.com/2026/10/15/books</link><pubDate>Thu, 15 Oct 2026 09:10:00 GMT</pubDate></item>
</channel></rss>`;

  it("is one more feed in the global list", () => {
    expect(loadFeeds()).toContainEqual({
      name: "The Moscow Times",
      url: "https://www.themoscowtimes.com/rss/news",
    });
  });

  it("routes a plague line to Plague, a Ukraine line to Ukraine, and drops an off-topic line", async () => {
    const feed = loadFeeds().find(
      (candidate) => candidate.name === "The Moscow Times",
    );
    if (!feed) throw new Error("The Moscow Times is not in the feeds");
    const fetcher = (async () =>
      new Response(moscowTimes)) as unknown as typeof fetch;
    const items = await fetchFeed(feed, fetcher);
    const situations = loadSituations();
    const homes = items.map((item) => homeFor(situations, item)?.key ?? null);
    expect(items.map((item) => item.source)).toEqual([
      "The Moscow Times",
      "The Moscow Times",
      "The Moscow Times",
    ]);
    expect(homes).toEqual(["plague", "ukraine", null]);
  });
});
