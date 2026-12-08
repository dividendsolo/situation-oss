import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ACQUISITION_COOKIE } from "@/analytics/acquisition";
import { createAuth } from "@/auth/auth";
import {
  loadSituations,
  type MarketItem,
  type Situation,
} from "@/config/situations";
import { aircraft, headlines, people, quotes } from "@/db/schema";
import type { Mail } from "@/mail/mailer";
import { flashEmailCookie } from "@/session/flash";
import { separateDatabase, testDatabase } from "@/test/database";
import {
  deskWithQuery,
  siteRef,
  skipsLanding,
  tapeFor,
  teasersFor,
  timeAgo,
  toWeek,
  truncate,
  WEEK_ERRORS,
  weekAlert,
  wireCountFor,
} from "./landing";
import { monitorFor } from "./monitor";
import { CUT_FIX, CUT_RESULT, ease, storyAt } from "./story";
import { clearBusy, markBusy, type Pane, swapPane } from "./swap";

const now = new Date("2026-10-12T14:05:00Z");
const sent: Mail[] = [];
let db: Awaited<ReturnType<typeof testDatabase>>;
let auth: ReturnType<typeof createAuth>;

vi.mock("@/auth/server", () => ({ getAuth: () => auth }));
vi.mock("@/db/server", () => ({ getDb: () => db }));

beforeAll(async () => {
  db = await testDatabase();
  auth = createAuth({
    db,
    sendMail: async (mail) => {
      sent.push(mail);
    },
    baseURL: "http://localhost:3472",
    secret: "test-secret-that-is-long-enough-for-better-auth",
    now: () => now,
  });
});

beforeEach(() => {
  sent.length = 0;
});

const situation = (key: string, keywords: string[]): Situation => ({
  key,
  name: key,
  short: key,
  globe: null,
  keywords,
  xAccounts: [],
  clocks: [],
  winsTies: false,
  videos: [],
  hasMap: false,
});

const minutesAgo = (minutes: number) =>
  new Date(now.getTime() - minutes * 60 * 1000);

describe("the readout", () => {
  it("REF reads the UTC date the Rails way", () => {
    expect(siteRef(now)).toBe("SIT-2026-1012");
  });

  it("the wire's time ago is Rails time_ago_in_words with about as ~", () => {
    expect(timeAgo(minutesAgo(1), now)).toBe("just now");
    expect(timeAgo(minutesAgo(30), now)).toBe("30 minutes ago");
    expect(timeAgo(minutesAgo(61), now)).toBe("~1 hour ago");
    expect(timeAgo(minutesAgo(150), now)).toBe("~3 hours ago");
    expect(timeAgo(minutesAgo(1500), now)).toBe("1 day ago");
    expect(timeAgo(minutesAgo(5 * 1440), now)).toBe("5 days ago");
  });

  it("a teaser is cut at 160 characters with three dots", () => {
    expect(truncate("a".repeat(160))).toBe("a".repeat(160));
    expect(truncate("a".repeat(200))).toBe(`${"a".repeat(157)}...`);
  });
});

describe("the tape", () => {
  const markets: MarketItem[] = [
    { symbol: "@LCO.1", source: "cnbc", label: "BRENT", format: "usd" },
    { symbol: "@CL.1", source: "cnbc", label: "WTI", format: "usd" },
    { symbol: "^TNX", label: "US 10Y", format: "pct" },
    { symbol: "GC=F", label: "GOLD", format: "usd" },
    { symbol: "ZW=F", label: "WHEAT", format: "usd" },
  ];

  it("shows the landing six in order, skips a missing or day-old quote", async () => {
    await db.insert(quotes).values([
      {
        source: "yahoo",
        symbol: "GC=F",
        price: 2412.5,
        changePct: -0.4,
        lastTime: minutesAgo(2),
        fetchedAt: minutesAgo(1),
      },
      {
        source: "cnbc",
        symbol: "@LCO.1",
        price: 88.1,
        changePct: 1.234,
        fetchedAt: minutesAgo(1),
      },
      {
        source: "cnbc",
        symbol: "@CL.1",
        price: 101.41,
        changePct: -1.02,
        lastTime: new Date("2026-10-09T23:59:59.999Z"),
        fetchedAt: minutesAgo(1),
      },
      {
        source: "yahoo",
        symbol: "^TNX",
        price: 4.123,
        changePct: null,
        fetchedAt: minutesAgo(2),
      },
      {
        source: "yahoo",
        symbol: "ZW=F",
        price: 5.5,
        changePct: 0,
        fetchedAt: minutesAgo(25 * 60),
      },
    ]);
    expect(await tapeFor(db, markets, now)).toEqual([
      {
        label: "BRENT",
        price: "$88.10",
        change: "+1.23%",
        direction: "up",
        day: null,
      },
      {
        label: "WTI",
        price: "$101.41",
        change: "-1.02%",
        direction: "down",
        day: "FRI",
      },
      {
        label: "GOLD",
        price: "$2,412.50",
        change: "-0.4%",
        direction: "down",
        day: null,
      },
      {
        label: "US 10Y",
        price: "4.12%",
        change: "",
        direction: "flat",
        day: null,
      },
    ]);
  });
});

