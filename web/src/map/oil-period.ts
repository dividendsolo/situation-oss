export type OilPeriod = {
  year: number;
  quarter: 1 | 2 | 3 | 4;
  staleAfter: Date;
};

const PERIOD = /^([1-4])\s*Q\s*(\d{4})$/i;

export function parseOilPeriod(period: string): OilPeriod | null {
  const match = PERIOD.exec(period.trim());
  if (!match) return null;
  const quarter = Number(match[1]) as 1 | 2 | 3 | 4;
  const year = Number(match[2]);
  return {
    year,
    quarter,
    staleAfter: new Date(Date.UTC(year, (quarter - 1) * 3 + 6, 1)),
  };
}

export function isOilPeriodStale(period: string, now: Date): boolean {
  const parsed = parseOilPeriod(period);
  if (!parsed) return false;
  return now.getTime() >= parsed.staleAfter.getTime();
}
