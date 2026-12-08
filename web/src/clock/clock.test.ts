import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { ClockGrid } from "@/app/clock/clock-grid";
import { projectedValue, type ResetAware } from "@/clock/projection";
import { loadSituations } from "@/config/situations";
import { loadTickers } from "@/config/tickers";
import type { DebtReading } from "@/jobs/debt-clock";
import { refreshDebtClock } from "@/jobs/debt-clock";
import { testDatabase } from "@/test/database";
import {
  clockFigure,
  clockRate,
  clockSourceLine,
  footLines,
  tickFigure,
} from "./format";
import {
  type ClockReading,
  clockReadings,
  loadClockReadings,
} from "./readings";

const { tickers, population } = loadTickers();
const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, "fixtures", name), "utf8");

const treasury = (async (input: string | URL | Request) => {
  const path = new URL(String(input)).pathname;
  const name = path.includes("debt_to_penny")
    ? "debt_to_penny.json"
    : path.includes("interest_expense")
      ? "interest_expense.json"
      : "mts_table_2.json";
  return new Response(fixture(name), {
    headers: { "content-type": "application/json" },
  });
}) as typeof fetch;

const stubRows: DebtReading[] = [
  {
    key: "national_debt",
    base: 40_094_590_636_301.7,
    at: new Date("2026-09-04T00:00:00Z"),
    perSecond: -96_917.156,
    source: "Treasury",
    released: "4 Sep 2026",
  },
  {
    key: "debt_per_citizen",
    base: 117_487.342,
    at: new Date("2026-09-04T00:00:00Z"),
    perSecond: -0.0003,
    source: "Treasury and Census",
    released: "4 Sep 2026",
  },
  {
    key: "interest_fytd",
    base: 1_267_805_144_581.26,
    at: new Date("2026-08-31T00:00:00Z"),
    perSecond: 36_502.602,
    source: "Treasury",
    released: "31 Aug 2026",
  },
  {
    key: "deficit_fytd",
    base: 1_798_816_211_853.03,
    at: new Date("2026-07-31T00:00:00Z"),
    perSecond: 161_405.27,
    source: "Treasury",
    released: "31 Jul 2026",
  },
];

const september = new Date("2026-09-09T12:00:00Z");
const october = new Date("2026-10-09T16:00:00Z");
const grid = (readings: ClockReading[]) =>
  renderToStaticMarkup(createElement(ClockGrid, { readings }));
const count = (html: string, text: string) => html.split(text).length - 1;
type TickerCell = ResetAware & { figure: string };

const cellsOf = (html: string): TickerCell[] =>
  html
    .split('<article class="clock-cell"')
    .slice(1)
    .map((chunk) => {
      const attr = (name: string) =>
        chunk.match(
          new RegExp(`data-clock-ticker-${name}-value="([^"]*)"`),
        )?.[1];
      const resetsAt = attr("resets-at");
      const afterBase = attr("after-base");
      const afterPerSecond = attr("after-per-second");
      return {
        base: Number(attr("base")),
        at: new Date(attr("at") ?? ""),
        perSecond: Number(attr("per-second")),
        resetsAt: resetsAt ? new Date(resetsAt) : null,
        after:
          resetsAt && afterBase !== undefined && afterPerSecond !== undefined
            ? {
                base: Number(afterBase),
                at: new Date(resetsAt),
                perSecond: Number(afterPerSecond),
              }
            : null,
        figure:
          chunk.match(/data-clock-ticker-target="figure">([^<]*)</)?.[1] ?? "",
      };
    });

const ticking = (reading: ClockReading): ResetAware => {
  if (reading.base === null || reading.at === null)
    throw new Error("not a running counter");
  return {
    base: reading.base,
    at: reading.at,
    perSecond: reading.perSecond,
    resetsAt: reading.resetsAt,
    after: reading.after,
  };
};

