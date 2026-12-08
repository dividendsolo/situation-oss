import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { accessFor } from "@/access/access";
import { loadSituations } from "@/config/situations";
import { headlines, people, tickers } from "@/db/schema";
import { parseCnbc, parseYahoo } from "@/jobs/quotes";
import { shareToken } from "@/share/lock";
import { separateDatabase, testDatabase } from "@/test/database";
import { TICKER_CAP } from "@/tickers/store";
import { ownWords, wireTitle } from "@/wire/quote";
import { channelsFor, stripData, stripFor } from "./data";
import {
  LOCKED_LINE,
  lockLandsIn,
  quoteChange,
  quoteDirection,
  quotePrice,
  stripStamp,
  utcDay,
  wireAge,
  wireClock,
} from "./format";
import { type Column, deskColumns, sharedIdOf } from "./lines";
import { closedDay, esc, panelHtml, stripHtml, webUrl } from "./render";

const t = (iso: string) => new Date(`2026-10-11T${iso}Z`);
const now = t("12:00:00");
const situations = loadSituations();
const live = { live: true };
const guest = { live: false };

let db: Awaited<ReturnType<typeof testDatabase>>;

beforeAll(async () => {
  db = await testDatabase();
  const line = (
    url: string,
    title: string,
    postedAt: Date,
    fetchedAt = postedAt,
    extra: Partial<typeof headlines.$inferInsert> = {},
  ) => ({ url, title, source: "Al Jazeera", postedAt, fetchedAt, ...extra });
  await db.insert(headlines).values([
    line("u-old", "Russian drone strike on Kyiv", t("09:00:00")),
    line("u-hour", "Ukraine reports drones over Kharkiv", t("11:30:00")),
    line(
      "u-late",
      "Russia shells Kherson overnight",
      t("10:00:00"),
      t("11:00:00"),
    ),
    line(
      "u-edit",
      "Zelensky meets envoy in Kyiv",
      t("08:00:00"),
      t("08:05:00"),
      { editedAt: t("10:00:00") },
    ),
    line("u-tiny-edit", "Kyiv metro reopens", t("08:00:00"), t("08:01:00"), {
      editedAt: t("08:00:30"),
    }),
    line(
      "u-week",
      "Ukraine grain deal stalls",
      new Date("2026-10-03T12:00:00Z"),
    ),
    line("u-none", "Weather is mild in Lisbon", t("11:00:00")),
    line(
      "h-missile",
      "Iran launches missiles at Israel",
      t("11:00:00"),
      t("11:00:00"),
      {
        source: "@qa",
      },
    ),
    line(
      "h-plain",
      "Tehran says talks continue on the nuclear file",
      t("11:05:00"),
    ),
    line(
      "h-closure",
      "Iran closes its airspace to all traffic",
      t("11:06:00"),
      t("11:06:00"),
      { source: "@qa" },
    ),
    line(
      "h-late",
      "Iran launches missiles at Israel",
      t("11:50:00"),
      t("11:50:00"),
      {
        source: "@qa",
      },
    ),
    line("u-quote", "", t("11:10:00"), t("11:10:00"), {
      source: "@someone",
      quoteAuthor: "kyivindependent",
      quoteText: "Russian missiles hit Kyiv",
    }),
    line(
      "h-pending",
      "Iran launches missiles at Israel",
      t("11:59:55"),
      t("11:59:55"),
      { source: "@qa", llmState: "pending" },
    ),
    line(
      "h-veto",
      "Iran launches missiles at Jordan",
      t("11:20:00"),
      t("11:20:00"),
      {
        source: "@qa",
        llmState: "done",
        llmSounds: "",
        llmLaunchKind: null,
        llmReason: "a report",
      },
    ),
    line(
      "h-rescue",
      "REPORTS SAY IRAN HAS LAUNCHED 40 MISSILES AT ISRAEL",
      t("11:15:00"),
      t("11:15:00"),
      {
        source: "@qa",
        llmState: "done",
        llmSounds: "missile",
        llmLaunchKind: "missile",
        llmReason: "a live launch",
      },
    ),
  ]);
});

