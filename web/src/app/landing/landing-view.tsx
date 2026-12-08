import Link from "next/link";
import { AUTHOR_NAME, AUTHOR_PATH, FOUNDER_SENTENCE } from "@/about/author";
import { loadContactEmail, type Situation } from "@/config/situations";
import type { Visitor } from "@/desk/visitor";
import { zoneTime } from "@/landing/clock";
import { LANDING_FAQ } from "@/landing/faq";
import {
  countedDay,
  siteRef,
  siteStamp,
  type TapeEntry,
  type Teaser,
  WEEK_ERRORS,
  type WireCount,
  weekMode,
} from "@/landing/landing";
import type { Monitor } from "@/landing/monitor";
import { MCP_PATH } from "@/mcp/copy";
import { knownCheckoutAlert } from "@/polar/alerts";
import { LIVE_PAGES, SEARCH_PAGES } from "@/search-pages/pages";
import { MAX_PASSWORD, MIN_PASSWORD } from "@/session/sign-in";
import { VS_PAGES } from "@/vs/pages";
import { AccountMenu } from "../desk/account-menu";
import { LandingBehaviour } from "./landing-client";

export type Query = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

function Mark() {
  return (
    <svg
      className="site-mark"
      width={20}
      height={20}
      viewBox="0 0 48 48"
      aria-hidden="true"
    >
      <circle
        cx="24"
        cy="24"
        r="21"
        fill="none"
        stroke="#5b616a"
        strokeWidth="3"
      />
      <circle
        cx="24"
        cy="24"
        r="12"
        fill="none"
        stroke="#5b616a"
        strokeWidth="3"
      />
      <path d="M24 24 L24 3 A21 21 0 0 1 45 24 Z" fill="#f5b842" />
      <circle cx="24" cy="24" r="3" fill="#e8eaed" />
    </svg>
  );
}

