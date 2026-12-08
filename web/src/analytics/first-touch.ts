import { isLinkPreviewer } from "@/share/crawler";

export const ACQUISITION_COOKIE = "acquisition";

export const ACQUISITION_SECONDS = 90 * 24 * 60 * 60;

const ACQUISITION_ATTRIBUTES = "Path=/; HttpOnly; SameSite=lax; Secure";

const MAX_TEXT = 1000;

export type Utm = {
  source?: string;
  medium?: string;
  campaign?: string;
  term?: string;
  content?: string;
};

export type FirstTouch = {
  landingPath: string;
  referrer: string | null;
  utm: Utm;
  firstSeenAt: Date;
};

export type PageRequest = {
  url: string;
  headers: { get: (name: string) => string | null };
  cookies: { has: (name: string) => boolean };
};

const UTM_PARAMS = [
  ["source", "utm_source"],
  ["medium", "utm_medium"],
  ["campaign", "utm_campaign"],
  ["term", "utm_term"],
  ["content", "utm_content"],
] as const;

const short = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 && value.length <= MAX_TEXT
    ? value
    : undefined;

const utmOf = (search: URLSearchParams): Utm => {
  const utm: Utm = {};
  for (const [key, param] of UTM_PARAMS) {
    const value = short(search.get(param));
    if (value) utm[key] = value;
  }
  return utm;
};

const utmFrom = (raw: unknown): Utm => {
  if (typeof raw !== "object" || raw === null) return {};
  const source = raw as Record<string, unknown>;
  const utm: Utm = {};
  for (const [key] of UTM_PARAMS) {
    const value = short(source[key]);
    if (value) utm[key] = value;
  }
  return utm;
};

const referrerFrom = (url: URL, referrer: string | null): string | null => {
  const value = short(referrer);
  if (!value) return null;
  try {
    return new URL(value).origin === url.origin ? null : value;
  } catch {
    return null;
  }
};

const countsAsPage = (request: PageRequest) => {
  if (new URL(request.url).pathname.startsWith("/api/")) return false;
  const dest = request.headers.get("sec-fetch-dest");
  if (dest && dest !== "document") return false;
  if (request.headers.get("next-router-prefetch")) return false;
  return !isLinkPreviewer(request.headers.get("user-agent") ?? "");
};

export function firstTouchOf(
  request: PageRequest,
  now: Date = new Date(),
): FirstTouch | null {
  if (request.cookies.has(ACQUISITION_COOKIE)) return null;
  if (!countsAsPage(request)) return null;
  const url = new URL(request.url);
  return {
    landingPath: `${url.pathname}${url.search}`,
    referrer: referrerFrom(url, request.headers.get("referer")),
    utm: utmOf(url.searchParams),
    firstSeenAt: now,
  };
}

export function firstTouchValue(touch: FirstTouch): string {
  return JSON.stringify({
    landingPath: touch.landingPath,
    referrer: touch.referrer,
    utm: touch.utm,
    firstSeenAt: touch.firstSeenAt.toISOString(),
  });
}

export function firstTouchCookie(touch: FirstTouch): string {
  return `${ACQUISITION_COOKIE}=${encodeURIComponent(firstTouchValue(touch))}; Max-Age=${ACQUISITION_SECONDS}; ${ACQUISITION_ATTRIBUTES}`;
}

export function readFirstTouch(
  value: string | null | undefined,
): FirstTouch | null {
  if (!value) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(value);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const written = raw as Record<string, unknown>;
  const landingPath = short(written.landingPath);
  const seenAt =
    typeof written.firstSeenAt === "string"
      ? new Date(written.firstSeenAt)
      : new Date(Number.NaN);
  if (!landingPath || Number.isNaN(seenAt.getTime())) return null;
  return {
    landingPath,
    referrer: short(written.referrer) ?? null,
    utm: utmFrom(written.utm),
    firstSeenAt: seenAt,
  };
}

export type AttributionColumns = {
  landingPath: string;
  referrer: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmTerm: string | null;
  utmContent: string | null;
  firstSeenAt: Date;
};

export function attributionOf(touch: FirstTouch): AttributionColumns {
  return {
    landingPath: touch.landingPath,
    referrer: touch.referrer,
    utmSource: touch.utm.source ?? null,
    utmMedium: touch.utm.medium ?? null,
    utmCampaign: touch.utm.campaign ?? null,
    utmTerm: touch.utm.term ?? null,
    utmContent: touch.utm.content ?? null,
    firstSeenAt: touch.firstSeenAt,
  };
}
