import { describe, expect, it } from "vitest";
import { isProductionDeploy, SITE_DOMAIN } from "./site";

const LIVE = {
  NODE_ENV: "production",
  BETTER_AUTH_URL: "https://situation.dividendsolo.com",
};

describe("the site's own domain", () => {
  it("is the host every page is served from", () => {
    expect(SITE_DOMAIN).toBe("situation.dividendsolo.com");
  });
});

describe("the production deploy", () => {
  it("is production on the live host", () => {
    expect(isProductionDeploy(LIVE)).toBe(true);
  });

  it("is nothing else: no dev build, no other host, no bad URL", () => {
    for (const env of [
      {},
      { NODE_ENV: "development", BETTER_AUTH_URL: LIVE.BETTER_AUTH_URL },
      { NODE_ENV: "test", BETTER_AUTH_URL: LIVE.BETTER_AUTH_URL },
      { NODE_ENV: "production" },
      { NODE_ENV: "production", BETTER_AUTH_URL: "http://localhost:3474" },
      { NODE_ENV: "production", BETTER_AUTH_URL: "not a url" },
    ]) {
      expect(isProductionDeploy(env), JSON.stringify(env)).toBe(false);
    }
  });
});
