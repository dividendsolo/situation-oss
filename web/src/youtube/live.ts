import type { LiveState } from "@/db/schema";

export const BROADCAST_LIVE = "live";
export const BROADCAST_UPCOMING = "upcoming";

const CHANNEL_PREFIX = "UC";
const UPLOADS_PREFIX = "UU";
const CHANNEL_PAGE = "https://www.youtube.com/channel";

export const livePageUrl = (channelId: string) =>
  `${CHANNEL_PAGE}/${channelId}/live`;

const CANONICAL_WATCH =
  /<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/;

export const livePageVideoId = (html: string) =>
  html.match(CANONICAL_WATCH)?.[1] ?? null;

export const candidateVideoIds = (
  pageVideoId: string | null,
  uploadIds: string[],
) => (pageVideoId ? [pageVideoId, ...uploadIds] : uploadIds);

export type ChannelStatus = {
  state: LiveState;
  videoId: string | null;
  title: string | null;
  startsAt: Date | null;
};

export const OFFLINE: ChannelStatus = {
  state: "offline",
  videoId: null,
  title: null,
  startsAt: null,
};

export const uploadsPlaylistId = (channelId: string) =>
  channelId.startsWith(CHANNEL_PREFIX)
    ? `${UPLOADS_PREFIX}${channelId.slice(CHANNEL_PREFIX.length)}`
    : channelId;

export type PlaylistItemsBody = {
  items?: { contentDetails?: { videoId?: string } }[];
};

export function recentVideoIds(body: PlaylistItemsBody) {
  return (body.items ?? []).flatMap((item) =>
    item.contentDetails?.videoId ? [item.contentDetails.videoId] : [],
  );
}

export type VideoItem = {
  id?: string;
  snippet?: { title?: string; liveBroadcastContent?: string };
  liveStreamingDetails?: { scheduledStartTime?: string };
};

export type VideoReading = {
  broadcast: string;
  title: string | null;
  startsAt: Date | null;
};

export type VideosBody = { items?: VideoItem[] };

export function readVideos(body: VideosBody) {
  const byId = new Map<string, VideoReading>();
  for (const item of body.items ?? []) {
    if (!item.id) continue;
    byId.set(item.id, {
      broadcast: item.snippet?.liveBroadcastContent ?? "none",
      title: item.snippet?.title ?? null,
      startsAt: item.liveStreamingDetails?.scheduledStartTime
        ? new Date(item.liveStreamingDetails.scheduledStartTime)
        : null,
    });
  }
  return byId;
}

export function channelStatus(
  ids: string[],
  byId: Map<string, VideoReading>,
): ChannelStatus {
  for (const id of ids) {
    const reading = byId.get(id);
    if (reading?.broadcast !== BROADCAST_LIVE) continue;
    return { state: "live", videoId: id, title: reading.title, startsAt: null };
  }
  for (const id of ids) {
    const reading = byId.get(id);
    if (reading?.broadcast !== BROADCAST_UPCOMING) continue;
    return {
      state: "upcoming",
      videoId: id,
      title: reading.title,
      startsAt: reading.startsAt,
    };
  }
  return OFFLINE;
}