describe("on the wire now", () => {
  const plague = situation("plague", ["plague"]);
  const hormuz = situation("hormuz", ["hormuz", "iran"]);

  it("the newest line per situation, one hour behind like the guest desk", async () => {
    await db.insert(headlines).values([
      {
        url: "https://example.com/old",
        title: "Plague: Irkutsk contacts released from observation",
        source: "Meduza",
        postedAt: minutesAgo(120),
        fetchedAt: minutesAgo(120),
      },
      {
        url: "https://example.com/new",
        title: "Plague: new suspected case reported near Irkutsk",
        source: "Meduza",
        postedAt: minutesAgo(5),
        fetchedAt: minutesAgo(5),
      },
      {
        url: "https://example.com/iran",
        title: "Iran closes the Strait of Hormuz to tankers",
        source: "@PressTV",
        postedAt: minutesAgo(70),
        fetchedAt: minutesAgo(70),
        quoteAuthor: "someone",
        quoteText: "the plague is here",
      },
    ]);
    expect(await teasersFor(db, [hormuz, plague], now)).toEqual([
      {
        situation: "HORMUZ",
        title: "Iran closes the Strait of Hormuz to tankers",
        source: "@PressTV",
        ago: "~1 HOUR AGO",
      },
      {
        situation: "PLAGUE",
        title: "Plague: Irkutsk contacts released from observation",
        source: "Meduza",
        ago: "~2 HOURS AGO",
      },
    ]);
  });
});

describe("the proof wall's number", () => {
  const daysAgo = (days: number) =>
    new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

  const proof = situation("proof", ["proof"]);

  it("counts the wire's own last 7 days and the sources behind them, up to the guest hour", async () => {
    const before = await wireCountFor(db, [proof], now);
    await db.insert(headlines).values([
      {
        url: "https://example.com/proof-older",
        title: "Proof: an older line on the wire",
        source: "Proof One",
        postedAt: minutesAgo(120),
        fetchedAt: minutesAgo(120),
      },
      {
        url: "https://example.com/proof-oldest",
        title: "Proof: the oldest line still in the window",
        source: "Proof Two",
        postedAt: minutesAgo(300),
        fetchedAt: minutesAgo(300),
      },
      {
        url: "https://example.com/proof-same-source",
        title: "Proof: a second line from a source already counted",
        source: "Proof One",
        postedAt: minutesAgo(300),
        fetchedAt: minutesAgo(300),
      },
      {
        url: "https://example.com/proof-locked",
        title: "Proof: a line inside the guest's locked hour",
        source: "Proof Three",
        postedAt: minutesAgo(20),
        fetchedAt: minutesAgo(20),
      },
      {
        url: "https://example.com/proof-gone",
        title: "Proof: a line older than the desk's own window",
        source: "Proof Four",
        postedAt: daysAgo(8),
        fetchedAt: daysAgo(8),
      },
    ]);
    const after = await wireCountFor(db, [proof], now);
    expect(after.lines - before.lines).toBe(3);
    expect(after.sources - before.sources).toBe(2);
  });

  it("counts only lines the desk routes to a situation and shows", async () => {
    const before = await wireCountFor(db, [proof], now);
    await db.insert(headlines).values([
      {
        url: "https://example.com/unrouted-general",
        title: "A general world story no situation's keywords match",
        source: "General Feed",
        postedAt: minutesAgo(180),
        fetchedAt: minutesAgo(180),
      },
      {
        url: "https://example.com/proof-held",
        title: "Proof: a line the classifier still holds",
        source: "Held Feed",
        postedAt: minutesAgo(180),
        fetchedAt: new Date(now.getTime() - 1000),
        llmState: "pending",
      },
      {
        url: "https://example.com/proof-routed",
        title: "Proof: a routed line from a new source",
        source: "Routed Feed",
        postedAt: minutesAgo(180),
        fetchedAt: minutesAgo(180),
      },
    ]);
    const after = await wireCountFor(db, [proof], now);
    expect(after.lines - before.lines).toBe(1);
    expect(after.sources - before.sources).toBe(1);
  });

  it("reads an empty wire as nothing at all", async () => {
    const fresh = await separateDatabase();
    expect(await wireCountFor(fresh, [proof], now)).toEqual({
      lines: 0,
      sources: 0,
    });
  });
});

