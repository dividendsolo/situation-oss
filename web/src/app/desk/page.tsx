import type { Metadata } from "next";
import { loadSituations } from "@/config/situations";
import { getDb } from "@/db/server";
import { BUILD, changelogVersion } from "@/desk/build";
import { rosterFor, streamersFor, stripData, xPausedUntil } from "@/desk/data";
import { utcTime } from "@/desk/format";
import { type Column, deskColumns, sharedIdOf } from "@/desk/lines";
import { DESK_PAGE_TITLE, DESK_TITLE, deskJsonLd } from "@/desk/seo";
import { PanelWire, Strip } from "@/desk/views";
import {
  currentVisitor,
  type GuestQuery,
  guestRequest,
  readerState,
  type Visitor,
} from "@/desk/visitor";
import { guestCopy } from "@/guest-cache/guest";
import { DESK_QUERY_KEYS } from "@/guest-cache/routes";
import { lastKnownStatuses } from "@/youtube/store";
import { AccountMenu } from "./account-menu";
import { remainingSeconds } from "./behaviour/cycle";
import { isMapSurface } from "./behaviour/roster";
import { DeskClient } from "./desk-client";
import { PING_SOUNDS } from "./sounds";
import "./desk.css";
import { siteOrigin } from "@/app/site-head";
import { publicPageMetadata } from "@/seo/page-metadata";

export const dynamic = "force-dynamic";

export const metadata: Metadata = publicPageMetadata({
  path: "/desk",
  title: DESK_PAGE_TITLE,
  description:
    "The desk: every situation on one screen. The wire from X, YouTube live streams, oil prices and the Treasury readings, an hour behind until you sign in.",
});

const SCOPE = (
  <span className="desk-scope" aria-hidden="true">
    <span className="desk-scope-sweep" />
    {[0, 1, 2, 3].map((i) => (
      <span key={i} className={`desk-scope-blip b${i}`} />
    ))}
  </span>
);

const ARROW = (
  <svg
    className="leave-desk-arrow"
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M7 17L17 7" />
    <polyline points="8 7 17 7 17 16" />
  </svg>
);

const FILTER_ICON = (
  <svg
    viewBox="0 0 24 24"
    width="12"
    height="12"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3 5h18M7 12h10M10 19h4" />
  </svg>
);

const CHEVRON = (d: string, size = 12) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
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

const SPEAKER_OFF = (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M11 5 6 9H2v6h4l5 4z" />
    <path d="m22 9-6 6" />
    <path d="m16 9 6 6" />
  </svg>
);

const easternEnd = (at: Date) =>
  at.toLocaleString("en-US", {
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });

function Nav({ visitor }: { visitor: Visitor }) {
  const { person, access } = visitor;
  const lifetime = access.state === "lifetime";
  const subscriber = access.state === "subscription";
  const days = access.state === "free_week" ? access.daysLeft : null;
  return (
    <nav className="desk-nav" aria-label="Desk">
      <a
        className="desk-chip desk-changelog"
        href="/changelog"
        title="What changed lately"
        data-changelog-version={changelogVersion()}
      >
        <span className="desk-dot-label">CHANGELOG</span>{" "}
        <span className="desk-chip-dot" aria-hidden="true" />
      </a>
      <button
        type="button"
        className="desk-icon desk-sound"
        data-desk-bell
        aria-label="Sound: off"
        title="Sound: off"
      >
        {SPEAKER_OFF}
      </button>
      {lifetime && person ? (
        <span
          className="desk-week desk-live"
          title={`Lifetime access with ${person.email}`}
        >
          <span className="desk-dot" aria-hidden="true" />
          <span className="desk-dot-label">LIVE</span>
        </span>
      ) : null}
      {subscriber && person ? (
        <span
          className="desk-week desk-live"
          title={`Subscription with ${person.email}`}
        >
          <span className="desk-dot" aria-hidden="true" />
          <span className="desk-dot-label">LIVE</span>
        </span>
      ) : null}
      {access.state === "free_week" ? (
        <>
          {days !== null && days >= 1 ? (
            <span
              className="desk-week"
              title={
                person?.freeWeekEndsAt
                  ? `Your 7 days live end ${easternEnd(person.freeWeekEndsAt)} ET`
                  : "Your 7 days live"
              }
            >
              <span className="desk-dot" aria-hidden="true" />
              <span className="desk-dot-label">
                LIVE · {days} {days === 1 ? "DAY" : "DAYS"} LEFT
              </span>
            </span>
          ) : null}
          <a className="desk-cta" href="/buy">
            KEEP IT LIVE
          </a>
        </>
      ) : null}
      {person ? null : (
        <a className="desk-chip desk-signin" href="/session/new">
          Sign in
        </a>
      )}
      {person ? (
        <AccountMenu
          person={person}
          access={access}
          tester={visitor.tester}
          viewAs={visitor.viewAs}
        />
      ) : null}
    </nav>
  );
}

