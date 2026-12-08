const EMPTY_UNDER = 3;
const EMPTY_MINUTES = 10;
const EMPTY_MEDIAN = 15;
const CLEAR_ABOVE = 10;
const CLEAR_MINUTES = 5;
const MEDIAN_DAYS = 7;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export type Count = [Date, number];

const middle = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] as number;

function run(
  counts: Count[],
  stop: number,
  minutes: number,
  test: (count: number) => boolean,
) {
  const from = stop - minutes + 1;
  if (from < 0) return false;
  const expected =
    (counts[stop] as Count)[0].getTime() - (minutes - 1) * MINUTE_MS;
  for (let i = from; i <= stop; i++) {
    const [minute, count] = counts[i] as Count;
    if (minute.getTime() !== expected + (i - from) * MINUTE_MS || !test(count))
      return false;
  }
  return true;
}

function mediansByHour(counts: Count[]) {
  const last = counts.at(-1);
  const cutoff = last ? last[0].getTime() - MEDIAN_DAYS * DAY_MS : null;
  const buckets = new Map<number, number[]>();
  for (const [minute, count] of counts) {
    if (cutoff !== null && minute.getTime() < cutoff) continue;
    const hour = minute.getUTCHours();
    buckets.set(hour, [...(buckets.get(hour) ?? []), count]);
  }
  return new Map([...buckets].map(([hour, values]) => [hour, middle(values)]));
}

export function trafficState(counts: Count[]) {
  const medians = mediansByHour(counts);
  for (let i = counts.length - 1; i >= 0; i--) {
    if (run(counts, i, CLEAR_MINUTES, (c) => c >= CLEAR_ABOVE)) return "clear";
    const hour = (counts[i] as Count)[0].getUTCHours();
    if (
      run(counts, i, EMPTY_MINUTES, (c) => c < EMPTY_UNDER) &&
      (medians.get(hour) ?? 0) >= EMPTY_MEDIAN
    ) {
      return "empty";
    }
  }
  return "clear";
}

export function trafficMedian(counts: Count[], hour: number) {
  const last = counts.at(-1);
  if (!last) return null;
  const since = last[0].getTime() - MEDIAN_DAYS * DAY_MS;
  const values = counts.flatMap(([minute, count]) =>
    minute.getTime() >= since && minute.getUTCHours() === hour ? [count] : [],
  );
  return values.length === 0 ? null : middle(values);
}
