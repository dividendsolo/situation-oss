import type { DataPoint, Dataset } from "./datasets";
import { toLabel } from "./series";
import { dataPath } from "./urls";

export const CHART_WIDTH = 760;
export const LINE_PLOT_HEIGHT = 300;
export const PLOT = { left: 64, right: 20, top: 20 };
export const BAR_ROW = 26;
export const BAR_GAP = 8;
export const BAR_LABEL = 200;
export const BAR_VALUE = 70;
export const EMPTY_HEIGHT = 160;
export const FOOTNOTE_SIZE = 12;
export const FOOTNOTE_LINE = 17;
export const FOOTNOTE_GAP = 14;
export const AXIS_LABEL_GAP = 20;
export const CHART_BOTTOM = AXIS_LABEL_GAP + FOOTNOTE_GAP + FOOTNOTE_LINE + 6;

export const PALETTE = {
  ground: "#0b0c0e",
  rule: "#23262b",
  text: "#e8eaed",
  muted: "#8b919a",
  amber: "#f5b842",
};

const SVG_NS = "http://www.w3.org/2000/svg";
const GROUND = `var(--color-ground,${PALETTE.ground})`;
const RULE = `var(--color-rule,${PALETTE.rule})`;
const TEXT = `var(--color-text,${PALETTE.text})`;
const MUTED = `var(--color-muted,${PALETTE.muted})`;
const AMBER = `var(--color-amber,${PALETTE.amber})`;
const MONO = "var(--font-mono,ui-monospace,Menlo,monospace)";

type ShapePoint = Pick<DataPoint, "key" | "label" | "value">;
type Anchor = "start" | "middle" | "end";

const round = (value: number) => Math.round(value * 10) / 10;

export function niceMax(value: number) {
  if (!(value > 0)) return 1;
  const step = 10 ** Math.floor(Math.log10(value));
  for (const multiple of [1, 2, 5, 10]) {
    if (value <= step * multiple) return step * multiple;
  }
  return step * 10;
}

const axisLabelY = (base: number) => base + AXIS_LABEL_GAP;

export const footnoteBands = (base: number): [number, number] => [
  base + AXIS_LABEL_GAP + FOOTNOTE_GAP,
  base + AXIS_LABEL_GAP + FOOTNOTE_GAP + FOOTNOTE_LINE,
];

export type LineShape = {
  width: number;
  height: number;
  max: number;
  base: number;
  labelY: number;
  footnoteY: [number, number];
  polyline: string;
  area: string;
  marks: { key: string; x: number; y: number; value: number }[];
  yTicks: { y: number; value: number }[];
  xTicks: { x: number; label: string }[];
  dots: boolean;
};

export function lineShape(points: ShapePoint[]): LineShape {
  const base = PLOT.top + LINE_PLOT_HEIGHT;
  const height = base + CHART_BOTTOM;
  const inner = CHART_WIDTH - PLOT.left - PLOT.right;
  const max = niceMax(Math.max(0, ...points.map((point) => point.value)));
  const step = points.length > 1 ? inner / (points.length - 1) : 0;
  const marks = points.map((point, index) => ({
    key: point.key,
    x: round(PLOT.left + index * step),
    y: round(PLOT.top + (1 - point.value / max) * LINE_PLOT_HEIGHT),
    value: point.value,
  }));
  const polyline = marks.map((mark) => `${mark.x},${mark.y}`).join(" ");
  const first = marks[0];
  const last = marks.at(-1);
  const area =
    first && last
      ? `M ${first.x},${base} L ${polyline.split(" ").join(" L ")} L ${last.x},${base} Z`
      : "";
  const middle = marks.length > 4 ? Math.floor((marks.length - 1) / 2) : null;
  const tickIndexes =
    marks.length === 0
      ? []
      : middle === null
        ? marks.map((_, index) => index)
        : [0, middle, marks.length - 1];
  return {
    width: CHART_WIDTH,
    height,
    max,
    base,
    labelY: axisLabelY(base),
    footnoteY: footnoteBands(base),
    polyline,
    area,
    marks,
    yTicks: [
      { y: base, value: 0 },
      { y: round(PLOT.top + LINE_PLOT_HEIGHT / 2), value: round(max / 2) },
      { y: PLOT.top, value: max },
    ],
    xTicks: tickIndexes.map((index) => ({
      x: marks[index].x,
      label: points[index].label,
    })),
    dots: marks.length > 0 && marks.length <= 31,
  };
}

export type BarShape = {
  width: number;
  height: number;
  max: number;
  base: number;
  footnoteY: [number, number];
  rows: {
    label: string;
    value: number;
    x: number;
    y: number;
    width: number;
    height: number;
  }[];
};

export function barShape(points: ShapePoint[]): BarShape {
  const max = niceMax(Math.max(0, ...points.map((point) => point.value)));
  const inner = CHART_WIDTH - BAR_LABEL - BAR_VALUE;
  const height = points.length * BAR_ROW;
  const base = PLOT.top + height;
  return {
    width: CHART_WIDTH,
    height,
    max,
    base,
    footnoteY: footnoteBands(base),
    rows: points.map((point, index) => ({
      label: point.label,
      value: point.value,
      x: BAR_LABEL,
      y: index * BAR_ROW,
      width: round((point.value / max) * inner),
      height: BAR_ROW - BAR_GAP,
    })),
  };
}

