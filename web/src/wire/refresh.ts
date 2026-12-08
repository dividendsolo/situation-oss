import type { Feed } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { type HoldLine, ingestLine } from "./ingest";
import type { FeedItem } from "./rss";

export type FetchFeed = (feed: Feed) => Promise<FeedItem[]>;

export type RefreshResult = { newLines: number; failed: string[] };

export async function refreshWire(
  db: AnyDatabase,
  feeds: Feed[],
  fetchFeed: FetchFeed,
  now: Date,
  warn: (message: string) => void = console.warn,
  hold?: HoldLine,
  classify?: () => Promise<unknown>,
): Promise<RefreshResult> {
  const result: RefreshResult = { newLines: 0, failed: [] };
  const fetched = await Promise.allSettled(
    feeds.map((feed) => fetchFeed(feed)),
  );
  for (const [index, outcome] of fetched.entries()) {
    const feed = feeds[index];
    if (outcome.status === "rejected") {
      result.failed.push(feed.name);
      warn(`wire: ${feed.name} failed: ${String(outcome.reason)}`);
      continue;
    }
    for (const item of outcome.value) {
      if ((await ingestLine(db, item, now, hold)) === "new") result.newLines++;
    }
  }
  await classify?.();
  return result;
}
