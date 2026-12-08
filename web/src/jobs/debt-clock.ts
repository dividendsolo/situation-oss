import type { Period } from "@/clock/projection";
import type { Population } from "@/config/tickers";
import type { AnyDatabase } from "@/db/database";
import { debtReadings } from "@/db/schema";
import { POLL_RETRY } from "@/net/backoff";
import { zonedMidnight, zonedParts } from "@/time/zoned";
import { getJson } from "./http";

const FISCAL =
  "https://api.fiscaldata.treasury.gov/services/api/fiscal_service";
export const DEBT_TO_PENNY_URL = `${FISCAL}/v2/accounting/od/debt_to_penny?sort=-record_date&page[size]=400&fields=record_date,tot_pub_debt_out_amt`;
export const INTEREST_EXPENSE_URL = `${FISCAL}/v2/accounting/od/interest_expense?sort=-record_date&page[size]=200&fields=record_date,fytd_expense_amt,month_expense_amt`;
export const MTS_TABLE_2_URL = `${FISCAL}/v1/accounting/mts/mts_table_2?sort=-record_date&page[size]=60&fields=record_date,classification_desc,current_fytd_budget_amt,current_month_budget_amt`;

const DEFICIT_CLASSIFICATION = "Total Surplus (+) or Deficit (-)";
export const FISCAL_ZONE = "America/New_York";
const DAY_S = 24 * 60 * 60;

export type DebtKey =
  | "national_debt"
  | "debt_per_citizen"
  | "interest_fytd"
  | "deficit_fytd";

export type DebtReading = {
  key: DebtKey;
  base: number;
  at: Date;
  perSecond: number;
  source: string;
  released: string;
};

type Row = Record<string, string>;

const dateOf = (recordDate: string) => {
  const [year, month, day] = recordDate.split("-").map(Number);
  return zonedMidnight(year, month, day, FISCAL_ZONE);
};
const seconds = (later: Date, earlier: Date) =>
  (later.getTime() - earlier.getTime()) / 1000;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
