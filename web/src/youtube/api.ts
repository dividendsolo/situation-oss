import { getJson, USER_AGENT } from "@/jobs/http";
import { POLL_RETRY } from "@/net/backoff";
import {
  type ChannelStatus,
  candidateVideoIds,
  channelStatus,
  livePageUrl,
  livePageVideoId,
  type PlaylistItemsBody,
  readVideos,
  recentVideoIds,
  uploadsPlaylistId,
  type VideosBody,
} from "./live";

export const YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3";

export const RECENT_VIDEOS_PER_CHANNEL = 5;
export const VIDEO_ID_LIMIT = 50;
export const QUOTA_PER_CHANNEL = 2;

const TIMEOUT_MS = 5000;

export type LiveApiOptions = {
  fetcher?: typeof fetch;
  baseUrl?: string;
  recentVideos?: number;
};

export function liveApi(apiKey: string, options: LiveApiOptions = {}) {
  const { fetcher = fetch, baseUrl = YOUTUBE_API_BASE } = options;
  const recentVideos = options.recentVideos ?? RECENT_VIDEOS_PER_CHANNEL;
  const call = (path: string, params: Record<string, string>) =>
    `${baseUrl}/${path}?${new URLSearchParams({ ...params, key: apiKey })}`;
  const readChannelPage = async (channelId: string) => {
    try {
      const response = await fetcher(livePageUrl(channelId), {
        headers: { "User-Agent": USER_AGENT },
        redirect: "follow",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return response.ok ? livePageVideoId(await response.text()) : null;
    } catch {
      return null;
    }
  };
  return {
    async statuses(channelIds: string[]): Promise<Map<string, ChannelStatus>> {
      const ids = [...new Set(channelIds)];
      const pages = await Promise.all(ids.map(readChannelPage));
      const uploads = await Promise.all(
        ids.map((channelId) =>
          getJson<PlaylistItemsBody>(
            call("playlistItems", {
              part: "contentDetails",
              maxResults: String(recentVideos),
              playlistId: uploadsPlaylistId(channelId),
            }),
            fetcher,
            { timeoutMs: TIMEOUT_MS, retry: POLL_RETRY },
          ).then(recentVideoIds),
        ),
      );
      const wanted = [
        ...new Set([
          ...pages.filter((videoId) => videoId !== null),
          ...uploads.flat(),
        ]),
      ].slice(0, VIDEO_ID_LIMIT);
      const videos =
        wanted.length > 0
          ? readVideos(
              await getJson<VideosBody>(
                call("videos", {
                  part: "liveStreamingDetails,snippet",
                  id: wanted.join(","),
                }),
                fetcher,
                { timeoutMs: TIMEOUT_MS, retry: POLL_RETRY },
              ),
            )
          : new Map();
      return new Map(
        ids.map((channelId, index) => [
          channelId,
          channelStatus(
            candidateVideoIds(pages[index] ?? null, uploads[index] ?? []),
            videos,
          ),
        ]),
      );
    },
  };
}