describe("the desk wire", () => {
  it("a live reader sees every line of the last 7 days in source-time order", async () => {
    const ukraine = (await deskColumns(db, situations, live, now)).get(
      "ukraine",
    );
    expect(ukraine?.locked).toEqual([]);
    expect(ukraine?.visible.map((line) => line.url)).toEqual([
      "u-hour",
      "u-quote",
      "u-late",
      "u-old",
      "u-tiny-edit",
      "u-edit",
    ]);
  });

  it("keeps a panel's wire to the newest 100 lines, as Rails' MAX_PER_PANEL did", async () => {
    const own = await separateDatabase();
    await own.insert(headlines).values(
      Array.from({ length: 130 }, (_, i) => ({
        url: `storm-${i}`,
        title: "Hurricane Odette strengthens over the Atlantic",
        source: "Al Jazeera",
        postedAt: new Date(now.getTime() - (i + 1) * 60_000),
        fetchedAt: new Date(now.getTime() - (i + 1) * 60_000),
      })),
    );
    const weather = (await deskColumns(own, situations, live, now)).get(
      "weather",
    );
    expect(weather?.visible.length).toBe(100);
    expect(weather?.visible[0]?.url).toBe("storm-0");
    expect(weather?.locked.length).toBe(0);
  });

  it("keeps a shared line on the desk, with its REPLAY, when it is older than the newest 100", async () => {
    const own = await separateDatabase();
    await own.insert(headlines).values(
      Array.from({ length: 130 }, (_, i) => ({
        url: `hormuz-${i}`,
        title: "Iran's navy patrols the Strait of Hormuz",
        source: "@qa",
        postedAt: new Date(now.getTime() - (i + 1) * 60_000),
        fetchedAt: new Date(now.getTime() - (i + 1) * 60_000),
      })),
    );
    const [siren] = await own
      .insert(headlines)
      .values({
        url: "hormuz-siren",
        title:
          "NOW: Air raid sirens are sounding at Muwaffaq Salti Air Base, Jordan, as Iran fires missiles",
        source: "@qa",
        postedAt: new Date(now.getTime() - 10 * 24 * 60 * 60_000),
        fetchedAt: new Date(now.getTime() - 10 * 24 * 60 * 60_000),
      })
      .returning();
    const urls = (column?: Column) =>
      [...(column?.visible ?? []), ...(column?.locked ?? [])].map(
        (line) => line.url,
      );
    const plain = (await deskColumns(own, situations, live, now)).get("hormuz");
    expect(urls(plain)).not.toContain("hormuz-siren");
    const shared = (
      await deskColumns(own, situations, live, now, siren?.id)
    ).get("hormuz");
    expect(shared?.visible.length).toBe(101);
    const line = shared?.visible.at(-1);
    expect(line?.url).toBe("hormuz-siren");
    expect(line?.sounds).toContain("siren");
    expect(line?.replay).toContain("siren");
  });

  it("reads a shared id only from digits", () => {
    expect(sharedIdOf("67483")).toBe(67483);
    expect(sharedIdOf(["12", "13"])).toBe(12);
    expect(sharedIdOf("12abc")).toBeNull();
    expect(sharedIdOf("")).toBeNull();
    expect(sharedIdOf(undefined)).toBeNull();
  });

  it("a guest reads one hour behind and the lines inside the hour are locked", async () => {
    const ukraine = (await deskColumns(db, situations, guest, now)).get(
      "ukraine",
    );
    expect(ukraine?.locked.map((line) => line.url)).toEqual([
      "u-hour",
      "u-quote",
    ]);
    expect(ukraine?.visible[0]?.url).toBe("u-late");
  });

  it("a line glows only when the source time is within 15 minutes of the fetch", async () => {
    const lines = (await deskColumns(db, situations, live, now)).get(
      "ukraine",
    )?.visible;
    const byUrl = new Map(lines?.map((line) => [line.url, line]));
    expect(byUrl.get("u-hour")?.fresh).toBe(true);
    expect(byUrl.get("u-late")?.fresh).toBe(false);
  });

  it("an edit more than 60 s after the source time shows as UPDATED", async () => {
    const lines = (await deskColumns(db, situations, live, now)).get(
      "ukraine",
    )?.visible;
    const byUrl = new Map(lines?.map((line) => [line.url, line]));
    expect(byUrl.get("u-edit")?.editedAt).toEqual(t("10:00:00"));
    expect(byUrl.get("u-tiny-edit")?.editedAt).toBeNull();
  });

  it("a bare quote keeps its text in the quote fields", async () => {
    const lines = (await deskColumns(db, situations, live, now)).get(
      "ukraine",
    )?.visible;
    expect(lines?.find((line) => line.url === "u-quote")).toMatchObject({
      title: "",
      quoteAuthor: "kyivindependent",
      quoteText: "Russian missiles hit Kyiv",
    });
  });

  it("a line with no home situation is on no wire", async () => {
    const columns = await deskColumns(db, situations, live, now);
    const all = [...columns.values()].flatMap((c) => c.visible);
    expect(all.some((line) => line.url === "u-none")).toBe(false);
  });

  it("leaves a line about a launch years in the past on no wire, with no REPLAY", async () => {
    const own = await separateDatabase();
    await own.insert(headlines).values({
      url: "ai-past-launch",
      title:
        "NDX and gold have performed equally in the four years since ChatGPT launched.",
      source: "@LukeGromen",
      postedAt: t("11:45:00"),
      fetchedAt: t("11:45:00"),
    });
    const columns = await deskColumns(own, situations, live, now);
    const all = [...columns.values()].flatMap((column) => [
      ...column.visible,
      ...column.locked,
    ]);
    expect(all.map((line) => line.url)).not.toContain("ai-past-launch");
  });

  it("stamps REPLAY on a line the map draws or the ear plays, and on no other", async () => {
    const columns = await deskColumns(db, situations, live, now);
    const byUrl = new Map(
      [...columns.values()]
        .flatMap((column) => [...column.visible, ...column.locked])
        .map((line) => [line.url, line]),
    );
    expect(byUrl.get("h-missile")?.replay).toBe("missile");
    expect(byUrl.get("h-closure")?.replay).toBe("");
    expect(byUrl.get("h-plain")?.replay).toBeNull();
    expect(byUrl.get("u-old")?.replay).toBeNull();
  });

  it("an AI / Hacking line plays the ai-hacking clip, and a war-wire cyber line still plays cyber", async () => {
    const own = await separateDatabase();
    const post = (url: string, title: string, at: string) => ({
      url,
      title,
      source: "@qa",
      postedAt: t(at),
      fetchedAt: t(at),
    });
    await own
      .insert(headlines)
      .values([
        post(
          "ai-breach",
          "Hackers breach a Belgian water utility, systems knocked offline",
          "11:40:00",
        ),
        post(
          "ai-model",
          "Anthropic releases Claude 5 to every paid plan",
          "11:41:00",
        ),
        post(
          "ua-cyber",
          "Russia launches a cyberattack on Ukrainian state registries",
          "11:42:00",
        ),
        post(
          "ai-late",
          "Ransomware gang hits a hospital chain in the Netherlands",
          "11:50:00",
        ),
      ]);
    const lines = (columns: Map<string, Column>) =>
      new Map(
        [...columns.entries()].flatMap(([key, column]) =>
          [...column.visible, ...column.locked].map((line) => [
            line.url,
            { key, sounds: line.sounds, replay: line.replay },
          ]),
        ),
      );
    const seen = lines(await deskColumns(own, situations, live, now));
    expect(seen.get("ai-breach")).toEqual({
      key: "ai_hacking",
      sounds: ["aihacking"],
      replay: "aihacking",
    });
    expect(seen.get("ai-model")).toEqual({
      key: "ai_hacking",
      sounds: ["aihacking"],
      replay: "aihacking",
    });
    expect(seen.get("ua-cyber")).toEqual({
      key: "ukraine",
      sounds: ["cyber"],
      replay: "cyber",
    });
    const locked = lines(await deskColumns(own, situations, guest, now));
    expect(locked.get("ai-late")?.replay).toBeNull();
  });

  it("draws no REPLAY on a guest's locked row", async () => {
    const columns = await deskColumns(db, situations, guest, now);
    const locked = [...columns.values()].flatMap((column) => column.locked);
    expect(locked.map((line) => line.url)).toContain("h-late");
    expect(locked.find((line) => line.url === "h-late")?.replay).toBeNull();
  });

  it("holds a pending line off the desk until the hold passes", async () => {
    const atOnce = await deskColumns(db, situations, live, now);
    const urls = [...atOnce.values()]
      .flatMap((column) => [...column.visible, ...column.locked])
      .map((line) => line.url);
    expect(urls).not.toContain("h-pending");

    const later = new Date(now.getTime() + 11_000);
    const shown = await deskColumns(db, situations, live, later);
    const line = [...shown.values()]
      .flatMap((column) => [...column.visible, ...column.locked])
      .find((candidate) => candidate.url === "h-pending");
    expect(line?.sounds).toContain("missile");
  });

  it("draws a done line's answer instead of the regex, and empties a vetoed one", async () => {
    const columns = await deskColumns(db, situations, live, now);
    const byUrl = new Map(
      [...columns.values()]
        .flatMap((column) => [...column.visible, ...column.locked])
        .map((line) => [line.url, line]),
    );
    expect(byUrl.get("h-veto")?.sounds).toEqual([]);
    expect(byUrl.get("h-rescue")?.sounds).toContain("missile");
  });

  it("a quote post draws its quote from the fields", () => {
    expect(
      wireTitle({ title: "Big if true", quoteAuthor: "a", quoteText: "b" }),
    ).toEqual({ main: "Big if true", quoted: "QT @a: b" });
    expect(
      wireTitle({ title: "Plain", quoteAuthor: null, quoteText: null }),
    ).toEqual({ main: "Plain", quoted: null });
  });
});