export const released = (at: Date) =>
  `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;

export const fiscalYear = (year: number, month: number) =>
  year + (month >= 10 ? 1 : 0);

export const fiscalYearAt = (at: Date) => {
  const parts = zonedParts(at, FISCAL_ZONE);
  return fiscalYear(parts.year, parts.month);
};

export const fiscalYearStart = (year: number) =>
  zonedMidnight(year - 1, 10, 1, FISCAL_ZONE);

function byDate(rows: Row[]) {
  const groups = new Map<string, Row[]>();
  for (const row of rows)
    groups.set(row.record_date, [...(groups.get(row.record_date) ?? []), row]);
  return [...groups.entries()].sort(([a], [b]) => b.localeCompare(a));
}

const sum = (rows: Row[], field: string) =>
  rows.reduce((total, row) => total + Number(row[field]), 0);

function fytdRate(
  latest: Row[],
  previous: Row[],
  fytdField: string,
  monthField: string,
) {
  const latestAt = dateOf(latest[0].record_date);
  const previousAt = dateOf(previous[0].record_date);
  const span = seconds(latestAt, previousAt);
  if (span <= 0) return 0;
  const field =
    fiscalYearAt(latestAt) !== fiscalYearAt(previousAt)
      ? monthField
      : fytdField;
  return (sum(latest, field) - sum(previous, field)) / span;
}

export function nationalDebt(rows: Row[]): DebtReading {
  const latest = rows[0];
  if (!latest) throw new Error("not enough debt_to_penny rows");
  const at = dateOf(latest.record_date);
  const target = at.getTime() - 365 * DAY_S * 1000;
  const yearAgo = rows.reduce((best, row) =>
    Math.abs(dateOf(row.record_date).getTime() - target) <
    Math.abs(dateOf(best.record_date).getTime() - target)
      ? row
      : best,
  );
  const base = Number(latest.tot_pub_debt_out_amt);
  const perSecond =
    (base - Number(yearAgo.tot_pub_debt_out_amt)) /
    seconds(at, dateOf(yearAgo.record_date));
  return {
    key: "national_debt",
    base,
    at,
    perSecond,
    source: "Treasury",
    released: released(at),
  };
}

export function debtPerCitizen(
  debt: DebtReading,
  population: Population,
): DebtReading {
  const people =
    population.base + population.perSecond * seconds(debt.at, population.at);
  return {
    key: "debt_per_citizen",
    base: debt.base / people,
    at: debt.at,
    perSecond:
      (debt.perSecond * people - debt.base * population.perSecond) /
      people ** 2,
    source: "Treasury and Census",
    released: debt.released,
  };
}

export function interestFytd(rows: Row[]): DebtReading {
  const [latest, previous] = byDate(rows);
  if (!latest || !previous) throw new Error("not enough interest_expense rows");
  const at = dateOf(latest[0]);
  return {
    key: "interest_fytd",
    base: sum(latest[1], "fytd_expense_amt"),
    at,
    perSecond: fytdRate(
      latest[1],
      previous[1],
      "fytd_expense_amt",
      "month_expense_amt",
    ),
    source: "Treasury",
    released: released(at),
  };
}

export function deficitFytd(rows: Row[]): DebtReading {
  const [latest, previous] = byDate(
    rows.filter((row) => row.classification_desc === DEFICIT_CLASSIFICATION),
  );
  if (!latest || !previous) throw new Error("not enough deficit rows");
  const at = dateOf(latest[0]);
  return {
    key: "deficit_fytd",
    base: -sum(latest[1], "current_fytd_budget_amt"),
    at,
    perSecond: -fytdRate(
      latest[1],
      previous[1],
      "current_fytd_budget_amt",
      "current_month_budget_amt",
    ),
    source: "Treasury",
    released: released(at),
  };
}

export type ShownReading = {
  key: DebtKey;
  base: number;
  at: Date;
  perSecond: number;
  resetsAt: Date | null;
  after: Period | null;
  source: string;
  released: string | null;
  estimate: { year: number; pace: number } | null;
};

const FYTD_KEYS: DebtKey[] = ["interest_fytd", "deficit_fytd"];

const covered = (reading: DebtReading) =>
  seconds(
    new Date(reading.at.getTime() + DAY_S * 1000),
    fiscalYearStart(fiscalYearAt(reading.at)),
  );

const fullYearEstimate = (reading: DebtReading, year: number): Period => {
  const pace = reading.base / covered(reading);
  const at = fiscalYearStart(year);
  return {
    base: pace * seconds(fiscalYearStart(year + 1), at),
    at,
    perSecond: pace,
  };
};

export function asOf(reading: DebtReading, now: Date): ShownReading {
  const plain: ShownReading = {
    key: reading.key,
    base: reading.base,
    at: reading.at,
    perSecond: reading.perSecond,
    resetsAt: null,
    after: null,
    source: reading.source,
    released: reading.released,
    estimate: null,
  };
  if (!FYTD_KEYS.includes(reading.key)) return plain;
  const releasedYear = fiscalYearAt(reading.at);
  const nowYear = fiscalYearAt(now);
  if (nowYear > releasedYear) {
    const estimate = fullYearEstimate(reading, nowYear);
    return {
      ...plain,
      base: estimate.base,
      at: estimate.at,
      perSecond: estimate.perSecond,
      released: null,
      estimate: { year: nowYear, pace: releasedYear },
    };
  }
  const after = fullYearEstimate(reading, releasedYear + 1);
  return { ...plain, resetsAt: after.at, after };
}

export async function refreshDebtClock(
  db: AnyDatabase,
  population: Population,
  now: Date,
  fetcher: typeof fetch = fetch,
) {
  const data = async (url: string) =>
    (
      await getJson<{ data: Row[] }>(url, fetcher, {
        timeoutMs: 10000,
        retry: POLL_RETRY,
      })
    ).data;
  const [penny, interest, mts] = await Promise.all([
    data(DEBT_TO_PENNY_URL),
    data(INTEREST_EXPENSE_URL),
    data(MTS_TABLE_2_URL),
  ]);
  const debt = nationalDebt(penny);
  const readings = [
    debt,
    debtPerCitizen(debt, population),
    interestFytd(interest),
    deficitFytd(mts),
  ];
  await db.transaction(async (tx) => {
    for (const reading of readings) {
      const row = { ...reading, fetchedAt: now };
      await tx
        .insert(debtReadings)
        .values(row)
        .onConflictDoUpdate({ target: debtReadings.key, set: row });
    }
  });
  return Object.fromEntries(
    readings.map((reading) => [reading.key, reading.released]),
  );
}
