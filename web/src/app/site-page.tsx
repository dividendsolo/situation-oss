import Link from "next/link";
import type { ReactNode } from "react";
import { DAILY_LINK, DAILY_PATH } from "@/daily/page-copy";
import { MCP_PATH } from "@/mcp/copy";
import { WAR_MAPS } from "@/search-pages/pages";
import { VS_PAGES } from "@/vs/pages";
import { FontPreload } from "./font-preload";

export function SiteMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <circle
        cx="24"
        cy="24"
        r="21"
        fill="none"
        className="stroke-off"
        strokeWidth="3"
      />
      <circle
        cx="24"
        cy="24"
        r="12"
        fill="none"
        className="stroke-off"
        strokeWidth="3"
      />
      <path d="M24 24 L24 3 A21 21 0 0 1 45 24 Z" className="fill-amber" />
      <circle cx="24" cy="24" r="3" className="fill-text" />
    </svg>
  );
}

const footLink = "inline-flex min-h-11 items-center hover:text-amber";

const SITE_FACES = [
  "barlow-400",
  "barlow-500",
  "barlow-condensed-600",
  "jetbrains-mono",
] as const;

export function SitePage({
  bar,
  nav,
  children,
}: {
  bar: string;
  nav?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col">
      <FontPreload faces={[...SITE_FACES]} />
      <p className="bg-amber px-4 py-1 text-center font-mono text-base font-semibold tracking-[0.12em] text-ground sm:tracking-[0.24em]">
        {bar}
      </p>
      <header className="flex flex-wrap items-center justify-between gap-6 border-b border-rule px-10 py-3.5 max-[860px]:gap-4 max-[860px]:px-5 max-[860px]:py-2.5">
        <Link
          href="/"
          aria-label="SITUATION, home"
          className="flex min-h-11 items-center gap-2.5 font-mono text-base font-semibold tracking-[0.22em] text-text"
        >
          <SiteMark />
          SITUATION
        </Link>
        <nav
          aria-label="Site"
          className="flex items-center gap-5 font-mono text-base uppercase tracking-[0.16em] text-muted"
        >
          {nav}
        </nav>
      </header>
      {children}
      <footer className="mt-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-rule px-10 py-5 font-mono text-base tracking-[0.12em] text-muted max-[860px]:px-5 max-[860px]:py-4">
        <span>SITUATION · DIVIDEND SOLO</span>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6">
          {WAR_MAPS.map((page) => (
            <a key={page.path} className={footLink} href={page.path}>
              {page.link}
            </a>
          ))}
          {VS_PAGES.map((page) => (
            <a key={page.path} className={footLink} href={page.path}>
              {page.link}
            </a>
          ))}
          <a className={footLink} href={DAILY_PATH}>
            {DAILY_LINK}
          </a>
          <a className={footLink} href={MCP_PATH}>
            MCP SERVER
          </a>
          <a className={footLink} href="/about">
            ABOUT
          </a>
          <a className={footLink} href="/privacy">
            PRIVACY
          </a>
          <a className={footLink} href="/terms">
            TERMS
          </a>
          <a className={footLink} href="mailto:hello@dividendsolo.com">
            QUESTIONS
          </a>
        </nav>
      </footer>
    </div>
  );
}

export function Ticks() {
  const tick = "pointer-events-none absolute h-3 w-3 border-amber";
  return (
    <>
      <span
        aria-hidden="true"
        className={`${tick} -top-px -left-px border-t-2 border-l-2`}
      />
      <span
        aria-hidden="true"
        className={`${tick} -top-px -right-px border-t-2 border-r-2`}
      />
      <span
        aria-hidden="true"
        className={`${tick} -bottom-px -left-px border-b-2 border-l-2`}
      />
      <span
        aria-hidden="true"
        className={`${tick} -bottom-px -right-px border-b-2 border-r-2`}
      />
    </>
  );
}