describe("the monitor readout", () => {
  it("reads the Hormuz board one hour behind, and fresh military aircraft", async () => {
    await db.insert(aircraft).values([
      {
        hex: "monitor1",
        flight: "TEST1",
        seenAt: minutesAgo(1),
      },
      {
        hex: "monitor2",
        flight: "TEST2",
        seenAt: minutesAgo(30),
      },
    ]);
    await db.insert(headlines).values([
      {
        url: "https://example.com/hormuz-hit",
        title:
          "Heavy explosions have been reported in the southern Strait of Hormuz",
        source: "@PressTV",
        postedAt: minutesAgo(90),
        fetchedAt: minutesAgo(90),
      },
      {
        url: "https://example.com/hormuz-closure",
        title: "Iran closes its airspace to all traffic",
        source: "@PressTV",
        postedAt: minutesAgo(90),
        fetchedAt: minutesAgo(90),
      },
    ]);
    const monitor = await monitorFor(db, loadSituations(), now);
    expect(monitor).not.toBeNull();
    expect(monitor?.aircraft).toBe(1);
    expect(monitor?.hits).toBeGreaterThan(0);
    expect(monitor?.closed).toBeGreaterThan(0);
  });
});

describe("who sees the landing page", () => {
  it("a guest stays; a live browser goes to the desk, whatever the query", () => {
    expect(skipsLanding({}, false)).toBe(false);
    expect(skipsLanding({}, true)).toBe(true);
    expect(skipsLanding({ home: "1" }, true)).toBe(true);
    expect(skipsLanding({ error: "link", mode: "link" }, false)).toBe(false);
  });

  it("an old ?h= link always goes to the desk, keeping the query", () => {
    expect(skipsLanding({ h: "12" }, false)).toBe(true);
    expect(deskWithQuery({ h: "12" })).toBe("/desk?h=12");
    expect(deskWithQuery({ demo: "golive" })).toBe("/desk?demo=golive");
    expect(deskWithQuery({})).toBe("/desk");
  });
});

describe("the week box errors", () => {
  it("a sign-in error from the landing box comes back to #week in its pane", () => {
    expect(
      toWeek(
        {
          to: "/session/new?error=short",
          cookies: [flashEmailCookie("box@example.com")],
        },
        "password",
      ),
    ).toEqual({
      to: "/?error=short&mode=password#week",
      cookies: [flashEmailCookie("box@example.com")],
    });
    expect(toWeek({ to: "/session/new?sent=1", cookies: [] }, "link").to).toBe(
      "/session/new?sent=1",
    );
    expect(toWeek({ to: "/desk", cookies: ["a"] }, "password")).toEqual({
      to: "/desk",
      cookies: ["a"],
    });
  });

  it("the messages are the Rails ones", () => {
    expect(weekAlert("link", "link").to).toBe("/?error=link&mode=link#week");
    expect(WEEK_ERRORS.link).toBe("Enter your email to get the magic link.");
    expect(WEEK_ERRORS.short).toBe("A password is 8 characters or more.");
    expect(WEEK_ERRORS.credentials).toBe(
      "Try another email address or password.",
    );
  });
});

