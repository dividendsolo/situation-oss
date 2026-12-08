import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accessFor } from "@/access/access";
import { siteOrigin } from "@/app/site-head";
import { headlines } from "@/db/schema";
import { LOCKED_LINE } from "@/desk/format";
import { DESK_PAGE_TITLE, DESK_TITLE } from "@/desk/seo";
import type { Visitor } from "@/desk/visitor";
import { forgetGuestCopies } from "@/guest-cache/guest";
import { LANDING_TITLE } from "@/landing/seo";
import { FLASH_EMAIL } from "@/session/flash";
import { testDatabase } from "@/test/database";
import Desk, { metadata as deskHead } from "./page";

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

vi.mock("@/desk/visitor", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desk/visitor")>()),
  currentVisitor: async () => visitor,
}));

const person = {
  id: "person-live",
  email: "live@example.com",
  access: "lifetime" as const,
  freeWeekEndsAt: null,
  subscriptionEndsAt: null,
  confirmedAt: new Date("2026-10-12T13:00:00Z"),
  dailySubscribed: true,
  unsubscribeToken: "token",
  hasPassword: true,
};

const guestAt = (when: Date): Visitor => ({
  person: null,
  access: accessFor(null, when),
  tester: false,
  viewAs: null,
});

const liveAt = (when: Date): Visitor => ({
  person,
  access: accessFor(person, when),
  tester: false,
  viewAs: null,
});

const OLD_TITLE = "Iran closes the Strait of Hormuz to tankers";
const NEW_TITLE = "Explosions reported in the southern Strait of Hormuz";
const LANDED_TITLE = "Tanker traffic stops at the Strait of Hormuz";
const FLASHED_TITLE = "Drone strike near the Strait of Hormuz";

const line = (url: string, title: string, at: string) => ({
  url,
  title,
  source: "@PressTV",
  postedAt: new Date(at),
  fetchedAt: new Date(at),
});

const at = (iso: string) => new Date(iso);

let visitor: Visitor = guestAt(at("2026-10-12T14:00:00Z"));
let db: Awaited<ReturnType<typeof testDatabase>>;
let jar = new Map<string, string>();

beforeAll(async () => {
  db = await testDatabase();
});

beforeEach(() => {
  jar = new Map();
  forgetGuestCopies();
});

const rendered = async () =>
  renderToStaticMarkup(await Desk({ searchParams: Promise.resolve({}) }));

const countdown = (html: string) =>
  html.match(/data-desk-countdown[^>]*>(\d+)</)?.[1];

const withClock = async (iso: string, work: () => Promise<void>) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(at(iso));
    await work();
  } finally {
    vi.useRealTimers();
  }
};

describe("the desk's MAP link", () => {
  it("points a column's MAP link straight at the one map", async () => {
    visitor = guestAt(at("2026-10-12T09:05:10Z"));
    await withClock("2026-10-12T09:05:10Z", async () => {
      const html = await rendered();
      expect(html).toContain('href="/map" data-map-link="true"');
      expect(html).toContain('data-map-href="/map"');
      expect(html).not.toContain('href="/map/hormuz"');
    });
  });
});

describe("the desk's map preview", () => {
  it("marks the guest's map preview as a map, so its channel bar sits below it", async () => {
    visitor = guestAt(at("2026-10-12T09:06:10Z"));
    await withClock("2026-10-12T09:06:10Z", async () => {
      const html = await rendered();
      expect(html).toContain(
        '<div class="panel-video panel-map"><iframe title="The map"',
      );
    });
  });

  it("marks a live reader's map channel as a map too", async () => {
    visitor = liveAt(at("2026-10-12T09:06:10Z"));
    await withClock("2026-10-12T09:06:10Z", async () => {
      const html = await rendered();
      expect(html).toContain(
        '<div class="panel-video panel-map"><iframe data-src="/map/hormuz/embed"',
      );
    });
  });
});

describe("the guest copy of /desk", () => {
  it("holds one reading for the minute, and serves it while the next minute reads again", async () => {
    visitor = guestAt(at("2026-10-12T14:05:10Z"));
    await db
      .insert(headlines)
      .values([
        line("https://example.com/old", OLD_TITLE, "2026-10-12T11:00:00Z"),
      ]);
    await withClock("2026-10-12T14:05:10Z", async () => {
      const first = await rendered();
      expect(first).toContain(OLD_TITLE);
      expect(first).not.toContain(NEW_TITLE);
      await db
        .insert(headlines)
        .values([
          line("https://example.com/new", NEW_TITLE, "2026-10-12T11:30:00Z"),
        ]);
      vi.setSystemTime(at("2026-10-12T14:05:50Z"));
      const sameMinute = await rendered();
      expect(sameMinute).toContain(OLD_TITLE);
      expect(sameMinute).not.toContain(NEW_TITLE);
      vi.setSystemTime(at("2026-10-12T14:06:10Z"));
      const nextMinute = await rendered();
      expect(nextMinute).toContain(OLD_TITLE);
      expect(nextMinute).not.toContain(NEW_TITLE);
      await vi.waitFor(async () => {
        expect(await rendered()).toContain(NEW_TITLE);
      });
    });
  });

  it("leaves the countdown and the visitor's own chrome to the request", async () => {
    visitor = guestAt(at("2026-10-12T14:07:10Z"));
    await withClock("2026-10-12T14:07:10Z", async () => {
      const first = await rendered();
      expect(first).toContain("GUEST DESK · ONE HOUR BEHIND");
      expect(first).toContain('data-reader-state="out:guest"');
      expect(countdown(first)).toBe("49");
      await db
        .insert(headlines)
        .values([
          line(
            "https://example.com/landed",
            LANDED_TITLE,
            "2026-10-12T11:45:00Z",
          ),
        ]);
      vi.setSystemTime(at("2026-10-12T14:07:30Z"));
      const sameMinute = await rendered();
      expect(countdown(sameMinute)).toBe("29");
      expect(sameMinute).not.toContain(LANDED_TITLE);
      visitor = liveAt(at("2026-10-12T14:07:30Z"));
      const live = await rendered();
      expect(live).toContain("Account, live@example.com");
      expect(live).toContain('data-reader-state="in:lifetime"');
      expect(live).not.toContain("GUEST DESK · ONE HOUR BEHIND");
      expect(live).toContain(LANDED_TITLE);
    });
  });

  it("is never served to a request carrying the flash email", async () => {
    visitor = guestAt(at("2026-10-12T14:08:10Z"));
    jar.set(FLASH_EMAIL, "box%40example.com");
    await withClock("2026-10-12T14:08:10Z", async () => {
      await rendered();
      await db
        .insert(headlines)
        .values([
          line(
            "https://example.com/flashed",
            FLASHED_TITLE,
            "2026-10-12T11:50:00Z",
          ),
        ]);
      vi.setSystemTime(at("2026-10-12T14:08:30Z"));
      const again = await rendered();
      expect(again).toContain(FLASHED_TITLE);
    });
  });
});

