import type { IncomingHttpHeaders } from "node:http";
import { describe, expect, it } from "vitest";
import { FLASH_ALERT, FLASH_EMAIL } from "@/session/flash";
import { guestPageFor, type RawRequest } from "./guest-page";

const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";

const SESSION_COOKIE = "__Secure-better-auth.session_token=abc";

const guest = (over: {
  url?: string;
  method?: string;
  headers?: IncomingHttpHeaders;
}): RawRequest => ({
  method: over.method ?? "GET",
  url: over.url ?? "/desk",
  headers: {
    host: "situation.dividendsolo.com",
    "user-agent": CHROME,
    "sec-fetch-dest": "document",
    ...over.headers,
  },
});

describe("the requests that may be answered with the guest's own bytes", () => {
  it("is a signed-out GET on a page the copy covers", () => {
    expect(guestPageFor(guest({ url: "/" }))?.key).toBe("/");
    expect(guestPageFor(guest({ url: "/desk" }))?.key).toBe("/desk");
    expect(guestPageFor(guest({ url: "/map/hormuz" }))?.key).toBe(
      "/map/hormuz",
    );
    expect(guestPageFor(guest({ url: "/map/hormuz/embed" }))?.key).toBe(
      "/map/hormuz/embed",
    );
    expect(
      guestPageFor(guest({ url: "/map/hormuz?ref=hn&utm_source=hn" }))?.key,
    ).toBe("/map/hormuz");
  });

  it("is no request for a page the copy does not cover", () => {
    expect(guestPageFor(guest({ url: "/privacy" }))).toBeNull();
    expect(guestPageFor(guest({ url: "/session/new" }))).toBeNull();
  });

  it("puts a map one of this site's own pages frames in a copy of its own", () => {
    expect(
      guestPageFor(
        guest({
          url: "/map/hormuz/embed",
          headers: {
            "sec-fetch-dest": "iframe",
            "sec-fetch-site": "same-origin",
            referer: "https://situation.dividendsolo.com/desk",
          },
        }),
      )?.key,
    ).toBe("/map/hormuz/embed?ownFrame");
    expect(
      guestPageFor(
        guest({
          url: "/map/hormuz/embed",
          headers: {
            "sec-fetch-dest": "iframe",
            "sec-fetch-site": "cross-site",
            referer: "https://example.com/story",
          },
        }),
      )?.key,
    ).toBe("/map/hormuz/embed");
    expect(guestPageFor(guest({ url: "/map/hormuz/embed" }))?.key).toBe(
      "/map/hormuz/embed",
    );
  });

  it("is no method that changes anything", () => {
    expect(guestPageFor(guest({ method: "POST" }))).toBeNull();
    expect(guestPageFor(guest({ method: "HEAD" }))).toBeNull();
  });

  it("is no query the page reads", () => {
    expect(guestPageFor(guest({ url: "/?error=credentials" }))).toBeNull();
    expect(guestPageFor(guest({ url: "/desk?h=12" }))).toBeNull();
    expect(guestPageFor(guest({ url: "/map/hormuz?view=3d" }))).toBeNull();
    expect(guestPageFor(guest({ url: "/map/board?h=12" }))).toBeNull();
  });

  it("is no visitor who is signed in, or whose tester says they are live", () => {
    expect(
      guestPageFor(guest({ headers: { cookie: SESSION_COOKIE } })),
    ).toBeNull();
    expect(
      guestPageFor(guest({ headers: { cookie: "qa_view_as=lifetime" } })),
    ).toBeNull();
    expect(
      guestPageFor(guest({ headers: { cookie: "qa_view_as=free_week" } })),
    ).toBeNull();
    expect(
      guestPageFor(guest({ headers: { cookie: "qa_view_as=guest" } }))?.key,
    ).toBe("/desk");
    expect(
      guestPageFor(guest({ headers: { cookie: "qa_view_as=week_over" } }))?.key,
    ).toBe("/desk");
  });

  it("is no request carrying a flash", () => {
    expect(
      guestPageFor(guest({ headers: { cookie: `${FLASH_EMAIL}=a%40b.co` } })),
    ).toBeNull();
    expect(
      guestPageFor(guest({ headers: { cookie: `${FLASH_ALERT}=broke` } })),
    ).toBeNull();
  });

  it("is no browser the site turns away", () => {
    for (const userAgent of [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.4896.127 Safari/537.36",
      "Mozilla/4.0 (compatible; MSIE 8.0; Windows NT 6.1; Trident/4.0)",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Safari/605.1.15",
    ]) {
      expect(
        guestPageFor(guest({ url: "/", headers: { "user-agent": userAgent } })),
      ).toBeNull();
      expect(
        guestPageFor(guest({ headers: { "user-agent": userAgent } })),
      ).toBeNull();
    }
  });

  it("is no path the site cannot read", () => {
    expect(guestPageFor(guest({ url: "/map/%E0%A4%A" }))).toBeNull();
    expect(guestPageFor(guest({ url: "/map/%ZZ/board" }))).toBeNull();
  });

  it("is no request that asks Next for a flight payload", () => {
    for (const header of [
      "rsc",
      "next-router-state-tree",
      "next-router-prefetch",
      "next-router-segment-prefetch",
      "next-hmr-refresh",
    ]) {
      expect(guestPageFor(guest({ headers: { [header]: "1" } }))).toBeNull();
    }
  });
});
