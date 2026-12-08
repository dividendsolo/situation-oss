import type { MarketGroup } from "@/config/situations";
import { rowToken } from "@/share/lock";
import { sharePath } from "@/share/share";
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
  utcTime,
  wireAge,
  wireClock,
} from "./format";
import type { Column, DeskLine } from "./lines";
import {
  closedDay,
  MY_TICKERS,
  mediaPath,
  quoteKey,
  type RowExtras,
  type StripQuote,
  type WireContext,
  webUrl,
} from "./render";

const HOUR_MS = 60 * 60 * 1000;

const COPY_ICON = (
  <svg
    viewBox="0 0 24 24"
    width="12"
    height="12"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="18" cy="5" r="3" />
    <circle cx="6" cy="12" r="3" />
    <circle cx="18" cy="19" r="3" />
    <path d="M8.6 10.7l6.8-3.9M8.6 13.3l6.8 3.9" />
  </svg>
);

const PAUSE_ICON = (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M10 5v14" />
    <path d="M14 5v14" />
  </svg>
);

const PIN_ICON = (
  <svg
    viewBox="0 0 24 24"
    width="11"
    height="11"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 17v5" />
    <path className="strip-pin-head" d="M9 3h6l-1 7 3 3H7l3-3z" />
  </svg>
);

const NEXT_ICON = (
  <svg
    viewBox="0 0 24 24"
    width="11"
    height="11"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m9 6 6 6-6 6" />
  </svg>
);

function Title({ line }: { line: DeskLine }) {
  const { main, quoted } = wireTitle(line);
  if (quoted === null) return <>{main}</>;
  return (
    <>
      {main}
      <span className="wire-qt">{quoted}</span>
    </>
  );
}

export function WireRow({
  line,
  context: { live, now },
  extras = {},
}: {
  line: DeskLine;
  context: WireContext;
  extras?: RowExtras;
}) {
  const { axios = true, place = null, shared = false } = extras;
  const replay = extras.replay ?? line.replay;
  const mapped = place !== null || extras.mapped === true;
  const classes = [
    axios && citesAxios(storedTitle(line), line.source) ? "wire-axios" : null,
    shared ? "wire-shared" : null,
  ]
    .filter(Boolean)
    .join(" ");
  const token = rowToken(
    { id: String(line.id), at: line.postedAt },
    { live, now },
  );
  const share = sharePath(String(line.id), token);
  return (
    <li
      data-headline-id={line.id}
      data-share-path={share}
      data-source={line.source}
      data-published={Math.floor(line.postedAt.getTime() / 1000)}
      data-sound={extras.sound ?? line.sounds.join(" ")}
      {...(line.fresh ? { "data-fresh": "" } : {})}
      {...(extras.situation ? { "data-situation": extras.situation } : {})}
      className={classes || undefined}
      {...(place
        ? {
            "data-place": place.name,
            "data-lng": place.lng,
            "data-lat": place.lat,
          }
        : {})}
      {...(mapped ? { "data-mapped": "" } : {})}
    >
      <span className="wire-src">
        {line.source.startsWith("@") ? (
          <>
            <span className="wire-x">𝕏</span>{" "}
          </>
        ) : null}
        <span className="wire-src-name">{line.source}</span>{" "}
        <span className="wire-clock">{wireClock(line.postedAt)}</span>
        {line.editedAt ? (
          <>
            {" "}
            <span className="wire-updated">
              UPDATED {wireAge(line.editedAt, now)}
            </span>
          </>
        ) : null}
        {line.mediaUrl && live ? (
          <button
            type="button"
            className="wire-media"
            data-media-url={mediaPath(line.id, token)}
            data-media-type={line.mediaType ?? ""}
            title={extras.mediaTitle ?? "Show in this column's player"}
          >
            {line.mediaType === "video" ? "VID" : "IMG"}
          </button>
        ) : null}
        {mapped ? (
          <span className="wire-onmap" title={place ? place.name : undefined}>
            <span className="wire-onmap-dot" aria-hidden="true" />
            ON THE MAP
          </span>
        ) : null}
        {shared ? <span className="wire-sharedtag">SHARED</span> : null}
      </span>
      <a href={webUrl(line.url)} target="_blank" rel="noopener">
        <Title line={line} />
      </a>
      <span className="wire-meta">
        <button
          type="button"
          className="wire-copy"
          title="Copy a link to this headline"
          aria-label="Copy a link to this headline"
        >
          {COPY_ICON}
        </button>
        {replay !== null ? (
          <button
            type="button"
            className="wire-replay"
            data-replay={replay}
            title="Play this line on the map again, with the sound"
          >
            ↻ REPLAY
          </button>
        ) : null}
        <span className="wire-when">{wireAge(line.postedAt, now)}</span>
      </span>
    </li>
  );
}

