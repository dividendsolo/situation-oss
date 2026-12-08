import {
  loadRosterSettings,
  loadSituations,
  type RosterSettings,
  type Situation,
} from "@/config/situations";
import { jevAddsInformation, jevClient, type SameStory } from "@/daily/jev";
import type { AnyDatabase } from "@/db/database";
import { type AddsInformation, echoFlags } from "./echo";
import {
  memberFirstSeen,
  placesFor,
  type RosterLine,
  rosterLines,
} from "./lines";
import { type Member, rosterMembers } from "./members";
import {
  DAY_MS,
  type MemberReview,
  type MemberWindow,
  reviewAll,
} from "./score";
import { groupStories, type Story } from "./stories";

export type LineSample = {
  id: number;
  title: string;
  source: string;
  situation: string | null;
  postedAt: string;
};

export type MemberReport = {
  id: string;
  label: string;
  kind: Member["kind"];
  situations: string[];
  firstSeenAt: string | null;
  daysOnRoster: number | null;
  recommendation: MemberReview["recommendation"];
  soleVoiceOf: string[];
  reasons: string[];
  windows: MemberWindow[];
  judge: MemberWindow;
  samples: { wire: LineSample[]; echoes: LineSample[] };
};

export type RosterReport = {
  generatedAt: string;
  settings: RosterSettings;
  members: MemberReport[];
  flagged: string[];
};

export const SAMPLE_LINES = 5;

export type ReportInputs = {
  db: AnyDatabase;
  now: Date;
  settings?: RosterSettings;
  members?: Member[];
  situations?: Situation[];
  sameStory?: SameStory;
  addsInformation?: AddsInformation;
};

const sample = (line: RosterLine): LineSample => ({
  id: line.id,
  title: line.title,
  source: line.source,
  situation: line.situation,
  postedAt: line.postedAt.toISOString(),
});

export async function buildReport({
  db,
  now,
  settings = loadRosterSettings(),
  members = rosterMembers(),
  situations = loadSituations(),
  sameStory = jevClient(process.env.AI_GATEWAY_API_KEY),
  addsInformation = jevAddsInformation(process.env.AI_GATEWAY_API_KEY),
}: ReportInputs): Promise<RosterReport> {
  const days = Math.max(...settings.windows, settings.judgeDays);
  const lines = await rosterLines(
    db,
    members,
    situations,
    new Date(now.getTime() - days * DAY_MS),
    now,
  );
  const firstSeen = await memberFirstSeen(db, members);
  const stories: Story[] = await groupStories(lines, {
    sameStory,
    windowMs: settings.storyWindowMinutes * 60 * 1000,
    areaKm: settings.sameAreaKm,
  });
  const echoes = await echoFlags(lines, (line) => placesFor(line.situation), {
    maxWords: settings.echoMaxWords,
    addsInformation,
  });
  const reviews = reviewAll(
    members,
    { lines, stories, echoes, firstSeen, now },
    settings,
  );
  const byMember = new Map<string, RosterLine[]>();
  for (const line of lines) {
    byMember.set(line.memberId, [...(byMember.get(line.memberId) ?? []), line]);
  }
  const reports = reviews.map((review) => {
    const own = (byMember.get(review.member.id) ?? []).filter(
      (line) => line.postedAt >= review.judge.since,
    );
    const newest = (rows: RosterLine[]) =>
      rows
        .slice()
        .sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime())
        .slice(0, SAMPLE_LINES)
        .map(sample);
    return {
      id: review.member.id,
      label: review.member.label,
      kind: review.member.kind,
      situations: review.member.situations,
      firstSeenAt: review.firstSeenAt?.toISOString() ?? null,
      daysOnRoster: review.daysOnRoster,
      recommendation: review.recommendation,
      soleVoiceOf: review.soleVoiceOf,
      reasons: review.reasons,
      windows: review.windows,
      judge: review.judge,
      samples: {
        wire: newest(own.filter((line) => line.situation !== null)),
        echoes: newest(own.filter((line) => echoes.get(line.id) === true)),
      },
    };
  });
  return {
    generatedAt: now.toISOString(),
    settings,
    members: reports,
    flagged: reports
      .filter((report) => report.recommendation === "cut")
      .map((report) => report.id),
  };
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

const kebab = (value: string) => value.replace(/_/g, " ");

function barLine(settings: RosterSettings) {
  return [
    `X global: first to break >= ${settings.xBars.firstToBreakPerWeek}/week and echo share <= ${Math.round(settings.xBars.echoShareMax * 100)}%`,
    `feeds: >= ${settings.feedBars.exclusivesPerWeek} exclusive/week`,
    `pinned: >= ${settings.pinnedBars.exclusivesPerWeek} exclusive/week`,
  ].join("; ");
}

