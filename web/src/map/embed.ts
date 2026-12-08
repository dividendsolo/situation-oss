import type { MapSituation } from "@/config/situations";
import { SITUATION_URL } from "@/landing/seo";

export const mapEmbedPath = (key: string) => `/map/${key}/embed`;

export const MAP_EMBED_CAMPAIGN =
  "utm_source=embed&utm_medium=referral&utm_campaign=map-embed";

export const mapEmbedUrl = (path: string) =>
  `${SITUATION_URL}${path}?${MAP_EMBED_CAMPAIGN}`;

export const MAP_EMBED_CREDIT = `<p><a href="${mapEmbedUrl("/")}">Live map by Situation</a></p>`;

export function mapEmbedCode(situation: MapSituation) {
  const frame = [
    "<iframe",
    `src="${SITUATION_URL}${mapEmbedPath(situation.key)}"`,
    `title="${situation.short} on the Situation live map"`,
    'width="960"',
    'height="540"',
    'style="width:100%;max-width:960px;height:auto;aspect-ratio:16/9;border:0"',
    'loading="lazy"></iframe>',
  ].join(" ");
  return [frame, MAP_EMBED_CREDIT].join("\n");
}
