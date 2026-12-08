import { beforeEach, describe, expect, it, vi } from "vitest";
import { GOAL_COOKIE } from "@/analytics/goals";
import { CHECKOUT_CLOSED, CHECKOUT_DOWN } from "@/polar/alerts";
import type { Plan } from "@/polar/plans";
import { PolarError } from "@/polar/polar";
import { FLASH_ALERT, readFlashAlert } from "@/session/flash";

const baseURL = "http://localhost:3471";
const env: Record<string, string | undefined> = {
  POLAR_PRODUCT_ID: "p",
  POLAR_PRODUCT_ID_MONTHLY: "pm",
  POLAR_PRODUCT_ID_YEARLY: "py",
};
const opened = { id: "cx", url: "https://sandbox.polar.sh/checkout/cx" };
type Opening = {
  plan?: Plan;
  email?: string | null;
  metadata?: Record<string, string>;
};
let opening = async (_args?: Opening) => opened;
let lastOpening: Opening = {};
let signedIn: string | null = null;

vi.mock("@/auth/server", () => ({
  getAuth: () => ({
    api: {
      getSession: async () => (signedIn ? { user: { email: signedIn } } : null),
    },
  }),
}));

vi.mock("@/db/server", () => ({ getDb: () => ({}) }));

vi.mock("@/polar/buy", () => ({
  buy: async () => null,
  setSubscription: async () => null,
}));

vi.mock("@/polar/server", () => ({
  getPolar: () => ({
    createCheckout: (args: Opening) => {
      lastOpening = args;
      return opening(args);
    },
    checkout: async () => ({}),
  }),
  polarEnv: () => env,
  siteUrl: () => baseURL,
}));

const { GET: buy } = await import("@/app/buy/route");

const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const BROWSER = {
  "user-agent": CHROME,
  "sec-fetch-mode": "navigate",
  "sec-fetch-dest": "document",
  "sec-fetch-site": "same-origin",
};

const visit = (path = "/buy", headers: Record<string, string> = {}) =>
  buy(
    new Request(`${baseURL}${path}`, {
      headers: { ...BROWSER, ...headers },
    }),
  );

const asked = (headers: Record<string, string>) =>
  buy(new Request(`${baseURL}/buy`, { headers }));

const openedAt = (response: Response, url = opened.url) => {
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe(url);
};

const openedNothing = (response: Response) => {
  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe(`${baseURL}/`);
};

const flash = (response: Response) => {
  const cookie = response.headers
    .getSetCookie()
    .find((one) => one.startsWith(`${FLASH_ALERT}=`));
  if (!cookie) return "";
  const pair = cookie.split(";")[0];
  return readFlashAlert(pair.slice(FLASH_ALERT.length + 1));
};

const goalLeft = (response: Response) => {
  const cookie = response.headers
    .getSetCookie()
    .find((one) => one.startsWith(`${GOAL_COOKIE}=`));
  if (!cookie) return "";
  const pair = cookie.split(";")[0];
  return decodeURIComponent(pair.slice(GOAL_COOKIE.length + 1));
};

beforeEach(() => {
  for (const key of Object.keys(env)) delete env[key];
  env.POLAR_PRODUCT_ID = "p";
  env.POLAR_PRODUCT_ID_MONTHLY = "pm";
  env.POLAR_PRODUCT_ID_YEARLY = "py";
  opening = async () => opened;
  lastOpening = {};
  signedIn = null;
});

describe("GET /buy", () => {
  it("a refused visit lands on the public site, never on the host the server sees", async () => {
    const response = await buy(
      new Request("https://100.64.0.1-0123456789ab:3002/buy?plan=yearly", {
        headers: { "user-agent": "AhrefsBot/7.0" },
      }),
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${baseURL}/`);
  });

  it("without a Polar token lands on the front page with the closed message", async () => {
    const response = await visit();
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${baseURL}/`);
    expect(flash(response)).toBe(CHECKOUT_CLOSED);
  });

  it("with Polar down lands on the front page with the down message", async () => {
    env.POLAR_ACCESS_TOKEN = "t";
    opening = async () => {
      throw new PolarError("Polar POST /v1/checkouts/: 500");
    };
    const response = await visit();
    expect(response.headers.get("location")).toBe(`${baseURL}/`);
    expect(flash(response)).toBe(CHECKOUT_DOWN);
  });

  it("a checkout that opens goes to Polar with no message", async () => {
    env.POLAR_ACCESS_TOKEN = "t";
    const response = await visit();
    openedAt(response);
    expect(flash(response)).toBe("");
  });

  it("carries our own visitor into the checkout", async () => {
    env.POLAR_ACCESS_TOKEN = "t";
    const visitor = "9f2c".repeat(16);
    const response = await visit("/buy", {
      cookie: `analytics_visitor_id=${visitor}`,
    });
    openedAt(response);
    expect(lastOpening.metadata).toEqual({ analytics_visitor_id: visitor });
  });

  it("opens the plan the link names, monthly when it names none or a closed plan", async () => {
    env.POLAR_ACCESS_TOKEN = "t";
    const yearly = await visit("/buy?plan=yearly");
    openedAt(yearly);
    expect(lastOpening.plan).toBe("yearly");
    for (const path of ["/buy?plan=nonsense", "/buy?plan=lifetime", "/buy"]) {
      lastOpening = {};
      expect(await visit(path)).toBeDefined();
      expect(lastOpening.plan, path).toBe("monthly");
    }
  });

  it("a closed lifetime link opens no lifetime checkout, whatever the orders", async () => {
    env.POLAR_ACCESS_TOKEN = "t";
    const response = await visit("/buy?plan=lifetime");
    openedAt(response);
    expect(lastOpening.plan).toBe("monthly");
    expect(lastOpening.plan).not.toBe("lifetime");
  });

  it("carries nothing for a visit our counter never counted", async () => {
    env.POLAR_ACCESS_TOKEN = "t";
    await visit("/buy", { cookie: "session_token=abc" });
    expect(lastOpening.metadata).toEqual({});
  });

  it("carries no visitor the collector could not have counted", async () => {
    env.POLAR_ACCESS_TOKEN = "t";
    for (const cookie of [
      "analytics_visitor_id=",
      "analytics_visitor_id=abc",
      `analytics_visitor_id=${"a".repeat(63)}`,
      `analytics_visitor_id=${"A".repeat(64)}`,
    ]) {
      lastOpening = {};
      openedAt(await visit("/buy", { cookie }));
      expect(lastOpening.metadata, cookie).toEqual({});
    }
  });

  it("leaves the checkout_started goal with the plan for the head script", async () => {
    env.POLAR_ACCESS_TOKEN = "t";
    for (const plan of ["monthly", "yearly"] as const) {
      const response = await visit(`/buy?plan=${plan}`);
      openedAt(response);
      expect(goalLeft(response)).toBe(`checkout_started:${plan}`);
    }
    expect(goalLeft(await visit())).toBe("checkout_started:monthly");
  });

  it("a price click that opens no checkout still leaves the goal", async () => {
    delete env.POLAR_ACCESS_TOKEN;
    const closed = await visit("/buy?plan=yearly");
    openedNothing(closed);
    expect(flash(closed)).toBe(CHECKOUT_CLOSED);
    expect(goalLeft(closed)).toBe("checkout_started:yearly");
  });
});