const wireShareText = (window: MemberWindow) => {
  const posted = window.wireShare.filter((share) => share.lines > 0);
  if (posted.length === 0) return "-";
  return posted
    .map(
      (share) =>
        `${share.situation} ${percent(share.share)} (${share.lines}/${share.total})`,
    )
    .join(", ");
};

function memberRow(report: MemberReport, window: MemberWindow) {
  const onRoster =
    report.daysOnRoster === null ? "no lines" : `${report.daysOnRoster}d`;
  const cells = [
    report.label,
    kebab(report.kind),
    onRoster,
    `${window.days}d`,
    `${window.linesRead}`,
    `${window.wired}`,
    `${window.linesPerDay}/day`,
    wireShareText(window),
    `${window.firstToBreak}`,
    `${window.exclusives}`,
    window.echoShare === null
      ? "-"
      : `${percent(window.echoShare)} (${window.quotes})`,
    window.costUsd === null ? "-" : `$${window.costUsd.toFixed(2)}`,
    report.recommendation,
  ];
  return `| ${cells.join(" | ")} |`;
}

function exemptNotes(member: MemberReport, settings: RosterSettings) {
  const notes: string[] = [];
  if (member.recommendation === "new") {
    notes.push(
      `${member.daysOnRoster ?? 0} days on the roster, under the ${settings.graceDays}-day grace period`,
    );
  }
  if (member.soleVoiceOf.length) {
    notes.push(`only voice in ${member.soleVoiceOf.join(", ")}`);
  }
  return notes;
}

export function renderMarkdown(report: RosterReport): string {
  const { settings } = report;
  const head = [
    `# Roster review — ${report.generatedAt}`,
    "",
    `${report.members.length} members. Judge window ${settings.judgeDays} days, grace period ${settings.graceDays} days, story window ${settings.storyWindowMinutes} minutes, echo comment max ${settings.echoMaxWords} words.`,
    "",
    `Bars: ${barLine(settings)}.`,
    "",
    "| member | kind | on roster | window | lines | wired | per day | wire share | broke | excl | echo share (quotes) | X cost | verdict |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  const rows = report.members.flatMap((member) =>
    member.windows.map((window) => memberRow(member, window)),
  );
  const flagged = report.members.filter(
    (member) => member.recommendation === "cut",
  );
  const sections = flagged.flatMap((member) => [
    "",
    `## ${member.label} — cut`,
    "",
    ...member.reasons.map((reason) => `- ${reason}`),
    "",
    `- on the roster since ${member.firstSeenAt ?? "no lines"} (${member.daysOnRoster ?? "-"} days)`,
    ...member.windows.map(
      (window) =>
        `- ${window.days} days: ${window.linesRead} lines, ${window.wired} on a wire, ${window.firstToBreak} first to break, ${window.exclusives} exclusive${window.exclusives === 1 ? "" : "s"}, echo share ${window.echoShare === null ? "no quotes" : `${percent(window.echoShare)} of ${window.quotes} quotes`}, ${window.costUsd === null ? "no X cost" : `$${window.costUsd.toFixed(2)} of X reads`}`,
    ),
    `- wire share (${member.judge.days} days): ${wireShareText(member.judge)}`,
    "",
    "Last lines on the wire:",
    "",
    ...(member.samples.wire.length
      ? member.samples.wire.map(
          (line) => `- ${line.postedAt} ${line.situation}: ${line.title}`,
        )
      : ["- none"]),
    "",
    "Echoes:",
    "",
    ...(member.samples.echoes.length
      ? member.samples.echoes.map((line) => `- ${line.postedAt} ${line.title}`)
      : ["- none"]),
    "",
    `Recommendation: cut ${member.label} — ${member.reasons.join("; ")}. James makes the call.`,
  ]);
  const exempt = report.members.filter(
    (member) =>
      member.recommendation === "sole voice" || member.recommendation === "new",
  );
  const exemptSection = exempt.length
    ? [
        "",
        "## Not judged",
        "",
        ...exempt.map(
          (member) =>
            `- ${member.label}: ${member.recommendation} (${exemptNotes(member, settings).join("; ")})`,
        ),
      ]
    : [];
  return [...head, ...rows, ...sections, ...exemptSection].join("\n");
}

export function renderJson(report: RosterReport): string {
  return JSON.stringify(report, null, 2);
}
