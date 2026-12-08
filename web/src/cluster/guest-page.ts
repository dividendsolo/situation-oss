import type { IncomingHttpHeaders } from "node:http";
import { isLiveState, VIEW_AS_COOKIE, viewAsState } from "@/access/access";
import type { PageRequest } from "@/analytics/first-touch";
import { carriesSession } from "@/auth/session-cookie";
import { servesGuestCopy } from "@/guest-cache/guest";
import { type GuestPage, guestPageOf } from "@/guest-cache/routes";
import { cookieJar } from "@/http/cookies";
import { readablePath } from "@/http/readable-path";
import { unsupportedBrowser } from "@/http/unsupported-browser";
import { ownFrame } from "@/map/framing";

const FLIGHT_HEADERS = [
  "rsc",
  "next-router-state-tree",
  "next-router-prefetch",
  "next-router-segment-prefetch",
  "next-hmr-refresh",
];

export type RawRequest = {
  method?: string;
  url?: string;
  headers: IncomingHttpHeaders;
};

export const headerOf = (headers: IncomingHttpHeaders, name: string) => {
  const value = headers[name.toLowerCase()];
  if (value === undefined) return null;
  return Array.isArray(value) ? value.join(", ") : value;
};

const urlOf = (client: RawRequest) =>
  new URL(client.url ?? "/", "http://situation");

export const pathOf = (url: string | undefined) =>
  new URL(url ?? "/", "http://situation").pathname;

export const searchOf = (url: string | undefined) =>
  new URL(url ?? "/", "http://situation").search;

export const asksForFlight = (headers: IncomingHttpHeaders) =>
  FLIGHT_HEADERS.some((name) => headerOf(headers, name) !== null);

export function guestPageFor(client: RawRequest): GuestPage | null {
  const path = pathOf(client.url);
  if (!readablePath(path)) return null;
  const page = guestPageOf(
    path,
    ownFrame({ get: (name) => headerOf(client.headers, name) }),
  );
  if (!page) return null;
  if (unsupportedBrowser(headerOf(client.headers, "user-agent"))) return null;
  if (asksForFlight(client.headers)) return null;
  const jar = cookieJar(headerOf(client.headers, "cookie"));
  const viewAs = viewAsState(jar.get(VIEW_AS_COOKIE) ?? undefined);
  const serves = servesGuestCopy({
    method: client.method ?? "GET",
    live: viewAs ? isLiveState(viewAs) : false,
    signedIn: carriesSession(jar.has),
    query: Object.fromEntries(urlOf(client).searchParams),
    readKeys: page.readKeys,
    cookies: jar,
  });
  return serves ? page : null;
}

export function pageRequestOf(
  client: RawRequest,
  headers: IncomingHttpHeaders = client.headers,
): PageRequest {
  const host = headerOf(headers, "host") ?? "situation.dividendsolo.com";
  const proto =
    headerOf(headers, "x-forwarded-proto") ??
    (host.startsWith("localhost") ? "http" : "https");
  const jar = cookieJar(headerOf(headers, "cookie"));
  return {
    url: `${proto}://${host}${client.url ?? "/"}`,
    headers: { get: (name) => headerOf(headers, name) },
    cookies: jar,
  };
}
