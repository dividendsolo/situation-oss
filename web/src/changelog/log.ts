import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parse } from "yaml";
import { situationsConfigPath } from "@/config/situations";

export type Release = { day: string; entries: string[] };

export const changelogPath = join(
  dirname(situationsConfigPath),
  "changelog.yml",
);

const dayOf = (date: unknown) =>
  date instanceof Date
    ? date.toISOString().slice(0, 10)
    : String(date).slice(0, 10);

export function parseChangelog(text: string): Release[] {
  const log = (parse(text) ?? []) as { date: unknown; entries?: unknown[] }[];
  return log.map((release) => ({
    day: dayOf(release.date),
    entries: (release.entries ?? []).map(String),
  }));
}

export const readChangelog = (path = changelogPath) =>
  parseChangelog(readFileSync(path, "utf8"));

export const entryCount = (count: number) =>
  `${count} ${count === 1 ? "ENTRY" : "ENTRIES"}`;
