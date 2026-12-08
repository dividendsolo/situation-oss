import { PGlite } from "@electric-sql/pglite";
import bcrypt from "bcryptjs";
import { getIP } from "better-auth/api";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ACQUISITION_COOKIE,
  firstTouchOf,
  firstTouchValue,
} from "@/analytics/acquisition";
import { migrate } from "@/db/migrate";
import * as schema from "@/db/schema";
import type { Mail } from "@/mail/mailer";
import { buy } from "@/polar/buy";
import { createAuth } from "./auth";

const client = new PGlite();
const db = drizzle(client, { schema });
const sent: Mail[] = [];
const now = new Date("2026-10-11T12:00:00Z");
const auth = createAuth({
  db,
  sendMail: async (mail) => {
    sent.push(mail);
  },
  baseURL: "http://localhost:3000",
  secret: "test-secret-that-is-long-enough-for-better-auth",
  now: () => now,
});

const linkIn = (mail: Mail | undefined) => {
  const url = mail?.text.match(/https?:\/\/\S+/)?.[0];
  if (!url) throw new Error("no link in the mail");
  return url;
};

const person = async (email: string) =>
  (
    await db.select().from(schema.people).where(eq(schema.people.email, email))
  )[0];

const signIn = (email: string, password: string) =>
  auth.api.signInEmail({ body: { email, password }, asResponse: true });

const setCookies = (response: Response) =>
  response.headers.getSetCookie().join("\n");

const sessionCookie = (response: Response) => {
  const pair = response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .find((cookie) => cookie.includes("session_token="));
  if (!pair) throw new Error("no session cookie");
  return pair;
};

const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";

const SEEN_AT = new Date("2026-10-20T09:00:00Z");

const visitCookie = (path: string) => {
  const touch = firstTouchOf(
    new NextRequest(`https://situation.dividendsolo.com${path}`, {
      headers: { "user-agent": CHROME, "sec-fetch-dest": "document" },
    }),
    SEEN_AT,
  );
  if (!touch) throw new Error("no first touch");
  return `${ACQUISITION_COOKIE}=${encodeURIComponent(firstTouchValue(touch))}`;
};

const EPISODE = visitCookie(
  "/?utm_source=youtube&utm_medium=description&utm_campaign=episode-42",
);

beforeAll(async () => {
  await migrate(
    (script) => client.exec(script),
    async () =>
      (
        await client.query<{ tag: string }>("SELECT tag FROM schema_migrations")
      ).rows.map((row) => row.tag),
  );
});

beforeEach(() => {
  sent.length = 0;
});

