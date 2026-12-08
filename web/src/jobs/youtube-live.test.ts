import { beforeEach, describe, expect, it } from "vitest";
import { loadLiveChannels } from "@/config/situations";
import { youtubeLive } from "@/db/schema";
import { testDatabase } from "@/test/database";
import { lastKnownStatuses } from "@/youtube/store";
import { refreshLiveState } from "./youtube-live";

type Db = Awaited<ReturnType<typeof testDatabase>>;
let db: Db;
const now = new Date("2026-10-16T12:00:30Z");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const api = (route: (url: URL) => Response) =>
  (async (input: string | URL | Request) =>
    route(new URL(String(input)))) as typeof fetch;

const channels = () => [
  { channelId: "UCenforcer", title: "The Enforcer" },
  { channelId: "UCbloomberg", title: "Bloomberg TV LIVE" },
];

describe("the live check jobs", () => {
  it("names every channel a situation streams and every streamer", () => {
    expect(loadLiveChannels().map((channel) => channel.channelId)).toEqual([
      "UCNye-wNBqNL5ZzHSJj3l8Bg",
      "UC7fWeaHhqgM4Ry-RMpM2YYw",
      "UCM-eRxEc_TutiPIbOS1YYbw",
      "UCknLrEdhRCp1aegoMqRaCZg",
      "UCIALMKvObZNtJ6AmdCLP7Lg",
      "UCJHAT3Uvv-g3I8H3GhHWV7w",
      "UCTWBp-39z6tvz4-LQB-Z_QA",
      "UCshCsg1YVKli8yBai-wa78w",
    ]);
    expect(loadLiveChannels().slice(-2)).toEqual([
      { channelId: "UCTWBp-39z6tvz4-LQB-Z_QA", title: "Mario Nawfal" },
      { channelId: "UCshCsg1YVKli8yBai-wa78w", title: "Lookie Live" },
    ]);
  });
});

describe("refreshing the live state", () => {
  const reading: Record<string, string[]> = {
    UUenforcer: ["enc1"],
    UUbloomberg: ["bl1"],
  };

  const fetcher = api((url) =>
    url.pathname.endsWith("/playlistItems")
      ? json({
          items: (reading[url.searchParams.get("playlistId") ?? ""] ?? []).map(
            (videoId) => ({ contentDetails: { videoId } }),
          ),
        })
      : json({
          items: [
            {
              id: "enc1",
              snippet: { title: "LIVE: Hormuz", liveBroadcastContent: "live" },
            },
            {
              id: "bl1",
              snippet: { title: "Markets", liveBroadcastContent: "none" },
            },
          ],
        }),
  );

  beforeEach(async () => {
    db = await testDatabase();
  });

  it("stores a live channel as live and an offline one as offline", async () => {
    expect(await refreshLiveState(db, channels(), "key", now, fetcher)).toEqual(
      { checked: 2, live: 1 },
    );

    const known = await lastKnownStatuses(db);
    expect(known.get("UCenforcer")).toEqual({
      state: "live",
      videoId: "enc1",
      title: "LIVE: Hormuz",
      startsAt: null,
    });
    expect(known.get("UCbloomberg")).toEqual({
      state: "offline",
      videoId: null,
      title: null,
      startsAt: null,
    });
    const [row] = await db.select().from(youtubeLive);
    expect(row.checkedAt).toEqual(now);
  });

  it("keeps the last known state when the quota is spent, and does not throw", async () => {
    await refreshLiveState(db, channels(), "key", now, fetcher);
    const warnings: string[] = [];
    const spent = api(() => json({ error: { code: 403 } }, 403));

    expect(
      await refreshLiveState(db, channels(), "key", new Date(), spent, (m) =>
        warnings.push(m),
      ),
    ).toEqual({ checked: 0, failed: 2 });
    expect(warnings[0]).toContain("HTTP 403 from www.googleapis.com");

    const known = await lastKnownStatuses(db);
    expect(known.get("UCenforcer")?.state).toBe("live");
    const rows = await db.select().from(youtubeLive);
    expect(rows.map((row) => row.checkedAt)).toEqual([now, now]);
  });

  it("asks the API for nothing when no channel needs a check", async () => {
    let called = false;
    const spy = api(() => {
      called = true;
      return json({});
    });
    expect(await refreshLiveState(db, [], "key", now, spy)).toEqual({
      checked: 0,
      live: 0,
    });
    expect(called).toBe(false);
  });
});
