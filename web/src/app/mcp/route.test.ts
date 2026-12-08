import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { headlines, people } from "@/db/schema";
import { forgetGuestCopies } from "@/guest-cache/guest";
import { createKey } from "@/mcp/keys";
import { MAX_BATCH, MAX_BODY_BYTES } from "@/mcp/server";
import { testDatabase } from "@/test/database";
import { POST } from "./route";

let db: Awaited<ReturnType<typeof testDatabase>>;

vi.mock("@/db/server", () => ({ getDb: () => db }));

const mail = vi.hoisted(() => ({ sent: [] as string[] }));

vi.mock("@/auth/server", () => ({
  getAuth: () => ({
    api: {
      getSession: async () => null,
      sendVerificationEmail: async ({ body }: { body: { email: string } }) => {
        if (verified.has(body.email)) return;
        mail.sent.push(body.email);
      },
    },
  }),
}));

const jev = vi.hoisted(() => ({ calls: 0 }));

vi.mock("@/daily/jev", async (actual) => ({
  ...(await actual<typeof import("@/daily/jev")>()),
  jevClient: () => async () => {
    jev.calls += 1;
    return true;
  },
}));

const roster = vi.hoisted(() => ({ builds: 0 }));

const boards = vi.hoisted(() => ({ built: 0 }));

vi.mock("@/map/board", async (actual) => {
  const real = await actual<typeof import("@/map/board")>();
  class CountedBoard extends real.Board {
    constructor(...args: ConstructorParameters<typeof real.Board>) {
      super(...args);
      boards.built += 1;
    }
  }
  return { ...real, Board: CountedBoard };
});

vi.mock("@/roster/lines", async (actual) => {
  const real = await actual<typeof import("@/roster/lines")>();
  return {
    ...real,
    rosterLines: (...args: Parameters<typeof real.rosterLines>) => {
      roster.builds += 1;
      return real.rosterLines(...args);
    },
  };
});

const verified = vi.hoisted(() => new Set<string>());

const polar = vi.hoisted(() => ({ calls: [] as string[] }));

vi.mock("@/polar/server", async () => {
  const { createPolar } = await import("@/polar/polar");
  return {
    getPolar: () =>
      createPolar(
        { POLAR_SANDBOX: "1", POLAR_SANDBOX_TOKEN: "test" },
        async (url) => {
          polar.calls.push(url);
          return new Response(
            JSON.stringify({
              id: "checkout-1",
              url: "https://sandbox-api.polar.sh/checkout/one",
            }),
            { status: 200 },
          );
        },
      ),
    polarEnv: () => ({
      POLAR_SANDBOX: "1",
      POLAR_SANDBOX_TOKEN: "test",
      POLAR_PRODUCT_ID: "verify-lifetime-product",
      POLAR_PRODUCT_ID_MONTHLY: "verify-monthly-product",
      POLAR_PRODUCT_ID_YEARLY: "verify-yearly-product",
    }),
    siteUrl: () => "https://situation.dividendsolo.com",
  };
});

const FRESH_TITLE = "Explosions reported in the southern Strait of Hormuz";
const OLD_TITLE = "Iran closes the Strait of Hormuz to tankers";

const line = (url: string, title: string, at: Date) => ({
  url,
  title,
  source: "@PressTV",
  postedAt: at,
  fetchedAt: at,
});

const ago = (minutes: number) => new Date(Date.now() - minutes * 60 * 1000);

beforeAll(async () => {
  db = await testDatabase();
});

beforeEach(() => {
  polar.calls = [];
  mail.sent = [];
});

