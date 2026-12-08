import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { cache } from "react";
import { sharedDeskPath } from "@/analytics/goals";
import { FontPreload } from "@/app/font-preload";
import { SitePage, Ticks } from "@/app/site-page";
import { loadSituations } from "@/config/situations";
import { getDb } from "@/db/server";
import { wireAge, wireClock } from "@/desk/format";
import { webUrl } from "@/desk/render";
import { shareCard } from "@/share/card";
import { ShareCardTags } from "@/share/card-tags";
import { isLinkPreviewer } from "@/share/crawler";
import {
  lineIsOpen,
  lockFor,
  type ShareLock,
  tokenForLine,
} from "@/share/lock";
import {
  deskPath,
  findShare,
  recordShareHit,
  SHARE_TOKEN_PARAM,
  type SharedLine,
  shareId,
  shareTitle,
  tokenFrom,
  truncate,
} from "@/share/share";
import { wireTitle } from "@/wire/quote";
import "./share.css";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const opened = cache(async (param: string, token: string | null) => {
  const id = shareId(param);
  if (id === null) return null;
  const line = await findShare(getDb(), loadSituations(), id);
  if (!line) return null;
  const lock: ShareLock = await lockFor(token);
  if (!lineIsOpen(line, lock)) return null;
  return { line, token: tokenForLine(line, token) };
});

const tokenOf = async (searchParams: Props["searchParams"]) =>
  tokenFrom((await searchParams)[SHARE_TOKEN_PARAM]);

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto")?.split(",")[0] ?? "http";
  return `${proto}://${host}`;
}

const shareRobots: Metadata["robots"] = { index: false, follow: true };

export async function generateMetadata({
  params,
  searchParams,
}: Props): Promise<Metadata> {
  const open = await opened((await params).id, await tokenOf(searchParams));
  if (!open) return { robots: shareRobots };
  const title = shareTitle(open.line);
  return {
    robots: shareRobots,
    title: { absolute: `${truncate(title, 48)} · Situation` },
    description: truncate(title, 160),
  };
}

const ARROW = (
  <svg
    width="18"
    height="18"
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

function WireTitle({ line }: { line: SharedLine }) {
  const { main, quoted } = wireTitle(line);
  if (quoted === null) return main;
  return (
    <>
      {main}
      <span className="wire-qt">{quoted}</span>
    </>
  );
}

export default async function SharePage({ params, searchParams }: Props) {
  const open = await opened((await params).id, await tokenOf(searchParams));
  if (!open) notFound();
  const { line, token } = open;
  const h = await headers();
  const userAgent = h.get("user-agent") ?? "";
  const base = await origin();
  if (!isLinkPreviewer(userAgent)) {
    after(() => recordShareHit(getDb(), line.id));
    redirect(sharedDeskPath(line.id));
  }
  return (
    <div className="share-scan flex min-h-dvh flex-1 flex-col">
      <FontPreload
        faces={["barlow-500", "barlow-condensed-700", "jetbrains-mono"]}
      />
      <ShareCardTags
        line={line}
        card={shareCard(line)}
        base={base}
        token={token}
      />
      <SitePage
        bar="SHARED LINE"
        nav={
          <Link href={deskPath(line.id)} className="share-navlink">
            THE DESK
          </Link>
        }
      >
        <main className="share-main">
          <div className="share-card">
            <Ticks />
            <div className="share-cardhead">
              <span>Shared from the wire</span>
              <span>{line.home}</span>
            </div>
            <div className="share-body">
              <p className="share-src">
                {line.xPost && (
                  <span className="share-x" title="X post">
                    𝕏
                  </span>
                )}
                <span className="share-name">{line.source}</span>
                <span className="share-clock">{wireClock(line.at)}</span>
                <span className="share-age">
                  {wireAge(line.at, new Date())}
                </span>
              </p>
              <a
                className="share-line"
                href={webUrl(line.url)}
                target="_blank"
                rel="noopener"
              >
                <WireTitle line={line} />
              </a>
            </div>
            <div className="share-foot">
              <a className="share-cta" href={`${base}${deskPath(line.id)}`}>
                Open it now
                {ARROW}
              </a>
            </div>
          </div>
        </main>
      </SitePage>
    </div>
  );
}