const DATACENTER_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

describe("who the buy URL opens a checkout for", () => {
  it("the crawler strings the request log names open no checkout and answer no missing page", async () => {
    env.POLAR_ACCESS_TOKEN = "t";
    for (const agent of [
      "ClaudeBot/1.0",
      "Applebot/0.1",
      "Mozilla/5.0 (compatible; dividendsolo-link-check/1.0; +https://dividendsolo.com)",
      "dividendsolo-site-crawl/1.0 (+https://dividendsolo.com)",
    ]) {
      lastOpening = {};
      const response = await visit("/buy", { "user-agent": agent });
      openedNothing(response);
      expect(lastOpening.plan).toBeUndefined();
    }
  });

  it("a link previewer opens no checkout and answers no missing page", async () => {
    env.POLAR_ACCESS_TOKEN = "t";
    for (const agent of [
      "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
      "facebookexternalhit/1.1",
      "Mozilla/5.0 (compatible; Twitterbot/1.0)",
    ]) {
      lastOpening = {};
      const response = await visit("/buy?plan=yearly", { "user-agent": agent });
      openedNothing(response);
      expect(lastOpening.plan).toBeUndefined();
    }
  });

  it("a request that is not a browser's own navigation opens no checkout and answers no missing page", async () => {
    env.POLAR_ACCESS_TOKEN = "t";
    const probes: Record<string, string>[] = [
      { "user-agent": "curl/8.18.0" },
      { "user-agent": DATACENTER_CHROME },
      { ...BROWSER, "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" },
      { ...BROWSER, "sec-fetch-mode": "no-cors" },
      { ...BROWSER, "sec-fetch-mode": "same-origin" },
    ];
    for (const headers of probes) {
      lastOpening = {};
      openedNothing(await asked(headers));
      expect(lastOpening.plan).toBeUndefined();
    }
    lastOpening = {};
    openedNothing(await buy(new Request(`${baseURL}/buy?plan=yearly`)));
    expect(lastOpening.plan).toBeUndefined();
  });

  it("a link click on the landing page, the desk and the map still opens the checkout", async () => {
    env.POLAR_ACCESS_TOKEN = "t";
    for (const site of ["same-origin", "none"]) {
      const response = await visit("/buy?plan=yearly", {
        "sec-fetch-site": site,
      });
      openedAt(response);
      expect(lastOpening.plan).toBe("yearly");
    }
  });

  it("a crawler or a probe that is not a click leaves the goal alone", async () => {
    env.POLAR_ACCESS_TOKEN = "t";
    expect(goalLeft(await asked({ "user-agent": "curl/8.18.0" }))).toBe("");
    expect(
      goalLeft(
        await visit("/buy?plan=yearly", { "user-agent": "ClaudeBot/1.0" }),
      ),
    ).toBe("");
    expect(
      goalLeft(
        await visit("/buy", {
          ...BROWSER,
          "sec-fetch-mode": "cors",
          "sec-fetch-dest": "empty",
        }),
      ),
    ).toBe("");
  });

  it("a signed-in reader's click on Situation Daily's link still opens the checkout", async () => {
    env.POLAR_ACCESS_TOKEN = "t";
    signedIn = "reader@example.test";
    const response = await visit("/buy?plan=monthly", {
      "sec-fetch-site": "cross-site",
      referer: "https://mail.google.com/",
      cookie: "session_token=abc",
    });
    openedAt(response);
    expect(lastOpening.email).toBe("reader@example.test");
  });
});
