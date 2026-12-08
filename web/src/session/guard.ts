import { CSP_NONCE_HEADER, nonceOf } from "@/http/csp";
import { errorResponse } from "@/http/error-document";
import { clientIp } from "@/share/client-ip";

const MINUTE_MS = 60 * 1000;

export type Limit = { name: string; max: number; withinMs: number };

export const LIMITS = {
  signIn: { name: "sign-in", max: 10, withinMs: 3 * MINUTE_MS },
  signUp: { name: "sign-up", max: 5, withinMs: 10 * MINUTE_MS },
  magicLink: { name: "magic-link", max: 5, withinMs: 10 * MINUTE_MS },
  boughtLink: { name: "bought-link", max: 1, withinMs: 10 * MINUTE_MS },
  passwordReset: { name: "password-reset", max: 10, withinMs: 3 * MINUTE_MS },
  mcpMail: { name: "mcp-mail", max: 5, withinMs: 10 * MINUTE_MS },
} satisfies Record<string, Limit>;

export function rateLimiter() {
  const hits = new Map<string, number[]>();
  return (limit: Limit, client: string, now = Date.now()) => {
    const key = `${limit.name}:${client}`;
    const recent = (hits.get(key) ?? []).filter(
      (at) => now - at < limit.withinMs,
    );
    if (recent.length >= limit.max) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 10_000) {
      for (const [k, list] of hits) {
        if (list.every((at) => now - at >= MINUTE_MS * 10)) hits.delete(k);
      }
    }
    return true;
  };
}

export const allow = rateLimiter();

export const clientOf = (request: Request) =>
  clientIp(request.headers) || request.headers.get("x-real-ip") || "local";

export function sameSite(
  request: Request,
  trusted = process.env.BETTER_AUTH_URL,
) {
  const origins = new Set([new URL(request.url).origin]);
  if (trusted) origins.add(new URL(trusted).origin);
  const origin = request.headers.get("origin");
  if (origin) return origins.has(origin);
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin" || site === "none";
  const referer = request.headers.get("referer");
  if (!referer) return false;
  try {
    return origins.has(new URL(referer).origin);
  } catch {
    return false;
  }
}

export const crossSite = (request: Request) =>
  errorResponse("422", nonceOf(request.headers.get(CSP_NONCE_HEADER)));
