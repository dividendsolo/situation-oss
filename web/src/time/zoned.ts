export function zonedParts(at: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    })
      .formatToParts(at)
      .map((part) => [part.type, Number(part.value)]),
  );
  return parts as Record<
    "year" | "month" | "day" | "hour" | "minute" | "second",
    number
  >;
}

export function zonedAt(
  year: number,
  month: number,
  day: number,
  hour: number,
  timeZone: string,
) {
  const guess = Date.UTC(year, month - 1, day, hour);
  const p = zonedParts(new Date(guess), timeZone);
  const offset =
    Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - guess;
  return new Date(guess - offset);
}

export const zonedMidnight = (
  year: number,
  month: number,
  day: number,
  timeZone: string,
) => zonedAt(year, month, day, 0, timeZone);
