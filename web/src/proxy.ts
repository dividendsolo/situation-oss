import { type NextRequest, NextResponse } from "next/server";
import { firstTouchCookie, firstTouchOf } from "@/analytics/first-touch";
import { isAsset } from "@/http/asset-path";
import { CSP_NONCE_HEADER, contentSecurityPolicy, newNonce } from "@/http/csp";
import { readablePath } from "@/http/readable-path";
import { unsupportedBrowser } from "@/http/unsupported-browser";
import {
  clearFlashAlertCookie,
  clearFlashEmailCookie,
  FLASH_ALERT,
  FLASH_EMAIL,
} from "@/session/flash";

const FLASH_READ_PATHS = new Set(["/", "/session/new", "/passwords/new"]);

export function proxy(request: NextRequest) {
  const nonce = newNonce();
  const policy = contentSecurityPolicy(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(CSP_NONCE_HEADER, nonce);
  requestHeaders.set("Content-Security-Policy", policy);
  const carrying = <T extends NextResponse>(response: T) => {
    response.headers.set("Content-Security-Policy", policy);
    return response;
  };
  const next = () =>
    carrying(NextResponse.next({ request: { headers: requestHeaders } }));
  const rewriteTo = (path: string) =>
    carrying(
      NextResponse.rewrite(new URL(path, request.url), {
        request: { headers: requestHeaders },
      }),
    );

  const pathname = request.nextUrl.pathname;
  if (isAsset(pathname)) return next();
  if (!readablePath(pathname)) return rewriteTo("/errors/400");
  if (unsupportedBrowser(request.headers.get("user-agent"))) {
    return rewriteTo("/errors/406");
  }
  const response = next();
  const touch = firstTouchOf(request);
  if (touch) response.headers.append("Set-Cookie", firstTouchCookie(touch));
  if (!FLASH_READ_PATHS.has(pathname)) return response;
  if (request.cookies.has(FLASH_EMAIL)) {
    response.headers.append("Set-Cookie", clearFlashEmailCookie);
  }
  if (request.cookies.has(FLASH_ALERT)) {
    response.headers.append("Set-Cookie", clearFlashAlertCookie);
  }
  return response;
}

export const config = { matcher: ["/((?!_next/).*)"] };
