import { esc, lockbox, type WireContext, wireRow } from "@/desk/render";
import type { MapReadings } from "./data";
import type { WireRef } from "./merge";
import { movesData } from "./moves";
import { mergedBoardData, TARGETS } from "./serialize";

const trucksOf = (readings: MapReadings, moves: boolean) =>
  moves
    ? movesData(
        readings.entries.map((entry) => ({
          situation: entry.situation.key,
          board: entry.board,
        })),
      )
    : [];

const LINE_SEPARATORS = /[<>&\u2028\u2029]/g;

const jsonEscape = (c: string) =>
  `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`;

export const scriptJson = (value: unknown) =>
  JSON.stringify(value).replace(LINE_SEPARATORS, jsonEscape);

const LOCK_OPEN =
  '<svg class="lock-open" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.9-1"/></svg>';
const LOCK_CLOSED =
  '<svg class="lock-closed" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const UP =
  '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg>';
const CLOSE =
  '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m6 6 12 12"/><path d="m18 6-12 12"/></svg>';

export function wireCount(readings: MapReadings) {
  return readings.wire.total;
}

export function lockedBySituation(readings: MapReadings) {
  const groups = new Map<string, WireRef[]>();
  for (const row of readings.wire.withheld) {
    const group = groups.get(row.situation);
    if (group) group.push(row);
    else groups.set(row.situation, [row]);
  }
  return [...groups].map(
    ([situation, rows]) => [situation, rows.map((row) => row.line)] as const,
  );
}

export function boardScripts(readings: MapReadings, moves = false) {
  const data = mergedBoardData(
    readings.entries.map((entry) => ({
      situation: entry.situation.key,
      board: entry.board,
    })),
  );
  return [
    ...TARGETS.map(
      (target) =>
        `<script type="application/json" data-map-target="${target}">${scriptJson(data[target])}</script>`,
    ),
    '<script type="application/json" data-map-target="vessels">[]</script>',
    `<script type="application/json" data-map-target="moves">${scriptJson(trucksOf(readings, moves))}</script>`,
    `<script type="application/json" data-map-target="aircraft">${scriptJson(readings.aircraft)}</script>`,
    `<script type="application/json" data-map-target="traffic">${scriptJson(readings.traffic)}</script>`,
    `<script type="application/json" data-map-target="wireCounts">${scriptJson(readings.wire.counts)}</script>`,
  ];
}

export function boardHtml(
  readings: MapReadings,
  context: WireContext,
  {
    build,
    shared,
    moves = false,
  }: { build: string; shared: number | null; moves?: boolean },
) {
  const onTruck = new Set(trucksOf(readings, moves).map((move) => move.id));
  const rows = readings.wire.rows
    .map((row) =>
      wireRow(row.line, context, {
        axios: false,
        place: row.place,
        mapped: row.mapped || onTruck.has(row.line.id),
        shared: row.line.id === shared,
        mediaTitle: "Show over the map",
        situation: row.situation,
        ...(onTruck.has(row.line.id) ? { replay: "", sound: "" } : {}),
      }),
    )
    .join("");
  const boxes = lockedBySituation(readings)
    .map(([situation, locked]) => lockbox(locked, context, situation))
    .join("");
  const empty =
    readings.wire.rows.length === 0 && readings.wire.withheld.length === 0
      ? '<li class="wire-empty">Wire quiet.</li>'
      : "";
  return [
    `<div hidden data-build="${esc(build)}"></div>`,
    ...boardScripts(readings, moves),
    `<h2 class="civ-log-head"><span class="civ-log-title">THE WIRE <span class="civ-log-count">${wireCount(readings)}</span></span>`,
    `<button type="button" class="civ-lock" data-map-target="lock" title="Lock the wire: exploring the map will not scroll it" aria-label="Lock the wire" aria-pressed="false">${LOCK_OPEN}${LOCK_CLOSED}</button>`,
    `<button type="button" class="civ-top" title="Back to the top of the wire" aria-label="Back to the top of the wire">${UP}</button>`,
    `<button type="button" class="civ-wire-close" aria-label="Close the wire">${CLOSE}</button>`,
    '<span class="civ-log-hint">HOVER A MAPPED ROW · THE MAP SLIDES</span></h2>',
    `<ul class="wire civ-wire">${boxes}${empty}${rows}</ul>`,
  ].join("");
}
