import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

export type TickerConfig = {
  key: string;
  label: string;
  unit: string;
  decimals: number;
};

export type Population = { base: number; at: Date; perSecond: number };

export const tickersConfigPath =
  process.env.TICKERS_CONFIG ??
  join(
    import.meta.dirname ?? join(process.cwd(), "src/config"),
    "../../../config/tickers.yml",
  );

export function loadTickers(path = tickersConfigPath) {
  const config = parse(readFileSync(path, "utf8")) as {
    population: { base: number; at: string; per_second: number };
    tickers: TickerConfig[];
  };
  const population: Population = {
    base: Number(config.population.base),
    at: new Date(config.population.at),
    perSecond: Number(config.population.per_second),
  };
  return { population, tickers: config.tickers };
}
