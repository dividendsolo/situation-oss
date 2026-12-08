import type { IssuedDay } from "./archive";

export const NEARBY_ISSUES = 2;
export const SHARING_ISSUES = 3;

const situationsOf = (issue: IssuedDay) =>
  new Set(issue.sections.map(({ situation }) => situation));

const indexOf = (archive: IssuedDay[], day: string) =>
  archive.findIndex((issue) => issue.day === day);

export function nearbyIssues(
  archive: IssuedDay[],
  day: string,
  { span = NEARBY_ISSUES } = {},
): IssuedDay[] {
  const at = indexOf(archive, day);
  if (at < 0) return [];
  const nearby: IssuedDay[] = [];
  for (let distance = 1; distance <= span; distance += 1) {
    for (const other of [at - distance, at + distance]) {
      const issue = archive[other];
      if (issue) nearby.push(issue);
    }
  }
  return nearby.sort((one, other) => one.day.localeCompare(other.day));
}

export function sharingIssues(
  archive: IssuedDay[],
  day: string,
  { span = NEARBY_ISSUES, limit = SHARING_ISSUES } = {},
): IssuedDay[] {
  const at = indexOf(archive, day);
  if (at < 0) return [];
  const own = situationsOf(archive[at]);
  return archive
    .map((issue, other) => ({ issue, other }))
    .filter(
      ({ issue, other }) =>
        other !== at &&
        Math.abs(other - at) > span &&
        issue.sections.some(({ situation }) => own.has(situation)),
    )
    .sort(
      (one, other) =>
        Math.abs(one.other - at) - Math.abs(other.other - at) ||
        one.other - other.other,
    )
    .slice(0, limit)
    .map(({ issue }) => issue);
}
