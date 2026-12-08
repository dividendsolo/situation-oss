import { gte } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import {
  loadMaps,
  loadMarketGroups,
  loadMarkets,
  type MapConfig,
} from "@/config/situations";
import { loadTickers } from "@/config/tickers";
import {
  aircraft,
  debtReadings,
  oilStats,
  quotes,
  trafficCounts,
} from "@/db/schema";
import { testDatabase } from "@/test/database";
import { zonedMidnight } from "@/time/zoned";
import {
  AIRCRAFT_KEPT_MS,
  aircraftPace,
  BACKOFF_MAX_MS,
  boxFor,
  POLL_INTERVAL_MS,
  READS_PER_DAY,
  snapshotAircraft,
} from "./aircraft";
import {
  asOf,
  deficitFytd,
  fiscalYearAt,
  interestFytd,
  nationalDebt,
  refreshDebtClock,
} from "./debt-clock";
import { ageText, OIL_SERIES, refreshOil, statFor } from "./eia-oil";
import { retryAfterMs } from "./http";
import { parseCnbc, parseYahoo, refreshQuotes } from "./quotes";

type Db = Awaited<ReturnType<typeof testDatabase>>;
let db: Db;
const now = new Date("2026-10-11T12:00:30Z");
const quiet = () => {};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
const fetcherFor = (route: (url: URL) => Response) =>
  (async (input: string | URL | Request) =>
    route(new URL(String(input)))) as typeof fetch;

beforeEach(async () => {
  db = await testDatabase();
});