describe("sign-up and sign-in", () => {
  it("a magic link signs a new person up and starts the free week", async () => {
    await auth.api.signInMagicLink({
      body: { email: "new@example.com" },
      headers: new Headers(),
    });
    expect(sent[0]?.subject).toBe("Your SITUATION magic link");
    const response = await auth.handler(new Request(linkIn(sent[0])));
    expect(response.headers.getSetCookie().join("\n")).toContain(
      "session_token",
    );
    expect(response.headers.getSetCookie().join("\n")).toContain(
      "last_sign_in=link;",
    );
    const signedUp = await person("new@example.com");
    expect(signedUp.access).toBe("free_week");
    expect(signedUp.freeWeekEndsAt).toEqual(new Date("2026-10-18T12:00:00Z"));
    expect(signedUp.confirmedAt).toEqual(now);
    expect(signedUp.dailySubscribed).toBe(true);
    expect(signedUp.unsubscribeToken).toMatch(/^[\w-]{20,}$/);
  });

  it("a buyer's first magic link confirms the paid email and subscribes it to Daily", async () => {
    await buy(db, { email: "paid-link@example.com", orderId: "o-link", now });
    const unproven = await person("paid-link@example.com");
    expect(unproven.confirmedAt).toBeNull();
    expect(unproven.dailySubscribed).toBe(false);
    await auth.api.signInMagicLink({
      body: { email: "paid-link@example.com" },
      headers: new Headers(),
    });
    await auth.handler(new Request(linkIn(sent[0])));
    const proven = await person("paid-link@example.com");
    expect(proven.access).toBe("lifetime");
    expect(proven.emailVerified).toBe(true);
    expect(proven.confirmedAt).toEqual(now);
    expect(proven.dailySubscribed).toBe(true);
  });

  it("a password sign-up waits for its confirm email; a confirm from another browser signs in and drops the password", async () => {
    await auth.api.signUpEmail({
      body: {
        email: "pw@example.com",
        password: "correct horse battery",
        name: "",
      },
    });
    expect(sent[0]?.subject).toBe(
      "Confirm your email: 7 days live on SITUATION",
    );
    expect(
      (await signIn("pw@example.com", "correct horse battery")).status,
    ).toBe(403);
    expect((await person("pw@example.com")).access).toBe("none");

    const confirmed = await auth.handler(new Request(linkIn(sent[0])));
    expect(confirmed.headers.getSetCookie().join("\n")).toContain(
      "session_token",
    );
    expect(confirmed.headers.getSetCookie().join("\n")).toContain(
      "last_sign_in=link;",
    );
    expect((await person("pw@example.com")).access).toBe("free_week");
    expect(
      (await signIn("pw@example.com", "correct horse battery")).status,
    ).toBe(401);
  });

  it("a person copied from Rails signs in with the old bcrypt password", async () => {
    await db.insert(schema.people).values({
      id: "rails-1",
      email: "lifer@example.com",
      emailVerified: true,
      access: "lifetime",
      confirmedAt: new Date("2026-09-01T00:00:00Z"),
      unsubscribeToken: "rails-token-1",
    });
    await db.insert(schema.accounts).values({
      id: "rails-account-1",
      accountId: "rails-1",
      providerId: "credential",
      userId: "rails-1",
      password: bcrypt.hashSync("old rails password", 4),
    });
    expect(
      (await signIn("lifer@example.com", "old rails password")).status,
    ).toBe(200);
    expect((await signIn("lifer@example.com", "wrong")).status).toBe(401);
    expect((await person("lifer@example.com")).access).toBe("lifetime");
  });

  it("an unconfirmed password someone else set is dropped when the owner uses a magic link", async () => {
    await auth.api.signUpEmail({
      body: {
        email: "victim@example.com",
        password: "attacker password",
        name: "",
      },
    });
    sent.length = 0;
    await auth.api.signInMagicLink({
      body: { email: "victim@example.com" },
      headers: new Headers(),
    });
    await auth.handler(new Request(linkIn(sent[0])));
    expect((await person("victim@example.com")).access).toBe("free_week");
    expect(
      (await signIn("victim@example.com", "attacker password")).status,
    ).not.toBe(200);
  });

  it("the magic link it sends carries the skin, not a bare text line", async () => {
    await auth.api.signInMagicLink({
      body: { email: "skin-link@example.com" },
      headers: new Headers(),
    });
    const mail = sent[0];
    expect(mail?.html).toContain("ONCE // 15 MINUTES");
    expect(mail?.html).toContain("Open the desk.");
    expect(mail?.html).toContain("It works once, for 15 minutes.");
    expect(mail?.text).toContain("It works once, for 15 minutes.");
    expect(linkIn(mail)).toContain("utm_campaign=signin");
  });

  it("the confirm mail it sends carries the skin and the one-click unsubscribe", async () => {
    await auth.api.signUpEmail({
      body: {
        email: "skin-pw@example.com",
        password: "correct horse battery",
        name: "",
      },
    });
    const mail = sent[0];
    const token = (await person("skin-pw@example.com")).unsubscribeToken;
    const unsubscribeUrl = `http://localhost:3000/join/unsubscribe/${token}?utm_campaign=confirm&utm_medium=confirm&utm_source=email`;
    expect(mail?.html).toContain("7 DAYS LIVE // NO CARD");
    expect(mail?.html).toContain("Your week on the desk starts here.");
    expect(mail?.html).toContain(
      `href="${unsubscribeUrl.replace(/&/g, "&amp;")}"`,
    );
    expect(mail?.text).toContain("Unsubscribe in one click:");
    expect(mail?.text).toContain(unsubscribeUrl);
    expect(mail?.headers?.["List-Unsubscribe"]).toBe(`<${unsubscribeUrl}>`);
  });
});

