import { beforeEach, describe, expect, it } from "vitest";
import { loadSituations } from "@/config/situations";
import { headlines, people } from "@/db/schema";
import type { Mail } from "@/mail/mailer";
import { testDatabase } from "@/test/database";
import { homeFor } from "@/wire/home";
import { normalizeText, sendDaily } from "./digest";
import { jevClient, type SameStory } from "./jev";
import { unsubscribe } from "./unsubscribe";

const NOW = new Date("2026-10-05T11:00:00Z");
const HOUR = 60 * 60 * 1000;
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR);
const situations = loadSituations();

let db: Awaited<ReturnType<typeof testDatabase>>;
let sent: Mail[];
let seq = 0;

const never: SameStory = async () => null;

const run = (
  sameStory: SameStory = never,
  sendMail = async (mail: Mail) => {
    sent.push(mail);
  },
) =>
  sendDaily({
    db,
    situations,
    sendMail,
    sameStory,
    baseURL: "https://situation.example",
    now: NOW,
  });

const reader = async (
  email: string,
  fields: Partial<typeof people.$inferInsert> = {},
) => {
  seq += 1;
  await db.insert(people).values({
    id: `p-${seq}`,
    email,
    access: "free_week",
    freeWeekEndsAt: new Date(NOW.getTime() + 3 * 24 * HOUR),
    confirmedAt: ago(48),
    dailySubscribed: true,
    unsubscribeToken: `token-${seq}`,
    ...fields,
  });
};

const line = async (
  title: string,
  postedAt: Date,
  fields: Partial<typeof headlines.$inferInsert> = {},
) => {
  seq += 1;
  await db.insert(headlines).values({
    url: `u-${seq}`,
    title,
    source: "@a",
    postedAt,
    fetchedAt: postedAt,
    ...fields,
  });
};

beforeEach(async () => {
  db = await testDatabase();
  sent = [];
});

describe("one home per line", () => {
  it("sends an Iran line to Hormuz and a Russia line to Ukraine", () => {
    expect(
      homeFor(situations, {
        title: "Iran launched missiles at target 1",
        source: "@a",
      })?.key,
    ).toBe("hormuz");
    expect(
      homeFor(situations, {
        title: "Russia launched missiles at Kyiv",
        source: "@b",
      })?.key,
    ).toBe("ukraine");
  });
});

