import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { ACQUISITION_COOKIE, readFirstTouch } from "./analytics/acquisition";
import { config, proxy } from "./proxy";
import {
  clearFlashAlertCookie,
  clearFlashEmailCookie,
  FLASH_ALERT,
  FLASH_EMAIL,
} from "./session/flash";

const visit = (path: string, cookie?: string) =>
  proxy(
    new NextRequest(`http://localhost${path}`, {
      headers: {
        cookie: cookie
          ? `${ACQUISITION_COOKIE}=%7B%7D; ${cookie}`
          : `${ACQUISITION_COOKIE}=%7B%7D`,
      },
    }),
  );

const visitAs = (path: string, userAgent: string) =>
  proxy(
    new NextRequest(`http://localhost${path}`, {
      headers: { "user-agent": userAgent },
    }),
  );

const rewrittenTo = (response: Response) =>
  response.headers.get("x-middleware-rewrite");

const IE_6 = "Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1)";
const CHROME_120 =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";
const GOOGLEBOT =
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

const browse = (options: {
  path: string;
  cookie?: string;
  userAgent?: string;
  headers?: Record<string, string>;
}) =>
  proxy(
    new NextRequest(`https://situation.dividendsolo.com${options.path}`, {
      headers: {
        "user-agent": options.userAgent ?? CHROME_120,
        "sec-fetch-dest": "document",
        ...(options.cookie ? { cookie: options.cookie } : {}),
        ...options.headers,
      },
    }),
  );

const firstTouchCookies = (response: Response) =>
  response.headers
    .getSetCookie()
    .filter((cookie) => cookie.startsWith(`${ACQUISITION_COOKIE}=`));

const cookieValue = (cookie: string) =>
  decodeURIComponent(cookie.slice(cookie.indexOf("=") + 1).split(";")[0]);

describe("the browser gate", () => {
  it("sends an old browser to the 406 page", () => {
    expect(rewrittenTo(visitAs("/desk", IE_6))).toBe(
      "http://localhost/errors/406",
    );
  });

  it("lets a current browser, a bot and a browser Rails does not guard through", () => {
    expect(rewrittenTo(visitAs("/desk", CHROME_120))).toBeNull();
    expect(rewrittenTo(visitAs("/desk", GOOGLEBOT))).toBeNull();
    expect(rewrittenTo(visitAs("/desk", "curl/8.5.0"))).toBeNull();
  });

  it("never blocks the fonts or the error page itself", () => {
    expect(rewrittenTo(visitAs("/fonts/barlow-400.woff2", IE_6))).toBeNull();
    expect(rewrittenTo(visitAs("/errors/406", IE_6))).toBeNull();
  });
});

describe("the malformed request gate", () => {
  it("sends an address the app cannot read to the 400 page", () => {
    expect(rewrittenTo(visitAs("/%ZZ", CHROME_120))).toBe(
      "http://localhost/errors/400",
    );
  });

  it("lets an ordinary address through", () => {
    expect(rewrittenTo(visitAs("/desk?h=12", CHROME_120))).toBeNull();
  });
});

const nonceOf = (policy: string) =>
  policy.match(/'nonce-([^']+)'/)?.[1] ?? null;