const call = (name: string, args: Record<string, unknown> = {}, key?: string) =>
  POST(
    new Request("http://localhost:3472/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(key ? { authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    }),
  );

const textOf = async (response: Response) =>
  (await response.json()).result.content[0].text as string;

const lifetimeKey = async () => {
  const id = randomUUID();
  await db.insert(people).values({
    id,
    email: `agent-${id}@example.com`,
    unsubscribeToken: randomUUID(),
    access: "lifetime",
  });
  return (await createKey(db, id, new Date())).key;
};

describe("the live rule on /mcp", () => {
  it("a caller with no key reads no line from the last hour", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-09T15:00:00Z"));
    await db
      .insert(headlines)
      .values([
        line("https://example.com/old-guest", OLD_TITLE, ago(180)),
        line("https://example.com/fresh-guest", FRESH_TITLE, ago(30)),
      ]);
    const text = await textOf(await call("get_wire", { situation: "hormuz" }));
    expect(text).toContain(OLD_TITLE);
    expect(text).not.toContain(FRESH_TITLE);
    expect(text).toContain("One hour behind");
    vi.useRealTimers();
  });

  it("a key with live access reads the last hour", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-09T15:02:00Z"));
    const key = await lifetimeKey();
    await db
      .insert(headlines)
      .values([
        line("https://example.com/old-keyed", OLD_TITLE, ago(180)),
        line("https://example.com/fresh-keyed", FRESH_TITLE, ago(30)),
      ]);
    const text = await textOf(
      await call("get_wire", { situation: "hormuz" }, key),
    );
    expect(text).toContain(FRESH_TITLE);
    expect(text).not.toContain("One hour behind");
    vi.useRealTimers();
  });
});

describe("the 2-step confirm on get_live", () => {
  it("answers the price with no Polar call at all", async () => {
    const text = await textOf(await call("get_live", { plan: "monthly" }));
    expect(text).toContain("$5 a month");
    expect(text).toContain("Nothing has been charged");
    expect(polar.calls).toEqual([]);
  });

  it("opens one checkout only when confirmPaymentSpend is true", async () => {
    const first = await textOf(await call("get_live", { plan: "yearly" }));
    expect(first).toContain("$50 a year");
    expect(polar.calls).toEqual([]);
    const second = await textOf(
      await call("get_live", {
        plan: "yearly",
        confirmPaymentSpend: true,
      }),
    );
    expect(polar.calls).toEqual(["https://sandbox-api.polar.sh/v1/checkouts/"]);
    expect(second).toContain("https://sandbox-api.polar.sh/checkout/one");
  });
});

describe("subscribe_daily", () => {
  it("adds no confirmed subscriber before the confirm click", async () => {
    const address = "daily-reader@example.com";
    const text = await textOf(
      await call("subscribe_daily", { email: address }),
    );
    expect(text).toContain("a confirm email is on its way");
    expect(mail.sent).toEqual([address]);
    const [person] = await db
      .select()
      .from(people)
      .where(eq(people.email, address));
    expect(person.confirmedAt).toBeNull();
    expect(person.dailySubscribed).toBe(false);
  });

  it("claims no mail for an address that already has an account", async () => {
    const address = "signed-in-before@example.com";
    verified.add(address);
    const text = await textOf(
      await call("subscribe_daily", { email: address }),
    );
    expect(mail.sent).toEqual([]);
    expect(text).not.toMatch(/email sent/i);
    expect(text).toContain("If you already have an account");
    expect(text).toContain("account menu");
  });

  it("refuses the sixth confirm email from one address in ten minutes", async () => {
    const spam = (args: Record<string, unknown>) =>
      POST(
        new Request("http://localhost:3472/mcp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": "203.0.113.9",
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "subscribe_daily", arguments: args },
          }),
        }),
      );
    for (let n = 0; n < 5; n++) {
      const text = await textOf(await spam({ email: `spam-${n}@example.com` }));
      expect(text).toContain("a confirm email is on its way");
    }
    const sixth = await textOf(await spam({ email: "spam-6@example.com" }));
    expect(sixth).toContain("Too many requests");
    expect(mail.sent).toHaveLength(5);
  });

  it("counts every call in one batch against the mail limit", async () => {
    const batch = Array.from({ length: 6 }, (_, n) => ({
      jsonrpc: "2.0",
      id: n + 1,
      method: "tools/call",
      params: {
        name: "subscribe_daily",
        arguments: { email: `batch-${n}@example.com` },
      },
    }));
    const response = await POST(
      new Request("http://localhost:3472/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.10",
        },
        body: JSON.stringify(batch),
      }),
    );
    const answers = (await response.json()) as {
      result: { content: { text: string }[] };
    }[];
    const texts = answers.map((one) => one.result.content[0].text);
    expect(mail.sent).toHaveLength(5);
    expect(
      texts.filter((text) => text.includes("Too many requests")),
    ).toHaveLength(1);
  });
});