describe("the clock readings", () => {
  it("keeps the config labels and order before 1 Oct", () => {
    const readings = clockReadings(stubRows, tickers, september);
    expect(readings.map((r) => r.label)).toEqual([
      "National debt",
      "Debt per citizen",
      "Interest on the debt, FYTD",
      "Deficit, FYTD",
    ]);
    expect(readings.every((r) => r.note === null)).toBe(true);
    expect(footLines(readings)).toEqual([
      "Each figure is a projection: the latest Treasury release plus its rate since.",
      "Fiscal year to date from 1 Oct",
    ]);
  });

  it("turns interest and deficit into the full-year estimate after 1 Oct", () => {
    const readings = clockReadings(stubRows, tickers, october);
    const [debt, , interest, deficit] = readings;
    expect(interest.label).toBe("Interest on the debt, FY2027 est.");
    expect(deficit.label).toBe("Deficit, FY2027 est.");
    expect(interest.note).toBe(
      "FY2027 full-year estimate at FY2026 pace · figure not out yet",
    );
    expect(interest.released).toBeNull();
    expect(debt.released).toBe("4 Sep 2026");
    expect(debt.note).toBeNull();
    expect(footLines(readings)).toEqual([
      "Debt figures project the latest Treasury release forward at its rate.",
      "FY2027 estimates: FY2026 pace over 1 Oct to 30 Sep",
    ]);
  });

  it("shows a reading with no row as unavailable", () => {
    const readings = clockReadings([], tickers, september);
    expect(readings).toHaveLength(4);
    expect(readings[0]).toMatchObject({
      label: "National debt",
      base: null,
      at: null,
      source: null,
    });
    expect(clockFigure(readings[0])).toBe("unavailable");
    expect(clockSourceLine(readings[0])).toBe("");
  });
});

describe("the clock formats", () => {
  const readings = clockReadings(stubRows, tickers, september);

  it("writes each rate chip as Rails did", () => {
    expect(readings.map(clockRate)).toEqual([
      "−$96,917 / SEC",
      "−$0.00030 / SEC",
      "+$36,503 / SEC",
      "+$161,405 / SEC",
    ]);
    expect(clockRate({ ...readings[0], perSecond: 0 })).toBe("+$0.00 / SEC");
  });

  it("writes the figure and the source line as Rails did", () => {
    expect(clockSourceLine(readings[0])).toBe("Treasury, 4 Sep 2026");
    expect(clockSourceLine(readings[1])).toBe(
      "Treasury and Census, 4 Sep 2026",
    );
    expect(tickFigure(1234567.4, 0)).toBe("1,234,567");
    expect(tickFigure(1234.5678, 2)).toBe("1,234.57");
  });
});

describe("the clock grid", () => {
  it("renders the four counters with their tick data", () => {
    const html = grid(clockReadings(stubRows, tickers, september));
    expect(count(html, 'data-controller="clock-ticker"')).toBe(4);
    expect(count(html, 'class="clock-rate"')).toBe(4);
    expect(html).toContain('data-clock-ticker-base-value="40048535603770.5"');
    expect(html).toContain(
      'data-clock-ticker-at-value="2026-09-09T12:00:00.000Z"',
    );
    expect(html).toContain('data-clock-ticker-per-second-value="-96917.156"');
    expect(html).toContain('title="Treasury and Census, 4 Sep 2026"');
    expect(count(html, '<a href="https://fiscaldata.treasury.gov/">')).toBe(4);
    expect(html).toContain(
      '<a href="https://fiscaldata.treasury.gov/">Treasury and Census</a> · Released 4 Sep 2026',
    );
  });

  it("paints the value the ticker ticks first, not the release figure", () => {
    const readings = clockReadings(stubRows, tickers, september);
    const html = grid(readings);
    const first = tickFigure(
      projectedValue(ticking(readings[0]), september),
      0,
    );
    expect(first).toBe("40,048,535,603,771");
    expect(html).toContain(
      `<span data-clock-ticker-target="figure">${first}</span>`,
    );
    expect(html).not.toContain("40,094,590,636,302");
  });

  it("hands the ticker its reset: 1 Oct, Eastern, and what follows", () => {
    const html = grid(clockReadings(stubRows, tickers, september));
    expect(count(html, "data-clock-ticker-resets-at-value")).toBe(2);
    expect(
      count(html, 'data-clock-ticker-resets-at-value="2026-10-01T04:00:00Z"'),
    ).toBe(2);
    expect(count(html, "data-clock-ticker-after-base-value")).toBe(2);
    expect(count(html, "data-clock-ticker-after-per-second-value")).toBe(2);
    expect(html).toContain(
      'data-clock-ticker-after-base-value="1382027509523.6235"',
    );
  });

  it("renders a down counter with the red dot and no tick data", () => {
    const html = grid(clockReadings([], tickers, september));
    expect(count(html, 'class="clock-cell is-down"')).toBe(4);
    expect(count(html, 'class="clock-down-dot"')).toBe(4);
    expect(html).toContain("unavailable");
    expect(html).toContain(
      "Treasury did not answer · back on the next refresh",
    );
    expect(html).not.toContain("data-clock-ticker-base-value");
    expect(html).not.toContain("clock-rate");
    expect(html).not.toContain("fiscaldata.treasury.gov");
  });
});