describe("the content security policy", () => {
  it("rides on every response, and on the request Next reads the nonce from", () => {
    const response = browse({ path: "/desk" });
    const policy = response.headers.get("content-security-policy") ?? "";
    const nonce = nonceOf(policy);
    expect(nonce).toBeTruthy();
    expect(policy).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(response.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
    expect(
      response.headers.get("x-middleware-request-content-security-policy"),
    ).toBe(policy);
  });

  it("gives the next request its own nonce", () => {
    const first = nonceOf(
      browse({ path: "/desk" }).headers.get("content-security-policy") ?? "",
    );
    const second = nonceOf(
      browse({ path: "/desk" }).headers.get("content-security-policy") ?? "",
    );
    expect(first).not.toBe(second);
  });

  it("carries it on the rewrites too", () => {
    for (const response of [
      visitAs("/desk", IE_6),
      visitAs("/%ZZ", CHROME_120),
      visitAs("/fonts/barlow-400.woff2", IE_6),
    ]) {
      expect(
        nonceOf(response.headers.get("content-security-policy") ?? ""),
      ).toBe(response.headers.get("x-middleware-request-x-nonce"));
    }
  });

  it("carries it on the error documents, so one policy reaches every page", () => {
    const response = visitAs("/errors/400", CHROME_120);
    expect(nonceOf(response.headers.get("content-security-policy") ?? "")).toBe(
      response.headers.get("x-middleware-request-x-nonce"),
    );
    expect(config.matcher).toEqual(["/((?!_next/).*)"]);
  });
});

describe("the flash email proxy", () => {
  it("clears the flash email on the first read of /passwords/new", () => {
    const response = visit("/passwords/new", `${FLASH_EMAIL}=a%40b.co`);
    expect(response.headers.getSetCookie()).toEqual([clearFlashEmailCookie]);
  });

  it("sets no cookie when there is no flash email", () => {
    expect(visit("/passwords/new").headers.getSetCookie()).toEqual([]);
  });
});

describe("the flash alert proxy", () => {
  it("clears the flash alert on the first read of /", () => {
    const response = visit(
      "/",
      `${FLASH_ALERT}=Checkout%20is%20not%20open%20yet.`,
    );
    expect(response.headers.getSetCookie()).toEqual([clearFlashAlertCookie]);
  });

  it("clears both flashes when both are set", () => {
    const response = visit(
      "/",
      `${FLASH_EMAIL}=a%40b.co; ${FLASH_ALERT}=Checkout%20is%20not%20open%20yet.`,
    );
    expect(response.headers.getSetCookie()).toEqual([
      clearFlashEmailCookie,
      clearFlashAlertCookie,
    ]);
  });

  it("sets no cookie when there is no flash alert", () => {
    expect(visit("/").headers.getSetCookie()).toEqual([]);
  });
});

describe("the first-touch cookie", () => {
  it("sets the episode's campaign on the first visit", () => {
    const cookies = firstTouchCookies(
      browse({
        path: "/?utm_source=youtube&utm_medium=description&utm_campaign=episode-42",
      }),
    );

    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toContain("Max-Age=7776000");
    expect(cookies[0]).toContain("Path=/");
    expect(cookies[0]).toContain("HttpOnly");
    expect(cookies[0]).toContain("Secure");
    expect(cookies[0]).toContain("SameSite=lax");
    expect(readFirstTouch(cookieValue(cookies[0]))?.utm).toEqual({
      source: "youtube",
      medium: "description",
      campaign: "episode-42",
    });
  });

  it("keeps the first touch and takes none on an api call or a crawler", () => {
    expect(
      firstTouchCookies(
        browse({ path: "/desk", cookie: `${ACQUISITION_COOKIE}=%7B%7D` }),
      ),
    ).toEqual([]);
    expect(firstTouchCookies(browse({ path: "/api/auth/session" }))).toEqual(
      [],
    );
    expect(
      firstTouchCookies(browse({ path: "/", userAgent: GOOGLEBOT })),
    ).toEqual([]);
    expect(
      firstTouchCookies(
        browse({ path: "/desk", headers: { "next-router-prefetch": "1" } }),
      ),
    ).toEqual([]);
  });

  it("rides along with the flash cookies", () => {
    const cookies = browse({
      path: "/passwords/new",
      cookie: `${FLASH_EMAIL}=a%40b.co`,
    }).headers.getSetCookie();

    expect(cookies).toContain(clearFlashEmailCookie);
    expect(
      cookies.filter((cookie) => cookie.startsWith(ACQUISITION_COOKIE)),
    ).toHaveLength(1);
  });
});
