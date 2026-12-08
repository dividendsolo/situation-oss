import type { NextConfig } from "next";
import { firstPartyTrackerRewrites } from "./src/analytics/first-party";
import { BLOCKING_METADATA_UA } from "./src/share/crawler";

const SECURITY_HEADERS = [
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  { key: "X-XSS-Protection", value: "0" },
];

const PUBLIC_FILE_HEADERS = [
  { key: "Cache-Control", value: "public, max-age=31556952" },
  { key: "Access-Control-Allow-Origin", value: "*" },
];

const PUBLIC_FILES = [
  "/audio/:path*",
  "/fonts/:path*",
  "/maps/:path*",
  "/BingSiteAuth.xml",
  "/board_water.geojson",
  "/desk-still.jpg",
  "/icon-maskable.png",
  "/icon.png",
  "/icon.svg",
  "/manifest.json",
  "/og.png",
  "/robots.txt",
  "/scroll-story-poster.jpg",
  "/scroll-story.mp4",
  "/scroll-story-web.mp4",
  "/water_normals.jpg",
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  agentRules: false,
  env: { DESK_BUILD: process.env.BUILD_SHA ?? `build-${Date.now()}` },
  htmlLimitedBots: BLOCKING_METADATA_UA,
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/",
          has: [{ type: "query", key: "home", value: "1" }],
          destination: "/home",
        },
        { source: "/400.html", destination: "/errors/400" },
        {
          source: "/406-unsupported-browser.html",
          destination: "/errors/406",
        },
        { source: "/422.html", destination: "/errors/422" },
      ],
      afterFiles: firstPartyTrackerRewrites(),
      fallback: [],
    };
  },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      ...PUBLIC_FILES.map((source) => ({
        source,
        headers: PUBLIC_FILE_HEADERS,
      })),
    ];
  },
};

export default nextConfig;