describe("the client address Better Auth keys on", () => {
  const ipOf = (headers: Record<string, string>) =>
    getIP(new Headers(headers), auth.options);

  it("is the one Cloudflare names, not cloudflared's Docker hop", () => {
    expect(
      ipOf({
        "x-forwarded-for": "172.18.0.1",
        "cf-connecting-ip": "203.0.113.9",
      }),
    ).toBe("203.0.113.9");
  });

  it("is the forwarded hop off the tunnel", () => {
    expect(ipOf({ "x-forwarded-for": "198.51.100.7" })).toBe("198.51.100.7");
  });
});

describe("the DataFast goals", () => {
  it("counts the confirm link once as the newsletter goal", async () => {
    await auth.api.signUpEmail({
      body: {
        email: "goal-confirm@example.com",
        password: "correct horse battery",
        name: "",
      },
    });
    const confirmed = await auth.handler(new Request(linkIn(sent[0])));
    expect(setCookies(confirmed)).toContain("situation_goal=newsletter;");
    sent.length = 0;
    await auth.api.signInMagicLink({
      body: { email: "goal-confirm@example.com" },
      headers: new Headers(),
    });
    const back = await auth.handler(new Request(linkIn(sent[0])));
    expect(setCookies(back)).toContain("session_token");
    expect(setCookies(back)).not.toContain("situation_goal");
  });

  it("counts a magic link that starts the week once as the free_trial goal", async () => {
    await auth.api.signInMagicLink({
      body: { email: "goal-magic@example.com" },
      headers: new Headers(),
    });
    const clicked = await auth.handler(new Request(linkIn(sent[0])));
    expect(setCookies(clicked)).toContain("situation_goal=free_trial;");

    sent.length = 0;
    await auth.api.signInMagicLink({
      body: { email: "goal-magic@example.com" },
      headers: new Headers(),
    });
    const again = await auth.handler(new Request(linkIn(sent[0])));
    expect((await person("goal-magic@example.com")).access).toBe("free_week");
    expect(setCookies(again)).not.toContain("situation_goal");
  });

  it("counts a password sign-in that starts the week once as the free_trial goal", async () => {
    await db.insert(schema.people).values({
      id: "goal-password",
      email: "goal-password@example.com",
      emailVerified: true,
      access: "none",
      confirmedAt: new Date("2026-10-01T00:00:00Z"),
      unsubscribeToken: "goal-password-token",
    });
    await db.insert(schema.accounts).values({
      id: "goal-password-account",
      accountId: "goal-password",
      providerId: "credential",
      userId: "goal-password",
      password: bcrypt.hashSync("goal password", 4),
    });
    const first = await signIn("goal-password@example.com", "goal password");
    expect(first.status).toBe(200);
    expect(setCookies(first)).toContain("situation_goal=free_trial;");
    const second = await signIn("goal-password@example.com", "goal password");
    expect(setCookies(second)).not.toContain("situation_goal");
  });
});

