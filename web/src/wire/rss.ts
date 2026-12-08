import Parser from "rss-parser";
import type { Feed } from "@/config/situations";
import { isTransientStatus, POLL_RETRY, withRetry } from "@/net/backoff";

export type FeedItem = {
  title: string;
  url: string;
  source: string;
  postedAt: Date | null;
};

export const USER_AGENT =
  "Mozilla/5.0 (situation.dividendsolo.com personal dashboard)";

const TIMEOUT_MS = 5000;

const parser = new Parser();

const dateOf = (value: string | undefined) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

class FeedError extends Error {
  readonly status: number;

  constructor(name: string, status: number) {
    super(`${name}: HTTP ${status}`);
    this.status = status;
  }
}

export async function fetchFeed(
  feed: Feed,
  fetcher: typeof fetch = fetch,
): Promise<FeedItem[]> {
  const response = await withRetry(
    async () => {
      const answer = await fetcher(feed.url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!answer.ok) throw new FeedError(feed.name, answer.status);
      return answer;
    },
    {
      ...POLL_RETRY,
      retryable: (error) =>
        !(error instanceof FeedError) || isTransientStatus(error.status),
    },
  );
  const parsed = await parser.parseString(await response.text());
  return parsed.items.map((item) => ({
    title: (item.title ?? "").trim(),
    url: item.link ?? "",
    source: feed.name,
    postedAt: dateOf(item.isoDate ?? item.pubDate),
  }));
}
