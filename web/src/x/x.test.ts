import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { headlines, xHandles } from "@/db/schema";
import { testDatabase } from "@/test/database";
import { xClient } from "./client";
import { cleanText } from "./posts";
import { refreshX } from "./refresh";
import { downState, heldUntil } from "./state";
import { pausedUntil, readUsage, refreshUsage } from "./usage";

type Db = Awaited<ReturnType<typeof testDatabase>>;
type Route = (url: URL) => Response | Promise<Response>;

let db: Db;
let calls: URL[];
let now: Date;

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    ...init,
  });

const run = (
  route: Route,
  handles = ["Faytuks"],
  monthlyBudgetUsd: number | null = 60,
) => {
  const fetcher = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    calls.push(url);
    return route(url);
  }) as typeof fetch;
  return refreshX({
    db,
    client: xClient(
      db,
      "token",
      () => now,
      fetcher,
      () => {},
    ),
    handles,
    monthlyBudgetUsd,
    now: () => now,
    warn: () => {},
  });
};

const timeline = {
  data: [
    {
      id: "102",
      text: "Explosions in Isfahan &amp; Tehran ‼ ❗ https://t.co/abc",
      created_at: "2026-10-11T11:58:00.000Z",
      attachments: { media_keys: ["m1"] },
    },
    {
      id: "101",
      text: "Confirmed by officials",
      created_at: "2026-10-11T11:55:00.000Z",
      referenced_tweets: [{ type: "quoted", id: "900" }],
    },
  ],
  includes: {
    media: [
      { media_key: "m1", type: "photo", url: "https://pbs.twimg.com/a.jpg" },
    ],
    tweets: [
      { id: "900", text: "Iran says strikes hit two cities", author_id: "u9" },
    ],
    users: [{ id: "u9", username: "Reporter" }],
  },
};

const standard: Route = (url) => {
  if (url.pathname === "/2/users/by/username/Faytuks")
    return json({ data: { id: "42" } });
  if (url.pathname === "/2/users/42/tweets") return json(timeline);
  return json({}, { status: 404 });
};

const row = async (id: string) =>
  (
    await db
      .select()
      .from(headlines)
      .where(eq(headlines.url, `https://x.com/Faytuks/status/${id}`))
  )[0];

const usageAnswer = (projectUsage: string, projectCap = "3000000") => ({
  data: {
    project_usage: projectUsage,
    project_cap: projectCap,
    cap_reset_day: 15,
  },
});

const fetchUsage = (answer: unknown) =>
  refreshUsage(
    db,
    xClient(
      db,
      "token",
      () => now,
      (async (input: string | URL | Request) => {
        const url = new URL(String(input));
        calls.push(url);
        return url.pathname === "/2/usage/tweets"
          ? json(answer)
          : json({}, { status: 404 });
      }) as typeof fetch,
      () => {},
    ),
    now,
  );

beforeEach(async () => {
  db = await testDatabase();
  calls = [];
  now = new Date("2026-10-11T12:00:00Z");
});

