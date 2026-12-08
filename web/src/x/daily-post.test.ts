import { beforeEach, describe, expect, it } from "vitest";
import { loadSituations } from "@/config/situations";
import { headlines, xDailyPosts } from "@/db/schema";
import { testDatabase } from "@/test/database";
import {
  dayOf,
  mostReported,
  POST_CHARS,
  postDaily,
  postText,
  xPoster,
} from "./daily-post";

const NOW = new Date("2026-11-05T13:00:00Z");
const HOUR = 60 * 60 * 1000;
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR);
const situations = loadSituations();
const BASE = "https://situation.example";

let db: Awaited<ReturnType<typeof testDatabase>>;
let seq = 0;

const line = async (title: string, source: string, postedAt: Date) => {
  seq += 1;
  await db.insert(headlines).values({
    url: `u-${seq}`,
    title,
    source,
    postedAt,
    fetchedAt: postedAt,
  });
};

beforeEach(async () => {
  db = await testDatabase();
});

describe("the most reported event", () => {
  it("picks the struck place with the most different sources", async () => {
    await line("Russian missile strike hits Kharkiv", "@a", ago(5));
    await line(
      "Explosions in Kharkiv after Russian missile strike",
      "@b",
      ago(4),
    );
    await line("Russian drones struck Kharkiv overnight", "@c", ago(2));
    await line("Russian missile strike hits Odesa", "@a", ago(3));
    await line(
      "Explosions reported in Odesa after Russian strike",
      "@b",
      ago(1),
    );
    const event = await mostReported(db, situations, NOW);
    expect(event?.place).toBe("Kharkiv");
    expect(event?.situation.key).toBe("ukraine");
    expect(event?.sources).toBe(3);
    expect(event?.line.text).toContain("Russian drones struck Kharkiv");
  });

  it("counts one source once, however many lines it posts", async () => {
    await line("Russian missile strike hits Kharkiv", "@a", ago(5));
    await line("Second Russian missile strike hits Kharkiv", "@a", ago(4));
    await line("Russian missile strike hits Kharkiv again", "@a", ago(3));
    expect(await mostReported(db, situations, NOW)).toBeNull();
  });

  it("leaves out lines older than 24 hours", async () => {
    await line("Russian missile strike hits Kharkiv", "@a", ago(30));
    await line(
      "Explosions in Kharkiv after Russian missile strike",
      "@b",
      ago(26),
    );
    expect(await mostReported(db, situations, NOW)).toBeNull();
  });
});

describe("the post", () => {
  it("fits in one X post and links to the share page with the UTM tags", async () => {
    await line("Russian missile strike hits Kharkiv", "@a", ago(5));
    await line(
      `Explosions in Kharkiv after Russian missile strike ${"and more detail ".repeat(30)}`,
      "@b",
      ago(1),
    );
    const event = await mostReported(db, situations, NOW);
    if (!event) throw new Error("no event");
    const text = postText(event, BASE);
    const url = text.split("\n").at(-1) ?? "";
    expect(url).toMatch(
      /^https:\/\/situation\.example\/s\/\d+\?utm_source=x&utm_medium=post&utm_campaign=daily-event$/,
    );
    expect(Array.from(text.replace(url, "")).length + 23).toBeLessThanOrEqual(
      POST_CHARS,
    );
    expect(text).toContain("strikes on Kharkiv");
    expect(text).toContain("from 2 sources");
  });
});

describe("the daily job", () => {
  const strikes = async () => {
    await line("Russian missile strike hits Kharkiv", "@a", ago(5));
    await line(
      "Explosions in Kharkiv after Russian missile strike",
      "@b",
      ago(4),
    );
  };

  it("posts once a day, however many times it runs", async () => {
    await strikes();
    const posted: string[] = [];
    const createPost = async (text: string) => {
      posted.push(text);
      return "post-1";
    };
    const run = () =>
      postDaily({ db, situations, createPost, baseURL: BASE, now: NOW });
    expect(await run()).toMatchObject({ posted: true, postId: "post-1" });
    expect(await run()).toMatchObject({ posted: false });
    expect(posted).toHaveLength(1);
    const [row] = await db.select().from(xDailyPosts);
    expect(row).toMatchObject({ day: "2026-11-05", postId: "post-1" });
  });

  it("frees the day again when the post fails, so a retry can post", async () => {
    await strikes();
    const failing = async () => {
      throw new Error("HTTP 503");
    };
    await expect(
      postDaily({
        db,
        situations,
        createPost: failing,
        baseURL: BASE,
        now: NOW,
      }),
    ).rejects.toThrow("HTTP 503");
    expect(await db.select().from(xDailyPosts)).toEqual([]);
  });

  it("posts nothing on a day with no event from two sources", async () => {
    const createPost = async () => {
      throw new Error("must not post");
    };
    expect(
      await postDaily({ db, situations, createPost, baseURL: BASE, now: NOW }),
    ).toMatchObject({ posted: false });
  });

  it("names the day in New York time", () => {
    expect(dayOf(new Date("2026-11-06T03:00:00Z"))).toBe("2026-11-05");
  });
});

describe("the X request", () => {
  it("sends a signed OAuth 1.0a POST with the text", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ data: { id: "123" } }), {
        status: 201,
      });
    }) as unknown as typeof fetch;
    const createPost = xPoster(
      {
        consumerKey: "ck",
        consumerSecret: "cs",
        accessToken: "at",
        accessSecret: "as",
      },
      fetcher,
    );
    expect(await createPost("hello")).toBe("123");
    const [request] = calls;
    if (!request) throw new Error("no request");
    expect(request.url).toBe("https://api.x.com/2/tweets");
    expect(request.init.body).toBe(JSON.stringify({ text: "hello" }));
    const auth = (request.init.headers as Record<string, string>).Authorization;
    expect(auth).toMatch(/^OAuth /);
    expect(auth).toContain('oauth_consumer_key="ck"');
    expect(auth).toContain('oauth_token="at"');
    expect(auth).toContain('oauth_signature_method="HMAC-SHA1"');
  });

  it("throws with the X status when X refuses", async () => {
    const fetcher = (async () =>
      new Response("CreditsDepleted", {
        status: 402,
      })) as unknown as typeof fetch;
    const createPost = xPoster(
      {
        consumerKey: "a",
        consumerSecret: "b",
        accessToken: "c",
        accessSecret: "d",
      },
      fetcher,
    );
    await expect(createPost("hi")).rejects.toThrow("HTTP 402");
  });
});
