import { and, desc, gte, lte } from "drizzle-orm";
import { GUEST_DELAY_MS } from "@/access/access";
import type { MarketItem, Situation } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { headlines, quotes } from "@/db/schema";
import { quoteChange, quoteDirection, quotePrice } from "@/desk/format";
import { WINDOW_MS } from "@/desk/lines";
import { closedDay, quoteKey } from "@/desk/render";
import { flashEmailCookie } from "@/session/flash";
import { SIGN_IN_ERRORS } from "@/session/sign-in";
import { held } from "@/wire/classifier";
import { homeFor } from "@/wire/home";
import { wireTitle } from "@/wire/quote";

export const TAPE = ["BRENT", "WTI", "GOLD", "US 10Y", "DXY", "WHEAT"];

const RECENT_LIMIT = 300;
const TEASER_LENGTH = 160;
const STALE_QUOTE_MS = 24 * 60 * 60 * 1000;
const MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

const pad = (n: number) => String(n).padStart(2, "0");

export const siteRef = (time: Date) =>
  `SIT-${time.getUTCFullYear()}-${pad(time.getUTCMonth() + 1)}${pad(time.getUTCDate())}`;

export const siteStamp = (time: Date) =>
  `${time.toISOString().slice(0, 16).replace("T", " ")} UTC`;

export const countedDay = (time: Date) => {
  const at = new Date(time.getTime() - GUEST_DELAY_MS);
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]}`;
};

export function truncate(text: string, length = TEASER_LENGTH) {
  return text.length > length ? `${text.slice(0, length - 3)}...` : text;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function timeAgo(time: Date, now: Date) {
  const seconds = (now.getTime() - time.getTime()) / 1000;
  if (seconds < 120) return "just now";
  const minutes = Math.round(seconds / 60);
  let words: string;
  if (minutes < 45) words = plural(minutes, "minute");
  else if (minutes < 90) words = "~1 hour";
  else if (minutes < 1440)
    words = `~${plural(Math.round(minutes / 60), "hour")}`;
  else if (minutes < 2520) words = "1 day";
  else if (minutes < 43200) words = plural(Math.round(minutes / 1440), "day");
  else if (minutes < 86400) words = "~1 month";
  else words = plural(Math.round(minutes / 43200), "month");
  return `${words} ago`;
}

export type TapeEntry = {
  label: string;
  price: string;
  change: string;
  direction: string;
  day: string | null;
};

export type Teaser = {
  situation: string;
  title: string;
  source: string;
  ago: string;
};

export async function tapeFor(
  db: AnyDatabase,
  markets: MarketItem[],
  now: Date,
): Promise<TapeEntry[]> {
  const rows = await db.select().from(quotes);
  const fresh = new Map(
    rows
      .filter(
        (row) => now.getTime() - row.fetchedAt.getTime() <= STALE_QUOTE_MS,
      )
      .map((row) => [`${row.source}:${row.symbol}`, row]),
  );
  const byLabel = new Map(markets.map((item) => [item.label, item]));
  return TAPE.flatMap((label) => {
    const item = byLabel.get(label);
    const quote = item && fresh.get(quoteKey(item));
    if (!item || !quote) return [];
    return [
      {
        label,
        price: quotePrice(item, quote.price),
        change: quoteChange(quote.changePct),
        direction: quoteDirection(quote.changePct),
        day: closedDay(quote),
      },
    ];
  });
}

export async function teasersFor(
  db: AnyDatabase,
  situations: Situation[],
  now: Date,
): Promise<Teaser[]> {
  const cutoff = new Date(now.getTime() - GUEST_DELAY_MS);
  const rows = await db
    .select()
    .from(headlines)
    .where(
      and(
        gte(headlines.postedAt, new Date(now.getTime() - WINDOW_MS)),
        lte(headlines.postedAt, now),
      ),
    )
    .orderBy(desc(headlines.postedAt), desc(headlines.id))
    .limit(RECENT_LIMIT);
  const recent = rows
    .filter((row) => row.postedAt <= cutoff)
    .map((row) => ({ row, title: wireTitle(row).main }));
  return situations.flatMap((situation) => {
    const hit = recent.find(
      ({ row }) => homeFor(situations, row)?.key === situation.key,
    );
    if (!hit) return [];
    return [
      {
        situation: situation.name.toUpperCase(),
        title: truncate(hit.title),
        source: hit.row.source,
        ago: timeAgo(hit.row.postedAt, now).toUpperCase(),
      },
    ];
  });
}

export type WireCount = {
  lines: number;
  sources: number;
};

export async function wireCountFor(
  db: AnyDatabase,
  situations: Situation[],
  now: Date,
): Promise<WireCount> {
  const rows = await db
    .select()
    .from(headlines)
    .where(
      and(
        gte(headlines.postedAt, new Date(now.getTime() - WINDOW_MS)),
        lte(headlines.postedAt, new Date(now.getTime() - GUEST_DELAY_MS)),
      ),
    );
  const routed = rows.filter(
    (row) => !held(row, now) && homeFor(situations, row) !== null,
  );
  return {
    lines: routed.length,
    sources: new Set(routed.map((row) => row.source)).size,
  };
}

export type WeekMode = "link" | "password";

export const LANDING = "landing";

export const fromLanding = (form: FormData) => form.get("from") === LANDING;

const weekUrl = (error: string, mode: WeekMode) =>
  `/?${new URLSearchParams({ error, mode })}#week`;

export function weekAlert(error: string, mode: WeekMode, email?: string) {
  return {
    to: weekUrl(error, mode),
    cookies: email ? [flashEmailCookie(email)] : [],
  };
}

export function toWeek(
  outcome: { to: string; cookies: string[] },
  mode: WeekMode,
) {
  const url = new URL(outcome.to, "http://situation.local");
  const error = url.searchParams.get("error");
  if (url.pathname !== "/session/new" || !error) return outcome;
  return { to: weekUrl(error, mode), cookies: outcome.cookies };
}

export function skipsLanding(
  query: Record<string, string | string[] | undefined>,
  live: boolean,
) {
  if (query.h !== undefined && query.h !== "") return true;
  return live;
}

export function deskWithQuery(
  query: Record<string, string | string[] | undefined>,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const one of Array.isArray(value) ? value : [value ?? ""]) {
      params.append(key, one);
    }
  }
  const search = params.toString();
  return search ? `/desk?${search}` : "/desk";
}

export const WEEK_ERRORS: Record<string, string> = {
  ...SIGN_IN_ERRORS,
  link: "Enter your email to get the magic link.",
};

export const weekMode = (mode: string | undefined): WeekMode =>
  mode === "password" ? "password" : "link";
