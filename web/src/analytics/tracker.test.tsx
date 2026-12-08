import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => null }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-nonce": "abc" }),
}));

import RootLayout from "@/app/layout";
import { TRACKER_PATH } from "./first-party";
import { TRACKER_SITE, TrackerHead, trackedSite } from "./tracker";

const PRODUCTION = {
  NODE_ENV: "production",
  BETTER_AUTH_URL: "https://situation.dividendsolo.com",
};

const TAG = `<script defer="" src="/a/script.js" data-site="situation.dividendsolo.com"></script>`;

const asProduction = async <T,>(body: () => T | Promise<T>): Promise<T> => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("BETTER_AUTH_URL", PRODUCTION.BETTER_AUTH_URL);
  try {
    return await body();
  } finally {
    vi.unstubAllEnvs();
  }
};

describe("our own analytics tracker", () => {
  it("loads the script from the site's own domain on the production deploy", () => {
    expect(renderToStaticMarkup(<TrackerHead env={PRODUCTION} />)).toBe(TAG);
    expect(TRACKER_PATH).toBe("/a/script.js");
    expect(TRACKER_SITE).toBe("situation.dividendsolo.com");
  });

  it("names the tracked site only on the production deploy", () => {
    expect(trackedSite(PRODUCTION)).toBe("situation.dividendsolo.com");
    expect(trackedSite({ NODE_ENV: "development" })).toBeNull();
  });

  it("never loads off the production deploy", () => {
    for (const env of [
      {},
      { NODE_ENV: "development", BETTER_AUTH_URL: PRODUCTION.BETTER_AUTH_URL },
      { NODE_ENV: "test", BETTER_AUTH_URL: PRODUCTION.BETTER_AUTH_URL },
      { NODE_ENV: "production" },
      { NODE_ENV: "production", BETTER_AUTH_URL: "http://localhost:3477" },
    ]) {
      expect(
        renderToStaticMarkup(<TrackerHead env={env} />),
        JSON.stringify(env),
      ).toBe("");
    }
  });
});

describe("every page's head", () => {
  it("carries our tracker and our goals script, and the request's nonce, on the production deploy", async () => {
    const html = await asProduction(async () =>
      renderToStaticMarkup(await RootLayout({ children: <p>the desk</p> })),
    );
    expect(html).toContain(TAG);
    expect(html).not.toContain("datafa.st");
    expect(html).toContain('id="situation-goals"');
    expect(html.indexOf('<script id="situation-goals"')).toBeLessThan(
      html.indexOf('src="/a/script.js"'),
    );
    expect(html).not.toContain("analytics.dividendsolo.com");
    expect(html.match(/nonce="abc"/g)).toHaveLength(1);
  });
});