describe("the first-touch attribution", () => {
  it("stamps the episode's campaign on the account at the first sign-in", async () => {
    await auth.api.signInMagicLink({
      body: { email: "episode@example.com" },
      headers: new Headers(),
    });
    const response = await auth.handler(
      new Request(linkIn(sent[0]), {
        headers: new Headers({ cookie: EPISODE }),
      }),
    );
    expect(setCookies(response)).toContain("session_token");

    const signedUp = await person("episode@example.com");
    expect(signedUp.access).toBe("free_week");
    expect(signedUp.utmCampaign).toBe("episode-42");
    expect(signedUp.utmSource).toBe("youtube");
    expect(signedUp.utmMedium).toBe("description");
    expect(signedUp.utmTerm).toBeNull();
    expect(signedUp.landingPath).toBe(
      "/?utm_source=youtube&utm_medium=description&utm_campaign=episode-42",
    );
    expect(signedUp.firstSeenAt).toEqual(SEEN_AT);
  });

  it("stamps a password sign-in the same way", async () => {
    await db.insert(schema.people).values({
      id: "attributed-password",
      email: "attributed-password@example.com",
      emailVerified: true,
      access: "none",
      confirmedAt: new Date("2026-10-01T00:00:00Z"),
      unsubscribeToken: "attributed-password-token",
    });
    await db.insert(schema.accounts).values({
      id: "attributed-password-account",
      accountId: "attributed-password",
      providerId: "credential",
      userId: "attributed-password",
      password: bcrypt.hashSync("attributed password", 4),
    });

    const signedIn = await auth.api.signInEmail({
      body: {
        email: "attributed-password@example.com",
        password: "attributed password",
      },
      headers: new Headers({ cookie: EPISODE }),
      asResponse: true,
    });
    expect(signedIn.status).toBe(200);
    expect((await person("attributed-password@example.com")).utmCampaign).toBe(
      "episode-42",
    );
  });

  it("keeps the first touch: a later sign-in leaves the campaign where it was", async () => {
    await auth.api.signInMagicLink({
      body: { email: "kept@example.com" },
      headers: new Headers({ cookie: EPISODE }),
    });
    await auth.handler(
      new Request(linkIn(sent[0]), {
        headers: new Headers({ cookie: EPISODE }),
      }),
    );
    sent.length = 0;

    await auth.api.signInMagicLink({
      body: { email: "kept@example.com" },
      headers: new Headers(),
    });
    await auth.handler(
      new Request(linkIn(sent[0]), {
        headers: new Headers({
          cookie: visitCookie("/?utm_campaign=episode-99"),
        }),
      }),
    );

    expect((await person("kept@example.com")).utmCampaign).toBe("episode-42");
  });

  it("leaves the account alone when the visit took no first touch", async () => {
    await auth.api.signInMagicLink({
      body: { email: "no-touch@example.com" },
      headers: new Headers(),
    });
    await auth.handler(new Request(linkIn(sent[0])));

    const signedUp = await person("no-touch@example.com");
    expect(signedUp.access).toBe("free_week");
    expect(signedUp.utmCampaign).toBeNull();
    expect(signedUp.landingPath).toBeNull();
    expect(signedUp.firstSeenAt).toBeNull();
  });
});

describe("the profile fields on a direct auth write", () => {
  const ATTACK = '<h1><a href="https://evil.com">Enter</a></h1>';
  const BLOB = "x".repeat(1024 * 1024);

  it("drops a name and an image posted to the sign-up route", async () => {
    const response = await auth.api.signUpEmail({
      body: {
        email: "markup@example.com",
        password: "correct horse battery",
        name: `${ATTACK}${BLOB}`,
        image: "https://evil.com/avatar.png",
      },
      asResponse: true,
    });
    expect(response.status).toBe(200);
    expect(sent[0]?.subject).toBe(
      "Confirm your email: 7 days live on SITUATION",
    );
    const signedUp = await person("markup@example.com");
    expect(signedUp.name).toHaveLength(0);
    expect(signedUp.image).toBeNull();
  });

  it("drops a name and an image posted to update-user", async () => {
    await auth.api.signUpEmail({
      body: {
        email: "profile@example.com",
        password: "correct horse battery",
        name: "",
      },
    });
    const signedIn = await auth.handler(new Request(linkIn(sent[0])));

    const updated = await auth.api.updateUser({
      body: {
        name: `${ATTACK}${BLOB}`,
        image: "https://evil.com/avatar.png",
      },
      headers: new Headers({ cookie: sessionCookie(signedIn) }),
      asResponse: true,
    });
    expect(updated.status).toBe(200);
    const stored = await person("profile@example.com");
    expect(stored.name).toBe("");
    expect(stored.image).toBeNull();
  });

  it("drops a name posted as a form to the sign-up route", async () => {
    const response = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: "http://localhost:3000",
        },
        body: new URLSearchParams({
          email: "form@example.com",
          password: "correct horse battery",
          name: ATTACK,
        }),
      }),
    );
    expect(response.status).toBe(200);
    const signedUp = await person("form@example.com");
    expect(signedUp.name).toBe("");
    expect(signedUp.image).toBeNull();
  });
});
