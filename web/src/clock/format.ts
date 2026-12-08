import type { ClockReading } from "./readings";

export const SOURCE_URL = "https://fiscaldata.treasury.gov/";

const delimit = (digits: string) =>
  digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export function clockFigure(reading: ClockReading) {
  if (reading.base === null) return "unavailable";
  return tickFigure(reading.base, reading.decimals);
}

export function clockSourceLine(reading: ClockReading) {
  if (reading.source === null) return "";
  return `${reading.source}, ${reading.note ?? reading.released}`;
}

export function clockRate(reading: ClockReading) {
  const rate = reading.perSecond;
  const sign = rate < 0 ? "−" : "+";
  const size = Math.abs(rate);
  const amount =
    size >= 1
      ? delimit(String(Math.round(size)))
      : size === 0
        ? "0.00"
        : size.toFixed(Math.max(2, 1 - Math.floor(Math.log10(size))));
  return `${sign}${reading.unit === "usd" ? "$" : ""}${amount} / SEC`;
}

export function tickFigure(value: number, decimals: number) {
  const rounded =
    decimals > 0 ? value.toFixed(decimals) : Math.round(value).toString();
  return delimit(rounded);
}

export const isoSeconds = (at: Date) =>
  at.toISOString().replace(/\.\d{3}Z$/, "Z");

export function footLines(readings: ClockReading[]) {
  const estimate = readings.find((reading) => reading.estimate)?.estimate;
  return estimate
    ? [
        "Debt figures project the latest Treasury release forward at its rate.",
        `FY${estimate.year} estimates: FY${estimate.pace} pace over 1 Oct to 30 Sep`,
      ]
    : [
        "Each figure is a projection: the latest Treasury release plus its rate since.",
        "Fiscal year to date from 1 Oct",
      ];
}
