import type { EmbedCheck, EmbedReport } from "./check";

export const OK = 0;
export const BROKEN = 1;

const statusOf = (check: EmbedCheck) =>
  check.status === null ? (check.error ?? "no answer") : String(check.status);

export function renderLines(report: EmbedReport): string {
  return [
    ...report.broken.map(
      (check) => `${statusOf(check)} ${check.url} (${check.label})`,
    ),
    `checked ${report.checked} embeds, ${report.broken.length} broken`,
  ].join("\n");
}

export function renderJson(report: EmbedReport): string {
  return JSON.stringify(report);
}

export const exitCode = (report: EmbedReport) =>
  report.broken.length > 0 ? BROKEN : OK;