describe("aircraft", () => {
  const TWO_MAPS: { key: string; map: MapConfig }[] = [
    { key: "hormuz", map: { lon: [34, 62], lat: [12, 38] } },
    { key: "ukraine", map: { lon: [22, 51], lat: [42, 57] } },
  ];
  const tanker = { hex: "ae01", lat: 26, lon: 56, alt_baro: 30000, dbFlags: 1 };
  const airliner = { hex: "c1", lat: 26, lon: 56, alt_baro: 36000 };
  const rateLimited = (retryAfter?: string) =>
    new Response("", {
      status: 429,
      headers: {
        "x-ratelimit-limit": "4, 4;w=1, 60;w=60, 500;w=86400",
        "x-ratelimit-remaining": "0",
        ...(retryAfter ? { "retry-after": retryAfter } : {}),
      },
    });
  const counting = (calls: { calls: number }, response: () => Response) =>
    fetcherFor(() => {
      calls.calls += 1;
      return response();
    });

  it("the Strait of Hormuz map uses the box declared in situations.yml", () => {
    const hormuz = loadMaps().find((entry) => entry.key === "hormuz");
    expect(hormuz && boxFor(hormuz.map)).toEqual({
      lat: 26.57,
      lng: 56.45,
      nm: 250,
    });
  });

  it("other maps query from their center, capped at 250 nm", () => {
    expect(boxFor({ lon: [22, 51], lat: [42, 57] })).toEqual({
      lat: 49.5,
      lng: 36.5,
      nm: 250,
    });
    expect(boxFor({ lon: [30, 32], lat: [40, 42] })).toEqual({
      lat: 41,
      lng: 31,
      nm: 75,
    });
  });

  it("reads every map inside adsb.lol's allowance of 500 reads a day", () => {
    const maps = loadMaps().filter((entry) => entry.map.airliners !== false);
    const readsPerMap = Math.ceil((24 * 60 * 60 * 1000) / POLL_INTERVAL_MS);
    expect(maps.length * readsPerMap).toBeLessThanOrEqual(READS_PER_DAY);
  });

  it("stores military aircraft, counts civil traffic above 5,000 ft, skips maps without airliners", async () => {
    const calls: string[] = [];
    const fetcher = fetcherFor((url) => {
      calls.push(url.pathname);
      return json({
        ac: [
          {
            hex: "ae01",
            flight: " RCH123 ",
            r: "05-5140",
            t: "C17",
            lat: 26,
            lon: 56,
            alt_baro: 30000,
            dbFlags: 1,
          },
          { hex: "c1", lat: 26, lon: 56, alt_baro: 36000 },
          { hex: "c2", lat: 26, lon: 56, alt_baro: 2000 },
          { hex: "c3", lat: 26, lon: 56, alt_baro: "ground" },
          { hex: "bad", lat: 99, lon: 56, alt_baro: 36000, dbFlags: 1 },
        ],
      });
    });
    const maps = [
      {
        key: "hormuz",
        map: {
          lon: [34, 62] as [number, number],
          lat: [12, 38] as [number, number],
        },
      },
      {
        key: "plague",
        map: {
          lon: [100, 111] as [number, number],
          lat: [49, 54] as [number, number],
          airliners: false,
        },
      },
    ];
    expect(
      await snapshotAircraft(db, maps, now, aircraftPace(), fetcher, quiet),
    ).toEqual({
      hormuz: { military: 1, civil: 1 },
    });
    expect(calls).toHaveLength(1);
    expect(await db.select().from(aircraft)).toEqual([
      expect.objectContaining({
        hex: "ae01",
        flight: "RCH123",
        type: "C17",
        alt: 30000,
        seenAt: now,
      }),
    ]);
    expect(await db.select().from(trafficCounts)).toEqual([
      {
        situationKey: "hormuz",
        minute: new Date("2026-10-11T12:00:00Z"),
        count: 1,
      },
    ]);
  });

  it("reads each map once a poll, and carries the last count into the minutes between", async () => {
    const pace = aircraftPace();
    const calls = { calls: 0 };
    const fetcher = counting(calls, () => json({ ac: [tanker, airliner] }));
    await snapshotAircraft(db, TWO_MAPS, now, pace, fetcher, quiet);
    expect(calls.calls).toBe(2);
    for (const minutes of [1, 2, 3]) {
      await snapshotAircraft(
        db,
        TWO_MAPS,
        new Date(now.getTime() + minutes * 60000),
        pace,
        fetcher,
        quiet,
      );
    }
    expect(calls.calls).toBe(2);
    const rows = await db.select().from(trafficCounts);
    expect(
      rows
        .map((row) => `${row.situationKey} ${row.minute.toISOString()}`)
        .sort(),
    ).toEqual([
      "hormuz 2026-10-11T12:00:00.000Z",
      "hormuz 2026-10-11T12:01:00.000Z",
      "hormuz 2026-10-11T12:02:00.000Z",
      "hormuz 2026-10-11T12:03:00.000Z",
      "ukraine 2026-10-11T12:00:00.000Z",
      "ukraine 2026-10-11T12:01:00.000Z",
      "ukraine 2026-10-11T12:02:00.000Z",
      "ukraine 2026-10-11T12:03:00.000Z",
    ]);
    expect(rows.every((row) => row.count === 1)).toBe(true);
  });

  it("a failed read books its own poll, so a broken source cannot burn the day", async () => {
    const pace = aircraftPace();
    const calls = { calls: 0 };
    const fetcher = counting(calls, () => json({}, 503));
    await snapshotAircraft(db, TWO_MAPS, now, pace, fetcher, quiet);
    expect(calls.calls).toBe(2);
    await snapshotAircraft(
      db,
      TWO_MAPS,
      new Date(now.getTime() + 60000),
      pace,
      fetcher,
      quiet,
    );
    expect(calls.calls).toBe(2);
  });

  it("a 429 holds every map off, doubling the wait to 15 minutes, and keeps the layer drawn", async () => {
    const pace = aircraftPace();
    const calls = { calls: 0 };
    const fetcher = counting(calls, () =>
      calls.calls > 2 ? rateLimited() : json({ ac: [tanker, airliner] }),
    );
    expect(
      await snapshotAircraft(db, TWO_MAPS, now, pace, fetcher, quiet),
    ).toEqual({
      hormuz: { military: 1, civil: 1 },
      ukraine: { military: 1, civil: 1 },
    });
    expect(calls.calls).toBe(2);

    const due = new Date(now.getTime() + POLL_INTERVAL_MS);
    expect(
      await snapshotAircraft(db, TWO_MAPS, due, pace, fetcher, quiet),
    ).toEqual({});
    expect(calls.calls).toBe(3);
    expect(pace.holdUntil - due.getTime()).toBe(POLL_INTERVAL_MS);

    const held = new Date(due.getTime() + 60000);
    expect(
      await snapshotAircraft(db, TWO_MAPS, held, pace, fetcher, quiet),
    ).toEqual({});
    expect(calls.calls).toBe(3);
    expect(held.getTime() - now.getTime()).toBeLessThan(AIRCRAFT_KEPT_MS);
    expect(
      (
        await db
          .select()
          .from(aircraft)
          .where(
            gte(aircraft.seenAt, new Date(held.getTime() - AIRCRAFT_KEPT_MS)),
          )
      ).map((plane) => plane.hex),
    ).toEqual(["ae01"]);

    const second = new Date(due.getTime() + POLL_INTERVAL_MS);
    await snapshotAircraft(db, TWO_MAPS, second, pace, fetcher, quiet);
    expect(calls.calls).toBe(4);
    expect(pace.holdUntil - second.getTime()).toBe(2 * POLL_INTERVAL_MS);

    const third = new Date(pace.holdUntil);
    await snapshotAircraft(db, TWO_MAPS, third, pace, fetcher, quiet);
    expect(calls.calls).toBe(5);
    expect(pace.holdUntil - third.getTime()).toBe(BACKOFF_MAX_MS);
  });

  it("a 429 with Retry-After waits the longer of the two, up to 15 minutes", async () => {
    const pace = aircraftPace();
    const calls = { calls: 0 };
    const fetcher = counting(calls, () =>
      calls.calls <= 2 ? json({ ac: [tanker] }) : rateLimited("900"),
    );
    await snapshotAircraft(db, TWO_MAPS, now, pace, fetcher, quiet);
    const due = new Date(now.getTime() + POLL_INTERVAL_MS);
    await snapshotAircraft(db, TWO_MAPS, due, pace, fetcher, quiet);
    expect(calls.calls).toBe(3);
    for (const minutes of [8, 14]) {
      await snapshotAircraft(
        db,
        TWO_MAPS,
        new Date(due.getTime() + minutes * 60000),
        pace,
        fetcher,
        quiet,
      );
    }
    expect(calls.calls).toBe(3);
    await snapshotAircraft(
      db,
      TWO_MAPS,
      new Date(due.getTime() + 15 * 60000),
      pace,
      fetcher,
      quiet,
    );
    expect(calls.calls).toBe(4);
  });

  it("reads Retry-After as seconds or as a date", () => {
    expect(retryAfterMs("120", now)).toBe(120000);
    expect(retryAfterMs("Sun, 11 Oct 2026 12:01:30 GMT", now)).toBe(60000);
    expect(retryAfterMs(null, now)).toBeNull();
    expect(retryAfterMs("never", now)).toBeNull();
  });

  it("prunes aircraft after 15 minutes", async () => {
    await db
      .insert(aircraft)
      .values({ hex: "old", seenAt: new Date(now.getTime() - 16 * 60000) });
    await snapshotAircraft(
      db,
      [],
      now,
      aircraftPace(),
      fetcherFor(() => json({})),
      quiet,
    );
    expect(await db.select().from(aircraft)).toHaveLength(0);
  });
});