describe("X ingest", () => {
  it("lands each post with its source time, media and quote apart from the title", async () => {
    expect(await run(standard)).toEqual({ newLines: 2, stopped: null });
    expect(await row("102")).toMatchObject({
      title: "Explosions in Isfahan & Tehran ‼️",
      source: "@Faytuks",
      postedAt: new Date("2026-10-11T11:58:00Z"),
      fetchedAt: now,
      mediaType: "photo",
      mediaUrl: "https://pbs.twimg.com/a.jpg",
      quoteText: null,
    });
    expect(await row("101")).toMatchObject({
      title: "Confirmed by officials",
      quoteAuthor: "Reporter",
      quoteText: "Iran says strikes hit two cities",
    });
  });

  it("reports X's own usage figure from /2/usage/tweets, and polling the timeline never moves it", async () => {
    await fetchUsage(usageAnswer("2324"));
    expect(calls.map((url) => url.pathname)).toEqual(["/2/usage/tweets"]);
    await run(standard);
    await run(standard);
    expect(await readUsage(db)).toEqual({
      posts: 2324,
      cap: 3000000,
      resetDay: 15,
      checkedAt: now,
    });
  });

  it("keeps the last figure when X's usage answer is missing or malformed", async () => {
    await fetchUsage(usageAnswer("2324"));
    await fetchUsage({ data: { project_cap: "3000000" } });
    expect((await readUsage(db))?.posts).toBe(2324);
  });

  it("stores the handle id once and polls from the newest seen post", async () => {
    await run(standard);
    calls = [];
    await run(standard);
    expect(calls.map((url) => url.pathname)).toEqual(["/2/users/42/tweets"]);
    expect(calls[0].searchParams.get("since_id")).toBe("102");
    expect(calls[0].searchParams.get("max_results")).toBe("25");
    expect(await db.select().from(xHandles)).toHaveLength(1);
  });

  it("drops a bare quote of a roster member and keeps a bare quote of anyone else", async () => {
    const quotes: Route = (url) =>
      url.pathname.endsWith("/tweets")
        ? json({
            data: [
              {
                id: "201",
                text: "",
                created_at: "2026-10-11T11:59:00Z",
                referenced_tweets: [{ type: "quoted", id: "q1" }],
              },
              {
                id: "202",
                text: "",
                created_at: "2026-10-11T11:59:30Z",
                referenced_tweets: [{ type: "quoted", id: "q2" }],
              },
            ],
            includes: {
              tweets: [
                { id: "q1", text: "Roster post", author_id: "r" },
                { id: "q2", text: "Outside post", author_id: "o" },
              ],
              users: [
                { id: "r", username: "faytuks" },
                { id: "o", username: "Outsider" },
              ],
            },
          })
        : standard(url);
    await run(quotes);
    expect(await row("201")).toBeUndefined();
    expect(await row("202")).toMatchObject({
      title: "",
      quoteAuthor: "Outsider",
      quoteText: "Outside post",
    });
  });

  it("hydrates a quoted post's media with one extra read", async () => {
    const quotedMedia: Route = (url) => {
      if (url.pathname === "/2/users/42/tweets") {
        return json({
          data: [
            {
              id: "301",
              text: "Look",
              created_at: "2026-10-11T11:59:00Z",
              referenced_tweets: [{ type: "quoted", id: "q3" }],
            },
          ],
          includes: {
            tweets: [
              {
                id: "q3",
                text: "Video",
                author_id: "o",
                attachments: { media_keys: ["v1"] },
              },
            ],
            users: [],
          },
        });
      }
      if (url.pathname === "/2/tweets/q3") {
        return json({
          data: { id: "q3" },
          includes: {
            media: [
              {
                media_key: "v1",
                type: "video",
                preview_image_url: "https://pbs.twimg.com/p.jpg",
                variants: [
                  {
                    content_type: "video/mp4",
                    bit_rate: 300,
                    url: "https://video.twimg.com/low.mp4",
                  },
                  {
                    content_type: "video/mp4",
                    bit_rate: 900,
                    url: "https://video.twimg.com/high.mp4",
                  },
                ],
              },
            ],
          },
        });
      }
      return standard(url);
    };
    await run(quotedMedia);
    expect(await row("301")).toMatchObject({
      mediaType: "video",
      mediaUrl: "https://video.twimg.com/high.mp4",
      mediaPreviewUrl: "https://pbs.twimg.com/p.jpg",
    });
  });

  it("pauses when X's figure reaches the budget", async () => {
    await fetchUsage(usageAnswer("12000"));
    calls = [];
    expect(await run(standard)).toEqual({ newLines: 0, stopped: "budget" });
    expect(calls).toHaveLength(0);
  });

  it("keeps polling while X's figure is under the budget", async () => {
    await fetchUsage(usageAnswer("11999"));
    expect(await run(standard)).toEqual({ newLines: 2, stopped: null });
  });

  it("pauses at X's cap with no budget set", async () => {
    await fetchUsage(usageAnswer("3000000"));
    calls = [];
    expect(await run(standard, ["Faytuks"], null)).toEqual({
      newLines: 0,
      stopped: "budget",
    });
    expect(calls).toHaveLength(0);
  });

  it("a rate limit holds until X's reset and marks X down with a bare reason and the time apart", async () => {
    const reset = Math.floor(new Date("2026-10-11T12:11:00Z").getTime() / 1000);
    const limited: Route = () =>
      json(
        {},
        { status: 429, headers: { "x-rate-limit-reset": String(reset) } },
      );
    expect(await run(limited, ["Faytuks", "WW3_Monitor"])).toEqual({
      newLines: 0,
      stopped: "rate_limited",
    });
    expect(calls).toHaveLength(1);
    expect(await heldUntil(db, now)).toEqual(new Date("2026-10-11T12:11:00Z"));
    expect(await downState(db, now)).toEqual({
      reason: "RATE LIMITED",
      until: new Date("2026-10-11T12:11:00Z"),
      since: now,
    });
    calls = [];
    expect(await run(standard)).toEqual({ newLines: 0, stopped: "held" });
    expect(calls).toHaveLength(0);
  });

  it("an outage marks X down, and the next good answer clears it", async () => {
    expect(await run(() => json({}, { status: 503 }))).toEqual({
      newLines: 0,
      stopped: null,
    });
    expect((await downState(db, now))?.reason).toBe("X API returned 503");
    await run(standard);
    expect(await downState(db, now)).toBeNull();
  });

  it("X's own spend cap (402) marks X down", async () => {
    await run(() => json({}, { status: 402 }));
    expect((await downState(db, now))?.reason).toBe("X API returned 402");
  });

  it("a network error marks X down and moves on to the next handle", async () => {
    const result = await run(() => {
      throw new TypeError("fetch failed");
    }, ["Faytuks", "WW3_Monitor"]);
    expect(result).toEqual({ newLines: 0, stopped: null });
    expect(calls).toHaveLength(2);
    expect((await downState(db, now))?.reason).toBe(
      "X API unreachable (TypeError)",
    );
  });

  it("classifies as its ingest finishes, even when the poll stops early", async () => {
    let classified = 0;
    const classify = async () => {
      classified++;
    };
    const withRoute = (route: Route) =>
      xClient(
        db,
        "token",
        () => now,
        (async (input: string | URL | Request) => {
          const url = new URL(String(input));
          calls.push(url);
          return route(url);
        }) as typeof fetch,
        () => {},
      );
    const poll = (client: ReturnType<typeof xClient>) =>
      refreshX({
        db,
        client,
        handles: ["Faytuks"],
        monthlyBudgetUsd: 60,
        now: () => now,
        warn: () => {},
        classify,
      });

    expect(await poll(withRoute(standard))).toEqual({
      newLines: 2,
      stopped: null,
    });
    expect(classified).toBe(1);

    const reset = Math.floor(new Date("2026-10-11T12:11:00Z").getTime() / 1000);
    const limited = withRoute(() =>
      json(
        {},
        { status: 429, headers: { "x-rate-limit-reset": String(reset) } },
      ),
    );
    expect(await poll(limited)).toEqual({
      newLines: 0,
      stopped: "rate_limited",
    });
    expect(classified).toBe(2);
  });
});

