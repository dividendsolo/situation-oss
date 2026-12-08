import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accessFor } from "@/access/access";
import { headlines } from "@/db/schema";
import type { Visitor } from "@/desk/visitor";
import { forgetGuestCopies } from "@/guest-cache/guest";
import { FLASH_EMAIL } from "@/session/flash";
import { testDatabase } from "@/test/database";
import Landing, { metadata as landingHead } from "../page";
import Home, { metadata as homeHead } from "./page";

const now = new Date("2026-10-12T14:05:00Z");

const person = {
  id: "person-live",
  email: "live@example.com",
  access: "lifetime" as const,
  freeWeekEndsAt: null,
  subscriptionEndsAt: null,
  confirmedAt: now,
  dailySubscribed: true,
  unsubscribeToken: "token",
  hasPassword: true,
};

const guest: Visitor = {
  person: null,
  access: accessFor(null, now),
  tester: false,
  viewAs: null,
};

const live: Visitor = {
  person,
  access: accessFor(person, now),
  tester: false,
  viewAs: null,
};

const HEADING =
  "<strong>One click, no card</strong>, and the map is live in front of you in about 3 seconds.";

let visitor: Visitor = guest;
let db: Awaited<ReturnType<typeof testDatabase>>;
let jar = new Map<string, string>();

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "localhost:3472" }),
  cookies: async () => ({
    get: (name: string) => {
      const value = jar.get(name);
      return value === undefined ? undefined : { name, value };
    },
    has: (name: string) => jar.has(name),
  }),
}));

vi.mock("@/db/server", () => ({ getDb: () => db }));

vi.mock("@/desk/visitor", () => ({ currentVisitor: async () => visitor }));

beforeAll(async () => {
  db = await testDatabase();
});

beforeEach(() => {
  jar = new Map();
  forgetGuestCopies();
});

const landing = (query: Record<string, string> = {}) =>
  Landing({ searchParams: Promise.resolve(query) });

const home = (query: Record<string, string> = {}) =>
  Home({ searchParams: Promise.resolve(query) });

const rendered = async (page: Promise<ReactElement>) =>
  renderToStaticMarkup(await page);

const redirected = async (page: Promise<unknown>) => {
  try {
    await page;
  } catch (error) {
    return String((error as { digest?: string }).digest ?? "");
  }
  return "";
};

describe("who sees the landing page", () => {
  it("a guest on / sees it", async () => {
    visitor = guest;
    expect(await rendered(landing())).toContain(HEADING);
  });

  it("a live browser on / is sent to the desk, its query kept", async () => {
    visitor = live;
    expect(await redirected(landing())).toContain("/desk");
    expect(await redirected(landing({ h: "12" }))).toContain("/desk?h=12");
  });

  it("a live browser on the landing address sees the landing page", async () => {
    visitor = live;
    expect(await rendered(home())).toContain(HEADING);
  });

  it("a guest on the landing address sees the landing page", async () => {
    visitor = guest;
    expect(await rendered(home())).toContain(HEADING);
  });

  it("both addresses are canonical to the same /", async () => {
    visitor = guest;
    expect(await rendered(home())).toContain(HEADING);
    expect(await rendered(landing())).toContain(HEADING);
    expect(landingHead.alternates).toEqual({ canonical: "/" });
    expect(homeHead.alternates).toEqual(landingHead.alternates);
  });

  it("an old ?home link is served the landing page at /home", async () => {
    const { default: config } = await import("../../../next.config");
    const rewrites =
      typeof config.rewrites === "function"
        ? await config.rewrites()
        : config.rewrites;
    expect(rewrites).toEqual({
      beforeFiles: [
        {
          source: "/",
          has: [{ type: "query", key: "home", value: "1" }],
          destination: "/home",
        },
        { source: "/400.html", destination: "/errors/400" },
        {
          source: "/406-unsupported-browser.html",
          destination: "/errors/406",
        },
        { source: "/422.html", destination: "/errors/422" },
      ],
      afterFiles: [
        {
          source: "/a/:path*",
          destination: "https://analytics.dividendsolo.com/a/:path*",
        },
      ],
      fallback: [],
    });
  });
});

const OLD_TITLE = "Iran closes the Strait of Hormuz to tankers";
const NEW_TITLE = "Explosions reported in the southern Strait of Hormuz";

const overEnds = new Date("2026-10-01T00:00:00Z");

const overPerson = {
  id: "person-over",
  email: "over@example.com",
  access: "free_week" as const,
  freeWeekEndsAt: overEnds,
  subscriptionEndsAt: null,
  confirmedAt: now,
  dailySubscribed: true,
  unsubscribeToken: "over-token",
  hasPassword: true,
};

const over: Visitor = {
  person: overPerson,
  access: accessFor(overPerson, now),
  tester: false,
  viewAs: null,
};

const line = (url: string, title: string, at: string) => ({
  url,
  title,
  source: "@PressTV",
  postedAt: new Date(at),
  fetchedAt: new Date(at),
});

describe("the guest copy of /", () => {
  it("holds one copy for the minute, and serves it while the next minute's builds", async () => {
    visitor = guest;
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-10-12T14:05:10Z"));
      await db
        .insert(headlines)
        .values([
          line("https://example.com/old", OLD_TITLE, "2026-10-12T12:00:00Z"),
        ]);
      const first = await rendered(landing());
      await db
        .insert(headlines)
        .values([
          line("https://example.com/new", NEW_TITLE, "2026-10-12T12:30:00Z"),
        ]);
      vi.setSystemTime(new Date("2026-10-12T14:05:59Z"));
      const sameMinute = await rendered(landing());
      vi.setSystemTime(new Date("2026-10-12T14:06:10Z"));
      const nextMinute = await rendered(landing());
      expect(first).toContain(OLD_TITLE);
      expect(sameMinute).toContain(OLD_TITLE);
      expect(sameMinute).not.toContain(NEW_TITLE);
      expect(nextMinute).toContain(OLD_TITLE);
      expect(nextMinute).not.toContain(NEW_TITLE);
      await vi.waitFor(async () => {
        const rebuilt = await rendered(landing());
        expect(rebuilt).toContain(NEW_TITLE);
        expect(rebuilt).not.toContain(OLD_TITLE);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("is never served to a request carrying the flash email", async () => {
    visitor = guest;
    const plain = await rendered(landing());
    expect(plain).not.toContain("box@example.com");
    jar.set(FLASH_EMAIL, "box%40example.com");
    const flashed = await rendered(landing());
    expect(flashed).toContain('value="box@example.com"');
    const refused = await rendered(
      landing({ error: "credentials", mode: "password" }),
    );
    expect(refused).toContain("Try another email address or password.");
    expect(refused).toContain('value="box@example.com"');
  });

  it("is never served to a request with a query the page reads", async () => {
    visitor = guest;
    const plain = await rendered(landing());
    expect(plain).not.toContain("Enter your email to get the magic link.");
    const failed = await rendered(landing({ error: "link", mode: "link" }));
    expect(failed).toContain("Enter your email to get the magic link.");
  });

  it("is never served to a signed-in reader", async () => {
    visitor = guest;
    await rendered(landing());
    visitor = over;
    const html = await rendered(landing());
    expect(html).toContain("Account, over@example.com");
    expect(html).not.toContain("site-ghost");
  });
});
