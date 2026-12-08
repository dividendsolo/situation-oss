import type { MarketItem } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { quotes } from "@/db/schema";
import { POLL_RETRY } from "@/net/backoff";
import { getJson } from "./http";

type Quote = { price: number; changePct: number | null; lastTime: Date | null };

type YahooChart = {
  chart: {
    result: {
      meta: {
        symbol?: string;
        regularMarketPrice: number;
        regularMarketTime?: number;
        chartPreviousClose?: number;
      };
      indicators: { quote: { close?: (number | null)[] }[] };
    }[];
  };
};

type CnbcQuote = {
  FormattedQuoteResult: {
    FormattedQuote: {
      last?: string;
      change_pct?: string;
      last_time?: string;
    }[];
  };
};

const TIMEOUT_MS = 4000;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function readPrice(what: string, raw: unknown): number {
  const text = String(raw ?? "")
    .replaceAll(",", "")
    .trim();
  const price = Number(text);
  if (text === "" || !Number.isFinite(price) || price === 0)
    throw new Error(`no price for ${what}: ${JSON.stringify(raw)}`);
  return price;
}

function readChangePct(raw: string | undefined): number | null {
  const text = (raw ?? "").replace("%", "").trim();
  if (text === "") return null;
  if (/^unch/i.test(text)) return 0;
  const changePct = Number(text);
  return Number.isFinite(changePct) ? changePct : null;
}

function readLastTime(raw: string | undefined): Date | null {
  const text = (raw ?? "").trim();
  if (text === "") return null;
  const time = new Date(DATE_ONLY.test(text) ? `${text}T23:59:59.999Z` : text);
  return Number.isNaN(time.getTime()) ? null : time;
}

function readMarketTime(raw: number | undefined): Date | null {
  if (raw === undefined || !Number.isFinite(raw)) return null;
  const time = new Date(raw * 1000);
  return Number.isNaN(time.getTime()) ? null : time;
}

const yahooUrl = (symbol: string) =>
  `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`;

const cnbcUrl = (symbol: string) =>
  `https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${encodeURIComponent(symbol)}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json`;

export function parseYahoo(body: YahooChart): Quote {
  const result = body.chart.result[0];
  const price = readPrice(
    result.meta.symbol ?? "yahoo chart",
    result.meta.regularMarketPrice,
  );
  const closes = (result.indicators.quote[0]?.close ?? []).filter(
    (close): close is number => close !== null,
  );
  const previous = closes.at(-2) ?? result.meta.chartPreviousClose;
  const changePct =
    previous && previous > 0 ? ((price - previous) / previous) * 100 : null;
  return {
    price,
    changePct,
    lastTime: readMarketTime(result.meta.regularMarketTime),
  };
}

export function parseCnbc(symbol: string, body: CnbcQuote): Quote {
  const row = body.FormattedQuoteResult.FormattedQuote[0];
  if (!row) throw new Error(`no FormattedQuote row for ${symbol}`);
  return {
    price: readPrice(symbol, row.last),
    changePct: readChangePct(row.change_pct),
    lastTime: readLastTime(row.last_time),
  };
}

export async function fetchQuote(
  item: MarketItem,
  fetcher: typeof fetch,
): Promise<Quote> {
  if (item.source === "cnbc") {
    return parseCnbc(
      item.symbol,
      await getJson<CnbcQuote>(cnbcUrl(item.symbol), fetcher, {
        timeoutMs: TIMEOUT_MS,
        retry: POLL_RETRY,
      }),
    );
  }
  return parseYahoo(
    await getJson<YahooChart>(yahooUrl(item.symbol), fetcher, {
      timeoutMs: TIMEOUT_MS,
      retry: POLL_RETRY,
    }),
  );
}

export async function refreshQuotes(
  db: AnyDatabase,
  items: MarketItem[],
  now: Date,
  fetcher: typeof fetch = fetch,
  warn: (message: string) => void = console.warn,
) {
  const outcomes = await Promise.allSettled(
    items.map((item) => fetchQuote(item, fetcher)),
  );
  let fetched = 0;
  for (const [index, outcome] of outcomes.entries()) {
    const item = items[index];
    const source = item.source ?? "yahoo";
    if (outcome.status === "rejected") {
      warn(
        `quotes: ${item.symbol} (${source}) failed: ${String(outcome.reason)}`,
      );
      continue;
    }
    const row = {
      source,
      symbol: item.symbol,
      ...outcome.value,
      fetchedAt: now,
    };
    await db
      .insert(quotes)
      .values(row)
      .onConflictDoUpdate({ target: [quotes.source, quotes.symbol], set: row });
    fetched++;
  }
  return { fetched, failed: items.length - fetched };
}
