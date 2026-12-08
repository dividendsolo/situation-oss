import type { RosterSettings } from "@/config/situations";
import { POST_READ_USD } from "@/x/usage";
import type { RosterLine } from "./lines";
import type { Member } from "./members";
import type { Story } from "./stories";

export const DAY_MS = 24 * 60 * 60 * 1000;

export type WireShare = {
  situation: string;
  lines: number;
  total: number;
  share: number;
};

export type MemberWindow = {
  days: number;
  since: Date;
  daysOnRoster: number | null;
  linesRead: number;
  wired: number;
  linesPerDay: number;
  wireShare: WireShare[];
  costUsd: number | null;
  stories: number;
  firstToBreak: number;
  firstToBreakPerWeek: number;
  exclusives: number;
  exclusivesPerWeek: number;
  quotes: number;
  echoes: number;
  echoShare: number | null;
};

export type Recommendation = "cut" | "keep" | "new" | "sole voice" | "quiet";

export type MemberReview = {
  member: Member;
  firstSeenAt: Date | null;
  daysOnRoster: number | null;
  windows: MemberWindow[];
  judge: MemberWindow;
  soleVoiceOf: string[];
  reasons: string[];
  recommendation: Recommendation;
};

export type RosterScoring = {
  lines: RosterLine[];
  stories: Story[];
  echoes: Map<number, boolean>;
  firstSeen: Map<string, Date>;
  now: Date;
};

const ageDays = (now: Date, firstSeen: Date | null) =>
  firstSeen === null
    ? null
    : Math.round(((now.getTime() - firstSeen.getTime()) / DAY_MS) * 100) / 100;

const round = (value: number) => Math.round(value * 100) / 100;

const round4 = (value: number) => Math.round(value * 10000) / 10000;

function wireTotals(lines: RosterLine[], since: Date) {
  const totals = new Map<string, number>();
  for (const line of lines) {
    if (!line.situation || line.postedAt < since) continue;
    totals.set(line.situation, (totals.get(line.situation) ?? 0) + 1);
  }
  return totals;
}

export function memberWindow(
  member: Member,
  scoring: RosterScoring,
  days: number,
  totals: Map<string, number>,
): MemberWindow {
  const { lines, stories, echoes, firstSeen, now } = scoring;
  const since = new Date(now.getTime() - days * DAY_MS);
  const own = lines.filter(
    (line) => line.memberId === member.id && line.postedAt >= since,
  );
  const wired = own.filter((line) => line.situation !== null);
  const share = new Map<string, number>();
  for (const line of wired) {
    const key = line.situation ?? "";
    share.set(key, (share.get(key) ?? 0) + 1);
  }
  const seen = firstSeen.get(member.id) ?? null;
  const rostered = ageDays(now, seen);
  const onRoster = rostered === null ? null : Math.min(days, rostered);
  const quoted = own.filter((line) => line.quoteText !== null);
  const ownStories = stories.filter(
    (story) =>
      story.lines[0].postedAt >= since &&
      story.lines.some((line) => line.memberId === member.id),
  );
  const broke = ownStories.filter(
    (story) => story.lines[0].memberId === member.id,
  ).length;
  const exclusive = ownStories.filter(
    (story) =>
      new Set(story.lines.map((line) => line.memberId)).size === 1 &&
      story.lines[0].memberId === member.id,
  ).length;
  const echoCount = own.filter((line) => echoes.get(line.id) === true).length;
  const perWeek = (count: number) =>
    onRoster ? round((count / onRoster) * 7) : 0;
  return {
    days,
    since,
    daysOnRoster: onRoster,
    linesRead: own.length,
    wired: wired.length,
    linesPerDay: onRoster ? round(own.length / onRoster) : 0,
    wireShare: [...totals]
      .map(([situation, total]) => ({
        situation,
        lines: share.get(situation) ?? 0,
        total,
        share: total
          ? Math.round(((share.get(situation) ?? 0) / total) * 100) / 100
          : 0,
      }))
      .sort(
        (a, b) => b.lines - a.lines || a.situation.localeCompare(b.situation),
      ),
    costUsd: member.kind === "feed" ? null : round4(own.length * POST_READ_USD),
    stories: ownStories.length,
    firstToBreak: broke,
    firstToBreakPerWeek: perWeek(broke),
    exclusives: exclusive,
    exclusivesPerWeek: perWeek(exclusive),
    quotes: quoted.length,
    echoes: echoCount,
    echoShare: quoted.length ? round(echoCount / quoted.length) : null,
  };
}

