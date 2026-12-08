import type { MarketGroup, MarketItem } from "@/config/situations";
import { rowToken } from "@/share/lock";
import { sharePath, tokenQuery } from "@/share/share";
import { TICKER_CAP, tickerItem } from "@/tickers/store";
import { storedTitle, wireTitle } from "@/wire/quote";
import type { Down } from "@/x/state";
import {
  citesAxios,
  LOCKED_LINE,
  quoteChange,
  quoteDirection,
  quotePrice,
  stripStamp,
  utcDay,
  utcTime,
  wireAge,
  wireClock,
} from "./format";
import type { Column, DeskLine } from "./lines";

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export const esc = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);

const HOUR_MS = 60 * 60 * 1000;

export const webUrl = (url: string) => (/^https?:\/\//i.test(url) ? url : "#");

export const mediaPath = (id: number, token: string | null = null) =>
  `/media/${id}${tokenQuery(token)}`;

export type WireContext = {
  live: boolean;
  ask: "start_free_week" | "buy" | "none";
  now: Date;
};

const COPY_ICON =
  '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.7l6.8-3.9M8.6 13.3l6.8 3.9"/></svg>';

const PAUSE_ICON =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M10 5v14"/><path d="M14 5v14"/></svg>';

function titleHtml(line: DeskLine) {
  const { main, quoted } = wireTitle(line);
  if (quoted === null) return esc(main);
  return `${esc(main)}<span class="wire-qt">${esc(quoted)}</span>`;
}

export type RowExtras = {
  axios?: boolean;
  place?: { name: string; lng: number; lat: number } | null;
  mapped?: boolean;
  shared?: boolean;
  mediaTitle?: string;
  replay?: string | null;
  sound?: string | null;
  situation?: string;
};

export function wireRow(
  line: DeskLine,
  { live, now }: WireContext,
  extras: RowExtras = {},
) {
  const { axios = true, place = null, shared = false } = extras;
  const replay = extras.replay ?? line.replay;
  const mapped = place !== null || extras.mapped === true;
  const token = rowToken(
    { id: String(line.id), at: line.postedAt },
    { live, now },
  );
  const classList = [
    axios && citesAxios(storedTitle(line), line.source) ? "wire-axios" : null,
    shared ? "wire-shared" : null,
  ].filter(Boolean);
  const classes = classList.length > 0 ? ` class="${classList.join(" ")}"` : "";
  const where = place
    ? ` data-place="${esc(place.name)}" data-lng="${place.lng}" data-lat="${place.lat}"`
    : "";
  const x = line.source.startsWith("@") ? '<span class="wire-x">𝕏</span> ' : "";
  const updated = line.editedAt
    ? ` <span class="wire-updated">UPDATED ${wireAge(line.editedAt, now)}</span>`
    : "";
  const media =
    line.mediaUrl && live
      ? `<button type="button" class="wire-media" data-media-url="${esc(mediaPath(line.id, token))}" data-media-type="${esc(line.mediaType ?? "")}" title="${esc(extras.mediaTitle ?? "Show in this column's player")}">${line.mediaType === "video" ? "VID" : "IMG"}</button>`
      : "";
  const onMap = mapped
    ? `<span class="wire-onmap"${place ? ` title="${esc(place.name)}"` : ""}><span class="wire-onmap-dot" aria-hidden="true"></span>ON THE MAP</span>`
    : "";
  const sharedTag = shared ? '<span class="wire-sharedtag">SHARED</span>' : "";
  const share = sharePath(String(line.id), token);
  const replayButton =
    replay === null
      ? ""
      : `<button type="button" class="wire-replay" data-replay="${esc(replay)}" title="Play this line on the map again, with the sound">↻ REPLAY</button>`;
  return [
    `<li data-headline-id="${line.id}" data-share-path="${esc(share)}" data-source="${esc(line.source)}" data-published="${Math.floor(line.postedAt.getTime() / 1000)}" data-sound="${esc(extras.sound ?? line.sounds.join(" "))}"${line.fresh ? " data-fresh" : ""}${extras.situation ? ` data-situation="${esc(extras.situation)}"` : ""}${classes}${where}${mapped ? " data-mapped" : ""}>`,
    `<span class="wire-src">${x}<span class="wire-src-name">${esc(line.source)}</span> <span class="wire-clock">${wireClock(line.postedAt)}</span>${updated}${media}${onMap}${sharedTag}</span>`,
    `<a href="${esc(webUrl(line.url))}" target="_blank" rel="noopener">${titleHtml(line)}</a>`,
    `<span class="wire-meta"><button type="button" class="wire-copy" title="Copy a link to this headline" aria-label="Copy a link to this headline">${COPY_ICON}</button>${replayButton}<span class="wire-when">${wireAge(line.postedAt, now)}</span></span>`,
    "</li>",
  ].join("");
}

const pluralUpdates = (count: number) =>
  `${count} ${count === 1 ? "update" : "updates"}`;

export function lockbox(
  locked: DeskLine[],
  { ask, now }: WireContext,
  situation?: string,
) {
  const href = ask === "buy" ? "/buy" : "/#week";
  const rows = locked
    .map(
      (line) =>
        `<li><a class="desk-locked-row" href="${href}" data-get-it-live="locked-row"><span class="wire-src"><span class="wire-src-name desk-locked-blur">${esc(line.source)}</span> <span class="wire-clock">${wireClock(line.postedAt)}</span></span><span class="desk-locked-title" aria-hidden="true">${LOCKED_LINE}</span><span class="wire-meta"><span class="wire-when">${wireAge(line.postedAt, now)}</span></span><span class="desk-cta desk-locked-cta">Get it live</span></a></li>`,
    )
    .join("");
  return `<li class="wire-lockbox desk-lockbox"${situation ? ` data-situation="${esc(situation)}"` : ""}><a class="wire-lockask-link" href="${href}"><span class="wire-lockcard-count">${pluralUpdates(locked.length)} in the last hour</span></a><ul class="desk-locked">${rows}</ul></li>`;
}

export function panelHtml(column: Column, context: WireContext) {
  const hot =
    column.locked.length > 0 ||
    column.visible.some(
      (line) => context.now.getTime() - line.postedAt.getTime() < HOUR_MS,
    );
  const empty =
    column.visible.length === 0 && column.locked.length === 0
      ? '<li class="wire-empty">Wire quiet. No matching headlines right now.</li>'
      : "";
  const locked =
    column.locked.length > 0 ? lockbox(column.locked, context) : "";
  const rows = column.visible.map((line) => wireRow(line, context)).join("");
  return `${hot ? "<div hidden data-hot></div>" : ""}<ul class="wire">${locked}${empty}${rows}</ul>`;
}

export type StripQuote = {
  price: number;
  changePct: number | null;
  lastTime: Date | null;
  fetchedAt: Date;
};

export const MARKET_CLOSED_AFTER_MS = 60 * 60 * 1000;

export function closedDay(
  quote: Pick<StripQuote, "lastTime" | "fetchedAt"> | null,
): string | null {
  if (!quote?.lastTime) return null;
  const sinceLastTrade = quote.fetchedAt.getTime() - quote.lastTime.getTime();
  return sinceLastTrade > MARKET_CLOSED_AFTER_MS
    ? utcDay(quote.lastTime)
    : null;
}

const PIN_ICON =
  '<svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path class="strip-pin-head" d="M9 3h6l-1 7 3 3H7l3-3z"/></svg>';

const NEXT_ICON =
  '<svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';

export const quoteKey = (item: MarketItem) =>
  `${item.source ?? "yahoo"}:${item.symbol}`;

export const MY_TICKERS = "MY TICKERS";

const REMOVE_ICON = "×";

export function tileHtml(
  item: MarketItem,
  quote: StripQuote | null,
  { remove = false }: { remove?: boolean } = {},
) {
  const change = quote?.changePct ?? null;
  const day = closedDay(quote);
  const mark = day
    ? `<span class="tile-day" title="Market closed; last trade ${day}">${day}</span>`
    : "";
  const name = esc(item.symbol);
  const drop = remove
    ? `<button type="button" class="tile-remove" data-ticker="${name}" title="Remove ${name} from MY TICKERS" aria-label="Remove ${name} from MY TICKERS">${REMOVE_ICON}</button>`
    : "";
  return `<div class="tile${remove ? " tile-ticker" : ""}"><span class="tile-label">${esc(item.label)}</span><span class="tile-price">${esc(quotePrice(item, quote?.price ?? null))}</span><span class="tile-change ${quoteDirection(change)}">${esc(quoteChange(change))}</span>${mark}${drop}</div>`;
}

const pinHtml = (group: string) =>
  `<button type="button" class="strip-pin" data-group="${esc(group)}" aria-pressed="false" title="Pin ${esc(group)} so the strip stays on it">${PIN_ICON}<span class="strip-pin-word">PIN</span></button>`;

const nextHtml = (next: string) =>
  `<button type="button" class="strip-next" title="Next group: ${esc(next)}" aria-label="Next group">NEXT ${NEXT_ICON}</button>`;

const updHtml = (asOf: Date | null, now: Date) =>
  asOf
    ? `<span class="strip-upd" title="Oldest quote fetch on the strip; refreshes each 60s cycle">LAST <b>${stripStamp(asOf, now)}</b></span>`
    : "";

const dotsHtml = (names: string[], index: number) =>
  names
    .map((_, j) => `<span${j === index ? ' class="on"' : ""}></span>`)
    .join("");

const editorHtml = (held: number) =>
  held >= TICKER_CAP
    ? ""
    : `<button type="button" class="ticker-plus" title="Add a ticker to MY TICKERS" aria-label="Add a ticker to MY TICKERS">+</button><form class="ticker-add" hidden><input class="ticker-input" type="text" placeholder="AAPL" aria-label="Ticker symbol"/><button type="submit" class="ticker-go">ADD</button></form><span class="ticker-note" role="status"></span>`;

export function myTickersHtml(
  symbols: string[],
  quotes: Map<string, StripQuote>,
  asOf: Date | null,
  now: Date,
  names: string[],
  index: number,
  first: boolean,
) {
  const tiles = symbols
    .map((symbol) =>
      tileHtml(
        tickerItem(symbol),
        quotes.get(quoteKey(tickerItem(symbol))) ?? null,
        { remove: true },
      ),
    )
    .join("");
  const empty =
    symbols.length === 0
      ? '<span class="ticker-empty">No tickers yet.</span>'
      : "";
  const next = names[(index + 1) % names.length] ?? MY_TICKERS;
  return `<div class="strip-page strip-page-tickers" data-group="${MY_TICKERS}"${first ? "" : " hidden"}><div class="strip-group"><span class="strip-group-name">${MY_TICKERS}</span><span class="strip-dots" aria-hidden="true">${dotsHtml(names, index)}</span></div><div class="strip-items">${empty}${tiles}</div><div class="strip-ctl">${pinHtml(MY_TICKERS)}${nextHtml(next)}${updHtml(asOf, now)}${editorHtml(symbols.length)}</div></div>`;
}

export function stripHtml(
  groups: MarketGroup[],
  quotes: Map<string, StripQuote>,
  down: Down | null,
  now: Date,
  tickers: string[] | null = null,
) {
  const times = groups.flatMap((group) =>
    group.items.flatMap((item) => {
      const quote = quotes.get(quoteKey(item));
      return quote ? [quote.fetchedAt.getTime()] : [];
    }),
  );
  const asOf = times.length > 0 ? new Date(Math.min(...times)) : null;
  const names = [
    ...groups.map((group) => group.group),
    ...(tickers ? [MY_TICKERS] : []),
  ];
  const pages = groups
    .map((group, index) => {
      const tiles = group.items
        .map((item) => tileHtml(item, quotes.get(quoteKey(item)) ?? null))
        .join("");
      const next = names[(index + 1) % names.length] ?? group.group;
      return `<div class="strip-page" data-group="${esc(group.group)}"${index > 0 ? " hidden" : ""}><div class="strip-group"><span class="strip-group-name">${esc(group.group.toUpperCase())}</span><span class="strip-dots" aria-hidden="true">${dotsHtml(names, index)}</span></div><div class="strip-items">${tiles}</div><div class="strip-ctl">${pinHtml(group.group)}${nextHtml(next)}${updHtml(asOf, now)}</div></div>`;
    })
    .join("");
  const mine = tickers
    ? myTickersHtml(
        tickers,
        quotes,
        asOf,
        now,
        names,
        names.length - 1,
        groups.length === 0,
      )
    : "";
  return `<div class="desk-strip">${pages}${mine}</div>${down ? downHtml(down) : ""}`;
}

function downHtml(down: Down) {
  const reason = down.reason.toUpperCase();
  const resumes = down.until
    ? `Resumes <b>${utcTime(down.until).slice(0, 5)}Z</b>.`
    : "Retrying every minute.";
  return `<div class="desk-paused" role="status"><span class="desk-paused-tag">${PAUSE_ICON}X WIRE PAUSED</span><span class="desk-paused-note">${esc(reason)} · SINCE ${utcTime(down.since).slice(0, 5)}Z. RSS sources still land. ${resumes}</span></div>`;
}