describe("the desk format", () => {
  it("ages and clocks read as in Rails", () => {
    expect(wireAge(t("11:59:00"), now)).toBe("NOW");
    expect(wireAge(t("11:15:00"), now)).toBe("45 MIN");
    expect(wireAge(t("09:58:00"), now)).toBe("2H 2M");
    expect(wireAge(new Date("2026-10-09T10:00:00Z"), now)).toBe("2D 2H");
    expect(wireClock(t("09:05:00"))).toBe("09:05Z");
    expect(lockLandsIn(t("11:30:00"), now)).toBe(30);
    expect(lockLandsIn(t("10:00:00"), now)).toBe(1);
  });

  it("a post's quote is context; a bare quote's text is its own", () => {
    expect(
      ownWords({ title: "Big if true", quoteAuthor: "a", quoteText: "b" }),
    ).toBe("Big if true");
    expect(ownWords({ title: "", quoteAuthor: "a", quoteText: "b" })).toBe(
      "⟳ @a: b",
    );
    expect(
      ownWords({ title: "Plain", quoteAuthor: null, quoteText: null }),
    ).toBe("Plain");
  });

  it("a locked row ships the plain locked line, never the headline's words", () => {
    const locked = {
      id: 9,
      url: "https://x.test/9",
      title: "Iran fires 12 missiles at the Strait",
      source: "@qa",
      postedAt: t("11:30:00"),
      editedAt: null,
      fresh: true,
      sounds: [],
      replay: null,
      mediaType: null,
      mediaUrl: null,
      quoteAuthor: null,
      quoteText: null,
    };
    const html = panelHtml(
      { visible: [], locked: [locked] },
      { live: false, ask: "start_free_week", now },
    );
    expect(html.match(/class="desk-locked-title"[^>]*>([^<]*)</)?.[1]).toBe(
      LOCKED_LINE,
    );
    for (const word of ["Iran", "fires", "missiles", "Strait"]) {
      expect(html).not.toContain(word);
    }
  });

  it("draws the locked line under the same blur", () => {
    const css = readFileSync(
      new URL("../app/desk/desk.css", import.meta.url),
      "utf8",
    );
    expect(css).toMatch(/\.desk-locked-title\s*\{[^}]*filter: blur\(5px\)/);
  });

  it("quotes format as in Rails", () => {
    const item = { symbol: "X", label: "X", format: "usd" };
    expect(quotePrice(item, 1234.5)).toBe("$1,234.50");
    expect(quotePrice({ ...item, format: "usd0" }, 1234.5)).toBe("$1,235");
    expect(quotePrice({ ...item, format: "pct" }, 4.256)).toBe("4.26%");
    expect(quotePrice({ ...item, format: "num" }, 3)).toBe("3.00");
    expect(quotePrice(item, null)).toBe("--");
    expect(quoteChange(1.234)).toBe("+1.23%");
    expect(quoteChange(-0.5)).toBe("-0.5%");
    expect(quoteDirection(null)).toBe("flat");
    expect(quoteDirection(-1)).toBe("down");
  });

  it("a market's day is the UTC day of its last trade", () => {
    expect(utcDay(new Date("2026-10-09T21:00:00Z"))).toBe("FRI");
    expect(utcDay(new Date("2026-10-11T12:00:00Z"))).toBe("SUN");
  });

  it("stamps the strip's read time, and its day only when it is not today", () => {
    expect(stripStamp(t("11:59:30"), now)).toBe("11:59:30Z");
    expect(stripStamp(new Date("2026-10-09T21:00:00Z"), now)).toBe(
      "FRI 21:00:00Z",
    );
  });

  it("a tile is closed when its last trade is older than the market's gap", () => {
    const fetchedAt = t("12:00:00");
    const friday = new Date("2026-10-09T21:00:00Z");
    expect(closedDay({ lastTime: friday, fetchedAt })).toBe("FRI");
    expect(closedDay({ lastTime: t("10:00:00"), fetchedAt })).toBe("SUN");
    expect(closedDay({ lastTime: t("11:49:00"), fetchedAt })).toBeNull();
    expect(closedDay({ lastTime: null, fetchedAt })).toBeNull();
    expect(closedDay(null)).toBeNull();
  });
});