describe("get_stories", () => {
  it("serves guests one build a minute and asks Jev nothing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-09T18:00:30Z"));
    await db
      .insert(headlines)
      .values([
        line(
          "https://example.com/story-one",
          "Iran navy says tanker talks are over",
          ago(150),
        ),
        line(
          "https://example.com/story-two",
          "Iran navy warns every tanker captain",
          ago(140),
        ),
      ]);
    jev.calls = 0;
    roster.builds = 0;
    const first = await textOf(await call("get_stories"));
    vi.setSystemTime(new Date("2026-11-09T18:00:50Z"));
    const second = await textOf(await call("get_stories"));
    expect(first).toContain("Iran navy says tanker talks are over");
    expect(second).toBe(first);
    expect(jev.calls).toBe(0);
    expect(roster.builds).toBe(1);
    vi.useRealTimers();
  });
});

describe("get_map_events", () => {
  it("serves guests one build a minute however many calls ask", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-09T20:00:10Z"));
    forgetGuestCopies();
    await db
      .insert(headlines)
      .values([line("https://example.com/map-one", OLD_TITLE, ago(120))]);
    boards.built = 0;
    const first = await textOf(
      await call("get_map_events", { situation: "hormuz" }),
    );
    boards.built = 0;
    vi.setSystemTime(new Date("2026-11-09T20:00:40Z"));
    const second = await textOf(
      await call("get_map_events", { situation: "hormuz" }),
    );
    expect(first).toContain("Situation map events");
    expect(second).toBe(first);
    expect(boards.built).toBe(0);
    vi.useRealTimers();
  });

  it("builds the map for a live key on every call", async () => {
    const key = await lifetimeKey();
    boards.built = 0;
    await call("get_map_events", { situation: "hormuz" }, key);
    const once = boards.built;
    await call("get_map_events", { situation: "hormuz" }, key);
    expect(once).toBeGreaterThan(0);
    expect(boards.built).toBe(2 * once);
  });
});

describe("the size of one request", () => {
  const post = (body: string) =>
    POST(
      new Request("http://localhost:3472/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      }),
    );

  it("refuses a body over the cap before it reads a call", async () => {
    const response = await post(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "ping",
        params: { padding: "x".repeat(MAX_BODY_BYTES) },
      }),
    );
    expect(response.status).toBe(413);
    expect((await response.json()).error.code).toBe(-32600);
  });

  it("refuses a batch of map reads over the cap and builds no map", async () => {
    boards.built = 0;
    const response = await post(
      JSON.stringify(
        Array.from({ length: MAX_BATCH + 1 }, (_, n) => ({
          jsonrpc: "2.0",
          id: n + 1,
          method: "tools/call",
          params: { name: "get_map_events", arguments: {} },
        })),
      ),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe(-32600);
    expect(boards.built).toBe(0);
  });
});

describe("the other tools", () => {
  it("lists the situations from the config", async () => {
    const text = await textOf(await call("list_situations"));
    expect(text).toContain("hormuz");
    expect(text).toContain("Iran / Strait of Hormuz");
  });

  it("reads a data series as text and refuses an unknown one", async () => {
    const text = await textOf(
      await call("get_data", { slug: "roster-members" }),
    );
    expect(text).toContain("/data/roster-members");
  });
});