const landingPost = (path: string, fields: Record<string, string>) =>
  new Request(`http://localhost:3472${path}`, {
    method: "POST",
    headers: { Origin: "http://localhost:3472" },
    body: new URLSearchParams({ from: "landing", ...fields }),
  });

const linkIn = (mail: Mail | undefined) => {
  const match = mail?.text?.match(/https?:\/\/\S+/);
  if (!match) throw new Error("no link in the mail");
  return match[0];
};

describe("the free-week sign-up form", () => {
  it("Put it live for 7 days, no card sends the magic link, and the first sign-in starts the free week", async () => {
    const { POST } = await import("@/app/sign-in/route");
    const response = await POST(
      landingPost("/sign-in", { email_address: "Week@Example.com" }),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3472/session/new?sent=1",
    );
    expect(sent[0]?.to).toBe("week@example.com");
    await auth.handler(new Request(linkIn(sent[0])));
    const [person] = await db
      .select()
      .from(people)
      .where(eq(people.email, "week@example.com"));
    expect(person?.access).toBe("free_week");
    expect(person?.freeWeekEndsAt).toEqual(new Date("2026-10-19T14:05:00Z"));
  });

  it("a bad email in the link pane comes back to the box with the Rails line", async () => {
    const { POST } = await import("@/app/sign-in/route");
    const response = await POST(
      landingPost("/sign-in", { email_address: "nope" }),
    );
    expect(response.headers.get("location")).toBe(
      "http://localhost:3472/?error=link&mode=link#week",
    );
    expect(response.headers.getSetCookie()).toEqual([flashEmailCookie("nope")]);
    expect(sent).toEqual([]);
  });

  it("a short password stays in the password pane with the email kept", async () => {
    const { POST } = await import("@/app/session/route");
    const response = await POST(
      landingPost("/session", {
        email_address: "box@example.com",
        password: "short",
      }),
    );
    expect(response.headers.get("location")).toBe(
      "http://localhost:3472/?error=short&mode=password#week",
    );
    expect(response.headers.getSetCookie()).toEqual([
      flashEmailCookie("box@example.com"),
    ]);
    const found = await db
      .select()
      .from(people)
      .where(eq(people.email, "box@example.com"));
    expect(found).toEqual([]);
  });

  it("a good password signs up and goes to Check your inbox", async () => {
    const { POST } = await import("@/app/session/route");
    const response = await POST(
      landingPost("/session", {
        email_address: "box@example.com",
        password: "box-pass-2026",
      }),
    );
    expect(response.headers.get("location")).toBe(
      "http://localhost:3472/session/new?sent=confirm",
    );
    expect(sent).toHaveLength(1);
  });
});

describe("the /join address", () => {
  it("moves permanently to /, keeping the query", async () => {
    const { GET } = await import("@/app/join/route");
    const plain = GET(new Request("http://localhost:3472/join"));
    expect(plain.status).toBe(301);
    expect(plain.headers.get("location")).toBe("http://localhost:3472/");
    expect(
      GET(new Request("http://localhost:3472/join?ref=hn")).headers.get(
        "location",
      ),
    ).toBe("http://localhost:3472/?ref=hn");
  });
});

describe("the scroll story", () => {
  it("the cut points are the clip's own", () => {
    expect(CUT_FIX).toBe(6.25);
    expect(CUT_RESULT).toBe(12.25);
  });

  it("the top is beat one at the first frame; a third down is the fix at its cut", () => {
    expect(storyAt(0, 18.5)).toEqual({ beat: 0, local: 0, time: 0 });
    const fix = storyAt(1 / 3 + 1e-9, 18.5);
    expect(fix.beat).toBe(1);
    expect(Math.abs(fix.time - CUT_FIX)).toBeLessThan(0.001);
  });

  it("the bottom is the result and never runs past the clip's end", () => {
    expect(storyAt(2 / 3 + 1e-9, 18.5).beat).toBe(2);
    const end = storyAt(1, 18.5);
    expect(end.beat).toBe(2);
    expect(end.local).toBe(1);
    expect(end.time).toBeLessThan(18.5);
    expect(end.time).toBeGreaterThan(CUT_RESULT);
  });

  it("progress outside the track clamps; halfway sits halfway", () => {
    expect(storyAt(-0.4, 18.5).time).toBe(0);
    expect(storyAt(3, 18.5).beat).toBe(2);
    const half = storyAt(0.5, 18.5);
    expect(half.beat).toBe(1);
    expect(Math.abs(half.local - 0.5)).toBeLessThan(1e-9);
  });

  it("the playhead eases toward the target and settles", () => {
    const step = ease(0, 10);
    expect(step).toBeGreaterThan(0);
    expect(step).toBeLessThan(10);
    expect(ease(9.995, 10)).toBe(10);
  });
});

