import type { Access } from "@/access/access";
import {
  loadSituations,
  loadStreamers,
  type Situation,
  type Video,
} from "@/config/situations";
import { type LiveStatuses, onAir } from "@/desk/data";

export type CornerStream = {
  key: string;
  title: string;
  short: string;
  situation: string;
  situationName: string;
  live: boolean;
  video: Video;
};

const streamKey = (video: Video) =>
  video.channel_id ?? video.embed_url ?? video.video_id ?? video.title;

const isMapEmbed = (video: Video) =>
  String(video.embed_url ?? "").startsWith("/map/");

const streamOf = (
  situation: Situation,
  video: Video,
  live: boolean,
): CornerStream => ({
  key: streamKey(video),
  title: video.title,
  short: video.short ?? video.title,
  situation: situation.key,
  situationName: situation.short.toUpperCase(),
  live,
  video,
});

const streamerStream = (video: Video): CornerStream => ({
  key: streamKey(video),
  title: video.title,
  short: video.short ?? video.title,
  situation: "",
  situationName: "",
  live: true,
  video,
});

export function cornerStreams(
  access: Pick<Access, "live">,
  live: LiveStatuses,
): CornerStream[] {
  const all = [
    ...loadSituations().flatMap((situation) =>
      situation.videos.flatMap((video) => {
        if (isMapEmbed(video)) return [];
        const aired = onAir(video, live);
        return aired
          ? [streamOf(situation, aired, Boolean(video.channel_id))]
          : [];
      }),
    ),
    ...(access.live ? loadStreamers() : []).flatMap((video) => {
      if (!video.channel_id) return [];
      const aired = onAir(video, live);
      return aired ? [streamerStream(aired)] : [];
    }),
  ];
  return [
    ...all.filter((stream) => stream.live),
    ...all.filter((stream) => !stream.live),
  ];
}

export function cornerStream(
  v: string | null,
  access: Pick<Access, "live">,
  live: LiveStatuses,
): CornerStream | null {
  if (!v) return null;
  return cornerStreams(access, live).find((stream) => stream.key === v) ?? null;
}
