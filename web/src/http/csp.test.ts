import { describe, expect, it } from "vitest";
import { loadSituations } from "@/config/situations";
import { channelsFor, type LiveStatuses } from "@/desk/data";
import type { ChannelStatus } from "@/youtube/live";
import {
  CSP_NONCE_HEADER,
  contentSecurityPolicy,
  newNonce,
  nonceOf,
} from "./csp";

const directivesOf = (policy: string) =>
  Object.fromEntries(
    policy
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [name, ...values] = part.split(/\s+/);
        return [name, values];
      }),
  );

const REQUIRED_CSP = {
  "default-src": ["'self'"],
  "base-uri": ["'self'"],
  "object-src": ["'none'"],
  "frame-ancestors": ["'self'"],
  "form-action": ["'self'"],
  "script-src": ["'self'", "'nonce-abc'", "https://www.youtube.com"],
  "style-src": ["'self'", "'unsafe-inline'"],
  "img-src": [
    "'self'",
    "data:",
    "blob:",
    "https://tiles.openfreemap.org",
    "https://elevation-tiles-prod.s3.amazonaws.com",
  ],
  "font-src": ["'self'"],
  "connect-src": [
    "'self'",
    "https://tiles.openfreemap.org",
    "https://elevation-tiles-prod.s3.amazonaws.com",
  ],
  "worker-src": ["'self'", "blob:"],
  "frame-src": [
    "'self'",
    "https://www.youtube-nocookie.com",
    "https://www.youtube.com",
    "https://www.vesselfinder.com",
    "https://globe.adsbexchange.com",
    "https://gpsjam.org",
  ],
  "media-src": ["'self'", "blob:"],
};

describe("the content security policy", () => {
  const policy = contentSecurityPolicy("abc");

  it("carries the request's nonce and nothing inline in script-src", () => {
    expect(directivesOf(policy)["script-src"]).toEqual(
      REQUIRED_CSP["script-src"],
    );
    expect(policy).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });

  it("keeps every other directive the app loads", () => {
    expect(directivesOf(policy)).toEqual(REQUIRED_CSP);
  });

  it("allows no host the app does not load", () => {
    for (const [name, values] of Object.entries(directivesOf(policy))) {
      for (const value of values) {
        expect(value, `${name} ${value}`).not.toMatch(/^\*$|^https?:$/);
        if (value.startsWith("https://")) continue;
        if (value.startsWith("'nonce-")) continue;
        expect(
          ["'self'", "'none'", "'unsafe-inline'", "data:", "blob:"],
          `${name} ${value}`,
        ).toContain(value);
      }
    }
  });

  it("does not reach the collector: the tracker is first-party", () => {
    expect(policy).not.toContain("analytics.dividendsolo.com");
  });
});

describe("a request's nonce", () => {
  it("is a fresh base64 string every time", () => {
    const first = newNonce();
    const second = newNonce();
    expect(first).toMatch(/^[A-Za-z0-9+/=_-]{20,}$/);
    expect(first).not.toBe(second);
  });

  it("rides in the header Next reads it from", () => {
    expect(CSP_NONCE_HEADER).toBe("x-nonce");
  });

  it("is taken off a request header only in the shape a nonce has", () => {
    expect(nonceOf("AbC123+/=")).toBe("AbC123+/=");
    expect(nonceOf('"><script>alert(1)</script>')).toBeNull();
    expect(nonceOf("<script>")).toBeNull();
    expect(nonceOf("a b")).toBeNull();
    expect(nonceOf(null)).toBeNull();
    expect(nonceOf(undefined)).toBeNull();
  });
});

describe("the panels the desk frames", () => {
  it("lets the desk frame every panel it shows", () => {
    const frameSrc: string[] =
      directivesOf(contentSecurityPolicy("abc"))["frame-src"] ?? [];
    const self = "https://situation.dividendsolo.com";
    const allows = (url: string) => {
      const origin = new URL(url, self).origin;
      return origin === self
        ? frameSrc.includes("'self'")
        : frameSrc.includes(origin);
    };
    const situations = loadSituations();
    const onAir: ChannelStatus = {
      state: "live",
      videoId: "abc",
      title: null,
      startsAt: null,
    };
    const live: LiveStatuses = new Map(
      situations.flatMap((situation) =>
        situation.videos.flatMap((video) =>
          video.channel_id ? [[video.channel_id, onAir] as const] : [],
        ),
      ),
    );
    const urls = situations.flatMap((situation) =>
      channelsFor(situation, { live: true }, live).map(
        (channel) => channel.url,
      ),
    );
    expect(urls).toEqual(
      expect.arrayContaining(["/map/hormuz/embed", "/clock/embed"]),
    );
    for (const url of urls) {
      expect(allows(url), url).toBe(true);
    }
  });
});
