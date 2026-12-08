import { loadSituations, loadStreamers, type Video } from "@/config/situations";

export type Embed = { label: string; url: string };

const CHANNEL_PAGE = "https://www.youtube.com/channel";

export function embedUrl(video: Video): string | null {
  if (video.embed_url) return video.embed_url;
  return video.channel_id ? `${CHANNEL_PAGE}/${video.channel_id}` : null;
}

export function embedUrls(path?: string): Embed[] {
  const videos = [
    ...loadSituations(path).flatMap((situation) => situation.videos),
    ...loadStreamers(path),
  ];
  return videos.flatMap((video) => {
    const url = embedUrl(video);
    return url ? [{ label: video.title, url }] : [];
  });
}
