import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accessFor } from "@/access/access";
import { headlines } from "@/db/schema";
import type { Visitor } from "@/desk/visitor";
import { forgetGuestCopies } from "@/guest-cache/guest";
import { testDatabase } from "@/test/database";
import { GET } from "./route";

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

const read = vi.hoisted(() => ({ renewed: [] as string[] }));

vi.mock("@/desk/visitor", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desk/visitor")>()),
  currentVisitor: async () => visitor,
  readVisitor: async () => ({ visitor, renewed: read.renewed }),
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

beforeAll(async () => {
  db = await testDatabase();
});

beforeEach(() => {
  jar = new Map();
  forgetGuestCopies();
});

type Payload = {
  panels: Record<string, string>;
  full: boolean;
  reader: string;
};

const raw = () => GET(new Request("http://localhost:3472/desk/refresh"));

const payload = async (): Promise<Payload> =>
  (await (await raw()).json()) as Payload;

const hormuz = (body: Payload) => body.panels.hormuz ?? "";

const withClock = async (iso: string, work: () => Promise<void>) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(at(iso));
    await work();
  } finally {
    vi.useRealTimers();
  }
};

describe("the guest copy of /desk/refresh", () => {
  it("holds one reading for the minute, and serves it while the next minute reads again", async () => {
    visitor = guestAt(at("2026-10-12T14:15:10Z"));
    await db
      .insert(headlines)
      .values([
        line("https://example.com/old", OLD_TITLE, "2026-10-12T11:00:00Z"),
      ]);
    await withClock("2026-10-12T14:15:10Z", async () => {
      const first = await payload();
      expect(first.full).toBe(false);
      expect(hormuz(first)).toContain(OLD_TITLE);
      await db
        .insert(headlines)
        .values([
          line("https://example.com/new", NEW_TITLE, "2026-10-12T11:30:00Z"),
        ]);
      vi.setSystemTime(at("2026-10-12T14:15:50Z"));
      const sameMinute = await payload();
      expect(hormuz(sameMinute)).toContain(OLD_TITLE);
      expect(hormuz(sameMinute)).not.toContain(NEW_TITLE);
      vi.setSystemTime(at("2026-10-12T14:16:10Z"));
      const nextMinute = await payload();
      expect(hormuz(nextMinute)).toContain(OLD_TITLE);
      expect(hormuz(nextMinute)).not.toContain(NEW_TITLE);
      await vi.waitFor(async () => {
        expect(hormuz(await payload())).toContain(NEW_TITLE);
      });
    });
  });

  it("gives a live reader their own desk in the minute of a guest copy", async () => {
    visitor = guestAt(at("2026-10-12T14:17:10Z"));
    await withClock("2026-10-12T14:17:10Z", async () => {
      const guest = await payload();
      expect(guest.full).toBe(false);
      await db
        .insert(headlines)
        .values([
          line(
            "https://example.com/landed",
            LANDED_TITLE,
            "2026-10-12T11:45:00Z",
          ),
        ]);
      vi.setSystemTime(at("2026-10-12T14:17:30Z"));
      visitor = liveAt(at("2026-10-12T14:17:30Z"));
      const live = await payload();
      expect(live.full).toBe(true);
      expect(hormuz(live)).toContain(LANDED_TITLE);
      expect(hormuz(await payload())).toContain(LANDED_TITLE);
      visitor = guestAt(at("2026-10-12T14:17:30Z"));
      expect(hormuz(await payload())).not.toContain(LANDED_TITLE);
    });
  });
});

describe("the reader the poll answers for", () => {
  it("carries the state the page was drawn for", async () => {
    visitor = liveAt(at("2026-10-12T14:20:10Z"));
    read.renewed = [];
    await withClock("2026-10-12T14:20:10Z", async () => {
      expect((await payload()).reader).toBe("in:lifetime");
    });
    visitor = guestAt(at("2026-10-12T14:20:10Z"));
    await withClock("2026-10-12T14:20:10Z", async () => {
      expect((await payload()).reader).toBe("out:guest");
    });
    const quiet = { ...person, access: "none" as const };
    visitor = {
      person: quiet,
      access: accessFor(quiet, at("2026-10-12T14:20:10Z")),
      tester: false,
      viewAs: null,
    };
    await withClock("2026-10-12T14:20:10Z", async () => {
      expect((await payload()).reader).toBe("in:guest");
    });
  });

  it("hands the browser the session cookie the app renewed on this poll", async () => {
    visitor = liveAt(at("2026-10-12T14:21:10Z"));
    read.renewed = [
      "better-auth.session_token=the-token.signature; Path=/; Max-Age=604800; HttpOnly; SameSite=Lax",
    ];
    await withClock("2026-10-12T14:21:10Z", async () => {
      const response = await raw();
      expect(response.headers.getSetCookie()).toEqual(read.renewed);
    });
    read.renewed = [];
    await withClock("2026-10-12T14:21:10Z", async () => {
      expect((await raw()).headers.getSetCookie()).toEqual([]);
    });
  });
});
