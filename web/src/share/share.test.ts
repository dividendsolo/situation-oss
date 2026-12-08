import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { loadSituations } from "@/config/situations";
import { headlines, shareHits } from "@/db/schema";
import { testDatabase } from "@/test/database";
import { clientIp } from "./client-ip";
import { isAiCrawler, isLinkPreviewer } from "./crawler";
import {
  deskPath,
  findShare,
  recordShareHit,
  shareId,
  sharePath,
  shareTitle,
  tokenFrom,
  tokenQuery,
  truncate,
} from "./share";

const situations = loadSituations();
let db: Awaited<ReturnType<typeof testDatabase>>;
const ids: Record<string, number> = {};

beforeAll(async () => {
  db = await testDatabase();
  const at = new Date("2026-10-11T11:46:00Z");
  const rows = await db
    .insert(headlines)
    .values([
      {
        url: "https://x.com/QA_TEST/status/1",
        title: "Drone strike reported near Bandar Abbas port",
        source: "@QA_TEST",
        postedAt: at,
        fetchedAt: at,
        mediaType: "video",
        mediaUrl: "https://video.twimg.com/qa.mp4",
        mediaPreviewUrl: "https://pbs.twimg.com/media/qa.jpg",
      },
      {
        url: "https://example.com/rss/1",
        title: "Quarterly almanac published",
        source: "Example News",
        postedAt: at,
        fetchedAt: at,
      },
      {
        url: "https://example.com/rss/2",
        title: `Update on ${situations[0]?.keywords[0]} today`,
        source: "Example News",
        postedAt: at,
        fetchedAt: at,
      },
      {
        url: "https://x.com/QA_TEST/status/2",
        title: "Big if true",
        source: "@QA_TEST",
        postedAt: at,
        fetchedAt: at,
        quoteAuthor: "kyivindependent",
        quoteText: "Explosions in Kyiv",
      },
    ])
    .returning({ id: headlines.id, url: headlines.url });
  for (const row of rows) ids[row.url] = row.id;
});

const id = (url: string) => String(ids[url] ?? 0);

describe("findShare", () => {
  it("a line with media: its still is the image, the X glyph shows", async () => {
    const line = await findShare(
      db,
      situations,
      id("https://x.com/QA_TEST/status/1"),
    );
    expect(line).toMatchObject({
      title: "Drone strike reported near Bandar Abbas port",
      source: "@QA_TEST",
      mediaPreviewUrl: "https://pbs.twimg.com/media/qa.jpg",
      xPost: true,
    });
  });

  it("an RSS line no situation claims: no image, no X glyph, THE WIRE", async () => {
    const line = await findShare(
      db,
      situations,
      id("https://example.com/rss/1"),
    );
    expect(line).toMatchObject({
      mediaPreviewUrl: null,
      xPost: false,
      home: "THE WIRE",
    });
  });

  it("the header names the situation the line belongs to", async () => {
    const line = await findShare(
      db,
      situations,
      id("https://example.com/rss/2"),
    );
    expect(line?.home).toBe(situations[0]?.name.toUpperCase());
  });

  it("a quote post carries its quote as fields", async () => {
    const line = await findShare(
      db,
      situations,
      id("https://x.com/QA_TEST/status/2"),
    );
    expect(line).toMatchObject({
      title: "Big if true",
      quoteAuthor: "kyivindependent",
      quoteText: "Explosions in Kyiv",
    });
    expect(line && shareTitle(line)).toBe(
      "Big if true «QT @kyivindependent: Explosions in Kyiv»",
    );
  });

  it("a bare quote reads its quoted text", async () => {
    const quoted = await db
      .insert(headlines)
      .values({
        url: "https://x.com/QA_TEST/status/3",
        title: "",
        source: "@QA_TEST",
        postedAt: new Date("2026-10-11T11:46:00Z"),
        fetchedAt: new Date("2026-10-11T11:46:00Z"),
        quoteAuthor: "kyivindependent",
        quoteText: "Explosions in Kyiv",
      })
      .returning({ id: headlines.id });
    const line = await findShare(db, situations, String(quoted[0]?.id ?? 0));
    expect(line && shareTitle(line)).toBe(
      "⟳ @kyivindependent: Explosions in Kyiv",
    );
  });

  it("an unknown id finds nothing", async () => {
    expect(await findShare(db, situations, "999999")).toBeNull();
    expect(await findShare(db, situations, "9223372036854775807")).toBeNull();
  });

  it("a leading zero finds the same line, as Rails find does", async () => {
    const first = id("https://x.com/QA_TEST/status/1");
    const padded = shareId(`0${first}`);
    expect(padded).toBe(first);
    const line = await findShare(db, situations, padded ?? "");
    expect(line?.id).toBe(first);
  });
});