describe("the X pause", () => {
  const usage = (posts: number, checkedAt: Date) => ({
    posts,
    cap: 3000000,
    resetDay: 15,
    checkedAt,
  });
  const today = new Date("2026-11-29T12:00:00Z");

  it("lasts until X's next reset day", () => {
    expect(pausedUntil(usage(12000, today), 60, today)).toEqual(
      new Date("2026-12-15T00:00:00Z"),
    );
    expect(
      pausedUntil(
        usage(12000, new Date("2026-11-10T00:00:00Z")),
        60,
        new Date("2026-11-10T00:00:00Z"),
      ),
    ).toEqual(new Date("2026-11-15T00:00:00Z"));
  });

  it("ends when the figure is from a cycle X has already reset", () => {
    expect(
      pausedUntil(usage(12000, new Date("2026-11-14T23:00:00Z")), 60, today),
    ).toBeNull();
  });

  it("never runs with no figure from X yet", () => {
    expect(pausedUntil(null, 60, today)).toBeNull();
  });
});

describe("post text", () => {
  it("strips trailing t.co links, decodes entities, squashes spaces and alarm marks", () => {
    expect(
      cleanText(
        "  BREAKING:\n Iran &lt;3   ‼️❗ ‼  https://t.co/x1 https://t.co/y2 ",
      ),
    ).toBe("BREAKING: Iran <3 ‼️");
  });
});
