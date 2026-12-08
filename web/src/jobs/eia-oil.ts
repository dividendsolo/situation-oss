import type { AnyDatabase } from "@/db/database";
import { oilStats } from "@/db/schema";
import { POLL_RETRY } from "@/net/backoff";
import { getJson } from "./http";

const BASE_URL = "https://api.eia.gov/v2";
const USER_AGENT = "Situation/1.0 (dividendsolo.com)";

export type OilSeries = {
  seriesId: string;
  label: string;
  unit: string;
  frequency: "annual" | "weekly";
  route: string | null;
  divisor: number;
  sourceUrl: string;
  sourceTitle: string;
};

export const OIL_SERIES: OilSeries[] = [
  {
    seriesId: "INTL.5-2-WORL-TBPD.A",
    label: "World oil use",
    unit: "million barrels/day",
    frequency: "annual",
    route: null,
    divisor: 1000,
    sourceUrl:
      "https://www.eia.gov/international/data/world/petroleum-and-other-liquids/annual-petroleum-and-other-liquids-consumption?pd=5&p=0000001&u=0&f=A&v=mapbubble&a=-&i=none&vo=value&t=C&g=none&l=249--249&s=94694400000&e=1735689600000&ev=false",
    sourceTitle:
      "EIA international data: petroleum and other liquids consumption, World only",
  },
  {
    seriesId: "INTL.5-2-CHN-TBPD.A",
    label: "China oil use",
    unit: "million barrels/day",
    frequency: "annual",
    route: null,
    divisor: 1000,
    sourceUrl:
      "https://www.eia.gov/international/rankings/country/CHN?pid=5&aid=2&f=A&y=01%2F01%2F2024&u=0&v=none",
    sourceTitle: "EIA rankings: petroleum and other liquids consumption, 2024",
  },
  {
    seriesId: "WRPUPUS2",
    label: "US oil use",
    unit: "million barrels/day",
    frequency: "weekly",
    route: "petroleum/cons/wpsup/data",
    divisor: 1000,
    sourceUrl:
      "https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=WRPUPUS2&f=W",
    sourceTitle: "EIA weekly U.S. oil use (EIA calls it product supplied)",
  },
  {
    seriesId: "WCESTUS1",
    label: "US crude in storage",
    unit: "million barrels",
    frequency: "weekly",
    route: "petroleum/stoc/wstk/data",
    divisor: 1000,
    sourceUrl:
      "https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=WCESTUS1&f=W",
    sourceTitle: "EIA weekly U.S. ending stocks of crude oil, excluding SPR",
  },
];

type Point = { period: string; value: string | number };

export function seriesUrl(series: OilSeries, apiKey: string) {
  const tail =
    "&data[0]=value&sort[0][column]=period&sort[0][direction]=desc&length=3";
  return series.route
    ? `${BASE_URL}/${series.route}?api_key=${apiKey}&frequency=${series.frequency}${tail}&facets[series][]=${series.seriesId}`
    : `${BASE_URL}/seriesid/${series.seriesId}?api_key=${apiKey}${tail}`;
}

const round2 = (value: number) => Math.round(value * 100) / 100;
const month = (date: Date) =>
  date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });

export function ageText(series: OilSeries, period: string) {
  if (series.frequency === "annual")
    return `annual, as of ${Number.parseInt(period, 10)}`;
  const date = new Date(`${period}T00:00:00Z`);
  return `weekly, as of ${month(date)} ${date.getUTCDate()}`;
}

export function highlight(
  series: OilSeries,
  latest: Point,
): [string | null, string | null] {
  if (series.frequency !== "weekly") return [null, null];
  const date = new Date(`${latest.period}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return [null, null];
  return [
    `${date.getUTCFullYear()}-${month(date)}`,
    Math.round(Number(latest.value)).toLocaleString("en-US"),
  ];
}

export function statFor(series: OilSeries, data: Point[], now: Date) {
  const [latest, previous = latest] = data;
  const [highlightStart, highlightEnd] = highlight(series, latest);
  return {
    seriesId: series.seriesId,
    label: series.label,
    unit: series.unit,
    frequency: series.frequency,
    value: String(round2(Number(latest.value) / series.divisor)),
    previousValue: String(round2(Number(previous.value) / series.divisor)),
    ageText: ageText(series, latest.period),
    highlightStart,
    highlightEnd,
    fetchedAt: now,
  };
}

export async function refreshOil(
  db: AnyDatabase,
  apiKey: string,
  now: Date,
  fetcher: typeof fetch = fetch,
  warn: (message: string) => void = console.warn,
) {
  let fetched = 0;
  for (const series of OIL_SERIES) {
    try {
      const body = await getJson<{ response?: { data?: Point[] } }>(
        seriesUrl(series, apiKey),
        fetcher,
        {
          timeoutMs: 10000,
          userAgent: USER_AGENT,
          retry: POLL_RETRY,
        },
      );
      const data = body.response?.data ?? [];
      if (!data.length) continue;
      const stat = statFor(series, data, now);
      await db
        .insert(oilStats)
        .values(stat)
        .onConflictDoUpdate({ target: oilStats.seriesId, set: stat });
      fetched++;
    } catch (error) {
      warn(
        `eia-oil: ${series.seriesId} failed: ${String(error).replace(apiKey, "[key]")}`,
      );
    }
  }
  return { fetched, failed: OIL_SERIES.length - fetched };
}