function Arrow({ size = 20 }: { size?: number }) {
  return (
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
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

function Ticks() {
  return (
    <>
      <span className="site-tick tl" aria-hidden="true" />
      <span className="site-tick tr" aria-hidden="true" />
      <span className="site-tick bl" aria-hidden="true" />
      <span className="site-tick br" aria-hidden="true" />
    </>
  );
}

const CELLS: [string, string, string][] = [
  [
    "A · The map",
    "The conflict map, drawn once",
    "Arcs, hits, sorties, closed airspace, outages, zones, a heat glow of the week. Day and night from the real sun.",
  ],
  [
    "B · The wire",
    "Each headline lands on its own situation's wire",
    "RSS plus a hand-picked X roster. Keywords put each line on the right situation's wire. Share any line.",
  ],
  [
    "C · The sound",
    "Hear it before you read it",
    "Launch, explosion, jets, clashes, jamming: each event has its own sound. Off until you turn it on.",
  ],
];

const pointsFor = (situations: number): [string, string][] => [
  [
    "THE DESK",
    `${situations} situations side by side: the X roster, live news, oil prices and the Treasury.`,
  ],
  ["THE MAP", "Launches, hits and closures play out where they happen."],
  ["THE WIRE", "Point at a headline and the map slides to its event."],
  ["THE SOUND", "Hear it the moment something new lands."],
];

const STEPS = [
  "Open the live map - free, one hour behind.",
  "Put in your email - the desk goes live for 7 days.",
  "Point at a headline - the map slides to the event.",
];

const WIRE_NOTE = "Each line names its source and its age.";

const RISK_REVERSAL = "No card. Unsubscribe in one click.";

const EMAIL_INPUT = {
  type: "email",
  name: "email_address",
  placeholder: "your@email.com",
  required: true,
  className: "site-input",
  autoCapitalize: "none",
  autoCorrect: "off",
  spellCheck: false,
} as const;

const PAIN =
  "Bouncing between tabs. Sifting through hot takes. Hearing it late.";

const REVIEW = {
  quote:
    "its transparent source attribution and rapid refresh cycle render it a viable addition to the preliminary stages of an open-source intelligence collection architecture.",
  author: "Giuliano Bifolchi",
  publication: "SpecialEurasia",
  url: "https://www.specialeurasia.com/2026/11/13/osint-tools-situation-platform/",
};

const SHARE_LINE = "Every situation on one live map.";

const PROOF_STILL = {
  src: "/desk-still.jpg",
  width: 1200,
  height: 750,
  taken: "9 Nov 2026 01:28 UTC",
  shows: "three situations side by side",
  alt: "The desk, three situations side by side: the Strait of Hormuz, Ukraine and Russia, and US debt, every line with its source, its filing time and its age.",
};

const shareHref = (site: string) =>
  `https://x.com/intent/post?text=${encodeURIComponent(SHARE_LINE)}&url=${encodeURIComponent(`${site}/?utm_source=x&utm_medium=share&utm_campaign=landing-footer`)}`;

export type LandingProps = {
  query: Query;
  now: Date;
  visitor: Visitor;
  situations: Situation[];
  tape: TapeEntry[];
  teasers: Teaser[];
  monitor: Monitor | null;
  wire: WireCount | null;
  flashEmail: string;
  flashAlert: string;
  site: string;
};

export function LandingView({
  query,
  now,
  visitor,
  situations,
  tape,
  teasers,
  monitor,
  wire,
  flashEmail,
  flashAlert,
  site,
}: LandingProps) {
  const clocks = situations.flatMap((s) => s.clocks.slice(0, 1));
  const ref = siteRef(now);
  const errorKey = one(query.error);
  const errorAlert = errorKey ? (WEEK_ERRORS[errorKey] ?? null) : null;
  const alert = errorAlert ?? knownCheckoutAlert(flashAlert);
  const passwordMode = weekMode(one(query.mode)) === "password";
  const email = flashEmail;
  const flash = (pane: boolean) =>
    alert && pane ? (
      <p className="site-flash is-alert" role="alert">
        {alert}
      </p>
    ) : null;

  return (
    <div className="site">
      <LandingBehaviour />
      <div className="site-bar">
        {"OSINT // DECLASSIFIED // GUEST DESK RUNS ONE HOUR BEHIND"}
      </div>
      <header className="site-head">
        <span className="site-brand">
          <Mark />
          SITUATION
        </span>
        <div className="site-clocks site-mono">
          {clocks.map((clock) => (
            <span key={clock.label}>
              {clock.label}{" "}
              <b data-zone={clock.tz}>{zoneTime(now, clock.tz)}</b>
            </span>
          ))}
        </div>
        <nav className="site-nav site-mono" aria-label="Site">
          <a href="#pricing" className="site-hide-sm site-navlink">
            PRICING
          </a>
          <a href="/changelog" className="site-hide-sm site-navlink">
            CHANGELOG
          </a>
          {visitor.person ? (
            <AccountMenu
              person={visitor.person}
              access={visitor.access}
              tester={visitor.tester}
              viewAs={visitor.viewAs}
            />
          ) : (
            <a href="/session/new" className="site-ghost">
              Sign in
            </a>
          )}
          <a href="/desk" className="site-hide-sm site-cta is-sm">
            Open the live map
          </a>
        </nav>
      </header>

      {tape.length > 0 ? (
        <section
          className="brief-tape"
          aria-label="Markets, as the desk last read them"
        >
          {tape.map((entry) => (
            <span key={entry.label}>
              {entry.label} <b>{entry.price}</b>{" "}
              <span className={entry.direction}>{entry.change}</span>
              {entry.day ? (
                <>
                  {" "}
                  <span
                    className="closed"
                    title={`Market closed; last trade ${entry.day}`}
                  >
                    {entry.day}
                  </span>
                </>
              ) : null}
            </span>
          ))}
          <span>
            REFRESH <span className="amber">60s</span>
          </span>
        </section>
      ) : null}

      <section
        className="brief-story site-scan"
        data-scroll-story
        aria-label="What Situation is"
      >
        <div className="brief-markers site-mono" aria-hidden="true">
          <span>▼ 01 · THE PROBLEM</span>
          <span>▼ 02 · THE FIX</span>
          <span>▼ 03 · THE RESULT</span>
        </div>
        <div className="brief-stage">
          <div className="brief-row">
            <div className="brief-copy">
              <div className="brief-beats">
                <div className="brief-beat is-on" data-story-beat>
                  <p className="site-pain">{PAIN}</p>
                  <h1 className="site-display brief-h">
                    Every situation that moves a market, on one live map,
                    refreshed every minute.
                  </h1>
                  <p className="site-lede">
                    <strong>One click, no card</strong>, and the map is live in
                    front of you in about 3 seconds.
                  </p>
                </div>
                <div className="brief-beat" data-story-beat>
                  <span className="site-kicker">02 · The fix</span>
                  <h2 className="site-display brief-h">
                    X, live news, oil prices and the Treasury, side by side
                  </h2>
                  <ul className="brief-points">
                    {pointsFor(situations.length).map(([name, text]) => (
                      <li key={name}>
                        <span>{name}</span>
                        {text}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="brief-beat" data-story-beat>
                  <span className="site-kicker">03 · The result</span>
                  <h2 className="site-display brief-h">
                    Know what&apos;s happening. In one look.
                  </h2>
                  <p className="site-lede">
                    No digging. No doomscrolling. Just the situation.
                  </p>
                </div>
              </div>

              <div className="brief-go">
                <a href="/desk" className="site-cta">
                  Open the live map, free
                  <Arrow />
                </a>
                <span className="site-note">
                  Because the news moves before the feed does. Free, one hour
                  behind. Live for 7 days with your email. Then $5 a month. No
                  card for the 7 days.
                </span>
              </div>

              <div className="site-readout site-mono">
                <span>
                  Situations on the desk{" "}
                  <b>{String(situations.length).padStart(2, "0")}</b>
                </span>
                <span>
                  Sources <b>RSS + X roster</b>
                </span>
              </div>
            </div>

            <div className="brief-screen">
              <div className="brief-monitor">
                <Ticks />
                <div className="brief-monhead site-mono">
                  <span data-story-label>IRAN / STRAIT OF HORMUZ · 3D</span>
                  <span className="brief-live">
                    <span className="site-dot" />
                    LIVE
                  </span>
                </div>
                <div className="brief-clip">
                  <video
                    src="/scroll-story-web.mp4"
                    poster="/scroll-story-poster.jpg"
                    muted
                    playsInline
                    preload="none"
                    disablePictureInPicture
                    aria-label="The desk and the Hormuz map in 3D, played by scrolling"
                  />
                  <span className="brief-hint site-mono" data-story-hint>
                    SCROLL
                  </span>
                </div>
                {monitor ? (
                  <div className="brief-stats site-mono">
                    {monitor.aircraft > 0 ? (
                      <span>
                        AIRCRAFT ALOFT <b>{monitor.aircraft}</b>
                      </span>
                    ) : null}
                    {monitor.hits > 0 ? (
                      <span>
                        Hits &middot; 7d <b>{monitor.hits}</b>
                      </span>
                    ) : null}
                    {monitor.closed > 0 ? (
                      <span>
                        AIRSPACE{" "}
                        <b className="is-alert">CLOSED: {monitor.closed}</b>
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <div className="brief-rail" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <span key={i}>
                    <span data-story-bar />
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section
        className="brief-wrap brief-proof"
        aria-labelledby="proof"
        data-scroll-goal="scroll-review"
      >
        <div className="brief-sechead site-mono">
          <h2 className="site-h2" id="proof">
            {wire && wire.lines > 0
              ? `${wire.lines.toLocaleString("en-US")} lines in 7 days to ${countedDay(now)}, from ${wire.sources} sources`
              : "The desk, on a real day"}
          </h2>
          <span>COUNTED FROM THE LIVE WIRE</span>
        </div>
        <div className="brief-proof-wall">
          <div className="brief-proof-cell is-review">
            <figure className="brief-review-say">
              <span className="site-kicker">
                Reviewed by an intelligence publication
              </span>
              <p className="brief-review-quote">{`“… ${REVIEW.quote}”`}</p>
              <figcaption className="brief-review-name">
                {REVIEW.author},{" "}
                <a href={REVIEW.url} target="_blank" rel="noreferrer">
                  {REVIEW.publication}
                </a>
              </figcaption>
            </figure>
          </div>
          <figure className="brief-proof-cell is-still">
            <img
              className="brief-proof-still"
              src={PROOF_STILL.src}
              alt={PROOF_STILL.alt}
              width={PROOF_STILL.width}
              height={PROOF_STILL.height}
              loading="lazy"
            />
            <figcaption className="site-mono">
              {`The desk, taken ${PROOF_STILL.taken} · ${PROOF_STILL.shows}, each line with its source and its age · guest view, one hour behind`}
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="brief-wrap brief-how" aria-labelledby="how">
        <div className="brief-sechead site-mono">
          <h2 className="site-h2" id="how">
            Live in 3 steps, no card
          </h2>
        </div>
        <ol className="brief-steps">
          {STEPS.map((step, index) => (
            <li className="brief-step" key={step}>
              <span className="site-kicker">
                {String(index + 1).padStart(2, "0")}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </section>

      {teasers.length > 0 ? (
        <section
          className="brief-wire"
          aria-label="Latest wire headlines"
          data-scroll-goal="scroll-wire"
        >
          <div className="brief-wrap">
            <div className="brief-sechead site-mono">
              <span className="is-amber">ON THE WIRE NOW</span>
              <span>THE LATEST LINE PER SITUATION · ONE HOUR BEHIND</span>
            </div>
            <p className="site-note">{WIRE_NOTE}</p>
            <ul className="brief-lines">
              {teasers.map((teaser) => (
                <li key={teaser.situation}>
                  <span className="who site-mono">{teaser.situation}</span>
                  <span className="what">{teaser.title}</span>
                  <span className="when">
                    {teaser.source} · {teaser.ago}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <section
        className="brief-founder"
        aria-label="Who makes Situation"
        data-scroll-goal="scroll-founder"
      >
        <div className="brief-wrap">
          <p className="brief-founder-say">{FOUNDER_SENTENCE}</p>
          <span className="brief-founder-name">
            <Link href={AUTHOR_PATH}>{AUTHOR_NAME}</Link>
          </span>
        </div>
      </section>

      <section
        className="brief-wrap brief-holds"
        aria-labelledby="holds"
        data-scroll-goal="scroll-holds"
      >
        <div className="brief-sechead site-mono">
          <h2 className="site-h2" id="holds">
            Where it happened, who reported it, and how it sounded
          </h2>
          <span>A monitor, not analysis. It shows what the sources say.</span>
        </div>
        <div className="brief-grid">
          {CELLS.map(([kicker, title, body]) => (
            <div className="brief-cell" key={kicker}>
              <span className="site-kicker is-blue">{kicker}</span>
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          ))}
        </div>
        <p className="site-note">
          Or follow one situation on its own free page:
        </p>
        <ul className="brief-pages">
          {LIVE_PAGES.map((page) => (
            <li key={page.path}>
              <a href={page.path}>{page.name}</a>
            </li>
          ))}
        </ul>
      </section>

      <section className="brief-wrap brief-faq" aria-labelledby="faq">
        <div className="brief-sechead site-mono">
          <h2 className="site-h2" id="faq">
            One person runs it. Every line names its source. Cancel any time.
          </h2>
          <span>ASKED BEFORE THE EMAIL</span>
        </div>
        <p className="site-note">As of {siteStamp(now)}</p>
        <div className="brief-grid">
          {LANDING_FAQ.map(({ question, answer }) => (
            <div className="brief-cell" key={question}>
              <h3>{question}</h3>
              <p>{answer}</p>
            </div>
          ))}
        </div>
      </section>

      <section
        className="brief-access"
        id="week"
        aria-label="Live access"
        data-scroll-goal="scroll-pricing"
      >
        <div className="brief-wrap">
          <div className="brief-offer">
            <span className="site-kicker is-blue">7 days live · No card</span>
            <h2>Your email, and the desk goes live.</h2>
            <div
              className="brief-pane"
              data-week-pane="link"
              hidden={passwordMode}
            >
              {flash(!passwordMode)}
              <form method="post" action="/sign-in" className="brief-form">
                <input type="hidden" name="from" value="landing" />
                <label htmlFor="week_email" className="site-sr">
                  Email
                </label>
                <input
                  {...EMAIL_INPUT}
                  id="week_email"
                  autoComplete="email"
                  defaultValue={passwordMode ? undefined : email || undefined}
                />
                <button type="submit" className="site-outline">
                  Put it live for 7 days, no card
                </button>
              </form>
              <p className="site-note">{RISK_REVERSAL}</p>
              <button
                type="button"
                className="brief-swap site-mono"
                data-week-show="password"
              >
                Or sign up with a password instead
              </button>
            </div>
            <div
              className="brief-pane"
              data-week-pane="password"
              hidden={!passwordMode}
            >
              {flash(passwordMode)}
              <form method="post" action="/session" className="brief-pwform">
                <input type="hidden" name="from" value="landing" />
                <div className="brief-field">
                  <label htmlFor="week_pw_email" className="site-mono">
                    Email
                  </label>
                  <input
                    {...EMAIL_INPUT}
                    id="week_pw_email"
                    autoComplete="username"
                    defaultValue={passwordMode ? email || undefined : undefined}
                  />
                </div>
                <div className="brief-field">
                  <label htmlFor="week_pw_password" className="site-mono">
                    Password
                  </label>
                  <input
                    type="password"
                    name="password"
                    id="week_pw_password"
                    placeholder="••••••••"
                    required
                    minLength={MIN_PASSWORD}
                    maxLength={MAX_PASSWORD}
                    autoComplete="new-password"
                    className="site-input"
                  />
                </div>
                <button type="submit" className="site-outline">
                  Put it live for 7 days, no card
                </button>
              </form>
              <p className="site-note">{RISK_REVERSAL}</p>
              <button
                type="button"
                className="brief-swap site-mono"
                data-week-show="link"
              >
                Or sign up with a magic link instead
              </button>
            </div>
          </div>
          <div className="brief-offer" id="pricing">
            <span className="site-kicker">Stay up to the minute</span>
            <h2>
              Live for a week, then <em>$5</em> a month. Cancel any time.
            </h2>
            <p className="site-note">
              Or <a href="/buy?plan=yearly">$50 a year</a>.
            </p>
            <a href="/buy?plan=monthly" className="site-cta is-md">
              Go live for $5 a month
              <Arrow size={18} />
            </a>
            <p className="site-note">
              Cancel any time in Polar, and no card is needed for the 7 free
              days.
            </p>
            <p className="site-note">
              Weighing this against GodsView AI or another live globe?{" "}
              <a href="/vs/godsview-ai">Situation vs GodsView AI</a> puts the
              prices, the sources and the check date side by side.
            </p>
          </div>
        </div>
      </section>

      <footer className="site-foot site-mono" data-scroll-goal="scroll-footer">
        <div className="site-share">
          <img
            className="site-share-card"
            src="/og.png"
            alt="Every situation on one live map: the world map with the situations pinned."
            width={1200}
            height={630}
            loading="lazy"
          />
          <div className="site-share-body">
            <p className="site-share-line">{SHARE_LINE}</p>
            <div className="site-share-actions">
              <button
                type="button"
                className="site-outline is-sm"
                data-share-copy
              >
                Copy link
              </button>
              <a
                className="site-outline is-sm"
                href={shareHref(site)}
                target="_blank"
                rel="noreferrer"
              >
                Share on X
              </a>
              <a href="/desk" className="site-cta is-md">
                Open the live map
                <Arrow size={18} />
              </a>
            </div>
          </div>
        </div>
        <div className="site-foot-row">
          <span>SITUATION · DIVIDEND SOLO · REF {ref}</span>
          <nav aria-label="Footer">
            {SEARCH_PAGES.map((page) => (
              <a key={page.path} href={page.path}>
                {page.link}
              </a>
            ))}
            {VS_PAGES.map((page) => (
              <a key={page.path} href={page.path}>
                {page.link}
              </a>
            ))}
            <a href="/changelog">CHANGELOG</a>
            <a href={MCP_PATH}>MCP SERVER</a>
            <a href={AUTHOR_PATH}>ABOUT</a>
            <a href="/privacy">PRIVACY</a>
            <a href="/terms">TERMS</a>
            <a href={`mailto:${loadContactEmail()}`}>QUESTIONS</a>
          </nav>
        </div>
      </footer>
      <div className="site-bar">{"OSINT // DECLASSIFIED"}</div>
    </div>
  );
}