describe("the password swap", () => {
  const pane = (hidden: boolean) => {
    const input = {
      value: "",
      focused: false,
      focus() {
        this.focused = true;
      },
    };
    const flash = {
      removed: false,
      remove() {
        this.removed = true;
      },
    };
    const it: Pane & { input: typeof input; flash: typeof flash } = {
      hidden,
      input,
      flash,
      emailInput: input,
      querySelector: (selector) => (selector === ".site-flash" ? flash : null),
    };
    return it;
  };

  it("swaps in the password pane, carries the email, takes the focus", () => {
    const link = pane(false);
    const password = pane(true);
    link.input.value = "you@email.com";
    swapPane(password, link);
    expect(link.hidden).toBe(true);
    expect(password.hidden).toBe(false);
    expect(password.input.value).toBe("you@email.com");
    expect(password.input.focused).toBe(true);
  });

  it("swaps back, and an old error goes", () => {
    const link = pane(true);
    const password = pane(false);
    password.input.value = "me@email.com";
    swapPane(link, password);
    expect(link.hidden).toBe(false);
    expect(link.input.value).toBe("me@email.com");
    expect(link.flash.removed).toBe(true);
    expect(password.flash.removed).toBe(true);
  });
});

describe("a form that is sending", () => {
  const form = () => {
    const attributes = new Map<string, string>();
    const buttons = [{ disabled: false }, { disabled: false }];
    return {
      buttons,
      getAttribute: (name: string) => attributes.get(name) ?? null,
      setAttribute: (name: string, value: string) => {
        attributes.set(name, value);
      },
      removeAttribute: (name: string) => {
        attributes.delete(name);
      },
      querySelectorAll: () => buttons,
    };
  };

  it("disables its buttons and refuses a second submit, as Turbo does", () => {
    const sending = form();
    expect(markBusy(sending)).toBe(true);
    expect(sending.getAttribute("aria-busy")).toBe("true");
    expect(sending.buttons.every((button) => button.disabled)).toBe(true);
    expect(markBusy(sending)).toBe(false);
  });

  it("is ready again when the page comes back from the history", () => {
    const sending = form();
    markBusy(sending);
    clearBusy(sending);
    expect(sending.getAttribute("aria-busy")).toBeNull();
    expect(sending.buttons.some((button) => button.disabled)).toBe(false);
  });
});

describe("the flash email cookie", () => {
  const kept = `${ACQUISITION_COOKIE}=%7B%7D`;
  const flash = "flash_email=box%40example.com";
  it("is cleared on the first page that reads it, and only there", async () => {
    const { NextRequest } = await import("next/server");
    const { proxy } = await import("@/proxy");
    const read = proxy(
      new NextRequest("http://localhost:3472/?error=short&mode=password", {
        headers: { cookie: `${kept}; ${flash}` },
      }),
    );
    expect(read.headers.getSetCookie()).toEqual([
      "flash_email=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure",
    ]);
    const none = proxy(
      new NextRequest("http://localhost:3472/", {
        headers: { cookie: kept },
      }),
    );
    expect(none.headers.getSetCookie()).toEqual([]);
    const elsewhere = proxy(
      new NextRequest("http://localhost:3472/desk", {
        headers: { cookie: `${kept}; ${flash}` },
      }),
    );
    expect(elsewhere.headers.getSetCookie()).toEqual([]);
  });
});
