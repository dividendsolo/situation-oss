import { createHmac } from "node:crypto";
import { and, eq, gte, lte } from "drizzle-orm";
import OAuth from "oauth-1.0a";
import type { Situation } from "@/config/situations";
import { loadMapSituation } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { headlines, xDailyPosts } from "@/db/schema";
import { hittablePlaces, readLine } from "@/map/board";
import { sharePath, truncate } from "@/share/share";
import { held, withReading } from "@/wire/classifier";
import { homeFor, routingTitle } from "@/wire/home";
import { API } from "./client";

export const WINDOW_HOURS = 24;
export const MIN_SOURCES = 2;
export const POST_CHARS = 280;
export const LINK_CHARS = 23;
export const DAY_TZ = "America/New_York";
export const UTM = "utm_source=x&utm_medium=post&utm_campaign=daily-event";

export type DailyEvent = {
  situation: Situation;
  place: string;
  sources: number;
  line: { id: number; text: string; postedAt: Date };
};

export async function mostReported(
  db: AnyDatabase,
  situations: Situation[],
  windowEnd: Date,
): Promise<DailyEvent | null> {
  const cutoff = new Date(windowEnd.getTime() - WINDOW_HOURS * 60 * 60 * 1000);
  const lines = await db
    .select()
    .from(headlines)
    .where(
      and(gte(headlines.postedAt, cutoff), lte(headlines.postedAt, windowEnd)),
    );
  const groups = new Map<
    string,
    {
      situation: Situation;
      place: string;
      sources: Set<string>;
      latest: (typeof lines)[number];
    }
  >();
  for (const line of lines) {
    if (held(line, windowEnd)) continue;
    const home = homeFor(situations, line);
    if (!home) continue;
    const { event, hits } = readLine(
      withReading(line),
      hittablePlaces(loadMapSituation(home.key)?.map),
    );
    if (event.suppressed) continue;
    for (const place of hits) {
      const key = `${home.key}|${place.name}`;
      const group = groups.get(key) ?? {
        situation: home,
        place: place.name,
        sources: new Set<string>(),
        latest: line,
      };
      group.sources.add(line.source.toLowerCase());
      if (line.postedAt > group.latest.postedAt) group.latest = line;
      groups.set(key, group);
    }
  }
  let best: DailyEvent | null = null;
  for (const group of groups.values()) {
    if (group.sources.size < MIN_SOURCES) continue;
    const candidate: DailyEvent = {
      situation: group.situation,
      place: group.place,
      sources: group.sources.size,
      line: {
        id: group.latest.id,
        text: routingTitle(group.latest),
        postedAt: group.latest.postedAt,
      },
    };
    if (
      !best ||
      candidate.sources > best.sources ||
      (candidate.sources === best.sources &&
        candidate.line.postedAt > best.line.postedAt)
    ) {
      best = candidate;
    }
  }
  return best;
}

export function postText(event: DailyEvent, baseURL: string) {
  const head = `Most reported in the last 24 hours on Situation: strikes on ${event.place} (${event.situation.name}), from ${event.sources} sources.`;
  const url = `${baseURL}${sharePath(String(event.line.id))}?${UTM}`;
  const room = POST_CHARS - Array.from(head).length - LINK_CHARS - 4;
  return `${head}\n\n${truncate(event.line.text, room)}\n\n${url}`;
}

export const dayOf = (now: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: DAY_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

export type XUserKeys = {
  consumerKey: string;
  consumerSecret: string;
  accessToken: string;
  accessSecret: string;
};

export type CreatePost = (text: string) => Promise<string>;

export function xPoster(
  keys: XUserKeys,
  fetcher: typeof fetch = fetch,
): CreatePost {
  const oauth = new OAuth({
    consumer: { key: keys.consumerKey, secret: keys.consumerSecret },
    signature_method: "HMAC-SHA1",
    hash_function: (base, key) =>
      createHmac("sha1", key).update(base).digest("base64"),
  });
  const url = `${API}/tweets`;
  return async (text) => {
    const header = oauth.toHeader(
      oauth.authorize(
        { url, method: "POST" },
        { key: keys.accessToken, secret: keys.accessSecret },
      ),
    );
    const response = await fetcher(url, {
      method: "POST",
      headers: { ...header, "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error(
        `X post failed: HTTP ${response.status} ${(await response.text()).slice(0, 300)}`,
      );
    }
    const json = (await response.json()) as { data?: { id?: string } };
    const id = json.data?.id;
    if (!id) throw new Error("X post failed: no post id in the answer");
    return id;
  };
}

export async function postDaily({
  db,
  situations,
  createPost,
  baseURL,
  now,
}: {
  db: AnyDatabase;
  situations: Situation[];
  createPost: CreatePost;
  baseURL: string;
  now: Date;
}) {
  const day = dayOf(now);
  const event = await mostReported(db, situations, now);
  if (!event) return { day, posted: false, reason: "no event with 2+ sources" };
  const claimed = await db
    .insert(xDailyPosts)
    .values({ day, headlineId: event.line.id, claimedAt: now })
    .onConflictDoNothing()
    .returning();
  if (claimed.length === 0)
    return { day, posted: false, reason: "already posted today" };
  let postId: string;
  try {
    postId = await createPost(postText(event, baseURL));
  } catch (error) {
    await db.delete(xDailyPosts).where(eq(xDailyPosts.day, day));
    throw error;
  }
  await db.update(xDailyPosts).set({ postId }).where(eq(xDailyPosts.day, day));
  return {
    day,
    posted: true,
    postId,
    place: event.place,
    sources: event.sources,
  };
}
