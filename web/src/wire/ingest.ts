import { eq } from "drizzle-orm";
import type { AnyDatabase } from "@/db/database";
import { headlines } from "@/db/schema";
import { routingTitle } from "./home";
import { isOpinion } from "./opinion";
import type { QuotedLine } from "./quote";

export type IncomingLine = {
  title: string;
  url: string;
  source: string;
  postedAt: Date | null;
  mediaType?: "photo" | "video" | null;
  mediaUrl?: string | null;
  mediaPreviewUrl?: string | null;
  quoteAuthor?: string | null;
  quoteText?: string | null;
};

const EDIT_THRESHOLD_MS = 60 * 1000;

const NON_LATIN = /[Ѐ-ӿ֐-׿؀-ۿ一-鿿぀-ヿ가-힯]/;

export const isForeign = (line: QuotedLine) =>
  NON_LATIN.test(routingTitle(line));

export type HoldLine = (line: IncomingLine) => boolean;

export async function ingestLine(
  db: AnyDatabase,
  line: IncomingLine,
  now: Date,
  hold?: HoldLine,
) {
  if (!line.url || isForeign(line) || isOpinion(line))
    return "skipped" as const;
  const [existing] = await db
    .select()
    .from(headlines)
    .where(eq(headlines.url, line.url));
  if (!existing) {
    await db.insert(headlines).values({
      url: line.url,
      title: line.title,
      source: line.source,
      postedAt: line.postedAt ?? now,
      fetchedAt: now,
      mediaType: line.mediaType ?? null,
      mediaUrl: line.mediaUrl ?? null,
      mediaPreviewUrl: line.mediaPreviewUrl ?? null,
      quoteAuthor: line.quoteAuthor ?? null,
      quoteText: line.quoteText ?? null,
      llmState: hold?.(line) ? "pending" : null,
    });
    return "new" as const;
  }
  const edited =
    line.postedAt &&
    line.postedAt.getTime() - existing.postedAt.getTime() > EDIT_THRESHOLD_MS
      ? line.postedAt
      : existing.editedAt;
  await db
    .update(headlines)
    .set({ title: line.title, editedAt: edited })
    .where(eq(headlines.id, existing.id));
  return "seen" as const;
}