describe("quotes", () => {
  it("reads a Yahoo chart: price and change against the previous close", () => {
    const quote = parseYahoo({
      chart: {
        result: [
          {
            meta: { regularMarketPrice: 110 },
            indicators: { quote: [{ close: [90, 100, null, 110] }] },
          },
        ],
      },
    });
    expect(quote.price).toBe(110);
    expect(quote.changePct).toBeCloseTo(10);
  });

  it("reads a Yahoo chart's last trade time, and no time when it has none", () => {
    const quote = parseYahoo({
      chart: {
        result: [
          {
            meta: {
              symbol: "GC=F",
              regularMarketPrice: 4036.9,
              regularMarketTime: Date.parse("2026-10-09T21:00:00Z") / 1000,
            },
            indicators: { quote: [{ close: [4000, 4030, 4036.9] }] },
          },
        ],
      },
    });
    expect(quote.lastTime).toEqual(new Date("2026-10-09T21:00:00Z"));
    expect(
      parseYahoo({
        chart: {
          result: [
            {
              meta: { symbol: "DX-Y.NYB", regularMarketPrice: 98.4 },
              indicators: { quote: [{ close: [98, 98.4] }] },
            },
          ],
        },
      }).lastTime,
    ).toBeNull();
  });

  it("reads a CNBC quote with its last trade time", () => {
    expect(
      parseCnbc("@CL.1", {
        FormattedQuoteResult: {
          FormattedQuote: [
            {
              last: "1,071.25",
              change_pct: "-1.5%",
              last_time: "2026-10-11T11:59:00.000-0400",
            },
          ],
        },
      }),
    ).toEqual({
      price: 1071.25,
      changePct: -1.5,
      lastTime: new Date("2026-10-11T15:59:00Z"),
    });
  });

  it("reads a date-only last_time as that day's close", () => {
    expect(
      parseCnbc("@CL.1", {
        FormattedQuoteResult: {
          FormattedQuote: [
            {
              last: "101.41",
              change_pct: "UNCH",
              last_time: "2026-10-17",
            },
          ],
        },
      }),
    ).toEqual({
      price: 101.41,
      changePct: 0,
      lastTime: new Date("2026-10-17T23:59:59.999Z"),
    });
  });

  it("an empty last is not a price", () => {
    expect(() =>
      parseCnbc("@CL.1", {
        FormattedQuoteResult: {
          FormattedQuote: [
            {
              last: "",
              change_pct: "UNCH",
              last_time: "2026-10-17",
            },
          ],
        },
      }),
    ).toThrow(/no price for @CL\.1/);
  });

  it("a zero last is not a price", () => {
    expect(() =>
      parseCnbc("@CL.1", {
        FormattedQuoteResult: {
          FormattedQuote: [
            {
              last: "0.00",
              change_pct: "UNCH",
              last_time: "2026-10-17",
            },
          ],
        },
      }),
    ).toThrow(/no price for @CL\.1/);
  });

  it("a Yahoo chart with no price is not a price", () => {
    expect(() =>
      parseYahoo({
        chart: {
          result: [
            {
              meta: { symbol: "DX-Y.NYB", regularMarketPrice: 0 },
              indicators: { quote: [{ close: [null, null] }] },
            },
          ],
        },
      }),
    ).toThrow(/no price for DX-Y\.NYB/);
  });

  it("a CNBC row with no price keeps the last good quote", async () => {
    const items = [
      { symbol: "@CL.1", source: "cnbc" as const, label: "WTI", format: "usd" },
    ];
    const good = fetcherFor(() =>
      json({
        FormattedQuoteResult: {
          FormattedQuote: [
            {
              last: "101.41",
              change_pct: "+1.2%",
              last_time: "2026-10-16T15:59:38.000-0400",
            },
          ],
        },
      }),
    );
    await refreshQuotes(db, items, now, good, quiet);
    expect(
      await refreshQuotes(
        db,
        items,
        new Date(now.getTime() + 60000),
        fetcherFor(() =>
          json({
            FormattedQuoteResult: {
              FormattedQuote: [
                {
                  last: "",
                  change_pct: "UNCH",
                  last_time: "2026-10-17",
                },
              ],
            },
          }),
        ),
        quiet,
      ),
    ).toEqual({
      fetched: 0,
      failed: 1,
    });
    expect(await db.select().from(quotes)).toEqual([
      expect.objectContaining({
        source: "cnbc",
        symbol: "@CL.1",
        price: 101.41,
        fetchedAt: now,
      }),
    ]);
  });

  it("a failed fetch keeps the last good quote", async () => {
    const items = [{ symbol: "GC=F", label: "GOLD", format: "usd" }];
    const good = fetcherFor(() =>
      json({
        chart: {
          result: [
            {
              meta: { regularMarketPrice: 2400 },
              indicators: { quote: [{ close: [2380, 2400] }] },
            },
          ],
        },
      }),
    );
    await refreshQuotes(db, items, now, good, quiet);
    expect(
      await refreshQuotes(
        db,
        items,
        new Date(now.getTime() + 60000),
        fetcherFor(() => json({}, 503)),
        quiet,
      ),
    ).toEqual({
      fetched: 0,
      failed: 1,
    });
    expect(await db.select().from(quotes)).toEqual([
      expect.objectContaining({ symbol: "GC=F", price: 2400, fetchedAt: now }),
    ]);
  });

  it("reads every markets strip symbol from the config", () => {
    expect(loadMarkets().map((item) => item.symbol)).toEqual(
      expect.arrayContaining(["@CL.1", "GC=F", "^TNX", "DX-Y.NYB"]),
    );
  });

  it("leads the strip with the four US indexes, in points", () => {
    const groups = loadMarketGroups();
    expect(groups[0]?.group).toBe("INDEXES");
    expect(groups[0]?.items).toEqual([
      { symbol: "^IXIC", label: "NASDAQ" },
      { symbol: "^DJI", label: "DOW" },
      { symbol: "^GSPC", label: "S&P 500" },
      { symbol: "^RUT", label: "RUSSELL 2000" },
    ]);
  });

  it("fetches the four US indexes from Yahoo, one row each", async () => {
    const indexes =
      loadMarketGroups().find((group) => group.group === "INDEXES")?.items ??
      [];
    const asked: string[] = [];
    const fetcher = (async (input: string | URL | Request) => {
      asked.push(decodeURIComponent(new URL(String(input)).pathname));
      return json({
        chart: {
          result: [
            {
              meta: { regularMarketPrice: 21000 },
              indicators: { quote: [{ close: [20800, 21000] }] },
            },
          ],
        },
      });
    }) as typeof fetch;

    expect(await refreshQuotes(db, indexes, now, fetcher, quiet)).toEqual({
      fetched: 4,
      failed: 0,
    });
    expect(asked).toEqual([
      "/v8/finance/chart/^IXIC",
      "/v8/finance/chart/^DJI",
      "/v8/finance/chart/^GSPC",
      "/v8/finance/chart/^RUT",
    ]);
    expect(
      (await db.select().from(quotes))
        .map((row) => `${row.source}:${row.symbol}`)
        .sort(),
    ).toEqual(["yahoo:^DJI", "yahoo:^GSPC", "yahoo:^IXIC", "yahoo:^RUT"]);
  });
});