const FIRST_ROWS = 8;

const firstFrame = (column: Column | undefined): Column => ({
  visible: (column?.visible ?? []).slice(0, FIRST_ROWS),
  locked: column?.locked ?? [],
});

function GuestBar({ visitor }: { visitor: Visitor }) {
  if (visitor.access.live) return null;
  const over = visitor.access.state === "week_over";
  const lapsed = visitor.person?.access === "subscription";
  return (
    <div className="desk-guest">
      <span className="desk-guest-tag">GUEST DESK · ONE HOUR BEHIND</span>
      {over ? (
        <>
          <span className="desk-guest-note">
            {lapsed
              ? "Your plan has ended. Rows inside the hour are locked."
              : "Your 7 days live are up. Rows inside the hour are locked."}
          </span>
          <a className="desk-cta" href="/buy" data-get-it-live="desk-bar">
            GET IT LIVE
          </a>
        </>
      ) : (
        <>
          <span className="desk-guest-note">
            Every situation on one live map. Rows inside the hour are locked.
          </span>
          <a className="desk-cta" href="/#week" data-get-it-live="desk-bar">
            Get it live
          </a>
        </>
      )}
    </div>
  );
}

export default async function Desk({
  searchParams,
}: {
  searchParams: Promise<GuestQuery>;
}) {
  const query = await searchParams;
  const now = new Date();
  const db = getDb();
  const situations = loadSituations();
  const visitor = await currentVisitor(now);
  const { access } = visitor;
  const [paused, columns, strip, live] = await guestCopy(
    "/desk",
    now,
    await guestRequest(visitor, "GET", query, DESK_QUERY_KEYS),
    () =>
      Promise.all([
        xPausedUntil(db, now),
        deskColumns(db, situations, access, now, sharedIdOf(query.h)),
        stripData(db, now, visitor.person?.id ?? null),
        lastKnownStatuses(db),
      ]),
  );
  const context = { live: access.live, ask: access.ask, now };
  const streamers = streamersFor(access, live);
  const deskUrl = `${siteOrigin()}/desk`;
  return (
    <div
      className={`desk order-pending${access.live ? "" : " guest"}`}
      data-desk
      data-build={BUILD}
      data-full={access.live ? "true" : "false"}
      data-reader-state={readerState(visitor)}
      data-streamers={JSON.stringify(streamers)}
    >
      <header className="desk-mast">
        <div className="desk-brand">
          {visitor.person ? (
            <span className="desk-brand-mark">
              {SCOPE}
              <span className="desk-brand-word">SITUATION</span>
            </span>
          ) : (
            <a href="/home" aria-label="Situation, home">
              {SCOPE}
              <span className="desk-brand-word">SITUATION</span>
            </a>
          )}
          <h1 className="desk-title">{DESK_TITLE}</h1>
        </div>
        <span className="desk-countdown" aria-hidden="true">
          UPDATES IN{" "}
          <span data-desk-countdown>{remainingSeconds(now.getTime())}</span>
        </span>
        <div className="desk-notices">
          <span className="masthead-notice" data-desk-notice hidden />
          <span className="desk-build" data-desk-build hidden>
            NEW BUILD · <span data-desk-build-sha>{BUILD.slice(0, 7)}</span>
          </span>
        </div>
        <Nav visitor={visitor} />
        <span className="desk-shimmer" aria-hidden="true">
          <span />
        </span>
      </header>

      <div className="desk-strip-frame" data-desk-strip>
        <Strip
          groups={strip.groups}
          quotes={strip.quotes}
          down={strip.down}
          now={now}
          tickers={strip.tickers}
        />
      </div>

      <GuestBar visitor={visitor} />

      {paused ? (
        <div className="desk-paused" role="status">
          <span className="desk-paused-tag">{PAUSE_ICON}X WIRE PAUSED</span>
          <span className="desk-paused-note">
            Monthly X budget reached. RSS sources still land. Resumes{" "}
            <b>
              {paused.toLocaleString("en-US", {
                month: "short",
                day: "numeric",
                timeZone: "UTC",
              })}
              , {utcTime(paused).slice(0, 5)}Z
            </b>
            .
          </span>
        </div>
      ) : null}

      <div className="desk-body">
        <main className="desk-grid" data-desk-grid aria-label="Situations">
          {situations.map((situation) => {
            const roster = rosterFor(situation, access, live, streamers);
            const channels = roster.channels;
            const player =
              (access.live || !situation.hasMap) && channels.length > 0;
            const guestDisplay = !player && situation.hasMap;
            const display = guestDisplay ? channels.slice(0, 1) : [];
            const first = channels[0];
            const second = channels[1];
            const clock = situation.clocks[0];
            const videoClass = `panel-video${
              first && isMapSurface(first.url) ? " panel-map" : ""
            }`;
            return (
              <section
                key={situation.key}
                className="panel"
                id={situation.key}
                aria-labelledby={`${situation.key}-title`}
                data-roster={
                  player || guestDisplay ? JSON.stringify(roster) : undefined
                }
              >
                <header className="panel-head">
                  <h2 id={`${situation.key}-title`}>
                    <span className="panel-status" aria-hidden="true" />
                    {situation.name}
                  </h2>
                  {clock ? (
                    <span
                      className="panel-clocks"
                      data-clocks={JSON.stringify([clock])}
                    />
                  ) : null}
                </header>

                <div className="desk-slot">
                  {first && player ? (
                    <div className={videoClass}>
                      <iframe
                        data-src={first.url}
                        title={first.title}
                        loading="lazy"
                        allowFullScreen
                        allow="autoplay; encrypted-media; picture-in-picture"
                        referrerPolicy="strict-origin-when-cross-origin"
                      />
                    </div>
                  ) : guestDisplay && display[0] ? (
                    <div className={videoClass}>
                      <iframe title="The map" loading="lazy" />
                    </div>
                  ) : !access.live && !situation.hasMap ? (
                    <a className="panel-video video-locked" href="/">
                      <span className="live-dot" /> LIVE STREAMS AND MAPS ·
                      SUBSCRIBERS ONLY
                    </a>
                  ) : null}

                  <div className="desk-channel">
                    {first && player ? (
                      <span className="desk-channel-label">
                        <span className="live-badge">
                          <span className="live-dot" />{" "}
                          <span className="desk-dot-label">LIVE</span>
                        </span>
                        <span className="desk-channel-name" data-channel-name>
                          {first.short.toUpperCase()}
                        </span>
                      </span>
                    ) : guestDisplay ? (
                      <span className="desk-channel-label">
                        <span className="live-badge behind">
                          <span className="live-dot" />{" "}
                          <span className="desk-dot-label">1 HR BEHIND</span>
                        </span>
                      </span>
                    ) : null}
                    <span className="desk-tools">
                      {player || guestDisplay ? (
                        <button
                          type="button"
                          className="desk-tool feed-toggle"
                          data-fold
                          {...(guestDisplay ? { "data-fold-display": "" } : {})}
                          title={
                            guestDisplay
                              ? "Wire only (fold the display away)"
                              : "Wire only (fold the video away)"
                          }
                          aria-label={
                            guestDisplay
                              ? "Fold the map away"
                              : "Fold the video away"
                          }
                        >
                          ☰
                        </button>
                      ) : null}
                      <span className="wire-filter">
                        <button
                          type="button"
                          className="desk-tool wire-filter-button"
                          data-filter-button
                          title="Filter this wire by source"
                          aria-label="Filter this wire by source"
                        >
                          {FILTER_ICON}
                        </button>
                        <div
                          className="wire-filter-menu"
                          data-filter-menu
                          hidden
                        />
                      </span>
                      {player ? (
                        <>
                          <button
                            type="button"
                            className="desk-tool video-full"
                            data-fullscreen
                            title="Fullscreen the map or stream (Esc exits)"
                            aria-label="Fullscreen"
                          >
                            ⛶
                          </button>
                          <button
                            type="button"
                            className="desk-tool video-sound"
                            data-video-sound
                            title="Turn this column's sound on"
                          >
                            {SPEAKER_OFF}
                          </button>
                        </>
                      ) : null}
                      {situation.hasMap ? (
                        <a
                          className="desk-tool map-link"
                          href="/map"
                          data-map-link
                          data-map-href="/map"
                          title="Opens the map page: every situation's hits, launches, and airspace, live"
                        >
                          {ARROW}MAP
                        </a>
                      ) : null}
                      {situation.key === "us_debt" ? (
                        <a
                          className="desk-tool clock-link"
                          href="/clock"
                          title="Opens the clock page: the national debt and the deficit, ticking from Treasury's latest releases"
                        >
                          {ARROW}CLOCK
                        </a>
                      ) : null}
                    </span>
                    {player ? (
                      <>
                        <span
                          className="desk-channel-dots"
                          data-channel-dots
                          aria-hidden="true"
                        >
                          {channels.map((channel, i) => (
                            <span
                              key={channel.key}
                              className={i === 0 ? "on" : undefined}
                            />
                          ))}
                        </span>
                        <button
                          type="button"
                          className="desk-tool video-next"
                          data-video-next
                          aria-label={
                            second
                              ? `Next channel: ${second.short.toUpperCase()}`
                              : "Next channel"
                          }
                          title={
                            second
                              ? `Next channel: ${second.short.toUpperCase()}`
                              : "Next channel"
                          }
                          hidden={channels.length < 2}
                        >
                          NEXT {CHEVRON("m9 6 6 6-6 6", 10)}
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>

                <div
                  className="desk-wire-frame"
                  data-wire={situation.key}
                  data-served=""
                >
                  <PanelWire
                    column={firstFrame(columns.get(situation.key))}
                    context={context}
                  />
                </div>
              </section>
            );
          })}
        </main>

        {situations.length > 1 ? (
          <aside
            className="desk-rail"
            data-desk-rail
            aria-label="More situations"
          >
            <button
              type="button"
              className="desk-shift-left"
              aria-label="Previous situations"
              title="Previous situations"
            >
              {CHEVRON("m15 6-6 6 6 6")}
            </button>
            <span className="desk-rail-dots" aria-hidden="true">
              {situations.map((situation, i) => (
                <span
                  key={situation.key}
                  className={i < 3 ? "on" : undefined}
                />
              ))}
            </span>
            <button
              type="button"
              className="desk-shift-right"
              aria-label="More situations"
              title="More situations"
            >
              {CHEVRON("m9 6 6 6-6 6")}
            </button>
          </aside>
        ) : null}
      </div>
      {access.live ? null : (
        <script type="application/ld+json">
          {JSON.stringify(deskJsonLd(deskUrl))}
        </script>
      )}
      <DeskClient sounds={PING_SOUNDS} />
    </div>
  );
}
