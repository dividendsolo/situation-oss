import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => null }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-nonce": "abc" }),
}));

import RootLayout from "@/app/layout";
import { REPLAY_PATH, TRACKER_PATH } from "./first-party";
import { ReplayHead } from "./replay";

const PRODUCTION = {
  NODE_ENV: "production",
  BETTER_AUTH_URL: "https://situation.dividendsolo.com",
};

const TRACKER_TAG = `<script defer="" src="${TRACKER_PATH}" data-site="situation.dividendsolo.com"></script>`;

const REPLAY_TAG = `<script defer="" src="${REPLAY_PATH}" data-site="situation.dividendsolo.com"></script>`;

const asProduction = async <T,>(body: () => T | Promise<T>): Promise<T> => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("BETTER_AUTH_URL", PRODUCTION.BETTER_AUTH_URL);
  try {
    return await body();
  } finally {
    vi.unstubAllEnvs();
  }
};

describe("the session replay recorder", () => {
  it("loads the recorder from the site's own domain, beside the tracker's file", () => {
    expect(REPLAY_PATH).toBe("/a/replay.js");
    expect(TRACKER_PATH).toBe("/a/script.js");
    expect(renderToStaticMarkup(<ReplayHead env={PRODUCTION} />)).toBe(
      REPLAY_TAG,
    );
  });

  it("sits beside the tracker tag in every page's head, on the production deploy", async () => {
    const html = await asProduction(async () =>
      renderToStaticMarkup(await RootLayout({ children: <p>the desk</p> })),
    );
    expect(html).toContain(TRACKER_TAG);
    expect(html).toContain(REPLAY_TAG);
    expect(html.indexOf(REPLAY_TAG)).toBeGreaterThan(html.indexOf(TRACKER_TAG));
    expect(html).not.toContain("analytics.dividendsolo.com");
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
        renderToStaticMarkup(<ReplayHead env={env} />),
        JSON.stringify(env),
      ).toBe("");
    }
  });
});