describe("the desk markup", () => {
  it("escapes every line it draws", () => {
    expect(esc(`<b a="1">'&`)).toBe("&lt;b a=&quot;1&quot;&gt;&#39;&amp;");
    const html = panelHtml(
      {
        visible: [
          {
            id: 1,
            url: "https://x.test/?a=1&b=<2>",
            title: "<script>alert(1)</script>",
            source: "@evil",
            postedAt: t("11:30:00"),
            editedAt: null,
            fresh: true,
            sounds: ["missile"],
            replay: "missile",
            mediaType: null,
            mediaUrl: null,
            quoteAuthor: null,
            quoteText: null,
          },
        ],
        locked: [],
      },
      { live: true, ask: "none", now },
    );
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain('href="https://x.test/?a=1&amp;b=&lt;2&gt;"');
    expect(html).toContain("data-fresh");
    expect(html).toContain('data-sound="missile"');
    expect(html).toContain('class="wire-replay"');
    expect(html).toContain('data-replay="missile"');
    expect(html).toContain("data-hot");
  });

  it("the lockbox asks a guest to start the week and a week-over reader to buy", () => {
    const locked = {
      id: 2,
      url: "u",
      title: "Secret",
      source: "S",
      postedAt: t("11:40:00"),
      editedAt: null,
      fresh: true,
      sounds: [],
      replay: null,
      mediaType: null,
      mediaUrl: null,
      quoteAuthor: null,
      quoteText: null,
    };
    const column = { visible: [], locked: [locked] };
    const asGuest = panelHtml(column, {
      live: false,
      ask: "start_free_week",
      now,
    });
    expect(asGuest).toContain('href="/#week"');
    expect(asGuest).toContain("1 update in the last hour");
    expect(asGuest).not.toContain("LANDS IN");
    expect(asGuest).not.toContain("Secret");
    expect(asGuest).not.toContain('class="wire-replay"');
    expect(panelHtml(column, { live: false, ask: "buy", now })).toContain(
      'href="/buy"',
    );
  });

  it("a link that is not http or https goes nowhere", () => {
    expect(webUrl("javascript:alert(1)")).toBe("#");
    expect(webUrl("https://example.com/a")).toBe("https://example.com/a");
  });

  it("a line with media plays it through the site's own media route", () => {
    const line = {
      id: 7,
      url: "https://x.test/7",
      title: "Clip",
      source: "@qa",
      postedAt: t("11:30:00"),
      editedAt: null,
      fresh: true,
      sounds: [],
      replay: null,
      mediaType: "video",
      mediaUrl: "https://video.twimg.com/qa.mp4",
      quoteAuthor: null,
      quoteText: null,
    };
    const html = panelHtml(
      { visible: [line], locked: [] },
      {
        live: true,
        ask: "none",
        now,
      },
    );
    expect(html).toContain(`data-media-url="/media/7?t=${shareToken("7")}"`);
    expect(html).not.toContain("twimg");
    expect(
      panelHtml(
        { visible: [line], locked: [] },
        {
          live: false,
          ask: "none",
          now,
        },
      ),
    ).not.toContain("data-media-url");
  });

  it("an empty wire says it is quiet", () => {
    expect(
      panelHtml({ visible: [], locked: [] }, { live: true, ask: "none", now }),
    ).toContain("Wire quiet. No matching headlines right now.");
  });

  it("the strip shows each quote and the oldest fetch time", () => {
    const html = stripHtml(
      [
        {
          group: "Energy",
          items: [{ symbol: "CL=F", label: "WTI", format: "usd" }],
        },
      ],
      new Map([
        [
          "yahoo:CL=F",
          {
            price: 91.07,
            changePct: -0.85,
            lastTime: t("11:59:30"),
            fetchedAt: now,
          },
        ],
      ]),
      null,
      now,
    );
    expect(html).toContain("ENERGY");
    expect(html).toContain('<span class="tile-price">$91.07</span>');
    expect(html).toContain('class="tile-change down">-0.85%');
    expect(html).toContain("LAST <b>12:00:00Z</b>");
    expect(html).not.toContain("tile-day");
  });

  it("marks a closed market's tile with the day of its last trade", () => {
    const wti = parseCnbc("@CL.1", {
      FormattedQuoteResult: {
        FormattedQuote: [
          { last: "101.41", change_pct: "UNCH", last_time: "2026-10-09" },
        ],
      },
    });
    const gold = parseYahoo({
      chart: {
        result: [
          {
            meta: {
              symbol: "GC=F",
              regularMarketPrice: 4036.9,
              regularMarketTime: Date.parse("2026-10-09T21:00:00Z") / 1000,
            },
            indicators: { quote: [{ close: [4000, 4030, 4036.9] }] },
          },
        ],
      },
    });
    const html = stripHtml(
      [
        {
          group: "Metals",
          items: [
            { symbol: "@CL.1", source: "cnbc", label: "WTI", format: "usd" },
            { symbol: "GC=F", label: "GOLD", format: "usd" },
            { symbol: "SI=F", label: "SILVER", format: "usd" },
          ],
        },
      ],
      new Map([
        ["cnbc:@CL.1", { ...wti, fetchedAt: now }],
        ["yahoo:GC=F", { ...gold, fetchedAt: now }],
        [
          "yahoo:SI=F",
          {
            price: 48.2,
            changePct: 0.52,
            lastTime: t("11:59:00"),
            fetchedAt: now,
          },
        ],
      ]),
      null,
      now,
    );
    expect(html.match(/class="tile-day"/g)?.length).toBe(2);
    expect(html).toContain(
      '<span class="tile-day" title="Market closed; last trade FRI">FRI</span>',
    );
    expect(html).toContain("LAST <b>12:00:00Z</b>");
  });

  it("dates the strip's LAST stamp when the oldest fetch is not today", () => {
    const html = stripHtml(
      [
        {
          group: "Energy",
          items: [{ symbol: "CL=F", label: "WTI", format: "usd" }],
        },
      ],
      new Map([
        [
          "yahoo:CL=F",
          {
            price: 91.07,
            changePct: -0.85,
            lastTime: new Date("2026-10-07T09:00:00Z"),
            fetchedAt: new Date("2026-10-07T09:00:00Z"),
          },
        ],
      ]),
      null,
      now,
    );
    expect(html).toContain("LAST <b>WED 09:00:00Z</b>");
  });
});

