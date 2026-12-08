import type { ReactNode } from "react";
import { SignalClock, SignalPath, SignalTitle } from "./signal-live";
import { SiteMark } from "./site-page";

export const NO_SIGNAL_TITLE = "No signal · SITUATION (404)";
export const OUR_FAULT_TITLE = "Our fault, not yours · SITUATION (500)";
export const BAD_REQUEST_TITLE = "That request did not parse · SITUATION (400)";
export const UNSUPPORTED_BROWSER_TITLE =
  "Browser not supported · SITUATION (406)";
export const STALE_FORM_TITLE = "That form went stale · SITUATION (422)";
export const BUSY_TITLE = "One moment · SITUATION (503)";

function CtaArrow() {
  return (
    <svg
      width="20"
      height="20"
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

function SignalFrame({
  bar,
  barTone = "alert",
  brand,
  nav,
  robots = true,
  children,
}: {
  bar: string;
  barTone?: "alert" | "amber";
  brand: ReactNode;
  nav?: ReactNode;
  robots?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="signal-page">
      {robots ? <meta name="robots" content="noindex, nofollow" /> : null}
      <div
        className={`signal-bar signal-mono${barTone === "amber" ? " signal-bar-amber" : ""}`}
      >
        {bar}
      </div>
      <header className="signal-header">
        {brand}
        {nav}
      </header>
      {children}
      <footer className="signal-footer signal-mono">
        <span>SITUATION · DIVIDEND SOLO</span>
        <a href="mailto:hello@dividendsolo.com">Questions</a>
      </footer>
    </div>
  );
}

export function NoSignalView() {
  return (
    <SignalFrame
      bar="NO SIGNAL // 404 // NOTHING AT THIS ADDRESS"
      brand={
        <a className="signal-brand" href="/" aria-label="SITUATION, the desk">
          <SiteMark />
          SITUATION
        </a>
      }
      nav={
        <a className="signal-ghost signal-mono" href="/session/new">
          Sign in
        </a>
      }
    >
      <SignalTitle title={NO_SIGNAL_TITLE} />
      <main className="signal-main">
        <div className="signal-stack">
          <div className="signal-readout signal-mono">
            <span>
              CODE <b className="signal-red">404</b>
            </span>
            <span>
              PATH <SignalPath />
            </span>
            <span>
              DESK <b className="signal-green">OPERATIONAL</b>
            </span>
          </div>
          <h1 className="signal-title">
            No signal
            <br />
            here.
          </h1>
          <p className="signal-copy">
            The address is wrong, or the page moved. The desk itself is up, and
            every situation is still on the map.
          </p>
          <div className="signal-actions">
            <a className="signal-cta" href="/desk">
              Back to the desk
              <CtaArrow />
            </a>
            <a className="signal-text signal-mono" href="/changelog">
              What changed lately
            </a>
          </div>
        </div>
      </main>
    </SignalFrame>
  );
}

export function OurFaultView() {
  return (
    <SignalFrame
      bar="FAULT // 500 // SOMETHING BROKE ON OUR SIDE"
      brand={
        <span className="signal-brand">
          <SiteMark />
          SITUATION
        </span>
      }
    >
      <SignalTitle title={OUR_FAULT_TITLE} />
      <main className="signal-main">
        <div className="signal-stack">
          <div className="signal-readout signal-mono">
            <span>
              CODE <b className="signal-red">500</b>
            </span>
            <span>
              TIME <SignalClock />
            </span>
            <span>
              DESK <b className="signal-amber">UNKNOWN</b>
            </span>
          </div>
          <h1 className="signal-title">
            Our fault,
            <br />
            not yours.
          </h1>
          <p className="signal-copy">
            Something broke on our side, and the desk may be down with it. Try
            again in a minute. If it keeps happening, tell us and we will look.
          </p>
          <div className="signal-actions">
            <a className="signal-cta" href="/desk">
              Try the desk again
              <CtaArrow />
            </a>
            <a
              className="signal-text signal-mono"
              href="mailto:hello@dividendsolo.com"
            >
              Email us
            </a>
          </div>
        </div>
      </main>
    </SignalFrame>
  );
}

export function BadRequestView() {
  return (
    <SignalFrame
      bar="BAD REQUEST // 400 // THE DESK COULD NOT READ THAT"
      robots={false}
      brand={
        <span className="signal-brand">
          <SiteMark />
          SITUATION
        </span>
      }
    >
      <main className="signal-main">
        <div className="signal-stack">
          <div className="signal-readout signal-mono">
            <span>
              CODE <b className="signal-red">400</b>
            </span>
            <span>
              PATH <b id="path">—</b>
            </span>
            <span>
              DESK <b className="signal-green">OPERATIONAL</b>
            </span>
          </div>
          <h1 className="signal-title">
            That request
            <br />
            did not parse.
          </h1>
          <p className="signal-copy">
            The browser sent something the desk could not read: a broken link,
            or a form that lost its shape on the way. Start again from the desk.
          </p>
          <div className="signal-actions">
            <a className="signal-cta" href="/desk">
              Back to the desk
              <CtaArrow />
            </a>
            <a className="signal-text signal-mono" href="/changelog">
              What changed lately
            </a>
          </div>
        </div>
      </main>
    </SignalFrame>
  );
}

export function BusyView() {
  return (
    <SignalFrame
      bar="BUSY // 503 // THE DESK IS CATCHING UP"
      robots={false}
      barTone="amber"
      brand={
        <span className="signal-brand">
          <SiteMark />
          SITUATION
        </span>
      }
    >
      <main className="signal-main">
        <div className="signal-stack">
          <div className="signal-readout signal-mono">
            <span>
              CODE <b className="signal-amber">503</b>
            </span>
            <span>
              PATH <b id="path">—</b>
            </span>
            <span>
              DESK <b className="signal-amber">BUSY</b>
            </span>
          </div>
          <h1 className="signal-title">
            One moment.
            <br />
            We are catching up.
          </h1>
          <p className="signal-copy">
            More people opened the desk at once than it could draw, so this page
            answered after a short wait instead of leaving you in the queue.
            Nothing is lost: the wire and the map are still here. Load it again
            in a second.
          </p>
          <div className="signal-actions">
            <a className="signal-cta" href="/desk">
              Try the desk again
              <CtaArrow />
            </a>
            <a className="signal-text signal-mono" href="/changelog">
              What changed lately
            </a>
          </div>
        </div>
      </main>
    </SignalFrame>
  );
}

export function UnsupportedBrowserView() {
  return (
    <SignalFrame
      bar="UNSUPPORTED // 406 // THIS BROWSER IS TOO OLD FOR THE DESK"
      robots={false}
      barTone="amber"
      brand={
        <span className="signal-brand">
          <SiteMark />
          SITUATION
        </span>
      }
    >
      <main className="signal-main">
        <div className="signal-stack">
          <div className="signal-readout signal-mono">
            <span>
              CODE <b className="signal-amber">406</b>
            </span>
            <span>
              BROWSER <b id="browser">—</b>
            </span>
            <span>
              DESK <b className="signal-green">OPERATIONAL</b>
            </span>
          </div>
          <h1 className="signal-title">
            Browser
            <br />
            not supported.
          </h1>
          <p className="signal-copy">
            The map and the live wire need a current browser: Chrome, Edge,
            Firefox or Safari from the last two years. Update it, or open the
            desk in another one.
          </p>
          <div className="signal-actions">
            <a className="signal-cta" href="/desk">
              Try the desk again
              <CtaArrow />
            </a>
            <a
              className="signal-text signal-mono"
              href="mailto:hello@dividendsolo.com"
            >
              Questions
            </a>
          </div>
        </div>
      </main>
    </SignalFrame>
  );
}

export function StaleFormView() {
  return (
    <SignalFrame
      bar="EXPIRED // 422 // THE FORM WENT STALE"
      robots={false}
      barTone="amber"
      brand={
        <span className="signal-brand">
          <SiteMark />
          SITUATION
        </span>
      }
    >
      <main className="signal-main">
        <div className="signal-stack">
          <div className="signal-readout signal-mono">
            <span>
              CODE <b className="signal-amber">422</b>
            </span>
            <span>
              FROM <b id="from">—</b>
            </span>
            <span>
              DESK <b className="signal-green">OPERATIONAL</b>
            </span>
          </div>
          <h1 className="signal-title">
            That form
            <br />
            went stale.
          </h1>
          <p className="signal-copy">
            The page sat open too long, or it was sent twice. Most often that is
            the sign-in or the email form. Try again loads it fresh, and the
            second send goes through.
          </p>
          <div className="signal-actions">
            <a className="signal-cta" id="again" href="/session/new">
              Try again
              <CtaArrow />
            </a>
            <a className="signal-text signal-mono" href="/desk">
              Back to the desk
            </a>
          </div>
        </div>
      </main>
    </SignalFrame>
  );
}
