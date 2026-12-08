import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadSituations } from "@/config/situations";
import { headlines } from "@/db/schema";
import { testDatabase } from "@/test/database";
import type { ShareCard } from "./card";
import { OG_PNG } from "./card-file";
import { cardResponse } from "./card-response";
import { type ShareLock, shareToken } from "./lock";

const situations = loadSituations();
const SECRET = "card-response-test-secret";
const drawn: ShareCard[] = [];
let db: Awaited<ReturnType<typeof testDatabase>>;
let dir: string;
let withMedia: string;
let withoutMedia: string;
let fresh: string;
let draws = 0;

const NOW = new Date("2026-10-11T13:00:00Z");
const GUEST_NOW = new Date(NOW.getTime() - 60 * 60 * 1000);

const guestLock = (token: string | null = null): ShareLock => ({
  readerNow: GUEST_NOW,
  guestNow: GUEST_NOW,
  token,
});

const liveLock = (token: string | null = null): ShareLock => ({
  readerNow: NOW,
  guestNow: GUEST_NOW,
  token,
});

const render = async (card: ShareCard) => {
  draws += 1;
  drawn.push(card);
  return Buffer.from(`png-${draws}`);
};

beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET = SECRET;
  dir = await mkdtemp(join(tmpdir(), "situation-cards-"));
  db = await testDatabase();
  const at = new Date("2026-10-11T11:46:00Z");
  const rows = await db
    .insert(headlines)
    .values([
      {
        url: "https://x.com/QA_TEST/status/1",
        title: "Drone strike reported near Bandar Abbas port",
        source: "@QA_TEST",
        postedAt: at,
        fetchedAt: at,
        mediaType: "video",
        mediaUrl: "https://video.twimg.com/qa.mp4",
        mediaPreviewUrl: "https://pbs.twimg.com/media/qa.jpg",
      },
      {
        url: "https://example.com/rss/1",
        title: "Quarterly almanac published",
        source: "Example News",
        postedAt: at,
        fetchedAt: at,
      },
      {
        url: "https://example.com/rss/2",
        title: "Tanker boarded inside the last hour",
        source: "Example News",
        postedAt: new Date("2026-10-11T12:30:00Z"),
        fetchedAt: new Date("2026-10-11T12:30:00Z"),
      },
    ])
    .returning({ id: headlines.id });
  withMedia = String(rows[0]?.id);
  withoutMedia = String(rows[1]?.id);
  fresh = String(rows[2]?.id);
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
  delete process.env.SHARE_CARD_DIR;
});

const request = (
  param: string,
  over: Partial<Parameters<typeof cardResponse>[0]> = {},
) =>
  cardResponse({
    db,
    situations,
    param,
    lock: guestLock(),
    dir,
    render,
    ...over,
  });

describe("the share card's address", () => {
  it("answers the line's card as a PNG", async () => {
    const response = await request(withoutMedia);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await response.arrayBuffer()).toString()).toBe("png-1");
    expect(drawn.at(-1)).toEqual({
      situation: "THE WIRE",
      source: "Example News",
      clock: "11:46Z",
      headline: "Quarterly almanac published",
      host: expect.stringMatching(/^[A-Z0-9.:-]+$/),
    });
  });

  it("serves the card it already drew", async () => {
    const before = draws;
    const response = await request(withoutMedia);
    expect(Buffer.from(await response.arrayBuffer()).toString()).toBe("png-1");
    expect(draws).toBe(before);
  });

  it("draws a card for a line that also has a still", async () => {
    const response = await request(withMedia);
    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer()).toString()).toBe("png-2");
  });

  it("reads the id as the share link does", async () => {
    expect((await request(`0${withoutMedia}`)).status).toBe(200);
    expect((await request("999999999")).status).toBe(404);
    expect((await request("0")).status).toBe(404);
    expect((await request("abc")).status).toBe(404);
    expect((await request("+0")).status).toBe(404);
  });

  it("serves the site's card when the drawing fails", async () => {
    const response = await request(withoutMedia, {
      render: async () => {
        throw new Error("no fonts");
      },
      dir: join(dir, "empty"),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    const body = Buffer.from(await response.arrayBuffer());
    expect(body.equals(await readFile(OG_PNG))).toBe(true);
  });

  it("draws the line's card through the real renderer", async () => {
    const response = await cardResponse({
      db,
      situations,
      param: withoutMedia,
      lock: guestLock(),
      dir: join(dir, "drawn"),
    });
    const body = Buffer.from(await response.arrayBuffer());
    expect(body.subarray(1, 4).toString("ascii")).toBe("PNG");
    expect(body.readUInt32BE(16)).toBe(1200);
    expect(body.readUInt32BE(20)).toBe(630);
    expect(body.length).toBeGreaterThan(20_000);
  });
});

describe("the card of a line inside the guest hour", () => {
  it("answers 404 with no token, and draws nothing", async () => {
    const before = draws;
    const response = await request(fresh);
    expect(response.status).toBe(404);
    expect(draws).toBe(before);
  });

  it("answers 404 for a token that is not the line's", async () => {
    for (const token of ["nope", shareToken(withMedia, SECRET), ""]) {
      expect((await request(fresh, { lock: guestLock(token) })).status).toBe(
        404,
      );
    }
  });

  it("draws it for the line's own token", async () => {
    const response = await request(fresh, {
      lock: guestLock(shareToken(fresh, SECRET)),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
  });

  it("draws it for a reader whose own clock is live", async () => {
    expect((await request(fresh, { lock: liveLock() })).status).toBe(200);
  });

  it("is never cached publicly, where a line the guest clock shows is", async () => {
    const held = await request(fresh, {
      lock: guestLock(shareToken(fresh, SECRET)),
    });
    expect(held.headers.get("cache-control")).toBe("private, max-age=86400");
    const shown = await request(withoutMedia);
    expect(shown.headers.get("cache-control")).toBe("public, max-age=86400");
  });
});
