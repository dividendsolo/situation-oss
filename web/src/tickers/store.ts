import { and, eq } from "drizzle-orm";
import type { MarketItem } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { quotes, tickers } from "@/db/schema";
import { fetchQuote } from "@/jobs/quotes";

export const TICKER_CAP = 10;

const SYMBOL = /^[A-Z0-9.=^-]{1,12}$/;

export const TYPE_A_SYMBOL = "Type a symbol, like AAPL or BTC-USD.";

export const NOT_A_SYMBOL = "That does not look like a symbol.";

export const NO_QUOTE = (symbol: string) =>
  `No quote for ${symbol}. Check the symbol.`;

export const ALREADY_HELD = (symbol: string) =>
  `${symbol} is already on MY TICKERS.`;

export const AT_CAP = `MY TICKERS holds ${TICKER_CAP}. Remove one to add another.`;

export function normalizeSymbol(raw: string): string | null {
  const symbol = raw.trim().toUpperCase();
  return SYMBOL.test(symbol) ? symbol : null;
}

export const tickerItem = (symbol: string): MarketItem => ({
  symbol,
  label: symbol,
  format: "",
});

const itemKey = (item: MarketItem) =>
  `${item.source ?? "yahoo"}:${item.symbol}`;

export function withWatched(
  items: MarketItem[],
  symbols: string[],
): MarketItem[] {
  const held = new Set(items.map(itemKey));
  return [
    ...items,
    ...symbols.flatMap((symbol) =>
      held.has(itemKey(tickerItem(symbol))) ? [] : [tickerItem(symbol)],
    ),
  ];
}

export async function listTickers(
  db: AnyDatabase,
  personId: string,
): Promise<string[]> {
  const rows = await db
    .select({ symbol: tickers.symbol })
    .from(tickers)
    .where(eq(tickers.personId, personId))
    .orderBy(tickers.id);
  return rows.map((row) => row.symbol);
}

export async function watchedSymbols(db: AnyDatabase): Promise<string[]> {
  const rows = await db
    .selectDistinct({ symbol: tickers.symbol })
    .from(tickers)
    .orderBy(tickers.symbol);
  return rows.map((row) => row.symbol);
}

export type TickerOutcome = { error: string | null };

export async function addTicker({
  db,
  personId,
  raw,
  now,
  fetcher = fetch,
}: {
  db: AnyDatabase;
  personId: string;
  raw: string;
  now: Date;
  fetcher?: typeof fetch;
}): Promise<TickerOutcome> {
  const symbol = normalizeSymbol(raw);
  if (!symbol) {
    return { error: raw.trim() === "" ? TYPE_A_SYMBOL : NOT_A_SYMBOL };
  }
  const held = await listTickers(db, personId);
  if (held.includes(symbol)) return { error: ALREADY_HELD(symbol) };
  if (held.length >= TICKER_CAP) return { error: AT_CAP };
  let quote: Awaited<ReturnType<typeof fetchQuote>>;
  try {
    quote = await fetchQuote(tickerItem(symbol), fetcher);
  } catch {
    return { error: NO_QUOTE(symbol) };
  }
  const row = { source: "yahoo", symbol, ...quote, fetchedAt: now };
  await db
    .insert(quotes)
    .values(row)
    .onConflictDoUpdate({
      target: [quotes.source, quotes.symbol],
      set: row,
    });
  await db.insert(tickers).values({ personId, symbol }).onConflictDoNothing();
  return { error: null };
}

export async function removeTicker(
  db: AnyDatabase,
  personId: string,
  raw: string,
): Promise<void> {
  const symbol = normalizeSymbol(raw);
  if (!symbol) return;
  await db
    .delete(tickers)
    .where(and(eq(tickers.personId, personId), eq(tickers.symbol, symbol)));
}
