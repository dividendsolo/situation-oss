import type { Access } from "@/access/access";
import {
  loadMarketGroups,
  loadStreamers,
  loadXSettings,
  type Situation,
  type Video,
} from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { quotes } from "@/db/schema";
import { mapEmbedPath } from "@/map/embed";
import { listTickers } from "@/tickers/store";
import { downState } from "@/x/state";
import { pausedUntil, readUsage } from "@/x/usage";
import type { ChannelStatus } from "@/youtube/live";
import { liveEmbedUrl } from "./format";
import { quoteKey, type StripQuote, stripHtml } from "./render";

export type Channel = {
  key: string;
  url: string;
  title: string;
  short: string;
};

const surfaceOf = (situation: Situation): Video[] => [
  ...(situation.hasMap
    ? [
        {
          embed_url: mapEmbedPath(situation.key),
          title: "The Map",
          short: "MAP",
        },
      ]
    : []),
  ...(situation.key === "us_debt"
    ? [{ embed_url: "/clock/embed", title: "Debt Clock", short: "CLOCK" }]
    : []),
];

const channelOf = (video: Video): Channel | null => {
  const url = liveEmbedUrl(video);
  if (!url) return null;
  return {
    key: video.channel_id ?? video.embed_url ?? video.video_id ?? video.title,
    url,
    title: video.title,
    short: video.short ?? video.title,
  };
};

export type LiveStatuses = Map<string, ChannelStatus>;

export const onAir = (video: Video, live: LiveStatuses): Video | null => {
  if (!video.channel_id) return video;
  const status = live.get(video.channel_id);
  return status?.state === "live" && status.videoId
    ? { ...video, video_id: status.videoId }
    : null;
};

export function channelsFor(
  situation: Situation,
  access: Pick<Access, "live">,
  live: LiveStatuses = new Map(),
) {
  const own = situation.videos.flatMap((video) => onAir(video, live) ?? []);
  const roster = [...surfaceOf(situation), ...own];
  const shown = access.live ? roster : roster.slice(0, 1);
  return shown.flatMap((video) => channelOf(video) ?? []);
}

export type Upcoming = { title: string; startsAt: string | null };

export type RosterStreamer = { title: string; short: string; url: string };

export type Roster = {
  channels: Channel[];
  upcoming: Upcoming[];
  streamers: RosterStreamer[];
};

export function upcomingFor(
  situation: Situation,
  live: LiveStatuses = new Map(),
) {
  return situation.videos.flatMap((video) => {
    const channelId = video.channel_id;
    if (!channelId) return [];
    const status = live.get(channelId);
    if (status?.state !== "upcoming") return [];
    const startsAt = status.startsAt;
    return [
      {
        title: video.title,
        startsAt: startsAt ? startsAt.toISOString() : null,
      },
    ];
  });
}

const WATCH_URL = "https://www.youtube.com/watch?v=";

export function streamersFor(
  access: Pick<Access, "live">,
  live: LiveStatuses,
): RosterStreamer[] {
  if (!access.live) return [];
  return loadStreamers().flatMap((video) => {
    const channelId = video.channel_id;
    const status = channelId ? live.get(channelId) : undefined;
    if (status?.state !== "live" || !status.videoId) return [];
    return [
      {
        title: video.title,
        short: video.short ?? video.title,
        url: `${WATCH_URL}${status.videoId}`,
      },
    ];
  });
}

export function rosterFor(
  situation: Situation,
  access: Pick<Access, "live">,
  live: LiveStatuses,
  streamers: RosterStreamer[],
): Roster {
  return {
    channels: channelsFor(situation, access, live),
    upcoming: access.live ? upcomingFor(situation, live) : [],
    streamers,
  };
}

export async function stripData(
  db: AnyDatabase,
  now: Date,
  personId: string | null = null,
) {
  const [rows, tickers] = await Promise.all([
    db.select().from(quotes),
    personId ? listTickers(db, personId) : Promise.resolve(null),
  ]);
  const byKey = new Map<string, StripQuote>(
    rows.map((row) => [
      quoteKey({
        source: row.source as "cnbc" | "yahoo",
        symbol: row.symbol,
        label: "",
        format: "",
      }),
      row,
    ]),
  );
  const settings = loadXSettings();
  const down = settings.enabled ? await downState(db, now) : null;
  return { groups: loadMarketGroups(), quotes: byKey, down, tickers };
}

export async function stripFor(
  db: AnyDatabase,
  now: Date,
  personId: string | null = null,
) {
  const {
    groups,
    quotes: byKey,
    down,
    tickers,
  } = await stripData(db, now, personId);
  return stripHtml(groups, byKey, down, now, tickers);
}

export async function xPausedUntil(db: AnyDatabase, now: Date) {
  const settings = loadXSettings();
  if (!settings.enabled) return null;
  return pausedUntil(await readUsage(db), settings.monthlyBudgetUsd, now);
}
