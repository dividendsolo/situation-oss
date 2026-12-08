import { desc, eq } from "drizzle-orm";
import type { AnyDatabase } from "@/db/database";
import { headlines, xHandles } from "@/db/schema";
import { type HoldLine, ingestLine, isForeign } from "@/wire/ingest";
import { RateLimited, type XClient } from "./client";
import {
  MAX_POST_CHARS,
  type Media,
  mediaIndex,
  mediaOf,
  partsOf,
  quotedPost,
  referencesOf,
  type XPost,
  type XTimeline,
} from "./posts";
import { heldUntil } from "./state";
import { pausedUntil, readUsage } from "./usage";

export const FIRST_POLL_RESULTS = 5;
export const MAX_RESULTS = 25;

const MEDIA_FIELDS = "type,url,preview_image_url,variants";

export type XRefreshDeps = {
  db: AnyDatabase;
  client: XClient;
  handles: string[];
  monthlyBudgetUsd: number | null;
  now: () => Date;
  warn?: (message: string) => void;
  hold?: HoldLine;
  classify?: () => Promise<unknown>;
};

export type XRefreshResult = {
  newLines: number;
  stopped: "held" | "budget" | "rate_limited" | null;
};

async function userIdFor({ db, client, now }: XRefreshDeps, handle: string) {
  const key = handle.toLowerCase();
  const [stored] = await db
    .select()
    .from(xHandles)
    .where(eq(xHandles.handle, key));
  if (stored) return stored.userId;
  const found = await client.get<{ data?: { id: string } }>(
    `/users/by/username/${handle}`,
  );
  const userId = found?.data?.id;
  if (userId)
    await db
      .insert(xHandles)
      .values({ handle: key, userId, lookedUpAt: now() });
  return userId ?? null;
}

async function lastSeenId(db: AnyDatabase, handle: string) {
  const [newest] = await db
    .select({ url: headlines.url })
    .from(headlines)
    .where(eq(headlines.source, `@${handle}`))
    .orderBy(desc(headlines.postedAt))
    .limit(1);
  return newest?.url.match(/\/status\/(\d+)$/)?.[1] ?? null;
}

async function quotedMedia(
  client: XClient,
  quoted: XPost | undefined,
): Promise<Media | null> {
  if (!quoted?.attachments?.media_keys?.length) return null;
  const hydrated = await client.get<XTimeline>(`/tweets/${quoted.id}`, {
    expansions: "attachments.media_keys",
    "media.fields": MEDIA_FIELDS,
  });
  return mediaOf(quoted, mediaIndex(hydrated?.includes?.media));
}

async function ingestHandle(deps: XRefreshDeps, handle: string) {
  const { db, client, handles, now, hold } = deps;
  const userId = await userIdFor(deps, handle);
  if (!userId) return 0;
  const sinceId = await lastSeenId(db, handle);
  const timeline = await client.get<XTimeline>(`/users/${userId}/tweets`, {
    exclude: "replies,retweets",
    "tweet.fields":
      "created_at,note_tweet,attachments,referenced_tweets,author_id",
    expansions:
      "attachments.media_keys,referenced_tweets.id,referenced_tweets.id.author_id",
    "media.fields": MEDIA_FIELDS,
    max_results: String(sinceId ? MAX_RESULTS : FIRST_POLL_RESULTS),
    ...(sinceId ? { since_id: sinceId } : {}),
  });
  const media = mediaIndex(timeline?.includes?.media);
  const refs = referencesOf(timeline);
  let newLines = 0;
  for (const post of timeline?.data ?? []) {
    const parts = partsOf(post, refs, handles);
    if (!parts) continue;
    if (isForeign(parts) || parts.title.length > MAX_POST_CHARS) continue;
    const url = `https://x.com/${handle}/status/${post.id}`;
    const [existing] = await db
      .select({ id: headlines.id })
      .from(headlines)
      .where(eq(headlines.url, url));
    if (existing) continue;
    const found =
      mediaOf(post, media) ??
      (await quotedMedia(client, quotedPost(post, refs)));
    const outcome = await ingestLine(
      db,
      {
        ...parts,
        url,
        source: `@${handle}`,
        postedAt: post.created_at ? new Date(post.created_at) : null,
        ...found,
      },
      now(),
      hold,
    );
    if (outcome === "new") newLines++;
  }
  return newLines;
}

export async function refreshX(deps: XRefreshDeps): Promise<XRefreshResult> {
  const result = await ingestTimelines(deps);
  await deps.classify?.();
  return result;
}

async function ingestTimelines(deps: XRefreshDeps): Promise<XRefreshResult> {
  const { db, handles, monthlyBudgetUsd, now, warn = console.warn } = deps;
  if (await heldUntil(db, now())) return { newLines: 0, stopped: "held" };
  if (pausedUntil(await readUsage(db), monthlyBudgetUsd, now()))
    return { newLines: 0, stopped: "budget" };
  let newLines = 0;
  for (const handle of handles) {
    try {
      newLines += await ingestHandle(deps, handle);
    } catch (error) {
      if (error instanceof RateLimited)
        return { newLines, stopped: "rate_limited" };
      warn(`x: ingest @${handle} failed: ${String(error)}`);
    }
  }
  return { newLines, stopped: null };
}
