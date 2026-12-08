import type { PlaceHit } from "@/map/places-hit";

const DAY_MS = 24 * 60 * 60 * 1000;
const NAMED = 5;

const day = (at: Date) =>
  at.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

const clock = (at: Date) => `${at.toISOString().slice(11, 16)} UTC`;

const listed = (names: string[]) => {
  const shown = names.slice(0, NAMED);
  const rest = names.length - shown.length;
  const tail = rest ? [...shown, `${rest} more`] : shown;
  return tail.length === 1
    ? tail[0]
    : `${tail.slice(0, -1).join(", ")} and ${tail.at(-1)}`;
};

export const updatedOn = (readerAt: Date) =>
  `Updated ${day(readerAt)}, ${clock(readerAt)}`;

const carried = (n: number) => `${n} ${n === 1 ? "line" : "lines"}`;

export function wireNote(
  wire: string,
  lines: { at: Date }[],
  readerAt: Date,
): string {
  const [newest] = lines;
  if (!newest) return `No line on the ${wire} in the last 7 days.`;
  const today = lines.filter(
    (line) => line.at.getTime() > readerAt.getTime() - DAY_MS,
  );
  if (!today.length)
    return `No line on the ${wire} in the last 24 hours; the newest is ${day(newest.at)}, at ${clock(newest.at)}.`;
  return `In the last 24 hours the ${wire} carried ${carried(today.length)}; the newest is ${day(newest.at)}, at ${clock(newest.at)}.`;
}

export function changeNote(week: PlaceHit[], readerAt: Date): string {
  const [last] = week;
  if (!last) return "No place was reported hit in the last 7 days.";
  const today = week.filter(
    (place) => place.at.getTime() > readerAt.getTime() - DAY_MS,
  );
  if (!today.length)
    return `No new place was reported hit in the last 24 hours; the last was ${last.name}, on ${day(last.at)}.`;
  const opening = "In the last 24 hours the wire reported";
  if (today.length === 1)
    return `${opening} 1 place hit: ${last.name}, at ${clock(last.at)}.`;
  return `${opening} ${today.length} places hit: ${listed(today.map((place) => place.name))}. The newest is ${last.name}, at ${clock(last.at)}.`;
}