describe("Situation Daily", () => {
  it("emails a confirmed reader the lines of the last 24 hours, each linked to its map row", async () => {
    await reader("test@example.com");
    await line("Iran launches missiles at Israel", ago(2));
    expect(await run()).toEqual({ recipients: 1, sent: 1, failed: 0 });
    const [mail] = sent;
    expect(mail?.to).toBe("test@example.com");
    expect(mail?.subject).toBe("Situation Daily — October 05, 2026");
    expect(mail?.text).toContain("Iran / Strait of Hormuz");
    expect(mail?.text).toMatch(/\/map\/hormuz\?h=\d+/);
    expect(mail?.html).toMatch(/\/map\/hormuz\?h=\d+/);
    expect(mail?.text).toContain("/join/unsubscribe/token-");
    expect(mail?.text).toContain("$5 a month");
    expect(mail?.text).toContain("$50 a year");
    expect(mail?.text).not.toContain("$99");
    expect(mail?.headers?.["List-Unsubscribe"]).toContain("/join/unsubscribe/");
  });

  it("keeps the top 5 per situation and leaves out situations with none", async () => {
    await reader("daily@example.com");
    for (let i = 0; i < 7; i++) {
      await line(`Iran launches missiles at target ${i + 1}`, ago(i + 1));
    }
    await run();
    const text = sent[0]?.text ?? "";
    expect(text.match(/Iran launches missiles at target \d+/g)).toHaveLength(5);
    expect(text).not.toContain("Ukraine");
  });

  it("ranks a missile above a siren, then the newest first", async () => {
    await reader("daily@example.com");
    await line("Air raid sirens in Tel Aviv as Iran launches missiles", ago(1));
    await line("Iran launches missiles at Haifa", ago(5));
    await line("Iran launches missiles at Eilat", ago(3));
    await run();
    const text = sent[0]?.text ?? "";
    expect(text.indexOf("Eilat")).toBeLessThan(text.indexOf("Haifa"));
    expect(text.indexOf("Haifa")).toBeLessThan(text.indexOf("Air raid sirens"));
  });

  it("sends nothing when no line sounds in the last 24 hours", async () => {
    await reader("daily@example.com");
    await line("Iran launches missiles at target", ago(30));
    await line("Iran says talks will resume", ago(2));
    await run();
    expect(sent).toEqual([]);
  });

  it("sends only to confirmed, subscribed people", async () => {
    await reader("unconfirmed@example.com", { confirmedAt: null });
    await reader("gone@example.com", { dailySubscribed: false });
    await line("Iran launches missiles at target", ago(2));
    expect(await run()).toMatchObject({ recipients: 0, sent: 0 });
  });

  it("leaves out a line with media", async () => {
    await reader("daily@example.com");
    await line("Iran launches missiles at Eilat", ago(2), {
      mediaType: "video",
    });
    await line("Iran launches missiles at Haifa", ago(2));
    await run();
    expect(sent[0]?.text).not.toContain("Eilat");
    expect(sent[0]?.text).toContain("Haifa");
  });

  it("reads a quote line from its fields: a bare quote is the line, a post's quote is context", async () => {
    await reader("daily@example.com");
    await line("", ago(2), {
      quoteAuthor: "PressTV",
      quoteText: "Iran launches missiles at Haifa",
    });
    await line("Iran says the strait stays open", ago(3), {
      quoteAuthor: "PressTV",
      quoteText: "Iran launches missiles at a tanker in the strait",
    });
    await run();
    const text = sent[0]?.text ?? "";
    expect(text).toContain("Iran launches missiles at Haifa");
    expect(text).not.toContain("stays open");
    expect(text).not.toContain("at a tanker");
  });

  it("gives a lifetime reader no offer", async () => {
    await reader("lifer@example.com", { access: "lifetime" });
    await line("Iran launches missiles at target", ago(2));
    await run();
    expect(sent[0]?.text).not.toContain("/buy");
    expect(sent[0]?.html).not.toContain("$5");
  });

  it("gives an active subscriber no offer, and a lapsed one the offer", async () => {
    await reader("sub@example.com", {
      access: "subscription",
      subscriptionEndsAt: new Date(NOW.getTime() + 3 * HOUR),
    });
    await reader("lapsed@example.com", {
      access: "subscription",
      subscriptionEndsAt: ago(1),
    });
    await line("Iran launches missiles at target", ago(2));
    await run();
    const byTo = Object.fromEntries(sent.map((mail) => [mail.to, mail.html]));
    expect(byTo["sub@example.com"]).not.toContain("$5");
    expect(byTo["lapsed@example.com"]).toContain("$5");
  });

  it("reads the day one hour behind for a reader whose free week is over", async () => {
    await reader("live@example.com");
    await reader("over@example.com", { freeWeekEndsAt: ago(1) });
    await line("Iran launches missiles at Haifa", ago(0.5));
    await line("Iran launches missiles at Eilat", ago(24.5));
    await run();
    const byTo = Object.fromEntries(sent.map((m) => [m.to, m.text]));
    expect(byTo["live@example.com"]).toContain("Haifa");
    expect(byTo["live@example.com"]).not.toContain("Eilat");
    expect(byTo["over@example.com"]).not.toContain("Haifa");
    expect(byTo["over@example.com"]).toContain("Eilat");
  });

  it("dedupes the same line from two sources, and BREAKING or a link does not make it new", async () => {
    await reader("daily@example.com");
    await line("Iran launches missiles at target in the Strait", ago(3), {
      source: "@a",
    });
    await line("Iran launches missiles at target in the Strait", ago(2), {
      source: "@b",
    });
    await line(
      "BREAKING: Iran launches missiles at target in the Strait! https://t.co/abc",
      ago(1),
    );
    await run();
    expect(
      sent[0]?.text.match(/missiles at target in the Strait/g),
    ).toHaveLength(1);
  });

  it("frees the slot of a duplicate for the next line", async () => {
    await reader("daily@example.com");
    for (let i = 0; i < 5; i++) {
      await line(`Iran launches missiles at target North ${i + 1}`, ago(i + 2));
    }
    await line("Iran launches missiles at target North 4", ago(1));
    await run();
    const text = sent[0]?.text ?? "";
    expect(text.match(/target North \d/g)?.sort()).toEqual([
      "target North 1",
      "target North 2",
      "target North 3",
      "target North 4",
      "target North 5",
    ]);
  });

  it("drops a reworded copy when Jev says it is the same story, and keeps both when not", async () => {
    await reader("daily@example.com");
    await line(
      "Iran launches missiles at tanker in the Strait of Hormuz",
      ago(3),
    );
    await line("Missiles fly over oil vessel near Hormuz waterway", ago(2));
    await run(async () => true);
    expect(sent[0]?.text).toContain("oil vessel");
    expect(sent[0]?.text).not.toContain("tanker");
    sent = [];
    await run(async () => false);
    expect(sent[0]?.text).toContain("tanker");
    expect(sent[0]?.text).toContain("oil vessel");
  });

  it("asks Jev each pair once, however many readers", async () => {
    await reader("a@example.com");
    await reader("b@example.com");
    await line(
      "Iran launches missiles at tanker in the Strait of Hormuz",
      ago(3),
    );
    await line("Missiles fly over oil vessel near Hormuz waterway", ago(2));
    let asks = 0;
    await run(async () => {
      asks += 1;
      return false;
    });
    expect(sent).toHaveLength(2);
    expect(asks).toBe(1);
  });

  it("logs a failed send and goes on to the next reader", async () => {
    await reader("bad@example.com");
    await reader("good@example.com");
    await line("Iran launches missiles at target", ago(2));
    const result = await run(never, async (mail) => {
      if (mail.to === "bad@example.com") throw new Error("smtp down");
      sent.push(mail);
    });
    expect(result).toEqual({ recipients: 2, sent: 1, failed: 1 });
    expect(sent.map((m) => m.to)).toEqual(["good@example.com"]);
  });
});

