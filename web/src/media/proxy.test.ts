import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { headlines } from "@/db/schema";
import { shareToken } from "@/share/lock";
import { testDatabase } from "@/test/database";
import { MEDIA_HOSTS, mediaResponse, mediaTarget } from "./proxy";

const SRC = join(import.meta.dirname, "..");
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".css"];
const SECRET = "media-test-secret";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return SOURCE_EXTENSIONS.some((ext) => entry.name.endsWith(ext))
      ? [path]
      : [];
  });
}

type Call = { url: string; init?: RequestInit };

let db: Awaited<ReturnType<typeof testDatabase>>;
const ids: Record<string, string> = {};

beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET = SECRET;
  db = await testDatabase();
  const at = new Date("2026-10-14T11:46:00Z");
  const rows = await db
    .insert(headlines)
    .values([
      {
        url: "https://x.com/QA_TEST/status/1",
        title: "Smoke over the port",
        source: "@QA_TEST",
        postedAt: at,
        fetchedAt: at,
        mediaType: "photo",
        mediaUrl: "https://pbs.twimg.com/media/photo.jpg",
        mediaPreviewUrl: "https://pbs.twimg.com/media/photo.jpg",
      },
      {
        url: "https://x.com/QA_TEST/status/2",
        title: "Clip of the strike",
        source: "@QA_TEST",
        postedAt: at,
        fetchedAt: at,
        mediaType: "video",
        mediaUrl: "https://video.twimg.com/video.mp4",
        mediaPreviewUrl: "https://pbs.twimg.com/media/still.jpg",
      },
      {
        url: "https://example.com/rss/1",
        title: "Quarterly almanac published",
        source: "Example News",
        postedAt: at,
        fetchedAt: at,
      },
      {
        url: "https://x.com/QA_TEST/status/3",
        title: "Off-site image",
        source: "@QA_TEST",
        postedAt: at,
        fetchedAt: at,
        mediaType: "photo",
        mediaUrl: "https://evil.example/m.png",
      },
      {
        url: "https://x.com/QA_TEST/status/4",
        title: "Plain http image",
        source: "@QA_TEST",
        postedAt: at,
        fetchedAt: at,
        mediaType: "photo",
        mediaUrl: "http://pbs.twimg.com/media/plain.jpg",
      },
      {
        url: "https://x.com/QA_TEST/status/5",
        title: "A lookalike host",
        source: "@QA_TEST",
        postedAt: at,
        fetchedAt: at,
        mediaType: "photo",
        mediaUrl: "https://pbs.twimg.com.evil.example/m.png",
      },
    ])
    .returning({ id: headlines.id, url: headlines.url });
  for (const row of rows) ids[row.url] = String(row.id);
});

const id = (url: string) => ids[url] ?? "0";

const upstream = (over: ResponseInit & { body?: string } = {}) =>
  new Response(over.body ?? "MEDIA", {
    status: 200,
    headers: { "content-type": "image/jpeg", "content-length": "5" },
    ...over,
  });

const stub = (calls: Call[], make: () => Response) =>
  (async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return make();
  }) as unknown as typeof fetch;

const sentNoReferer = (call?: Call) =>
  call !== undefined && !new Headers(call.init?.headers).has("referer");

describe("mediaTarget", () => {
  it("allows only https on the twimg hosts", () => {
    expect(String(mediaTarget("https://pbs.twimg.com/media/a.jpg"))).toBe(
      "https://pbs.twimg.com/media/a.jpg",
    );
    expect(
      String(mediaTarget("https://video.twimg.com/amplify_video/a.mp4")),
    ).toBe("https://video.twimg.com/amplify_video/a.mp4");
    expect(String(mediaTarget("https://PBS.TWIMG.COM/media/a.jpg"))).toBe(
      "https://pbs.twimg.com/media/a.jpg",
    );
    for (const url of [
      "https://evil.example/m.png",
      "https://pbs.twimg.com.evil.example/m.png",
      "https://twimg.com/m.png",
      "http://pbs.twimg.com/media/a.jpg",
      "javascript:alert(1)",
      "",
      null,
      "not a url",
    ]) {
      expect(mediaTarget(url)).toBeNull();
    }
  });

  it("names the hosts it allows", () => {
    expect(MEDIA_HOSTS).toEqual(["pbs.twimg.com", "video.twimg.com"]);
  });
});

