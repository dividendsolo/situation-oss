import { sql } from "drizzle-orm";
import type { AnyDatabase } from "@/db/database";
import { headlines } from "@/db/schema";
import { guestNowOf, guestShows, tokenOpens } from "@/share/lock";
import { shareId } from "@/share/share";

export const MEDIA_HOSTS = ["pbs.twimg.com", "video.twimg.com"];

const TIMEOUT_MS = 10000;

const PUBLIC_CACHE = "public, max-age=3600, s-maxage=86400";

const PRIVATE_CACHE = "private, max-age=3600";

const PASSTHROUGH = [
  "content-type",
  "content-length",
  "content-range",
  "accept-ranges",
  "etag",
  "last-modified",
];

export function mediaTarget(url: string | null | undefined) {
  if (!url) return null;
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return null;
  }
  if (target.protocol !== "https:") return null;
  if (!MEDIA_HOSTS.includes(target.hostname.toLowerCase())) return null;
  return target;
}

export type MediaRequest = {
  db: AnyDatabase;
  id: string;
  range?: string | null;
  fetcher?: typeof fetch;
  token?: string | null;
  now?: Date;
};

const NOT_FOUND = () => new Response(null, { status: 404 });

export async function mediaResponse({
  db,
  id,
  range = null,
  fetcher = fetch,
  token = null,
  now = new Date(),
}: MediaRequest) {
  const headlineId = shareId(id);
  if (headlineId === null) return NOT_FOUND();
  const [row] = await db
    .select({ mediaUrl: headlines.mediaUrl, postedAt: headlines.postedAt })
    .from(headlines)
    .where(sql`${headlines.id} = ${headlineId}::bigint`)
    .limit(1);
  if (!row?.mediaUrl) return NOT_FOUND();
  const guestNow = guestNowOf(now);
  const shown = guestShows(row.postedAt, guestNow);
  if (!shown && !tokenOpens(headlineId, token)) return NOT_FOUND();
  const target = mediaTarget(row.mediaUrl);
  if (!target) return new Response(null, { status: 403 });
  let upstream: Response;
  try {
    upstream = await fetcher(target, {
      headers: range ? { Range: range } : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    return new Response(null, { status: 502 });
  }
  if (!upstream.ok) {
    return new Response(null, { status: upstream.status === 404 ? 404 : 502 });
  }
  const headers = new Headers({
    "Cache-Control": shown ? PUBLIC_CACHE : PRIVATE_CACHE,
    Vary: "Range",
  });
  for (const name of PASSTHROUGH) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