describe("the ticker's anchor", () => {
  const now = new Date("2026-09-09T12:00:00.900Z");
  const rollover = new Date("2026-10-01T04:00:00Z");

  it("hands the ticker the very instant the server projected for", () => {
    const readings = clockReadings(stubRows, tickers, now);
    const cells = cellsOf(grid(readings));
    expect(cells).toHaveLength(4);
    expect(cells.map((cell) => cell.at)).toEqual(readings.map((r) => r.at));
    expect(cells[0].at).toEqual(now);
  });

  it("starts the ticker where the server painted, milliseconds and all", () => {
    const readings = clockReadings(stubRows, tickers, now);
    const cells = cellsOf(grid(readings));
    cells.forEach((cell, index) => {
      expect(projectedValue(cell, now)).toBe(readings[index].base);
      expect(tickFigure(projectedValue(cell, now), 0)).toBe(cell.figure);
    });
  });

  it("keeps the reset exact through the round trip", () => {
    const cells = cellsOf(grid(clockReadings(stubRows, tickers, now)));
    const interest = cells[2];
    expect(interest.resetsAt).toEqual(rollover);
    expect(interest.after?.at).toEqual(rollover);
    expect(projectedValue(interest, rollover)).toBe(interest.after?.base);
  });
});

describe("the ticker's reset", () => {
  const rollover = new Date("2026-10-01T04:00:00Z");
  const interest = (now: Date) => {
    const found = clockReadings(stubRows, tickers, now).find(
      (reading) => reading.key === "interest_fytd",
    );
    if (!found) throw new Error("no interest reading");
    return { reading: found, cell: ticking(found) };
  };

  it("resets an open counter at 1 Oct 00:00 Eastern, to the server's value", () => {
    const before = interest(september);
    expect(before.reading.resetsAt).toEqual(rollover);
    const serverAtReset = interest(rollover);
    expect(serverAtReset.reading.base).toBe(1_382_027_509_523.6235);
    expect(projectedValue(before.cell, rollover)).toBe(
      serverAtReset.reading.base,
    );
  });

  it("counts last year's total up to the reset, then follows what comes after", () => {
    const before = interest(september);
    const oneSecondBefore = new Date(rollover.getTime() - 1000);
    const running = projectedValue(before.cell, oneSecondBefore);
    expect(running).toBeGreaterThan(before.cell.base);
    expect(projectedValue(before.cell, rollover)).toBe(
      before.reading.after?.base,
    );
    expect(projectedValue(before.cell, rollover)).not.toBe(running);
  });

  it("leaves the counters that do not reset alone", () => {
    const debt = clockReadings(stubRows, tickers, september)[0];
    expect(debt.resetsAt).toBeNull();
    expect(debt.after).toBeNull();
  });
});

describe("the clock from the debt-clock job", () => {
  let db: Awaited<ReturnType<typeof testDatabase>>;

  beforeEach(async () => {
    db = await testDatabase();
  });

  it("shows the running FY2027 estimate after 1 Oct", async () => {
    await refreshDebtClock(db, population, october, treasury);
    const html = grid(await loadClockReadings(db, october));
    expect(count(html, 'data-controller="clock-ticker"')).toBe(4);
    expect(html).toContain("1,413,508,123,884");
    expect(html).toContain(
      '<h2 class="clock-label">Interest on the debt, FY2027 est.</h2>',
    );
    expect(html).toContain('<h2 class="clock-label">Deficit, FY2027 est.</h2>');
    expect(html).not.toContain("FYTD");
    expect(
      count(
        html,
        '<span class="clock-note">FY2027 full-year estimate at FY2026 pace · figure not out yet</span>',
      ),
    ).toBe(2);
    expect(html).toContain("Released 4 Sep 2026");
    expect(html).not.toContain("Released 31 Aug 2026");
  });

  it("shows every counter unavailable before the first fetch", async () => {
    const html = grid(await loadClockReadings(db, october));
    expect(count(html, "is-down")).toBe(4);
  });
});

describe("the situation clocks (#443)", () => {
  it("gives Ukraine one clock, KYIV on Europe/Kyiv", () => {
    const ukraine = loadSituations().find((s) => s.key === "ukraine");
    expect(ukraine?.clocks).toEqual([
      { label: "KYIV", tz: "Europe/Kyiv", lat: 50.45, lng: 30.52 },
    ]);
  });

  it("names no clock KYIV/MOSCOW", () => {
    const labels = loadSituations().flatMap((s) =>
      s.clocks.map((c) => c.label),
    );
    expect(labels).not.toContain("KYIV/MOSCOW");
  });
});