describe("share hits", () => {
  it("each human visit is one row for the line", async () => {
    const line = id("https://example.com/rss/1");
    await recordShareHit(db, line);
    await recordShareHit(db, line);
    const rows = await db
      .select()
      .from(shareHits)
      .where(eq(shareHits.headlineId, Number(line)));
    expect(rows).toHaveLength(2);
    expect(rows[0]?.at).toBeInstanceOf(Date);
  });
});

describe("shareTitle", () => {
  it("a plain line is its title, unchanged", () => {
    expect(
      shareTitle({ title: "Drone strike reported near Bandar Abbas port" }),
    ).toBe("Drone strike reported near Bandar Abbas port");
  });

  it("a quote post wraps the quote in the Rails guillemets in the head text", () => {
    expect(
      shareTitle({
        title: "Iran says the strait stays open",
        quoteAuthor: "PressTV",
        quoteText: "The Strait of Hormuz remains open to all traffic.",
      }),
    ).toBe(
      "Iran says the strait stays open «QT @PressTV: The Strait of Hormuz remains open to all traffic.»",
    );
  });

  it("a quote with no author still opens with QT inside the guillemets", () => {
    expect(
      shareTitle({ title: "Big if true", quoteText: "Explosions in Kyiv" }),
    ).toBe("Big if true «QT: Explosions in Kyiv»");
  });

  it("a bare quote reads as Rails stored it, with no guillemets", () => {
    expect(
      shareTitle({
        title: "",
        quoteAuthor: "kyivindependent",
        quoteText: "Explosions in Kyiv",
      }),
    ).toBe("⟳ @kyivindependent: Explosions in Kyiv");
  });

  it("a long quote truncates to production's lengths with the « kept", () => {
    const line = {
      title: "Iran says the strait stays open",
      quoteAuthor: "PressTV",
      quoteText:
        "The Strait of Hormuz remains open to all traffic today, say port officials in Bandar Abbas and Muscat, after weeks of closures and rerouted tankers.",
    };
    const title = shareTitle(line);
    const short = truncate(title, 48);
    const open = truncate(title, 160);
    expect(title.endsWith("»")).toBe(true);
    expect(short).toBe("Iran says the strait stays open «QT @PressTV:...");
    expect(short).toHaveLength(48);
    expect(short.startsWith("Iran says the strait stays open «")).toBe(true);
    expect(short.endsWith("...")).toBe(true);
    expect(open).toBe(
      "Iran says the strait stays open «QT @PressTV: The Strait of Hormuz remains open to all traffic today, say port officials in Bandar Abbas and Muscat, after we...",
    );
    expect(open).toHaveLength(160);
    expect(open.startsWith("Iran says the strait stays open «")).toBe(true);
    expect(open.endsWith("...")).toBe(true);
  });
});

