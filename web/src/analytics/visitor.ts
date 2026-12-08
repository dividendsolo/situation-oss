import { cookieOf } from "@/http/cookies";
import { TRACKER_PREFIX } from "./first-party";

export const VISITOR_PATH = `${TRACKER_PREFIX}/visitor`;

export const VISITOR_COOKIE = "analytics_visitor_id";

export const VISITOR_METADATA_KEY = "analytics_visitor_id";

export const VISITOR_COOKIE_SECONDS = 24 * 60 * 60;

export const VISITOR_COOKIE_ATTRIBUTES = "Path=/; SameSite=lax; Secure";

export const VISITOR_READ_TIMEOUT_MS = 1500;

const VISITOR_ID = /^[a-f0-9]{64}$/;

export const isVisitorId = (value: unknown): value is string =>
  typeof value === "string" && VISITOR_ID.test(value);

export const visitorCookie = (id: string) =>
  `${VISITOR_COOKIE}=${id}; Max-Age=${VISITOR_COOKIE_SECONDS}; ${VISITOR_COOKIE_ATTRIBUTES}`;

export function analyticsVisitor(header: string | null): string | null {
  const id = cookieOf(header, VISITOR_COOKIE);
  return isVisitorId(id) ? id : null;
}

export function analyticsMetadata(
  header: string | null,
): Record<string, string> {
  const id = analyticsVisitor(header);
  return id ? { [VISITOR_METADATA_KEY]: id } : {};
}

export async function readVisitorId(
  site: string,
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const response = await fetcher(
      `${VISITOR_PATH}?site=${encodeURIComponent(site)}`,
      {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(VISITOR_READ_TIMEOUT_MS),
      },
    );
    if (!response.ok) return null;
    const body = (await response.json()) as { visitor?: unknown };
    return isVisitorId(body?.visitor) ? body.visitor : null;
  } catch {
    return null;
  }
}
