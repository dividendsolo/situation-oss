import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accessFor } from "@/access/access";
import { loadSituations } from "@/config/situations";
import { headlines } from "@/db/schema";
import { channelsFor } from "@/desk/data";
import type { Visitor } from "@/desk/visitor";
import { forgetGuestCopies, guestCopy } from "@/guest-cache/guest";
import { SITUATION_URL } from "@/landing/seo";
import { testDatabase } from "@/test/database";
import type { Search } from "../../load";
import MapEmbed from "./page";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(request),
  cookies: async () => ({
    get: (name: string) => {
      const value = jar.get(name);
      return value === undefined ? undefined : { name, value };
    },
    has: (name: string) => jar.has(name),
  }),
}));

vi.mock("@/db/server", () => ({ getDb: () => db }));

vi.mock("@/guest-cache/guest", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/guest-cache/guest")>();
  return { ...actual, guestCopy: vi.fn(actual.guestCopy) };
});

vi.mock("@/analytics/embed-view-goal", () => ({
  EmbedViewGoal: ({ embed }: { embed: string }) => (
    <i data-embed-view={embed} />
  ),
}));

vi.mock("@/desk/visitor", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desk/visitor")>()),
  readVisitor: async () => ({ visitor, renewed: [] }),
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

const at = (iso: string) => new Date(iso);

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
const SHARED_TITLE = "Drone strike near the Strait of Hormuz";

const line = (url: string, title: string, at: string) => ({
  url,
  title,
  source: "@PressTV",
  postedAt: new Date(at),
  fetchedAt: new Date(at),
});

let visitor: Visitor = guestAt(at("2026-10-12T14:00:00Z"));
let db: Awaited<ReturnType<typeof testDatabase>>;
let jar = new Map<string, string>();
let request: Record<string, string> = { host: "localhost:3472" };

beforeAll(async () => {
  db = await testDatabase();
});

beforeEach(() => {
  jar = new Map();
  request = { host: "localhost:3472" };
  forgetGuestCopies();
});

const embed = (key: string, search: Search = {}) =>
  MapEmbed({
    params: Promise.resolve({ key }),
    searchParams: Promise.resolve(search),
  });

const rendered = async (search: Search = {}) =>
  renderToStaticMarkup(await embed("hormuz", search));

const digestOf = async (key: string) => {
  try {
    await embed(key);
  } catch (error) {
    return String((error as { digest?: string }).digest ?? "");
  }
  return "";
};

const withClock = async (iso: string, work: () => Promise<void>) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(at(iso));
    await work();
  } finally {
    vi.useRealTimers();
  }
};

describe("the embed_view goal", () => {
  it("queues the goal with the map's own key", async () => {
    visitor = guestAt(at("2026-10-12T09:27:10Z"));
    await withClock("2026-10-12T09:27:10Z", async () => {
      expect(await rendered()).toContain('data-embed-view="hormuz"');
    });
  });
});

describe("OPEN THE MAP", () => {
  it("opens the map page itself, absolutely, with the embed campaign and the brand", async () => {
    visitor = guestAt(at("2026-10-12T09:27:10Z"));
    await withClock("2026-10-12T09:27:10Z", async () => {
      const html = await rendered();
      expect(html).toContain(
        `<a class="map-chip map-open" href="${SITUATION_URL}/map?utm_source=embed&amp;utm_medium=referral&amp;utm_campaign=map-embed" target="_top">OPEN THE MAP ON SITUATION`,
      );
      expect(html).not.toContain('class="map-chip map-open" href="/map"');
    });
  });

  it("leaves the campaign off the desk's own panel, one hop on the same origin", async () => {
    visitor = guestAt(at("2026-10-12T09:27:10Z"));
    request = {
      host: "localhost:3472",
      "sec-fetch-dest": "iframe",
      "sec-fetch-site": "same-origin",
      referer: "http://localhost:3472/desk",
    };
    await withClock("2026-10-12T09:27:10Z", async () => {
      const html = await rendered();
      expect(html).toMatch(/class="map-chip map-open" href="\/map"/);
      expect(html).not.toContain("utm_campaign=map-embed");
    });
  });
});