describe("the debt clock", () => {
  const penny = [
    { record_date: "2026-10-08", tot_pub_debt_out_amt: "38000000000000" },
    { record_date: "2025-10-09", tot_pub_debt_out_amt: "36000000000000" },
    { record_date: "2025-06-01", tot_pub_debt_out_amt: "35000000000000" },
  ];

  it("grows the national debt at its 365-day pace", () => {
    const debt = nationalDebt(penny);
    expect(debt.base).toBe(38e12);
    expect(debt.released).toBe("8 Oct 2026");
    expect(debt.perSecond).toBeCloseTo(2e12 / (364 * 86400));
  });

  it("uses month amounts when the two releases straddle a fiscal year", () => {
    const rows = [
      {
        record_date: "2026-10-31",
        fytd_expense_amt: "100",
        month_expense_amt: "100",
      },
      {
        record_date: "2026-09-30",
        fytd_expense_amt: "1200",
        month_expense_amt: "90",
      },
    ];
    expect(interestFytd(rows).perSecond).toBeCloseTo(10 / (31 * 86400));
  });

  it("the deficit is the negated surplus line", () => {
    const rows = [
      {
        record_date: "2026-08-31",
        classification_desc: "Total Surplus (+) or Deficit (-)",
        current_fytd_budget_amt: "-1500",
        current_month_budget_amt: "-200",
      },
      {
        record_date: "2026-07-31",
        classification_desc: "Total Surplus (+) or Deficit (-)",
        current_fytd_budget_amt: "-1300",
        current_month_budget_amt: "-150",
      },
      {
        record_date: "2026-08-31",
        classification_desc: "Other",
        current_fytd_budget_amt: "9",
        current_month_budget_amt: "9",
      },
    ];
    expect(deficitFytd(rows).base).toBe(1500);
  });

  it("after 1 October and before Treasury's first figure, FYTD shows the full-year estimate at last year's pace", () => {
    const reading = {
      key: "interest_fytd" as const,
      base: 1000,
      at: new Date("2026-08-31T00:00:00Z"),
      perSecond: 1,
      source: "Treasury",
      released: "31 Aug 2026",
    };
    const shown = asOf(reading, new Date("2026-10-11T12:00:00Z"));
    const fiscalYearStart = Date.UTC(2025, 9, 1) + 4 * 3600 * 1000;
    const covered = (Date.UTC(2026, 8, 1) - fiscalYearStart) / 1000;
    expect(shown.estimate).toEqual({ year: 2027, pace: 2026 });
    expect(shown.at).toEqual(new Date("2026-10-01T04:00:00Z"));
    expect(shown.perSecond).toBeCloseTo(1000 / covered);
    expect(shown.released).toBeNull();
    expect(asOf(reading, new Date("2026-09-30T12:00:00Z")).estimate).toBeNull();
  });

  it("reads the fiscal year in Eastern time, not UTC", () => {
    expect(fiscalYearAt(new Date("2026-10-01T03:59:59Z"))).toBe(2026);
    expect(fiscalYearAt(new Date("2026-10-01T04:00:00Z"))).toBe(2027);
    expect(fiscalYearAt(new Date("2026-09-30T12:00:00Z"))).toBe(2026);
  });

  it("hands a running FYTD counter the period that follows its reset", () => {
    const reading = {
      key: "deficit_fytd" as const,
      base: 1000,
      at: new Date("2026-08-31T00:00:00Z"),
      perSecond: 1,
      source: "Treasury",
      released: "31 Aug 2026",
    };
    const shown = asOf(reading, new Date("2026-09-30T12:00:00Z"));
    expect(shown.estimate).toBeNull();
    expect(shown.resetsAt).toEqual(new Date("2026-10-01T04:00:00Z"));
    expect(shown.after).toMatchObject({
      at: new Date("2026-10-01T04:00:00Z"),
    });
    const releasedFiscalYearStart = Date.UTC(2025, 9, 1) + 4 * 3600 * 1000;
    const covered = (Date.UTC(2026, 8, 1) - releasedFiscalYearStart) / 1000;
    const secondsInFy2027 =
      (Date.UTC(2027, 9, 1) - Date.UTC(2026, 9, 1)) / 1000;
    expect(shown.after?.base).toBeCloseTo((1000 / covered) * secondsInFy2027);
    const debt = nationalDebt(penny);
    expect(asOf(debt, new Date("2026-09-30T12:00:00Z")).resetsAt).toBeNull();
  });

  it("New York midnight follows daylight time", () => {
    expect(zonedMidnight(2026, 10, 1, "America/New_York")).toEqual(
      new Date("2026-10-01T04:00:00Z"),
    );
    expect(zonedMidnight(2026, 1, 1, "America/New_York")).toEqual(
      new Date("2026-01-01T05:00:00Z"),
    );
  });

  it("one failed Treasury call keeps the last good readings", async () => {
    const { population } = loadTickers();
    const fetcher = fetcherFor((url) =>
      url.pathname.includes("debt_to_penny")
        ? json({ data: penny })
        : json({}, 500),
    );
    await expect(
      refreshDebtClock(db, population, now, fetcher),
    ).rejects.toThrow();
    expect(await db.select().from(debtReadings)).toHaveLength(0);
  });
});

