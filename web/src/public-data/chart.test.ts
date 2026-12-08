import { describe, expect, it } from "vitest";
import {
  barShape,
  CHART_WIDTH,
  chartSize,
  chartSvg,
  FOOTNOTE_SIZE,
  footnoteLines,
  lineShape,
  niceMax,
  PLOT,
} from "./chart";
import { DATASETS, type Dataset } from "./datasets";

const ORIGIN = "https://situation.dividendsolo.com";

const point = (label: string, value: number) => ({
  key: label,
  label,
  at: new Date("2026-11-01T00:00:00Z"),
  value,
});

const lineDataset = (): Dataset => ({
  slug: "wire-volume",
  heading: "Lines on the wire, per day",
  about: "Every line the roster filed, counted by the day it was posted.",
  unit: "lines",
  keyColumn: "day_utc",
  kind: "line",
  sourceName: "Situation's own roster",
  sourceUrl: "/desk",
  window: "The last 30 days",
  points: [
    {
      key: "2026-10-31",
      label: "31 Oct",
      at: new Date("2026-10-31T00:00:00Z"),
      value: 3,
    },
    {
      key: "2026-11-01",
      label: "1 Nov",
      at: new Date("2026-11-01T00:00:00Z"),
      value: 12,
    },
  ],
  to: new Date("2026-11-01T00:00:00Z"),
});

describe("the axis top", () => {
  it("rounds a series up to a number a reader can hold", () => {
    expect(niceMax(412)).toBe(500);
    expect(niceMax(4)).toBe(5);
    expect(niceMax(10)).toBe(10);
    expect(niceMax(12)).toBe(20);
    expect(niceMax(1)).toBe(1);
    expect(niceMax(0)).toBe(1);
  });
});

describe("the line shape", () => {
  it("puts the first reading at the left edge, the last at the right, the top value at the top", () => {
    const shape = lineShape([point("a", 0), point("b", 5), point("c", 10)]);
    expect(shape.width).toBe(760);
    expect(shape.height).toBe(377);
    expect(shape.max).toBe(10);
    expect(shape.polyline).toBe("64,320 402,170 740,20");
    expect(shape.area.startsWith("M 64,320 L ")).toBe(true);
    expect(shape.area.endsWith("L 740,320 Z")).toBe(true);
    expect(shape.yTicks.map((tick) => tick.value)).toEqual([0, 5, 10]);
    expect(shape.yTicks.map((tick) => tick.y)).toEqual([320, 170, 20]);
    expect(shape.xTicks.map((tick) => tick.label)).toEqual(["a", "b", "c"]);
    expect(shape.dots).toBe(true);
  });

  it("marks a week of hours with no dot per reading, and a quiet series with none", () => {
    const hours = Array.from({ length: 168 }, (_, i) => point(`h${i}`, i));
    expect(lineShape(hours).dots).toBe(false);
    expect(lineShape([]).polyline).toBe("");
    expect(lineShape([]).marks).toEqual([]);
    expect(lineShape([]).xTicks).toEqual([]);
  });

  it("puts one reading on its own, at the left edge", () => {
    const shape = lineShape([point("only", 5)]);
    expect(shape.polyline).toBe("64,20");
    expect(shape.marks).toEqual([{ key: "only", x: 64, y: 20, value: 5 }]);
  });

  it("sizes the image both the page and the embed point at", () => {
    expect(chartSize(lineDataset())).toEqual({ width: 760, height: 377 });
    expect(
      chartSize({ ...lineDataset(), kind: "bar", points: [point("@a", 1)] }),
    ).toEqual({ width: 760, height: 103 });
    expect(chartSize({ ...lineDataset(), points: [], to: null })).toEqual({
      width: 760,
      height: 160,
    });
  });

  it("keeps the axis labels and the footnote in their own bands", () => {
    const shape = lineShape([point("a", 0), point("b", 10)]);
    expect(shape.labelY).toBe(340);
    expect(shape.footnoteY).toEqual([354, 371]);
    expect(shape.footnoteY[0] - shape.labelY).toBeGreaterThanOrEqual(12);
    expect(shape.height).toBe(shape.footnoteY[1] + 6);
  });

  it("keeps every footnote line inside the image, in the mono an embed falls back to", () => {
    const monoWidth = (line: string) => line.length * 0.63 * FOOTNOTE_SIZE;
    for (const definition of DATASETS) {
      const dataset: Dataset = {
        ...definition,
        points: [point("@a-long-enough-to-push-the-column", 1)],
        to: new Date("2026-11-01T12:34:00Z"),
      };
      const lines = footnoteLines(dataset, ORIGIN);
      expect(lines).toHaveLength(2);
      for (const line of lines) {
        expect(PLOT.left + monoWidth(line), line).toBeLessThanOrEqual(
          CHART_WIDTH,
        );
      }
    }
  });
});