function barsFor(member: Member, settings: RosterSettings) {
  return member.kind === "feed"
    ? { exclusivesPerWeek: settings.feedBars.exclusivesPerWeek }
    : member.kind === "x_pinned"
      ? { exclusivesPerWeek: settings.pinnedBars.exclusivesPerWeek }
      : null;
}

export function reasonsFor(
  member: Member,
  judge: MemberWindow,
  settings: RosterSettings,
): string[] {
  const bars = barsFor(member, settings);
  if (bars) {
    if (judge.exclusivesPerWeek < bars.exclusivesPerWeek) {
      return [
        `${judge.exclusivesPerWeek} exclusives/week, bar ${bars.exclusivesPerWeek}/week (${judge.exclusives} exclusives in ${judge.days} days, ${judge.linesRead} lines, ${judge.daysOnRoster} days on the roster)`,
      ];
    }
    return [];
  }
  const reasons: string[] = [];
  if (judge.firstToBreakPerWeek < settings.xBars.firstToBreakPerWeek) {
    reasons.push(
      `first to break ${judge.firstToBreakPerWeek}/week, bar ${settings.xBars.firstToBreakPerWeek}/week (${judge.firstToBreak} in ${judge.days} days, ${judge.linesRead} lines, ${judge.daysOnRoster} days on the roster)`,
    );
  }
  if (
    judge.echoShare !== null &&
    judge.echoShare > settings.xBars.echoShareMax
  ) {
    reasons.push(
      `echo share ${Math.round(judge.echoShare * 100)}% of ${judge.quotes} quotes (bar ${Math.round(settings.xBars.echoShareMax * 100)}%)`,
    );
  }
  return reasons;
}

export function soleVoices(
  lines: RosterLine[],
  since: Date,
): Map<string, string[]> {
  const voices = new Map<string, Set<string>>();
  for (const line of lines) {
    if (!line.situation || line.postedAt < since) continue;
    const set = voices.get(line.situation) ?? new Set<string>();
    set.add(line.memberId);
    voices.set(line.situation, set);
  }
  const sole = new Map<string, string[]>();
  for (const [situation, set] of voices) {
    if (set.size !== 1) continue;
    const id = [...set][0];
    sole.set(id, [...(sole.get(id) ?? []), situation]);
  }
  return sole;
}

export function reviewAll(
  members: Member[],
  scoring: RosterScoring,
  settings: RosterSettings,
): MemberReview[] {
  const { now } = scoring;
  const windows = [...new Set([...settings.windows, settings.judgeDays])].sort(
    (a, b) => a - b,
  );
  const totals = new Map(
    windows.map((days) => [
      days,
      wireTotals(scoring.lines, new Date(now.getTime() - days * DAY_MS)),
    ]),
  );
  const judgeSince = new Date(now.getTime() - settings.judgeDays * DAY_MS);
  const sole = soleVoices(scoring.lines, judgeSince);
  return members.map((member) => {
    const scores = windows.map((days) =>
      memberWindow(member, scoring, days, totals.get(days) ?? new Map()),
    );
    const judge =
      scores.find((score) => score.days === settings.judgeDays) ?? scores[0];
    const firstSeenAt = scoring.firstSeen.get(member.id) ?? null;
    const onRoster = ageDays(now, firstSeenAt);
    const soleVoiceOf = sole.get(member.id) ?? [];
    const reasons =
      onRoster === null || onRoster < settings.graceDays || soleVoiceOf.length
        ? []
        : reasonsFor(member, judge, settings);
    return {
      member,
      firstSeenAt,
      daysOnRoster: onRoster,
      windows: scores,
      judge,
      soleVoiceOf,
      reasons,
      recommendation:
        onRoster === null
          ? ("quiet" as const)
          : onRoster < settings.graceDays
            ? ("new" as const)
            : soleVoiceOf.length
              ? ("sole voice" as const)
              : reasons.length
                ? ("cut" as const)
                : ("keep" as const),
    };
  });
}
