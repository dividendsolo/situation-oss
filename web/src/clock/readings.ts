import { type Period, projectedValue } from "@/clock/projection";
import { loadTickers, type TickerConfig } from "@/config/tickers";
import type { AnyDatabase } from "@/db/database";
import { debtReadings } from "@/db/schema";
import { asOf, type DebtKey, type DebtReading } from "@/jobs/debt-clock";

export type ClockReading = {
  key: string;
  label: string;
  unit: string;
  decimals: number;
  base: number | null;
  at: Date | null;
  perSecond: number;
  resetsAt: Date | null;
  after: Period | null;
  source: string | null;
  released: string | null;
  note: string | null;
  estimate: { year: number; pace: number } | null;
};

export function clockReadings(
  rows: DebtReading[],
  tickers: TickerConfig[],
  now: Date,
): ClockReading[] {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  return tickers.map((ticker) => {
    const config = {
      key: ticker.key,
      label: ticker.label,
      unit: ticker.unit,
      decimals: Number(ticker.decimals),
    };
    const row = byKey.get(ticker.key as DebtKey);
    if (!row)
      return {
        ...config,
        base: null,
        at: null,
        perSecond: 0,
        resetsAt: null,
        after: null,
        source: null,
        released: null,
        note: null,
        estimate: null,
      };
    const shown = asOf(row, now);
    const estimate = shown.estimate;
    return {
      ...config,
      label: estimate
        ? config.label.replace(/FYTD$/, `FY${estimate.year} est.`)
        : config.label,
      base: projectedValue(shown, now),
      at: now,
      perSecond: shown.perSecond,
      resetsAt: shown.resetsAt,
      after: shown.after,
      source: shown.source,
      released: shown.released,
      note: estimate
        ? `FY${estimate.year} full-year estimate at FY${estimate.pace} pace · figure not out yet`
        : null,
      estimate,
    };
  });
}

export async function loadClockReadings(db: AnyDatabase, now: Date) {
  const rows = await db.select().from(debtReadings);
  const readings = rows.map((row) => ({
    key: row.key as DebtKey,
    base: row.base,
    at: row.at,
    perSecond: row.perSecond,
    source: row.source,
    released: row.released,
  }));
  return clockReadings(readings, loadTickers().tickers, now);
}