describe("the bar shape", () => {
  it("makes the longest bar the widest, and keeps the order it was given", () => {
    const shape = barShape([
      point("@one", 1),
      point("@two", 2),
      point("@four", 4),
    ]);
    expect(shape.width).toBe(760);
    expect(shape.height).toBe(78);
    expect(shape.max).toBe(5);
    expect(shape.rows.map((row) => row.width)).toEqual([98, 196, 392]);
    expect(shape.rows.map((row) => row.y)).toEqual([0, 26, 52]);
    expect(shape.rows[0].height).toBe(18);
    expect(shape.rows[0].label).toBe("@one");
  });

  it("draws a member that filed nothing as a bar with no width", () => {
    expect(
      barShape([point("@quiet", 0), point("@loud", 3)]).rows.map(
        (row) => row.width,
      ),
    ).toEqual([0, 294]);
  });

  it("has no rows on a quiet database", () => {
    expect(barShape([]).rows).toEqual([]);
    expect(barShape([]).height).toBe(0);
  });
});

describe("the chart image", () => {
  it("draws the line, names the source and the date, and carries its own address", () => {
    const svg = chartSvg(lineDataset(), ORIGIN);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain("<polyline");
    expect(svg).toContain("<circle");
    expect(svg).toContain("Lines on the wire, per day");
    expect(svg).toContain("Situation's own roster");
    expect(svg).toContain("readings to 2026-11-01");
    expect(svg).toContain(`${ORIGIN}/data/wire-volume`);
    expect(svg).toContain("31 Oct");
  });

  it("draws a ranking as bars, the longest one the widest", () => {
    const svg = chartSvg(
      {
        ...lineDataset(),
        slug: "roster-members",
        kind: "bar",
        keyColumn: "member",
        points: [
          {
            key: "@one",
            label: "@one",
            at: new Date("2026-11-01T09:00:00Z"),
            value: 2,
          },
          {
            key: "@two",
            label: "@two",
            at: new Date("2026-11-01T10:00:00Z"),
            value: 40,
          },
        ],
        to: new Date("2026-11-01T10:00:00Z"),
      },
      ORIGIN,
    );
    expect(svg).toContain("<rect");
    expect(svg).not.toContain("<polyline");
    expect(svg).toContain("@two");
    expect(svg).toContain("readings to 2026-11-01 10:00 UTC");
  });

  it("escapes a name that would otherwise break the markup", () => {
    const svg = chartSvg(
      { ...lineDataset(), sourceName: "A & B <news>" },
      ORIGIN,
    );
    expect(svg).toContain("A &amp; B &lt;news&gt;");
    expect(svg).not.toContain("<news>");
  });

  it("says a chart has no readings yet rather than drawing an empty frame", () => {
    const svg = chartSvg({ ...lineDataset(), points: [], to: null }, ORIGIN);
    expect(svg).toContain("No readings yet.");
    expect(svg).toContain("readings to no readings yet");
    expect(svg).not.toContain("<polyline");
  });
});