describe("the brand link an embedding site passes on", () => {
  it("names Situation and points at the site root, absolutely", async () => {
    visitor = guestAt(at("2026-10-12T09:27:10Z"));
    await withClock("2026-10-12T09:27:10Z", async () => {
      const html = await rendered();
      expect(html).toContain(
        `<a class="map-chip" href="${SITUATION_URL}/?utm_source=embed&amp;utm_medium=referral&amp;utm_campaign=map-embed" target="_top">SITUATION</a>`,
      );
      expect(html).not.toContain('href="/">SITUATION');
    });
  });

  it("carries the embed campaign, so the site that shows the map is credited", async () => {
    visitor = guestAt(at("2026-10-12T09:27:10Z"));
    await withClock("2026-10-12T09:27:10Z", async () => {
      const html = await rendered();
      expect(html).not.toContain(
        `<a class="map-chip" href="${SITUATION_URL}/" target="_top">SITUATION</a>`,
      );
      expect(html).toContain(`href="${SITUATION_URL}/?utm_source=embed`);
    });
  });

  it("leaves the brand link out of the map the desk's own panel frames", async () => {
    visitor = guestAt(at("2026-10-12T09:27:10Z"));
    const situation = loadSituations().find((one) => one.key === "hormuz");
    expect(situation).toBeDefined();
    if (!situation) return;
    expect(channelsFor(situation, { live: true })[0]?.url).toBe(
      "/map/hormuz/embed",
    );
    request = {
      host: "localhost:3472",
      "sec-fetch-dest": "iframe",
      "sec-fetch-site": "same-origin",
      referer: "http://localhost:3472/desk",
    };
    await withClock("2026-10-12T09:27:10Z", async () => {
      const html = await rendered();
      expect(html).not.toContain(">SITUATION<");
      expect(html).toMatch(/class="map-chip map-open" href="\/map"/);
    });
  });

  it("keeps the framing's own copy, so one framing never wears the other's chip", async () => {
    visitor = guestAt(at("2026-10-12T09:27:10Z"));
    request = {
      host: "localhost:3472",
      "sec-fetch-dest": "iframe",
      "sec-fetch-site": "same-origin",
      referer: "http://localhost:3472/desk",
    };
    await withClock("2026-10-12T09:27:10Z", async () => {
      expect(await rendered()).not.toContain(">SITUATION<");
      request = {
        host: "localhost:3472",
        "sec-fetch-dest": "iframe",
        "sec-fetch-site": "cross-site",
        referer: "https://example.com/story",
      };
      expect(await rendered()).toContain(
        `<a class="map-chip" href="${SITUATION_URL}/?utm_source=embed&amp;utm_medium=referral&amp;utm_campaign=map-embed" target="_top">SITUATION</a>`,
      );
    });
  });
});

describe("the guest copy of /map/:key/embed", () => {
  it("holds one reading for the minute, and serves it while the next minute reads again", async () => {
    visitor = guestAt(at("2026-10-12T14:25:10Z"));
    await db
      .insert(headlines)
      .values([
        line("https://example.com/old", OLD_TITLE, "2026-10-12T11:00:00Z"),
      ]);
    await withClock("2026-10-12T14:25:10Z", async () => {
      const first = await rendered();
      expect(first).toContain(OLD_TITLE);
      expect(first).not.toContain(NEW_TITLE);
      await db
        .insert(headlines)
        .values([
          line("https://example.com/new", NEW_TITLE, "2026-10-12T11:30:00Z"),
        ]);
      vi.setSystemTime(at("2026-10-12T14:25:50Z"));
      const sameMinute = await rendered();
      expect(sameMinute).toContain(OLD_TITLE);
      expect(sameMinute).not.toContain(NEW_TITLE);
      vi.setSystemTime(at("2026-10-12T14:26:10Z"));
      const nextMinute = await rendered();
      expect(nextMinute).toContain(OLD_TITLE);
      expect(nextMinute).not.toContain(NEW_TITLE);
      await vi.waitFor(async () => {
        expect(await rendered()).toContain(NEW_TITLE);
      });
    });
  });

  it("gives a live reader their own map in the minute of a guest copy", async () => {
    visitor = guestAt(at("2026-10-12T14:27:10Z"));
    await withClock("2026-10-12T14:27:10Z", async () => {
      await rendered();
      await db
        .insert(headlines)
        .values([
          line(
            "https://example.com/landed",
            LANDED_TITLE,
            "2026-10-12T11:45:00Z",
          ),
        ]);
      vi.setSystemTime(at("2026-10-12T14:27:30Z"));
      visitor = liveAt(at("2026-10-12T14:27:30Z"));
      expect(await rendered()).toContain(LANDED_TITLE);
    });
  });

  it("never serves a copy to a request asking for one line", async () => {
    visitor = guestAt(at("2026-10-12T14:28:10Z"));
    await withClock("2026-10-12T14:28:10Z", async () => {
      await rendered({ h: "5" });
      await db
        .insert(headlines)
        .values([
          line(
            "https://example.com/shared",
            SHARED_TITLE,
            "2026-10-12T11:50:00Z",
          ),
        ]);
      vi.setSystemTime(at("2026-10-12T14:28:30Z"));
      expect(await rendered({ h: "5" })).toContain(SHARED_TITLE);
    });
  });

  it("answers 404 for a key no map has, and never hands it to the copy", async () => {
    visitor = guestAt(at("2026-10-12T14:29:10Z"));
    await withClock("2026-10-12T14:29:10Z", async () => {
      vi.mocked(guestCopy).mockClear();
      expect(await digestOf("hormuz")).toBe("");
      expect(vi.mocked(guestCopy)).toHaveBeenCalledTimes(1);
      vi.mocked(guestCopy).mockClear();
      for (const key of ["no-such-map", "another-junk-key"]) {
        expect(await digestOf(key)).toContain("404");
      }
      expect(vi.mocked(guestCopy)).not.toHaveBeenCalled();
    });
  });
});
