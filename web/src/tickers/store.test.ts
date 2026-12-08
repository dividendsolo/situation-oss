import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { people, quotes, tickers } from "@/db/schema";
import { refreshQuotes } from "@/jobs/quotes";
import { testDatabase } from "@/test/database";
import {
  ALREADY_HELD,
  addTicker,
  listTickers,
  NO_QUOTE,
  normalizeSymbol,
  removeTicker,
  TICKER_CAP,
  watchedSymbols,
  withWatched,
} from "./store";

type Db = Awaited<ReturnType<typeof testDatabase>>;
let db: Db;
const now = new Date("2026-10-23T14:00:30Z");
const quiet = () => {};

const chart = (price: number) => ({
  chart: {
    result: [
      {
        meta: {
          regularMarketPrice: price,
          regularMarketTime: now.getTime() / 1000,
        },
        indicators: { quote: [{ close: [price - 1, price] }] },
      },
    ],
  },
});

const source = (prices: Record<string, number>) => {
  const asked: string[] = [];
  const fetcher = (async (input: string | URL | Request) => {
    const symbol = decodeURIComponent(
      String(input).split("/chart/")[1]?.split("?")[0] ?? "",
    );
    asked.push(symbol);
    const price = prices[symbol];
    if (price === undefined) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify(chart(price)), {
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return { asked, fetcher };
};

const account = (id: string) =>
  db.insert(people).values({
    id,
    email: `${id}@example.com`,
    unsubscribeToken: `${id}-token`,
  });

beforeEach(async () => {
  db = await testDatabase();
  await account("one");
  await account("two");
});

describe("a person's tickers", () => {
  it("keeps them in the order they were added", async () => {
    const { fetcher } = source({ AAPL: 231.45, VOO: 610.2, "BTC-USD": 104231 });
    await addTicker({ db, personId: "one", raw: "AAPL", now, fetcher });
    await addTicker({ db, personId: "one", raw: "BTC-USD", now, fetcher });
    await addTicker({ db, personId: "one", raw: "VOO", now, fetcher });
    expect(await listTickers(db, "one")).toEqual(["AAPL", "BTC-USD", "VOO"]);
  });

  it("reads a symbol however it was typed", async () => {
    const { fetcher } = source({ AAPL: 231.45 });
    expect(
      await addTicker({ db, personId: "one", raw: " aapl ", now, fetcher }),
    ).toEqual({ error: null });
    expect(await listTickers(db, "one")).toEqual(["AAPL"]);
  });

  it("is only the person's own list", async () => {
    const { fetcher } = source({ AAPL: 231.45 });
    await addTicker({ db, personId: "one", raw: "AAPL", now, fetcher });
    expect(await listTickers(db, "two")).toEqual([]);
  });

  it("saves the quote it checked, so the tile has a price at once", async () => {
    const { fetcher } = source({ AAPL: 231.45 });
    await addTicker({ db, personId: "one", raw: "AAPL", now, fetcher });
    const rows = await db
      .select()
      .from(quotes)
      .where(eq(quotes.symbol, "AAPL"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      source: "yahoo",
      price: 231.45,
      fetchedAt: now,
    });
  });

  it("refuses a symbol the source does not know, and saves nothing", async () => {
    const { fetcher } = source({ AAPL: 231.45 });
    expect(
      await addTicker({ db, personId: "one", raw: "ZZZZ", now, fetcher }),
    ).toEqual({ error: NO_QUOTE("ZZZZ") });
    expect(await listTickers(db, "one")).toEqual([]);
    expect(await db.select().from(quotes)).toEqual([]);
  });

  it("refuses a symbol already on the list", async () => {
    const { fetcher } = source({ AAPL: 231.45 });
    await addTicker({ db, personId: "one", raw: "AAPL", now, fetcher });
    expect(
      await addTicker({ db, personId: "one", raw: "aapl", now, fetcher }),
    ).toEqual({ error: ALREADY_HELD("AAPL") });
    expect(await listTickers(db, "one")).toEqual(["AAPL"]);
  });

  it("refuses an eleventh ticker", async () => {
    const prices = Object.fromEntries(
      Array.from({ length: TICKER_CAP + 1 }, (_unused, i) => [`T${i}`, 10 + i]),
    );
    const { fetcher } = source(prices);
    for (let i = 0; i < TICKER_CAP; i += 1) {
      expect(
        await addTicker({ db, personId: "one", raw: `T${i}`, now, fetcher }),
      ).toEqual({ error: null });
    }
    const refused = await addTicker({
      db,
      personId: "one",
      raw: `T${TICKER_CAP}`,
      now,
      fetcher,
    });
    expect(refused.error).not.toBeNull();
    expect(await listTickers(db, "one")).toHaveLength(TICKER_CAP);
  });

  it("refuses what is not a symbol without asking the source", async () => {
    const { asked, fetcher } = source({});
    const outcomes = await Promise.all(
      ["", "  ", "not a symbol", "A".repeat(13), "<script>"].map((raw) =>
        addTicker({ db, personId: "one", raw, now, fetcher }),
      ),
    );
    expect(outcomes.every((outcome) => outcome.error !== null)).toBe(true);
    expect(asked).toEqual([]);
    expect(await listTickers(db, "one")).toEqual([]);
    expect(normalizeSymbol(" aapl ")).toBe("AAPL");
    expect(normalizeSymbol("")).toBeNull();
  });

  it("removes one ticker and leaves the rest", async () => {
    const { fetcher } = source({ AAPL: 231.45, VOO: 610.2 });
    await addTicker({ db, personId: "one", raw: "AAPL", now, fetcher });
    await addTicker({ db, personId: "one", raw: "VOO", now, fetcher });
    await removeTicker(db, "one", "aapl");
    expect(await listTickers(db, "one")).toEqual(["VOO"]);
    await removeTicker(db, "one", "ZZZZ");
    expect(await listTickers(db, "one")).toEqual(["VOO"]);
  });

  it("goes with the account", async () => {
    const { fetcher } = source({ AAPL: 231.45 });
    await addTicker({ db, personId: "one", raw: "AAPL", now, fetcher });
    await db.delete(people).where(eq(people.id, "one"));
    expect(await db.select().from(tickers)).toEqual([]);
  });
});

describe("the ticks job's symbols", () => {
  it("asks for a symbol two people watch once per cycle", async () => {
    const add = source({ AAPL: 231.45, MSFT: 400 });
    await addTicker({
      db,
      personId: "one",
      raw: "AAPL",
      now,
      fetcher: add.fetcher,
    });
    await addTicker({
      db,
      personId: "two",
      raw: "AAPL",
      now,
      fetcher: add.fetcher,
    });
    await addTicker({
      db,
      personId: "two",
      raw: "MSFT",
      now,
      fetcher: add.fetcher,
    });
    expect(await watchedSymbols(db)).toEqual(["AAPL", "MSFT"]);
    const cycle = source({ AAPL: 232, MSFT: 401, "GC=F": 4036.9 });
    const items = withWatched(
      [{ symbol: "GC=F", label: "GOLD", format: "usd" }],
      await watchedSymbols(db),
    );
    expect(items.map((item) => item.symbol)).toEqual(["GC=F", "AAPL", "MSFT"]);
    await refreshQuotes(db, items, now, cycle.fetcher, quiet);
    expect(cycle.asked.filter((symbol) => symbol === "AAPL")).toHaveLength(1);
    expect(cycle.asked).toHaveLength(3);
    expect(await db.select().from(quotes)).toHaveLength(3);
  });

  it("keeps a configured symbol's own label and source", async () => {
    const { fetcher } = source({ "GC=F": 4036.9 });
    await addTicker({ db, personId: "one", raw: "GC=F", now, fetcher });
    expect(
      withWatched(
        [{ symbol: "GC=F", source: "cnbc", label: "GOLD", format: "usd" }],
        await watchedSymbols(db),
      ),
    ).toEqual([
      { symbol: "GC=F", source: "cnbc", label: "GOLD", format: "usd" },
      { symbol: "GC=F", label: "GC=F", format: "" },
    ]);
  });

  it("reads a symbol the tape already reads without a second fetch", async () => {
    const { fetcher } = source({ "GC=F": 4036.9 });
    await addTicker({ db, personId: "one", raw: "GC=F", now, fetcher });
    expect(
      withWatched(
        [{ symbol: "GC=F", label: "GOLD", format: "usd" }],
        await watchedSymbols(db),
      ),
    ).toEqual([{ symbol: "GC=F", label: "GOLD", format: "usd" }]);
  });

  it("watches nothing when nobody has a ticker", async () => {
    expect(await watchedSymbols(db)).toEqual([]);
    expect(
      withWatched([{ symbol: "GC=F", label: "GOLD", format: "usd" }], []),
    ).toEqual([{ symbol: "GC=F", label: "GOLD", format: "usd" }]);
  });
});