export function chartSize(dataset: Dataset) {
  if (dataset.points.length === 0) {
    return { width: CHART_WIDTH, height: EMPTY_HEIGHT };
  }
  return {
    width: CHART_WIDTH,
    height:
      dataset.kind === "bar"
        ? barShape(dataset.points).height + PLOT.top + CHART_BOTTOM
        : lineShape(dataset.points).height,
  };
}

export function footnoteLines(dataset: Dataset, origin: string) {
  const readings = toLabel(dataset) ?? "no readings yet";
  return [
    `${dataset.sourceName} · readings to ${readings}`,
    `${origin}${dataPath(dataset.slug)}`,
  ];
}

const esc = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const num = (value: number) => String(round(value));

const text = (
  x: number,
  y: number,
  value: string,
  css: string,
  anchor?: Anchor,
) =>
  `<text x="${num(x)}" y="${num(y)}"${anchor ? ` text-anchor="${anchor}"` : ""} style="${css}">${esc(value)}</text>`;

const mutedText = (x: number, y: number, value: string, anchor?: Anchor) =>
  text(
    x,
    y,
    value,
    `fill:${MUTED};font-family:${MONO};font-size:${FOOTNOTE_SIZE}px`,
    anchor,
  );

const chartTitle = (dataset: Dataset) =>
  `<title>${esc(`${dataset.heading}. Source: ${dataset.sourceName}.`)}</title>`;

const footnote = (dataset: Dataset, origin: string, ys: [number, number]) =>
  footnoteLines(dataset, origin).map((line, index) =>
    mutedText(PLOT.left, ys[index], line),
  );

const svg = (height: number, parts: string[]) =>
  `<svg xmlns="${SVG_NS}" viewBox="0 0 ${CHART_WIDTH} ${height}" width="${CHART_WIDTH}" height="${height}" role="img">${parts.join("")}</svg>`;

function ground(height: number) {
  return `<rect x="0" y="0" width="${CHART_WIDTH}" height="${height}" style="fill:${GROUND}"/>`;
}

const tickAnchor = (index: number, count: number): Anchor =>
  index === 0 ? "start" : index === count - 1 ? "end" : "middle";

function linesSvg(dataset: Dataset, origin: string) {
  const shape = lineShape(dataset.points);
  const axis = shape.yTicks.map(
    (tick) =>
      `<line x1="${PLOT.left}" x2="${shape.width - PLOT.right}" y1="${num(tick.y)}" y2="${num(tick.y)}" style="stroke:${RULE}"/>` +
      mutedText(PLOT.left - 10, tick.y + 4, String(tick.value), "end"),
  );
  const marks = shape.dots
    ? shape.marks.map(
        (mark) =>
          `<circle cx="${num(mark.x)}" cy="${num(mark.y)}" r="2.5" style="fill:${AMBER}"/>`,
      )
    : [];
  const weeks = shape.xTicks.map((tick, index) =>
    mutedText(
      tick.x,
      shape.labelY,
      tick.label,
      tickAnchor(index, shape.xTicks.length),
    ),
  );
  return svg(shape.height, [
    chartTitle(dataset),
    ground(shape.height),
    ...axis,
    `<path d="${shape.area}" style="fill:${AMBER};opacity:0.16"/>`,
    `<polyline points="${shape.polyline}" style="fill:none;stroke:${AMBER};stroke-width:2"/>`,
    ...marks,
    ...weeks,
    ...footnote(dataset, origin, shape.footnoteY),
  ]);
}

function barsSvg(dataset: Dataset, origin: string) {
  const shape = barShape(dataset.points);
  const height = shape.height + PLOT.top + CHART_BOTTOM;
  const rows = shape.rows.map(
    (row) =>
      text(
        BAR_LABEL - 12,
        row.y + PLOT.top + row.height - 4,
        row.label,
        `fill:${TEXT};font-family:${MONO};font-size:${FOOTNOTE_SIZE}px`,
        "end",
      ) +
      `<rect x="${row.x}" y="${row.y + PLOT.top}" width="${num(row.width)}" height="${num(row.height)}" style="fill:${AMBER}"/>` +
      mutedText(
        row.x + row.width + 8,
        row.y + PLOT.top + row.height - 4,
        String(row.value),
      ),
  );
  return svg(height, [
    chartTitle(dataset),
    ground(height),
    ...rows,
    ...footnote(dataset, origin, shape.footnoteY),
  ]);
}

function emptySvg(dataset: Dataset, origin: string) {
  return svg(EMPTY_HEIGHT, [
    `<title>${esc(`${dataset.heading}. No readings yet.`)}</title>`,
    ground(EMPTY_HEIGHT),
    text(
      PLOT.left,
      92,
      "No readings yet.",
      `fill:${MUTED};font-family:${MONO};font-size:14px`,
    ),
    ...footnote(dataset, origin, footnoteBands(EMPTY_HEIGHT - CHART_BOTTOM)),
  ]);
}

export function chartSvg(dataset: Dataset, origin: string) {
  if (dataset.points.length === 0) return emptySvg(dataset, origin);
  return dataset.kind === "bar"
    ? barsSvg(dataset, origin)
    : linesSvg(dataset, origin);
}