const LOCKED_TITLE = "Explosions reported at Bandar Abbas, near the Strait";

const lockedLine = (url: string) =>
  db
    .insert(headlines)
    .values([line(url, LOCKED_TITLE, "2026-10-12T14:16:00Z")]);

const structuredData = (html: string) =>
  html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];

describe("the desk's own name", () => {
  it("is the desk's line in the title and the H1, never the front page's promise", async () => {
    visitor = guestAt(at("2026-10-12T14:21:10Z"));
    await withClock("2026-10-12T14:21:10Z", async () => {
      const html = await rendered();
      expect(deskHead.title).toBe(DESK_PAGE_TITLE);
      expect(DESK_PAGE_TITLE).not.toBe(LANDING_TITLE);
      expect(DESK_PAGE_TITLE.toLowerCase()).not.toContain(
        "every situation on one live map",
      );
      expect(html).toContain(`<h1 class="desk-title">${DESK_TITLE}</h1>`);
      expect(html.match(/<h1/g)).toHaveLength(1);
    });
  });
});

describe("the HTML a crawler and a guest receive from /desk", () => {
  it("ships the plain locked line, never the headline inside the hour", async () => {
    visitor = guestAt(at("2026-10-12T14:18:10Z"));
    await lockedLine("https://example.com/locked-words");
    await withClock("2026-10-12T14:18:10Z", async () => {
      const html = await rendered();
      const locked = [
        ...html.matchAll(/class="desk-locked-title"[^>]*>([^<]*)</g),
      ].map((match) => match[1]);
      expect(locked.length).toBeGreaterThan(0);
      expect(new Set(locked)).toEqual(new Set([LOCKED_LINE]));
      for (const word of ["Bandar", "Abbas"]) {
        expect(html).not.toContain(word);
      }
    });
  });

  it("marks the locked rows paywalled for a reader who is not live", async () => {
    visitor = guestAt(at("2026-10-12T14:19:10Z"));
    await lockedLine("https://example.com/locked-paywall");
    await withClock("2026-10-12T14:19:10Z", async () => {
      const html = await rendered();
      expect(html).toContain('class="desk-locked"');
      const page = JSON.parse(structuredData(html) ?? "{}");
      expect(page.isAccessibleForFree).toBe(false);
      expect(page.hasPart).toEqual({
        "@type": "WebPageElement",
        isAccessibleForFree: false,
        cssSelector: ".desk-locked",
      });
      expect(page.url).toBe(`${siteOrigin()}/desk`);
    });
  });

  it("claims no paywall for the reader who is live", async () => {
    visitor = liveAt(at("2026-10-12T14:20:10Z"));
    await withClock("2026-10-12T14:20:10Z", async () => {
      const html = await rendered();
      expect(html).not.toContain("application/ld+json");
      expect(html).not.toContain("desk-locked-title");
    });
  });
});

const withPlace = (html: string, place: string) =>
  html.match(new RegExp(`data-get-it-live="${place}"`, "g"))?.length ?? 0;

describe("the desk's Get it live links", () => {
  it("say the guest bar and each locked row is where the click came from", async () => {
    visitor = guestAt(at("2026-10-12T14:22:10Z"));
    await lockedLine("https://example.com/place-of-a-click");
    await withClock("2026-10-12T14:22:10Z", async () => {
      const html = await rendered();
      expect(withPlace(html, "desk-bar")).toBe(1);
      expect(withPlace(html, "locked-row")).toBeGreaterThan(0);
    });
  });

  it("say the same for the week-over bar's GET IT LIVE", async () => {
    const ended = new Date("2026-10-11T12:00:00Z");
    const lapsed = {
      ...person,
      access: "free_week" as const,
      freeWeekEndsAt: ended,
    };
    visitor = {
      person: lapsed,
      access: accessFor(lapsed, at("2026-10-12T14:23:10Z")),
      tester: false,
      viewAs: null,
    };
    await withClock("2026-10-12T14:23:10Z", async () => {
      const html = await rendered();
      expect(html).toContain("GET IT LIVE");
      expect(withPlace(html, "desk-bar")).toBe(1);
    });
  });
});

describe("the desk's first paint", () => {
  it("marks the desk as still waiting for its order script", async () => {
    visitor = guestAt(at("2026-10-12T14:24:10Z"));
    await withClock("2026-10-12T14:24:10Z", async () => {
      const html = await rendered();
      expect(html).toMatch(/class="desk[^"]*order-pending/);
    });
  });
});