describe("the Jev check", () => {
  it("says nothing without a key and makes no call", async () => {
    let calls = 0;
    const ask = jevClient(undefined, {
      fetcher: async () => {
        calls += 1;
        return new Response("{}");
      },
    });
    expect(await ask("a", "b")).toBeNull();
    expect(calls).toBe(0);
  });

  it("reads the probability and falls back to nothing on an error", async () => {
    const answer = (noul: number) =>
      jevClient("key", {
        fetcher: async () =>
          new Response(JSON.stringify({ answers: { relevant: { noul } } })),
      });
    expect(await answer(0.8)("a", "b")).toBe(true);
    expect(await answer(0.2)("a", "b")).toBe(false);
    const failing = jevClient("key", {
      fetcher: async () => new Response("no", { status: 500 }),
    });
    expect(await failing("a", "b")).toBeNull();
  });

  it("waits when it has asked 15 times in a minute", async () => {
    let clock = 0;
    const waits: number[] = [];
    const ask = jevClient("key", {
      clock: () => clock,
      sleep: async (ms) => {
        waits.push(ms);
        clock += ms;
      },
      fetcher: async () =>
        new Response(JSON.stringify({ answers: { relevant: { noul: 0 } } })),
    });
    for (let i = 0; i < 16; i++) await ask("a", "b");
    expect(waits).toEqual([60_000]);
  });
});

describe("normalized text", () => {
  it("drops BREAKING, links, emoji and punctuation", () => {
    expect(normalizeText("🚨 BREAKING: Iran fires! https://t.co/x")).toBe(
      "iran fires",
    );
  });
});

describe("unsubscribe", () => {
  it("stops the email for the token's owner only", async () => {
    await reader("a@example.com");
    await reader("b@example.com");
    const [first] = await db.select().from(people);
    expect(await unsubscribe(db, first?.unsubscribeToken ?? "", NOW)).toBe(
      true,
    );
    expect(await unsubscribe(db, "no-such-token", NOW)).toBe(false);
    const rows = await db.select().from(people);
    expect(rows.filter((p) => p.dailySubscribed)).toHaveLength(1);
    expect(rows.find((p) => !p.dailySubscribed)?.unsubscribedAt).toEqual(NOW);
  });
});