const pluralUpdates = (count: number) =>
  `${count} ${count === 1 ? "update" : "updates"}`;

export function Lockbox({
  locked,
  context: { ask, now },
  situation,
}: {
  locked: DeskLine[];
  context: WireContext;
  situation?: string;
}) {
  const href = ask === "buy" ? "/buy" : "/#week";
  return (
    <li
      className="wire-lockbox desk-lockbox"
      {...(situation ? { "data-situation": situation } : {})}
    >
      <a className="wire-lockask-link" href={href}>
        <span className="wire-lockcard-count">
          {`${pluralUpdates(locked.length)} in the last hour`}
        </span>
      </a>
      <ul className="desk-locked">
        {locked.map((line) => (
          <li key={line.id}>
            <a
              className="desk-locked-row"
              href={href}
              data-get-it-live="locked-row"
            >
              <span className="wire-src">
                <span className="wire-src-name desk-locked-blur">
                  {line.source}
                </span>{" "}
                <span className="wire-clock">{wireClock(line.postedAt)}</span>
              </span>
              <span className="desk-locked-title" aria-hidden="true">
                {LOCKED_LINE}
              </span>
              <span className="wire-meta">
                <span className="wire-when">{wireAge(line.postedAt, now)}</span>
              </span>
              <span className="desk-cta desk-locked-cta">Get it live</span>
            </a>
          </li>
        ))}
      </ul>
    </li>
  );
}

export function PanelWire({
  column,
  context,
}: {
  column: Column;
  context: WireContext;
}) {
  const hot =
    column.locked.length > 0 ||
    column.visible.some(
      (line) => context.now.getTime() - line.postedAt.getTime() < HOUR_MS,
    );
  return (
    <>
      {hot ? <div hidden data-hot="" /> : null}
      <ul className="wire">
        {column.locked.length > 0 ? (
          <Lockbox locked={column.locked} context={context} />
        ) : null}
        {column.visible.length === 0 && column.locked.length === 0 ? (
          <li className="wire-empty">
            Wire quiet. No matching headlines right now.
          </li>
        ) : null}
        {column.visible.map((line) => (
          <WireRow key={line.id} line={line} context={context} />
        ))}
      </ul>
    </>
  );
}

function Paused({ down }: { down: Down }) {
  const reason = down.reason.toUpperCase();
  return (
    <div className="desk-paused" role="status">
      <span className="desk-paused-tag">{PAUSE_ICON}X WIRE PAUSED</span>
      <span className="desk-paused-note">
        {`${reason} · SINCE ${utcTime(down.since).slice(0, 5)}Z. RSS sources still land. `}
        {down.until ? (
          <>
            Resumes <b>{utcTime(down.until).slice(0, 5)}Z</b>.
          </>
        ) : (
          "Retrying every minute."
        )}
      </span>
    </div>
  );
}

