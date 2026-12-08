import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate } from "@/db/migrate";
import * as schema from "@/db/schema";
import {
  ACQUISITION_COOKIE,
  attributionOf,
  firstTouchOf,
  firstTouchValue,
  readFirstTouch,
  renderCampaigns,
  signUpsByCampaign,
} from "./acquisition";

const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";

const GOOGLEBOT =
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

const SEEN_AT = new Date("2026-10-20T09:00:00Z");

const visit = (options: {
  path: string;
  userAgent?: string;
  referer?: string;
  cookie?: string;
  headers?: Record<string, string>;
}) =>
  new NextRequest(`https://situation.dividendsolo.com${options.path}`, {
    headers: {
      "user-agent": options.userAgent ?? CHROME,
      "sec-fetch-dest": "document",
      ...(options.referer ? { referer: options.referer } : {}),
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...options.headers,
    },
  });

const firstTouchValueOf = (options: Parameters<typeof visit>[0]) => {
  const touch = firstTouchOf(visit(options), SEEN_AT);
  return touch ? firstTouchValue(touch) : null;
};

describe("the first touch of a visit", () => {
  it("holds the landing path, the five utm params and the first seen time", () => {
    const value = firstTouchValueOf({
      path: "/?utm_source=youtube&utm_medium=description&utm_campaign=episode-42&utm_term=summer&utm_content=below",
    });

    expect(readFirstTouch(value)).toEqual({
      landingPath:
        "/?utm_source=youtube&utm_medium=description&utm_campaign=episode-42&utm_term=summer&utm_content=below",
      referrer: null,
      utm: {
        source: "youtube",
        medium: "description",
        campaign: "episode-42",
        term: "summer",
        content: "below",
      },
      firstSeenAt: SEEN_AT,
    });
  });

  it("keeps a referrer from another site and drops this site's own", () => {
    expect(
      readFirstTouch(
        firstTouchValueOf({
          path: "/",
          referer: "https://www.youtube.com/watch?v=abc",
        }),
      )?.referrer,
    ).toBe("https://www.youtube.com/watch?v=abc");

    expect(
      readFirstTouch(
        firstTouchValueOf({
          path: "/",
          referer: "https://situation.dividendsolo.com/desk",
        }),
      )?.referrer,
    ).toBeNull();
  });

  it("is kept whole once it exists: a visit that carries the cookie has no first touch", () => {
    expect(
      firstTouchOf(
        visit({
          path: "/?utm_campaign=episode-99",
          cookie: `${ACQUISITION_COOKIE}=%7B%7D`,
        }),
        SEEN_AT,
      ),
    ).toBeNull();
  });

  it("is not taken on an api call or a fetch that is not a page", () => {
    expect(
      firstTouchOf(visit({ path: "/api/auth/session" }), SEEN_AT),
    ).toBeNull();
    expect(
      firstTouchOf(
        visit({ path: "/desk", headers: { "sec-fetch-dest": "empty" } }),
        SEEN_AT,
      ),
    ).toBeNull();
    expect(
      firstTouchOf(
        visit({ path: "/desk", headers: { "next-router-prefetch": "1" } }),
        SEEN_AT,
      ),
    ).toBeNull();
  });

  it("is not taken for a crawler", () => {
    expect(
      firstTouchOf(visit({ path: "/", userAgent: GOOGLEBOT }), SEEN_AT),
    ).toBeNull();
  });

  it("is taken for a request with no user agent, which is no previewer", () => {
    expect(
      firstTouchOf(visit({ path: "/", userAgent: "" }), SEEN_AT),
    ).not.toBeNull();
  });
});

describe("reading a first touch", () => {
  it("reads what the app wrote", () => {
    const value = firstTouchValueOf({
      path: "/?utm_campaign=episode-42",
    });
    if (!value) throw new Error("no first touch");

    expect(readFirstTouch(value)?.utm.campaign).toBe("episode-42");
  });

  it("refuses nothing, junk, and a value missing what it needs", () => {
    expect(readFirstTouch(null)).toBeNull();
    expect(readFirstTouch(undefined)).toBeNull();
    expect(readFirstTouch("")).toBeNull();
    expect(readFirstTouch("not json")).toBeNull();
    expect(readFirstTouch(JSON.stringify({ foo: "bar" }))).toBeNull();
    expect(
      readFirstTouch(
        JSON.stringify({
          landingPath: "/",
          referrer: null,
          utm: {},
          firstSeenAt: "soon",
        }),
      ),
    ).toBeNull();
  });

  it("keeps only the five campaign fields, and only short ones", () => {
    const written = readFirstTouch(
      JSON.stringify({
        landingPath: "/",
        referrer: null,
        utm: { campaign: "episode-42", evil: "x".repeat(4000) },
        firstSeenAt: SEEN_AT.toISOString(),
      }),
    );
    expect(written?.utm).toEqual({ campaign: "episode-42" });

    const long = readFirstTouch(
      JSON.stringify({
        landingPath: "/",
        referrer: null,
        utm: { campaign: "c".repeat(4000) },
        firstSeenAt: SEEN_AT.toISOString(),
      }),
    );
    expect(long?.utm).toEqual({});
  });
});

describe("the account's attribution", () => {
  it("names every column it stamps", () => {
    const touch = firstTouchOf(
      visit({
        path: "/?utm_source=youtube&utm_medium=description&utm_campaign=episode-42",
      }),
      SEEN_AT,
    );
    if (!touch) throw new Error("no first touch");

    expect(attributionOf(touch)).toEqual({
      landingPath:
        "/?utm_source=youtube&utm_medium=description&utm_campaign=episode-42",
      referrer: null,
      utmSource: "youtube",
      utmMedium: "description",
      utmCampaign: "episode-42",
      utmTerm: null,
      utmContent: null,
      firstSeenAt: SEEN_AT,
    });
  });
});

const client = new PGlite();
const db = drizzle(client, { schema });

beforeAll(async () => {
  await migrate(
    (script) => client.exec(script),
    async () =>
      (
        await client.query<{ tag: string }>("SELECT tag FROM schema_migrations")
      ).rows.map((row) => row.tag),
  );
});

const signUp = (
  id: string,
  campaign: string | null,
  seenAt: Date = new Date("2026-10-20T09:00:00Z"),
) =>
  db.insert(schema.people).values({
    id,
    email: `${id}@example.com`,
    unsubscribeToken: `${id}-token`,
    landingPath: campaign ? "/" : null,
    utmCampaign: campaign,
    firstSeenAt: campaign ? seenAt : null,
  });

describe("sign-ups per campaign", () => {
  it("counts the accounts of each campaign, the biggest first", async () => {
    await signUp("campaign-1", "episode-42");
    await signUp("campaign-2", "episode-42");
    await signUp("campaign-3", "episode-40");
    await signUp("campaign-4", "episode-41");
    await signUp("campaign-5", null);

    expect(await signUpsByCampaign(db)).toEqual([
      { campaign: "episode-42", signUps: 2 },
      { campaign: "episode-40", signUps: 1 },
      { campaign: "episode-41", signUps: 1 },
    ]);
  });

  it("draws the report as a table", () => {
    expect(
      renderCampaigns([
        { campaign: "episode-42", signUps: 2 },
        { campaign: "episode-40", signUps: 1 },
      ]),
    ).toBe("episode-42  2\nepisode-40  1");
    expect(renderCampaigns([])).toBe("no sign-up carries a campaign");
  });
});