describe("the MY TICKERS page", () => {
  const groups = [
    {
      group: "Energy",
      items: [{ symbol: "CL=F", label: "WTI", format: "usd" }],
    },
    {
      group: "Metals",
      items: [{ symbol: "GC=F", label: "GOLD", format: "usd" }],
    },
  ];
  const quote = (price: number, changePct: number | null) => ({
    price,
    changePct,
    lastTime: t("11:59:00"),
    fetchedAt: now,
  });
  const held = new Map([
    ["yahoo:CL=F", quote(91.07, -0.85)],
    ["yahoo:GC=F", quote(4036.9, 0.4)],
    ["yahoo:AAPL", quote(231.45, 1.24)],
    ["yahoo:BTC-USD", quote(104231.5, -2.1)],
  ]);
  const dots = (html: string) =>
    [
      ...html.matchAll(
        /<span class="strip-dots" aria-hidden="true">((?:<span[^>]*><\/span>)*)<\/span>/g,
      ),
    ].map((match) => (match[1]?.match(/<span/g) ?? []).length);

  it("a guest gets no MY TICKERS page", () => {
    const html = stripHtml(groups, held, null, now);
    expect(html).not.toContain("MY TICKERS");
    expect(html).not.toContain("ticker-plus");
  });

  it("comes after the shared groups, in the same tile look", () => {
    const html = stripHtml(groups, held, null, now, ["AAPL"]);
    expect(html.indexOf("MY TICKERS")).toBeGreaterThan(html.indexOf("METALS"));
    const mine = html.slice(html.indexOf("strip-page-tickers"));
    expect(mine).toContain('<span class="tile-label">AAPL</span>');
    expect(mine).toContain('<span class="tile-price">231.45</span>');
    expect(mine).toContain('class="tile-change up">+1.24%');
    expect(mine).toContain(
      '<button type="button" class="tile-remove" data-ticker="AAPL" title="Remove AAPL from MY TICKERS"',
    );
  });

  it("keeps the order the tickers were added in", () => {
    const html = stripHtml(groups, held, null, now, ["AAPL", "BTC-USD"]);
    expect(html.indexOf('data-ticker="AAPL"')).toBeLessThan(
      html.indexOf('data-ticker="BTC-USD"'),
    );
  });

  it("marks a closed market's ticker the way the shared tiles do", () => {
    const closed = new Map([
      ["yahoo:AAPL", { ...quote(231.45, 0), lastTime: t("11:59:00") }],
      [
        "yahoo:BTC-USD",
        {
          price: 104231.5,
          changePct: -2.1,
          lastTime: new Date("2026-10-09T21:00:00Z"),
          fetchedAt: new Date("2026-10-11T12:00:00Z"),
        },
      ],
    ]);
    const html = stripHtml(groups, closed, null, now, ["AAPL", "BTC-USD"]);
    expect(
      html.match(
        /<span class="tile-day" title="Market closed; last trade FRI">FRI<\/span>/g,
      ),
    ).toHaveLength(1);
  });

  it("a ticker with no quote yet reads as no price", () => {
    const alone = new Map<string, ReturnType<typeof quote>>();
    const html = stripHtml([], alone, null, now, ["AAPL"]);
    expect(html).toContain('<span class="tile-price">--</span>');
  });

  it("says the page is empty before the first ticker", () => {
    expect(stripHtml(groups, held, null, now, [])).toContain(
      '<span class="ticker-empty">No tickers yet.</span>',
    );
  });

  it("offers the plus up to nine tickers and drops it at ten", () => {
    const nine = Array.from({ length: 9 }, (_unused, i) => `T${i}`);
    const ten = Array.from({ length: TICKER_CAP }, (_unused, i) => `T${i}`);
    const open = stripHtml(groups, held, null, now, nine);
    expect(open).toContain('class="ticker-plus"');
    expect(open).toContain('class="ticker-add" hidden');
    const full = stripHtml(groups, held, null, now, ten);
    expect(full).not.toContain("ticker-plus");
    expect(full).not.toContain("ticker-add");
    expect(full).not.toContain("ticker-note");
  });

  it("counts the extra page in the dots and points the last group at it", () => {
    expect(dots(stripHtml(groups, held, null, now))).toEqual([2, 2]);
    const html = stripHtml(groups, held, null, now, ["AAPL"]);
    expect(dots(html)).toEqual([3, 3, 3]);
    expect(html).toContain('title="Next group: MY TICKERS"');
    expect(html).toContain('title="Next group: Energy"');
    expect(html).toContain(
      '<button type="button" class="strip-pin" data-group="MY TICKERS"',
    );
  });

  it("is the only page a signed-in person with no groups sees", () => {
    const html = stripHtml([], held, null, now, ["AAPL"]);
    expect(html).not.toContain('data-group="MY TICKERS" hidden');
    expect(html).toContain('data-group="MY TICKERS"');
  });
});

