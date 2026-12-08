import { sql } from "drizzle-orm";
import type { Situation } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { headlines, shareHits } from "@/db/schema";
import { homeFor } from "@/wire/home";
import { type QuotedLine, wireTitle } from "@/wire/quote";

export type SharedLine = {
  id: string;
  title: string;
  quoteAuthor: string | null;
  quoteText: string | null;
  url: string;
  source: string;
  at: Date;
  mediaPreviewUrl: string | null;
  home: string;
  xPost: boolean;
};

export const WIRE_HOME = "THE WIRE";

export function shareTitle(line: QuotedLine) {
  const { main, quoted } = wireTitle(line);
  return quoted === null ? main : `${main} «${quoted}»`;
}

export const OG_IMAGE_ALT =
  "Every situation on one live map. A world map with Hormuz, Ukraine, the plague and US debt pinned.";

export function truncate(text: string, length: number) {
  const chars = Array.from(text);
  if (chars.length <= length) return text;
  return `${chars.slice(0, length - 3).join("")}...`;
}

const BIGINT_MAX = BigInt("9223372036854775807");

export const SHARE_TOKEN_PARAM = "t";

const TOKEN_MAX = 64;

export function tokenFrom(value: string | string[] | undefined | null) {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first !== "string") return null;
  return first.length > 0 && first.length <= TOKEN_MAX ? first : null;
}

export const tokenQuery = (token: string | null | undefined) =>
  token ? `?${SHARE_TOKEN_PARAM}=${encodeURIComponent(token)}` : "";

export const sharePath = (id: string, token: string | null = null) =>
  `/s/${id}${tokenQuery(token)}`;

export function shareId(param: string) {
  const match = /^\s*\+?(\d+)/.exec(param);
  if (!match?.[1]) return null;
  const id = BigInt(match[1]);
  return id > BigInt(0) && id <= BIGINT_MAX ? id.toString() : null;
}

export const deskPath = (id: string) => `/desk?h=${id}`;

export async function findShare(
  db: AnyDatabase,
  situations: Situation[],
  id: string,
): Promise<SharedLine | null> {
  const [row] = await db
    .select()
    .from(headlines)
    .where(sql`${headlines.id} = ${id}::bigint`)
    .limit(1);
  if (!row) return null;
  return {
    id,
    title: row.title,
    quoteAuthor: row.quoteAuthor,
    quoteText: row.quoteText,
    url: row.url,
    source: row.source,
    at: row.postedAt,
    mediaPreviewUrl: row.mediaPreviewUrl || null,
    home: homeFor(situations, row)?.name.toUpperCase() ?? WIRE_HOME,
    xPost: row.source.startsWith("@"),
  };
}

export async function recordShareHit(db: AnyDatabase, id: string) {
  await db.insert(shareHits).values({ headlineId: sql`${id}::bigint` });
}
