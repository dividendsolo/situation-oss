import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Legend } from "./legend";

const CYBER_MARK =
  'd="M-3.2 -4.3L-6.3 0L-3.2 4.3M3.2 -4.3L6.3 0L3.2 4.3M-1.5 4.3L1.5 -4.3"';

const key = renderToStaticMarkup(<Legend alarm={false} />);

const row = (label: string) => {
  const found = key
    .split("<div")
    .filter((part) => part.includes(`>${label}</dd>`));
  if (found.length !== 1) throw new Error(`${label}: ${found.length} rows`);
  return found[0];
};

const inkBox = (markup: string) => {
  const xs: number[] = [];
  const ys: number[] = [];
  const at = (x: number, y: number) => {
    xs.push(x);
    ys.push(y);
  };
  for (const [, d] of markup.matchAll(/ d="([^"]+)"/g)) {
    const numbers = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    for (let i = 0; i + 1 < numbers.length; i += 2) {
      at(numbers[i], numbers[i + 1]);
    }
  }
  for (const [, x, y, width, height] of markup.matchAll(
    /<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)"/g,
  )) {
    const left = Number(x);
    const top = Number(y);
    at(left, top);
    at(left + Number(width), top + Number(height));
  }
  if (xs.length === 0) return null;
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

const boxOf = (label: string) => {
  const box = inkBox(row(label));
  if (!box) throw new Error(`${label}: the row draws no ink of its own`);
  return box;
};

describe("the map's key panel", () => {
  it("draws the cyber attack mark, not two lines of digits", () => {
    const cyber = row("Cyber attack");
    expect(cyber).not.toContain("<text");
    expect(cyber).toContain(CYBER_MARK);
  });

  it("draws the mark as </>, not its mirror image", () => {
    const d = row("Cyber attack").match(/ d="(M[^"]+)"/)?.[1] ?? "";
    const strokes = d
      .split("M")
      .filter(Boolean)
      .map((stroke) =>
        stroke.split("L").map((point) => point.trim().split(" ").map(Number)),
      );
    const [left, right, slash] = strokes;
    expect(left[1][0]).toBeLessThan(Math.min(left[0][0], left[2][0]));
    expect(right[1][0]).toBeGreaterThan(Math.max(right[0][0], right[2][0]));
    const [top, bottom] = [...slash].sort((a, b) => a[1] - b[1]);
    expect(top[0]).toBeGreaterThan(bottom[0]);
  });

  it("keeps the mark in the box the gps row beside it draws", () => {
    const [cyberLeft, cyberTop, cyberRight, cyberBottom] =
      boxOf("Cyber attack");
    const [gpsLeft, gpsTop, gpsRight, gpsBottom] = boxOf("GPS jamming");
    expect(cyberLeft).toBeGreaterThanOrEqual(gpsLeft);
    expect(cyberTop).toBeGreaterThanOrEqual(gpsTop);
    expect(cyberRight).toBeLessThanOrEqual(gpsRight);
    expect(cyberBottom).toBeLessThanOrEqual(gpsBottom);
  });
});