export function Strip({
  groups,
  quotes,
  down,
  now,
  tickers = null,
}: {
  groups: MarketGroup[];
  quotes: Map<string, StripQuote>;
  down: Down | null;
  now: Date;
  tickers?: string[] | null;
}) {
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
  const dots = (index: number) =>
    names.map((other, j) => (
      <span key={other} className={j === index ? "on" : undefined} />
    ));
  const upd = asOf ? (
    <span
      className="strip-upd"
      title="Oldest quote fetch on the strip; refreshes each 60s cycle"
    >
      LAST <b>{stripStamp(asOf, now)}</b>
    </span>
  ) : null;
  return (
    <>
      <div className="desk-strip">
        {groups.map((group, index) => {
          const next = names[(index + 1) % names.length] ?? group.group;
          return (
            <div
              key={group.group}
              className="strip-page"
              data-group={group.group}
              hidden={index > 0}
            >
              <div className="strip-group">
                <span className="strip-group-name">
                  {group.group.toUpperCase()}
                </span>
                <span className="strip-dots" aria-hidden="true">
                  {dots(index)}
                </span>
              </div>
              <div className="strip-items">
                {group.items.map((item) => {
                  const quote = quotes.get(quoteKey(item)) ?? null;
                  const change = quote?.changePct ?? null;
                  const day = closedDay(quote);
                  return (
                    <div key={quoteKey(item)} className="tile">
                      <span className="tile-label">{item.label}</span>
                      <span className="tile-price">
                        {quotePrice(item, quote?.price ?? null)}
                      </span>
                      <span className={`tile-change ${quoteDirection(change)}`}>
                        {quoteChange(change)}
                      </span>
                      {day ? (
                        <span
                          className="tile-day"
                          title={`Market closed; last trade ${day}`}
                        >
                          {day}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              <div className="strip-ctl">
                <button
                  type="button"
                  className="strip-pin"
                  data-group={group.group}
                  aria-pressed="false"
                  title={`Pin ${group.group} so the strip stays on it`}
                >
                  {PIN_ICON}
                  <span className="strip-pin-word">PIN</span>
                </button>
                <button
                  type="button"
                  className="strip-next"
                  title={`Next group: ${next}`}
                  aria-label="Next group"
                >
                  NEXT {NEXT_ICON}
                </button>
                {upd}
              </div>
            </div>
          );
        })}
        {tickers ? (
          <div
            className="strip-page strip-page-tickers"
            data-group={MY_TICKERS}
            hidden={groups.length > 0}
          >
            <div className="strip-group">
              <span className="strip-group-name">{MY_TICKERS}</span>
              <span className="strip-dots" aria-hidden="true">
                {dots(names.length - 1)}
              </span>
            </div>
            <div className="strip-items">
              {tickers.length === 0 ? (
                <span className="ticker-empty">No tickers yet.</span>
              ) : null}
              {tickers.map((symbol) => {
                const item = tickerItem(symbol);
                const quote = quotes.get(quoteKey(item)) ?? null;
                const change = quote?.changePct ?? null;
                const day = closedDay(quote);
                return (
                  <div key={symbol} className="tile tile-ticker">
                    <span className="tile-label">{symbol}</span>
                    <span className="tile-price">
                      {quotePrice(item, quote?.price ?? null)}
                    </span>
                    <span className={`tile-change ${quoteDirection(change)}`}>
                      {quoteChange(change)}
                    </span>
                    {day ? (
                      <span
                        className="tile-day"
                        title={`Market closed; last trade ${day}`}
                      >
                        {day}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="tile-remove"
                      data-ticker={symbol}
                      title={`Remove ${symbol} from MY TICKERS`}
                      aria-label={`Remove ${symbol} from MY TICKERS`}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="strip-ctl">
              <button
                type="button"
                className="strip-pin"
                data-group={MY_TICKERS}
                aria-pressed="false"
                title={`Pin ${MY_TICKERS} so the strip stays on it`}
              >
                {PIN_ICON}
                <span className="strip-pin-word">PIN</span>
              </button>
              <button
                type="button"
                className="strip-next"
                title={`Next group: ${names[0] ?? MY_TICKERS}`}
                aria-label="Next group"
              >
                NEXT {NEXT_ICON}
              </button>
              {upd}
              {tickers.length < TICKER_CAP ? (
                <>
                  <button
                    type="button"
                    className="ticker-plus"
                    title="Add a ticker to MY TICKERS"
                    aria-label="Add a ticker to MY TICKERS"
                  >
                    +
                  </button>
                  <form className="ticker-add" hidden>
                    <input
                      className="ticker-input"
                      type="text"
                      placeholder="AAPL"
                      aria-label="Ticker symbol"
                    />
                    <button type="submit" className="ticker-go">
                      ADD
                    </button>
                  </form>
                  <span className="ticker-note" role="status" />
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
      {down ? <Paused down={down} /> : null}
    </>
  );
}