describe("EIA oil", () => {
  it("formats the age and the highlight as Rails did", () => {
    const weekly = OIL_SERIES[2];
    expect(ageText(OIL_SERIES[0], "2024")).toBe("annual, as of 2024");
    expect(ageText(weekly, "2026-10-03")).toBe("weekly, as of Oct 3");
    expect(
      statFor(
        weekly,
        [
          { period: "2026-10-03", value: 20512.4 },
          { period: "2026-09-26", value: "20100" },
        ],
        now,
      ),
    ).toMatchObject({
      value: "20.51",
      previousValue: "20.1",
      highlightStart: "2026-Oct",
      highlightEnd: "20,512",
    });
  });

  it("a failing series is skipped and the key never reaches the log", async () => {
    const warnings: string[] = [];
    const fetcher = fetcherFor((url) =>
      url.pathname.includes("WORL")
        ? json({}, 500)
        : json({ response: { data: [{ period: "2024", value: 1000 }] } }),
    );
    expect(
      await refreshOil(db, "secret-key", now, fetcher, (message) =>
        warnings.push(message),
      ),
    ).toEqual({
      fetched: 3,
      failed: 1,
    });
    expect(warnings.join(" ")).not.toContain("secret-key");
    expect(await db.select().from(oilStats)).toHaveLength(3);
  });
});