describe("the media route", () => {
  it("streams a photo from pbs.twimg.com with no referrer", async () => {
    const calls: Call[] = [];
    const response = await mediaResponse({
      db,
      id: id("https://x.com/QA_TEST/status/1"),
      fetcher: stub(calls, () => upstream()),
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://pbs.twimg.com/media/photo.jpg");
    expect(sentNoReferer(calls[0])).toBe(true);
    expect(await response.text()).toBe("MEDIA");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=3600, s-maxage=86400",
    );
  });

  it("proxies a video and carries the range through both ways", async () => {
    const calls: Call[] = [];
    const response = await mediaResponse({
      db,
      id: id("https://x.com/QA_TEST/status/2"),
      range: "bytes=0-1023",
      fetcher: stub(
        calls,
        () =>
          new Response("CHUNK", {
            status: 206,
            headers: {
              "content-type": "video/mp4",
              "content-range": "bytes 0-1023/2048",
              "accept-ranges": "bytes",
              "content-length": "5",
            },
          }),
      ),
    });
    expect(calls[0]?.url).toBe("https://video.twimg.com/video.mp4");
    expect(calls[0]?.init?.headers).toEqual({ Range: "bytes=0-1023" });
    expect(sentNoReferer(calls[0])).toBe(true);
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 0-1023/2048");
    expect(response.headers.get("accept-ranges")).toBe("bytes");
    expect(response.headers.get("content-type")).toBe("video/mp4");
    expect(await response.text()).toBe("CHUNK");
  });

  it("finds the line a leading zero names", async () => {
    const calls: Call[] = [];
    const line = id("https://x.com/QA_TEST/status/1");
    const response = await mediaResponse({
      db,
      id: `0${line}`,
      fetcher: stub(calls, () => upstream()),
    });
    expect(calls).toHaveLength(1);
    expect(response.status).toBe(200);
  });

  it("answers 404 for an id it does not hold, and fetches nothing", async () => {
    for (const bad of ["999999", "abc", "0", "-1", "9223372036854775808"]) {
      const calls: Call[] = [];
      const response = await mediaResponse({
        db,
        id: bad,
        fetcher: stub(calls, () => upstream()),
      });
      expect(response.status).toBe(404);
      expect(calls).toHaveLength(0);
    }
  });

  it("answers 404 for a line with no media, and fetches nothing", async () => {
    const calls: Call[] = [];
    const response = await mediaResponse({
      db,
      id: id("https://example.com/rss/1"),
      fetcher: stub(calls, () => upstream()),
    });
    expect(response.status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it("answers 403 for a host that is not twimg, and fetches nothing", async () => {
    for (const url of [
      "https://x.com/QA_TEST/status/3",
      "https://x.com/QA_TEST/status/4",
      "https://x.com/QA_TEST/status/5",
    ]) {
      const calls: Call[] = [];
      const response = await mediaResponse({
        db,
        id: id(url),
        fetcher: stub(calls, () => upstream()),
      });
      expect(response.status).toBe(403);
      expect(calls).toHaveLength(0);
    }
  });

  it("carries twimg's 404 and turns any other failure into 502", async () => {
    const notFound = await mediaResponse({
      db,
      id: id("https://x.com/QA_TEST/status/1"),
      fetcher: stub([], () => new Response(null, { status: 404 })),
    });
    expect(notFound.status).toBe(404);
    const broken = await mediaResponse({
      db,
      id: id("https://x.com/QA_TEST/status/1"),
      fetcher: stub([], () => new Response(null, { status: 503 })),
    });
    expect(broken.status).toBe(502);
    const thrown = await mediaResponse({
      db,
      id: id("https://x.com/QA_TEST/status/1"),
      fetcher: (async () => {
        throw new Error("down");
      }) as unknown as typeof fetch,
    });
    expect(thrown.status).toBe(502);
  });
});

describe("the media of a line inside the guest hour", () => {
  const FRESH_NOW = new Date("2026-10-14T12:00:00Z");
  const SHOWN_NOW = new Date("2026-10-14T13:00:00Z");
  const photo = () => id("https://x.com/QA_TEST/status/1");

  it("answers 404 with no token, and fetches nothing", async () => {
    const calls: Call[] = [];
    const response = await mediaResponse({
      db,
      id: photo(),
      now: FRESH_NOW,
      fetcher: stub(calls, () => upstream()),
    });
    expect(response.status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it("answers 404 for a token that is not the line's", async () => {
    for (const token of [
      "nope",
      "0".repeat(22),
      shareToken(id("https://x.com/QA_TEST/status/2"), SECRET),
    ]) {
      const calls: Call[] = [];
      const response = await mediaResponse({
        db,
        id: photo(),
        token,
        now: FRESH_NOW,
        fetcher: stub(calls, () => upstream()),
      });
      expect(response.status).toBe(404);
      expect(calls).toHaveLength(0);
    }
  });

  it("streams it for the line's own token, and is never cached publicly", async () => {
    const calls: Call[] = [];
    const response = await mediaResponse({
      db,
      id: photo(),
      token: shareToken(photo(), SECRET),
      now: FRESH_NOW,
      fetcher: stub(calls, () => upstream()),
    });
    expect(calls).toHaveLength(1);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, max-age=3600");
  });

  it("streams a line the guest clock shows with no token, as before", async () => {
    const response = await mediaResponse({
      db,
      id: photo(),
      now: SHOWN_NOW,
      fetcher: stub([], () => upstream()),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=3600, s-maxage=86400",
    );
  });
});

describe("the pages' referrer policy", () => {
  it("nothing under web/src asks the browser for no referrer", () => {
    const banned = ["no", "referrer"].join("-");
    const offenders = sourceFiles(SRC).filter((file) =>
      readFileSync(file, "utf8").toLowerCase().includes(banned),
    );
    expect(offenders.map((file) => file.slice(SRC.length + 1))).toEqual([]);
  });
});
