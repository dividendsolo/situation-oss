import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

const PUBLIC_DIR = fileURLToPath(new URL("../public", import.meta.url));

const APP_PATHS = [
  "/",
  "/home",
  "/desk",
  "/desk/refresh",
  "/map/hormuz",
  "/map/hormuz/board",
  "/map/hormuz/embed",
  "/s/12",
  "/session/new",
  "/passwords/new",
  "/bought",
  "/webhooks/polar",
  "/changelog",
  "/privacy",
  "/terms",
  "/sitemap.xml",
  "/api/auth/session",
  "/_next/static/chunks/main.js",
  "/_next/image",
];

const ONE_YEAR = "public, max-age=31556952";

const PUBLIC_FILE_HEADERS = {
  "cache-control": ONE_YEAR,
  "access-control-allow-origin": "*",
};

const RAILS_SECURITY_HEADERS = {
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
  "x-permitted-cross-domain-policies": "none",
  "x-xss-protection": "0",
};

const HSTS = "max-age=63072000; includeSubDomains";

const sourceMatches = (source: string, path: string) => {
  const pattern = source
    .replace(/:([A-Za-z0-9_]+)\*/g, "@star@")
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/:[A-Za-z0-9_]+/g, "[^/]+")
    .replace(/@star@/g, ".*");
  return new RegExp(`^${pattern}$`).test(path);
};

const headersFor = async (path: string) => {
  const rules = (await nextConfig.headers?.()) ?? [];
  const sent = new Map<string, string>();
  for (const rule of rules) {
    if (!sourceMatches(rule.source, path)) continue;
    for (const header of rule.headers) {
      sent.set(header.key.toLowerCase(), header.value);
    }
  }
  return sent;
};

const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(path);
    return [`/${relative(PUBLIC_DIR, path).split("\\").join("/")}`];
  });

const expectHeaders = async (
  paths: string[],
  headers: Record<string, string>,
) => {
  for (const path of paths) {
    const sent = await headersFor(path);
    for (const [key, value] of Object.entries(headers)) {
      expect(sent.get(key), `${path} ${key}`).toBe(value);
    }
  }
};

describe("public files", () => {
  const publicPaths = filesUnder(PUBLIC_DIR);

  it("finds every file in web/public", () => {
    expect(publicPaths).toEqual(
      expect.arrayContaining([
        "/fonts/barlow-400.woff2",
        "/maps/countries.geojson",
        "/icon.png",
        "/board_water.geojson",
        "/water_normals.jpg",
        "/robots.txt",
      ]),
    );
    expect(publicPaths.length).toBeGreaterThan(10);
  });

  it("answers every public file with the Rails cache and CORS headers", async () => {
    await expectHeaders(publicPaths, PUBLIC_FILE_HEADERS);
  });

  it("leaves the cache and CORS headers off every app route", async () => {
    for (const path of APP_PATHS) {
      const sent = await headersFor(path);
      expect(sent.has("cache-control"), path).toBe(false);
      expect(sent.has("access-control-allow-origin"), path).toBe(false);
    }
  });
});

describe("Rails security headers", () => {
  it("answers every page with the five Rails headers", async () => {
    await expectHeaders(APP_PATHS, RAILS_SECURITY_HEADERS);
  });

  it("answers every public file with them too", async () => {
    await expectHeaders(filesUnder(PUBLIC_DIR), RAILS_SECURITY_HEADERS);
  });

  it("answers a page with nothing beyond the six Rails and deploy headers", async () => {
    const sent = await headersFor("/");
    expect([...sent.keys()].sort()).toEqual(
      [
        ...Object.keys(RAILS_SECURITY_HEADERS),
        "strict-transport-security",
      ].sort(),
    );
  });

  it("answers a public file with the six and the Rails pair only", async () => {
    const sent = await headersFor("/icon.png");
    expect([...sent.keys()].sort()).toEqual(
      [
        ...Object.keys(RAILS_SECURITY_HEADERS),
        "strict-transport-security",
        ...Object.keys(PUBLIC_FILE_HEADERS),
      ].sort(),
    );
  });

  it("turns the X-Powered-By header off", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});

describe("Next.js agent rules", () => {
  it("turns the generated agent-rules block off, so a dev run leaves web/AGENTS.md clean", () => {
    expect(nextConfig.agentRules).toBe(false);
  });
});

describe("Strict-Transport-Security", () => {
  it("answers every page with a two-year max-age and includeSubDomains", async () => {
    await expectHeaders(APP_PATHS, { "strict-transport-security": HSTS });
  });

  it("answers every public file with it too", async () => {
    await expectHeaders(filesUnder(PUBLIC_DIR), {
      "strict-transport-security": HSTS,
    });
  });
});