describe("share ids and links", () => {
  it("takes only a positive whole number", () => {
    expect(shareId("42")).toBe("42");
    expect(shareId("01")).toBe("1");
    expect(shareId("4x")).toBe("4");
    expect(shareId("9007199254740993")).toBe("9007199254740993");
    expect(shareId("9223372036854775807")).toBe("9223372036854775807");
    expect(shareId("9223372036854775808")).toBeNull();
    expect(shareId("0")).toBeNull();
    expect(shareId("abc")).toBeNull();
    expect(shareId("-1")).toBeNull();
    expect(shareId("1".repeat(20))).toBeNull();
  });

  it("forwards to the desk with the line held, as Rails", () => {
    expect(deskPath("7")).toBe("/desk?h=7");
  });

  it("carries the token in the path only when there is one", () => {
    expect(sharePath("7")).toBe("/s/7");
    expect(sharePath("7", null)).toBe("/s/7");
    expect(sharePath("7", "abc")).toBe("/s/7?t=abc");
    expect(tokenQuery(undefined)).toBe("");
    expect(tokenQuery("a b")).toBe("?t=a%20b");
  });

  it("reads the token off a query value and refuses junk", () => {
    expect(tokenFrom("abc")).toBe("abc");
    expect(tokenFrom(["abc", "def"])).toBe("abc");
    expect(tokenFrom(null)).toBeNull();
    expect(tokenFrom(undefined)).toBeNull();
    expect(tokenFrom("")).toBeNull();
    expect(tokenFrom([])).toBeNull();
    expect(tokenFrom("a".repeat(65))).toBeNull();
  });

  it("truncates as Rails truncate does", () => {
    expect(truncate("short", 48)).toBe("short");
    expect(truncate("a".repeat(48), 48)).toBe("a".repeat(48));
    expect(truncate("a".repeat(49), 48)).toBe(`${"a".repeat(45)}...`);
    expect(truncate("𝕏".repeat(50), 48)).toBe(`${"𝕏".repeat(45)}...`);
  });
});

const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36";
const X_APP =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/10.60";

const CUBOT_X_APP =
  "Mozilla/5.0 (Linux; Android 12; CUBOT P50 Build/SP1A.210812.016; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.0.0 Mobile Safari/537.36 TwitterAndroid";

describe("who gets the page", () => {
  it("people go straight to the desk, from a browser, the X app or no name at all", () => {
    for (const ua of [CHROME, ANDROID, X_APP, CUBOT_X_APP, "", "   "]) {
      expect(isLinkPreviewer(ua)).toBe(false);
    }
  });

  it("link previewers and crawlers get the page", () => {
    for (const ua of [
      "Twitterbot/1.0",
      "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
      "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
      "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
      "TelegramBot (like TwitterBot)",
      "WhatsApp/2.23.20.0",
      "LinkedInBot/1.0",
      "Bluesky Cardyb/1.1",
      "http.rb/5.1.1 (Mastodon/4.3.0; +https://mastodon.social/)",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
    ]) {
      expect(isLinkPreviewer(ua)).toBe(true);
    }
  });

  it("AI crawlers are the Rails list", () => {
    expect(isAiCrawler("ClaudeBot/1.0")).toBe(true);
    expect(isAiCrawler("PerplexityBot/1.0")).toBe(true);
    expect(isAiCrawler("Twitterbot/1.0")).toBe(false);
    expect(isAiCrawler(CHROME)).toBe(false);
    expect(isAiCrawler("")).toBe(false);
  });
});

describe("clientIp", () => {
  const ip = (forwarded?: string, cloudflare?: string) =>
    clientIp(
      new Headers({
        ...(forwarded === undefined ? {} : { "x-forwarded-for": forwarded }),
        ...(cloudflare === undefined ? {} : { "cf-connecting-ip": cloudflare }),
      }),
    );

  it("names the client Cloudflare saw when the tunnel is the hop kamal-proxy names", () => {
    expect(ip("172.18.0.1", "203.0.113.9")).toBe("203.0.113.9");
    expect(ip("172.18.0.1", "2001:db8::7")).toBe("2001:db8::7");
  });

  it("ignores CF-Connecting-IP from a public peer, which did not come through the tunnel", () => {
    expect(ip("198.51.100.7", "203.0.113.9")).toBe("198.51.100.7");
  });

  it("takes the hop the proxy appended, not the one the client sent", () => {
    expect(ip("1.2.3.4, 203.0.113.9")).toBe("203.0.113.9");
    expect(ip("203.0.113.9")).toBe("203.0.113.9");
  });

  it("skips trusted proxy hops from the right, as Rails remote_ip", () => {
    expect(ip("1.2.3.4, 203.0.113.9, 10.0.0.2, 172.18.0.1")).toBe(
      "203.0.113.9",
    );
    expect(ip("198.51.100.7, 192.168.1.1, ::1")).toBe("198.51.100.7");
  });

  it("falls back to the first hop when every hop is trusted, else null", () => {
    expect(ip("10.0.0.2, 127.0.0.1")).toBe("10.0.0.2");
    expect(ip()).toBeNull();
    expect(ip("")).toBeNull();
  });
});
