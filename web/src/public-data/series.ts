import type { Dataset } from "./datasets";

export const DAY_MS = 24 * 60 * 60 * 1000;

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

export const utcDayKey = (at: Date) => at.toISOString().slice(0, 10);

export const utcHourKey = (at: Date) => `${at.toISOString().slice(0, 13)}:00Z`;

export const stamp = (at: Date) =>
  `${at.toISOString().slice(0, 16).replace("T", " ")} UTC`;

export function dayLabel(key: string) {
  const [, month, day] = key.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]}`;
}

export function hourLabel(key: string) {
  return `${dayLabel(key.slice(0, 10))} ${key.slice(11, 16)}`;
}

export function toLabel(dataset: Dataset) {
  const at = dataset.to;
  if (!at) return null;
  if (dataset.keyColumn === "day_utc") return utcDayKey(at);
  if (dataset.keyColumn === "hour_utc") {
    return `${utcDayKey(at)} ${utcHourKey(at).slice(11, 16)} UTC`;
  }
  return stamp(at);
}

const csvField = (value: string) =>
  /[",\r\n]/.test(value) || value.trim() !== value
    ? `"${value.replaceAll('"', '""')}"`
    : value;

export function csvFor(dataset: Dataset) {
  const rows = dataset.points.map(
    (point) => `${csvField(point.key)},${point.value}`,
  );
  return `${[`${csvField(dataset.keyColumn)},${csvField(dataset.unit)}`, ...rows].join("\n")}\n`;
}

export const csvName = (slug: string) => `situation-${slug}.csv`;
