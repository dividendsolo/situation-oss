import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { liveApi, RECENT_VIDEOS_PER_CHANNEL, YOUTUBE_API_BASE } from "./api";
import { uploadsPlaylistId } from "./live";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const html = (body: string, status = 200) =>
  new Response(body, {
    status,
    headers: { "content-type": "text/html" },
  });

const noLivePage = html(
  '<!DOCTYPE html><html lang="en"><head><title>Channel</title></head><body></body></html>',
);

const bloombergLivePage = readFileSync(
  new URL("./live-page.fixture.html", import.meta.url),
  "utf8",
);

const onChannelPage = (url: URL) => url.hostname === "www.youtube.com";

function record(route: (url: URL) => Response) {
  const calls: URL[] = [];
  const fetcher = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    calls.push(url);
    return route(url);
  }) as typeof fetch;
  return { calls, fetcher };
}

const apiPaths = (calls: URL[]) =>
  calls
    .filter((url) => url.origin === new URL(YOUTUBE_API_BASE).origin)
    .map((url) => url.pathname);

const videos = (items: unknown[]) => json({ items });

const ordinary = (...ids: string[]) =>
  ids.map((id) => ({ id, snippet: { liveBroadcastContent: "none" } }));

describe("the uploads playlist a channel's recent videos come from", () => {
  it("swaps UC for UU, and leaves anything else alone", () => {
    expect(uploadsPlaylistId("UCNye-wNBqNL5ZzHSJj3l8Bg")).toBe(
      "UUNye-wNBqNL5ZzHSJj3l8Bg",
    );
    expect(uploadsPlaylistId("PLabc")).toBe("PLabc");
  });
});

