import bcrypt from "bcryptjs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/desk/refresh/route";
import { guestMapCopy } from "@/app/map/load";
import { createAuth } from "@/auth/auth";
import * as schema from "@/db/schema";
import { BOARD_QUERY_KEYS } from "@/guest-cache/routes";
import { testDatabase } from "@/test/database";

const base = "http://localhost:3472";
const DAY_MS = 24 * 60 * 60 * 1000;
const START = new Date("2026-10-01T13:00:00Z");
const day = (n: number) => new Date(START.getTime() + n * DAY_MS);
const SESSION_COOKIE = "better-auth.session_token";

let db: Awaited<ReturnType<typeof testDatabase>>;
let auth: ReturnType<typeof createAuth>;
let cookie = "";
let diesAt = 0;
const jar = new Map<string, string>();

vi.mock("@/auth/server", () => ({ getAuth: () => auth }));

vi.mock("@/db/server", () => ({ getDb: () => db }));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie, host: "localhost:3472" }),
  cookies: async () => ({
    get: (name: string) => {
      const value = jar.get(name);
      return value === undefined ? undefined : { name, value };
    },
    has: (name: string) => jar.has(name),
  }),
}));

const at = async (when: Date, work: () => Promise<void>) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(when);
  try {
    await work();
  } finally {
    vi.useRealTimers();
  }
};

const sessionSets = (response: Response) =>
  response.headers
    .getSetCookie()
    .filter((set) => set.startsWith(`${SESSION_COOKIE}=`));

const keep = (sets: readonly string[], when: Date) => {
  for (const set of sets) {
    const maxAge = Number(set.match(/Max-Age=(\d+)/)?.[1] ?? 0);
    cookie = set.split(";")[0];
    diesAt = when.getTime() + maxAge * 1000;
  }
};

const heldAt = (when: Date) =>
  cookie !== "" && diesAt > when.getTime() ? cookie : "";

type Payload = { full: boolean; reader: string };

const poll = async (): Promise<{ payload: Payload; response: Response }> => {
  const response = await GET(new Request(`${base}/desk/refresh`));
  expect(response.status).toBe(200);
  return { payload: (await response.json()) as Payload, response };
};

const signIn = async () => {
  await db.insert(schema.people).values({
    id: "person-week",
    email: "week@example.com",
    emailVerified: true,
    access: "lifetime",
    confirmedAt: START,
    unsubscribeToken: "week-token",
  });
  await db.insert(schema.accounts).values({
    id: "account-week",
    accountId: "person-week",
    providerId: "credential",
    userId: "person-week",
    password: bcrypt.hashSync("a long enough one", 4),
  });
  const response = await auth.api.signInEmail({
    body: { email: "week@example.com", password: "a long enough one" },
    asResponse: true,
  });
  expect(response.status).toBe(200);
  keep(sessionSets(response), START);
};

beforeAll(async () => {
  db = await testDatabase();
  auth = createAuth({
    db,
    sendMail: async () => {},
    baseURL: base,
    secret: "test-secret-that-is-long-enough-for-better-auth",
  });
});

describe("the session a reader keeps", () => {
  it("still has the reader live on day ten after a visit on day six", async () => {
    await at(day(0), signIn);
    await at(day(6), async () => {
      cookie = heldAt(day(6));
      const { response } = await poll();
      const sets = sessionSets(response);
      expect(sets.length).toBe(1);
      keep(sets, day(6));
    });
    await at(day(10), async () => {
      cookie = heldAt(day(10));
      expect(cookie).not.toBe("");
      const { payload } = await poll();
      expect(payload.reader).toBe("in:lifetime");
      expect(payload.full).toBe(true);
    });
  });

  it("renews the cookie again on the next poll, with nothing new from the account side", async () => {
    await at(day(6), async () => {
      cookie = heldAt(day(6));
      await poll();
      const again = await poll();
      const sets = sessionSets(again.response);
      expect(sets.length).toBe(1);
      keep(sets, day(6));
      expect(diesAt).toBeGreaterThan(day(10).getTime());
    });
  });

  it("hands the map's poll the same renewed cookie", async () => {
    await at(day(6), async () => {
      cookie = heldAt(day(6));
      expect(cookie).not.toBe("");
      const { renewed } = await guestMapCopy(
        "/map/board",
        {},
        BOARD_QUERY_KEYS,
        async () => ({ board: "" }),
      );
      expect(renewed.length).toBe(1);
      expect(renewed[0].startsWith(`${SESSION_COOKIE}=`)).toBe(true);
    });
  });

  it("walks a session the app can no longer use off the reader's jar", async () => {
    await at(day(6), async () => {
      cookie = heldAt(day(6));
      await db.delete(schema.sessions);
      const { payload, response } = await poll();
      expect(payload.reader).toBe("out:guest");
      expect(payload.full).toBe(false);
      const sets = sessionSets(response);
      expect(sets.length).toBe(1);
      expect(sets[0]).toContain("Max-Age=0");
      keep(sets, day(6));
      expect(heldAt(day(6))).toBe("");
    });
  });
});