describe("the strip's own tickers", () => {
  it("comes from the person's account, and a guest has none", async () => {
    expect(await stripData(db, now)).toMatchObject({ tickers: null });
    await db.insert(people).values({
      id: "qa",
      email: "qa@example.com",
      unsubscribeToken: "qa-token",
    });
    await db.insert(tickers).values([
      { personId: "qa", symbol: "AAPL" },
      { personId: "qa", symbol: "BTC-USD" },
    ]);
    const mine = await stripData(db, now, "qa");
    expect(mine.tickers).toEqual(["AAPL", "BTC-USD"]);
    expect(await stripFor(db, now, "qa")).toContain(
      '<span class="tile-label">BTC-USD</span>',
    );
    expect(await stripFor(db, now)).not.toContain("MY TICKERS");
  });
});

describe("the desk player", () => {
  const find = (key: string) => {
    const situation = situations.find((s) => s.key === key);
    if (!situation) throw new Error(key);
    return situation;
  };

  const onAir = (channelId: string, videoId: string) =>
    new Map([
      [
        channelId,
        {
          state: "live" as const,
          videoId,
          title: "",
          startsAt: null,
        },
      ],
    ]);

  const AL_JAZEERA = "UCNye-wNBqNL5ZzHSJj3l8Bg";
  const TRT = "UC7fWeaHhqgM4Ry-RMpM2YYw";
  const ENFORCER = "UCM-eRxEc_TutiPIbOS1YYbw";
  const DW = "UCknLrEdhRCp1aegoMqRaCZg";
  const BLOOMBERG = "UCIALMKvObZNtJ6AmdCLP7Lg";
  const RYAN_HALL = "UCJHAT3Uvv-g3I8H3GhHWV7w";

  it("a live reader gets the map first, then the channels the live check found live, in config order", () => {
    const channels = channelsFor(
      find("hormuz"),
      live,
      new Map([...onAir(AL_JAZEERA, "aj7"), ...onAir(ENFORCER, "enc9")]),
    );
    expect(channels.map((c) => c.short)).toEqual([
      "MAP",
      "AL JAZEERA",
      "ENFORCER",
      "SHIPS",
      "AIR",
      "GPS JAM",
    ]);
    expect(channels[0]?.url).toBe("/map/hormuz/embed");
    expect(channels[1]?.url).toBe(
      "https://www.youtube-nocookie.com/embed/aj7?autoplay=1&mute=1&cc_load_policy=1&playsinline=1&enablejsapi=1",
    );
  });

  it("leaves a channel out of the rotation while no live video answers for it", () => {
    const channels = channelsFor(find("weather"), live);
    expect(channels).toEqual([]);
    expect(
      channelsFor(find("hormuz"), live, onAir(AL_JAZEERA, "aj7")).map(
        (c) => c.short,
      ),
    ).toEqual(["MAP", "AL JAZEERA", "SHIPS", "AIR", "GPS JAM"]);
  });

  it("never builds a by-channel embed, on any channel of any situation", () => {
    const allLive = new Map(
      [AL_JAZEERA, TRT, ENFORCER, DW, BLOOMBERG, RYAN_HALL].map((channelId) => [
        channelId,
        {
          state: "live" as const,
          videoId: "abc123",
          title: "",
          startsAt: null,
        },
      ]),
    );
    const urls = situations.flatMap((situation) =>
      channelsFor(situation, live, allLive).map((channel) => channel.url),
    );
    expect(urls).toContain(
      "https://www.youtube-nocookie.com/embed/abc123?autoplay=1&mute=1&cc_load_policy=1&playsinline=1&enablejsapi=1",
    );
    expect(urls.some((url) => url.includes("live_stream?channel="))).toBe(
      false,
    );
  });

  it("takes the exact live video a channel is on, and nothing else", () => {
    const waiting = channelsFor(find("weather"), live);
    expect(waiting).toEqual([]);
    expect(
      channelsFor(find("weather"), live, onAir(RYAN_HALL, "rh7"))[0]?.url,
    ).toBe(
      "https://www.youtube-nocookie.com/embed/rh7?autoplay=1&mute=1&cc_load_policy=1&playsinline=1&enablejsapi=1",
    );
  });

  it("us_debt's player holds the clock first, then the situation's own stream", () => {
    const channels = channelsFor(
      find("us_debt"),
      live,
      onAir(BLOOMBERG, "bl7"),
    );
    expect(channels.map((c) => c.short)).toEqual(["CLOCK", "BLOOMBERG"]);
    expect(channels[0]?.url).toBe("/clock/embed");
    expect(channels[0]?.title).toBe("Debt Clock");
  });

  it("a guest sees the clock where the situation has no map, as production does", () => {
    const channels = channelsFor(find("us_debt"), guest);
    expect(channels.map((c) => c.short)).toEqual(["CLOCK"]);
    expect(channels[0]?.url).toBe("/clock/embed");
  });

  it("only the US Debt panel carries the clock", () => {
    const allLive = new Map(
      [AL_JAZEERA, TRT, ENFORCER, DW, BLOOMBERG, RYAN_HALL].map((channelId) => [
        channelId,
        {
          state: "live" as const,
          videoId: "abc123",
          title: "",
          startsAt: null,
        },
      ]),
    );
    const withClock = situations.filter((situation) =>
      channelsFor(situation, live, allLive).some(
        (channel) => channel.short === "CLOCK",
      ),
    );
    expect(withClock.map((situation) => situation.key)).toEqual(["us_debt"]);
  });

  it("a guest gets only the map where the situation has one", () => {
    expect(channelsFor(find("hormuz"), guest).map((c) => c.url)).toEqual([
      "/map/hormuz/embed",
    ]);
    expect(channelsFor(find("weather"), guest)).toEqual([]);
  });

  it("access decides the player, not sign-in", () => {
    const weekOver = accessFor(
      { access: "free_week", freeWeekEndsAt: t("11:00:00") },
      now,
    );
    expect(weekOver.live).toBe(false);
    expect(channelsFor(find("ukraine"), weekOver).map((c) => c.url)).toEqual([
      "/map/ukraine/embed",
    ]);
  });
});