describe("the live check", () => {
  const recent = (ids: string[]) =>
    json({ items: ids.map((videoId) => ({ contentDetails: { videoId } })) });

  const clips = ["clip1", "clip2", "clip3", "clip4", "clip5"];

  it("takes the video a channel's page is streaming now, below the uploads window", async () => {
    const { calls, fetcher } = record((url) =>
      onChannelPage(url)
        ? html(bloombergLivePage)
        : url.pathname.endsWith("/playlistItems")
          ? recent(clips)
          : videos([
              {
                id: "QB5BNdBFujE",
                snippet: {
                  title: "Bloomberg Business News Live",
                  liveBroadcastContent: "live",
                },
              },
              ...ordinary(...clips),
            ]),
    );
    const statuses = await liveApi("key", { fetcher }).statuses([
      "UCIALMKvObZNtJ6AmdCLP7Lg",
    ]);

    expect(statuses.get("UCIALMKvObZNtJ6AmdCLP7Lg")).toEqual({
      state: "live",
      videoId: "QB5BNdBFujE",
      title: "Bloomberg Business News Live",
      startsAt: null,
    });
    expect(calls.map((url) => url.pathname)).toEqual([
      "/channel/UCIALMKvObZNtJ6AmdCLP7Lg/live",
      "/youtube/v3/playlistItems",
      "/youtube/v3/videos",
    ]);
    expect(calls[0]?.origin).toBe("https://www.youtube.com");
    expect(calls[0]?.searchParams.get("key")).toBeNull();
    const confirmed = calls[2]?.searchParams.get("id")?.split(",") ?? [];
    expect(confirmed).toContain("QB5BNdBFujE");
    expect(confirmed).toEqual(expect.arrayContaining(clips));
    expect(apiPaths(calls)).not.toContain("/youtube/v3/search");
  });

  it("confirms the page's video with the same call the uploads window uses", async () => {
    const { calls, fetcher } = record((url) =>
      onChannelPage(url)
        ? html(bloombergLivePage)
        : url.pathname.endsWith("/playlistItems")
          ? recent(["old1"])
          : videos([
              { id: "old1", snippet: { liveBroadcastContent: "none" } },
              {
                id: "QB5BNdBFujE",
                snippet: { title: "On air", liveBroadcastContent: "live" },
              },
            ]),
    );
    const statuses = await liveApi("key", { fetcher }).statuses(["UCchannel"]);

    expect(calls[0]?.pathname).toBe("/channel/UCchannel/live");
    expect(statuses.get("UCchannel")?.state).toBe("live");
    expect(statuses.get("UCchannel")?.videoId).toBe("QB5BNdBFujE");
    expect(
      calls.filter((url) => url.pathname.endsWith("/videos")),
    ).toHaveLength(1);
  });

  it("carries the scheduled start of an upcoming stream", async () => {
    const { fetcher } = record((url) =>
      onChannelPage(url)
        ? noLivePage
        : url.pathname.endsWith("/playlistItems")
          ? recent(["soon1"])
          : videos([
              {
                id: "soon1",
                snippet: {
                  title: "Starts at noon",
                  liveBroadcastContent: "upcoming",
                },
                liveStreamingDetails: {
                  scheduledStartTime: "2026-10-16T16:00:00Z",
                },
              },
            ]),
    );
    const statuses = await liveApi("key", { fetcher }).statuses(["UCchannel"]);

    expect(statuses.get("UCchannel")).toEqual({
      state: "upcoming",
      videoId: "soon1",
      title: "Starts at noon",
      startsAt: new Date("2026-10-16T16:00:00Z"),
    });
  });

  it("a channel with only ordinary recent videos is offline", async () => {
    const { fetcher } = record((url) =>
      onChannelPage(url)
        ? noLivePage
        : url.pathname.endsWith("/playlistItems")
          ? recent(["old1", "old2"])
          : videos(ordinary("old1", "old2")),
    );
    const statuses = await liveApi("key", { fetcher }).statuses(["UCchannel"]);

    expect(statuses.get("UCchannel")).toEqual({
      state: "offline",
      videoId: null,
      title: null,
      startsAt: null,
    });
  });

  it("finds a live stream below a newer ordinary upload", async () => {
    const { fetcher } = record((url) =>
      onChannelPage(url)
        ? noLivePage
        : url.pathname.endsWith("/playlistItems")
          ? recent(["clip1", "live9"])
          : videos([
              ...ordinary("clip1"),
              {
                id: "live9",
                snippet: { title: "On air", liveBroadcastContent: "live" },
              },
            ]),
    );
    const statuses = await liveApi("key", { fetcher }).statuses(["UCchannel"]);

    expect(statuses.get("UCchannel")?.state).toBe("live");
    expect(statuses.get("UCchannel")?.videoId).toBe("live9");
  });

  it("falls back to the uploads window when the page names a video that is not live", async () => {
    const { fetcher } = record((url) =>
      onChannelPage(url)
        ? html(bloombergLivePage)
        : url.pathname.endsWith("/playlistItems")
          ? recent(["clip1", "live9"])
          : videos([
              ...ordinary("clip1"),
              {
                id: "live9",
                snippet: { title: "On air", liveBroadcastContent: "live" },
              },
              { id: "QB5BNdBFujE", snippet: { liveBroadcastContent: "none" } },
            ]),
    );
    const statuses = await liveApi("key", { fetcher }).statuses(["UCchannel"]);

    expect(statuses.get("UCchannel")?.state).toBe("live");
    expect(statuses.get("UCchannel")?.videoId).toBe("live9");
  });

  it("falls back to the uploads window when a channel page will not load", async () => {
    const { fetcher } = record((url) =>
      onChannelPage(url)
        ? html('<html lang="en"></html>', 429)
        : url.pathname.endsWith("/playlistItems")
          ? recent(["soon1"])
          : videos([
              {
                id: "soon1",
                snippet: {
                  title: "Starts at noon",
                  liveBroadcastContent: "upcoming",
                },
                liveStreamingDetails: {
                  scheduledStartTime: "2026-10-16T16:00:00Z",
                },
              },
            ]),
    );
    const statuses = await liveApi("key", { fetcher }).statuses(["UCchannel"]);

    expect(statuses.get("UCchannel")?.state).toBe("upcoming");
    expect(statuses.get("UCchannel")?.videoId).toBe("soon1");
  });

  it("asks for every channel's videos in one call", async () => {
    const { calls, fetcher } = record((url) =>
      onChannelPage(url)
        ? url.pathname.startsWith("/channel/UCone")
          ? html(bloombergLivePage)
          : noLivePage
        : url.pathname.endsWith("/playlistItems")
          ? recent(
              url.searchParams.get("playlistId") === "UUone"
                ? ["a1"]
                : ["b1", "b2"],
            )
          : videos([
              ...ordinary("a1"),
              {
                id: "b1",
                snippet: { title: "B", liveBroadcastContent: "live" },
              },
              {
                id: "QB5BNdBFujE",
                snippet: { title: "On air", liveBroadcastContent: "live" },
              },
            ]),
    );
    const statuses = await liveApi("key", { fetcher }).statuses([
      "UCone",
      "UCtwo",
      "UCone",
    ]);

    expect(
      calls.filter((url) => url.pathname.endsWith("/videos")),
    ).toHaveLength(1);
    expect(
      calls.filter((url) => url.pathname.endsWith("/playlistItems")),
    ).toHaveLength(2);
    expect(calls.filter(onChannelPage)).toHaveLength(2);
    const confirmed = calls.at(-1)?.searchParams.get("id")?.split(",") ?? [];
    expect(confirmed).toHaveLength(4);
    expect(confirmed).toEqual(
      expect.arrayContaining(["QB5BNdBFujE", "a1", "b1", "b2"]),
    );
    expect(statuses.get("UCone")?.state).toBe("live");
    expect(statuses.get("UCtwo")?.state).toBe("live");
    const playlist = calls.find((url) =>
      url.pathname.endsWith("/playlistItems"),
    );
    expect(playlist?.searchParams.get("maxResults")).toBe(
      String(RECENT_VIDEOS_PER_CHANNEL),
    );
    expect(playlist?.searchParams.get("key")).toBe("key");
  });

  it("fails loudly when the quota is spent", async () => {
    const { fetcher } = record(() => json({ error: { code: 403 } }, 403));
    await expect(
      liveApi("key", { fetcher }).statuses(["UCchannel"]),
    ).rejects.toThrow("HTTP 403 from www.googleapis.com");
  });

  it("asks for nothing when no channel needs a check", async () => {
    const { calls, fetcher } = record(() => json({}));
    const statuses = await liveApi("key", { fetcher }).statuses([]);
    expect(statuses.size).toBe(0);
    expect(calls).toEqual([]);
  });
});
