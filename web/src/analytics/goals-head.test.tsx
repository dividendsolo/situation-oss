import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { runInNewContext } from "node:vm";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PLANS } from "@/polar/plans";
import {
  CHECKOUT_STARTED,
  checkoutGoalCookie,
  GOAL_COOKIE,
  GOAL_COOKIE_SNIPPET,
  GOAL_EVENT_PATH,
  goalBody,
  goalReporterSnippet,
  SHARE_OPEN_SNIPPET,
  sharedDeskPath,
} from "./goals";
import { GoalsHead } from "./goals-head";
import { TRACKER_SITE } from "./tracker";

const SITE = TRACKER_SITE;

const PRODUCTION = {
  NODE_ENV: "production",
  BETTER_AUTH_URL: "https://situation.dividendsolo.com",
};

function cookieJar(start: Record<string, string> = {}) {
  const jar = new Map(Object.entries(start));
  return {
    get cookie() {
      return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
    },
    set cookie(text: string) {
      const [pair = "", ...attributes] = text.split(";");
      const [name = "", ...rest] = pair.split("=");
      const value = rest.join("=");
      const expired = attributes.some((one) => /^\s*max-age=0$/i.test(one));
      if (value && !expired) jar.set(name.trim(), value);
      else jar.delete(name.trim());
    },
    all: () => Object.fromEntries(jar),
  };
}

function visit(
  url: string,
  cookies: Record<string, string> = {},
  site: string | null = SITE,
) {
  const at = new URL(url, "https://situation.dividendsolo.com");
  const sent: unknown[][] = [];
  const document = cookieJar(cookies);
  const window: Record<string, unknown> = {};
  const changed: string[] = [];
  runInNewContext(
    goalReporterSnippet(site) + SHARE_OPEN_SNIPPET + GOAL_COOKIE_SNIPPET,
    {
      window,
      document,
      URLSearchParams,
      navigator: {
        sendBeacon: (...args: unknown[]) => {
          sent.push(args);
          return true;
        },
      },
      location: {
        search: at.search,
        pathname: at.pathname,
        hash: at.hash,
        protocol: at.protocol,
      },
      history: {
        replaceState: (_s: unknown, _t: string, next: string) => {
          changed.push(next);
        },
      },
    },
  );
  return { sent, changed, cookies: document.all() };
}

const beacon = (goal: string, properties: unknown = {}) => [
  GOAL_EVENT_PATH,
  goalBody(SITE, goal, properties as Record<string, string>),
];

describe("the goals head", () => {
  it("writes the one inline script, with no script the site does not serve", () => {
    const html = renderToStaticMarkup(<GoalsHead env={PRODUCTION} />);

    expect(html).not.toContain("datafa.st");
    expect(html).not.toContain("datafast");
    expect(html).toContain(
      `<script id="situation-goals">${goalReporterSnippet(SITE)}${SHARE_OPEN_SNIPPET}${GOAL_COOKIE_SNIPPET}</script>`,
    );
  });

  it("carries the request's nonce", () => {
    const html = renderToStaticMarkup(
      <GoalsHead env={PRODUCTION} nonce="abc" />,
    );

    expect(html.match(/nonce="abc"/g)).toHaveLength(1);
    expect(html).toContain(goalReporterSnippet(SITE));
  });

  it("sends a goal to our counter only on the production deploy", () => {
    const production = renderToStaticMarkup(<GoalsHead env={PRODUCTION} />);
    expect(production).toContain(goalReporterSnippet(SITE));
    for (const env of [
      {},
      { NODE_ENV: "development", BETTER_AUTH_URL: PRODUCTION.BETTER_AUTH_URL },
      { NODE_ENV: "production", BETTER_AUTH_URL: "http://localhost:3477" },
    ]) {
      expect(renderToStaticMarkup(<GoalsHead env={env} />)).toContain(
        goalReporterSnippet(null),
      );
    }
  });
});

describe("the share_open goal", () => {
  it("the share redirect carries the one-time marker", () => {
    expect(sharedDeskPath("7")).toBe("/desk?h=7&share_open=1");
  });

  it("fires once with the line id and drops the marker", () => {
    const { sent, changed } = visit(sharedDeskPath("7"));

    expect(sent).toEqual([beacon("share_open", { id: "7" })]);
    expect(changed).toEqual(["/desk?h=7"]);
  });

  it("a reload after the marker is gone fires nothing", () => {
    expect(visit("/desk?h=7").sent).toEqual([]);
  });
});

describe("the first sign-in goals", () => {
  it("fires the goal the sign-in left and drops it", () => {
    const signedIn = visit("/desk", {
      session_token: "abc",
      [GOAL_COOKIE]: "newsletter",
      last_sign_in: "password",
    });

    expect(signedIn.sent).toEqual([beacon("newsletter")]);
    expect(signedIn.cookies[GOAL_COOKIE]).toBeUndefined();
    expect(Object.keys(signedIn.cookies)).toEqual([
      "session_token",
      "last_sign_in",
    ]);
    expect(visit("/desk", signedIn.cookies).sent).toEqual([]);
  });

  it("fires the free week's start on the desk the sign-in landed on", () => {
    const { sent, cookies } = visit("/desk?h=7", {
      [GOAL_COOKIE]: "free_trial",
    });

    expect(sent).toEqual([beacon("free_trial")]);
    expect(cookies[GOAL_COOKIE]).toBeUndefined();
  });

  it("ignores a goal the site never writes", () => {
    const { sent, cookies } = visit("/desk", {
      [GOAL_COOKIE]: "carrier-pigeon",
    });

    expect(sent).toEqual([]);
    expect(cookies[GOAL_COOKIE]).toBeUndefined();
  });

  it("fires nothing on a visit no sign-in led to", () => {
    expect(visit("/desk").sent).toEqual([]);
  });

  it("sends no goal to our counter off the production deploy", () => {
    expect(visit("/desk", { [GOAL_COOKIE]: "free_trial" }, null).sent).toEqual(
      [],
    );
  });
});

describe("the checkout_started goal", () => {
  it("fires the plan /buy's own goal cookie carries, once", () => {
    for (const plan of PLANS) {
      const jar = cookieJar();
      jar.cookie = checkoutGoalCookie(plan);
      const first = visit("/", jar.all());

      expect(first.sent).toEqual([beacon(CHECKOUT_STARTED, { plan })]);
      expect(first.cookies[GOAL_COOKIE]).toBeUndefined();
      expect(visit("/", first.cookies).sent).toEqual([]);
    }
  });

  it("rides a cookie the head script can read", () => {
    const cookie = checkoutGoalCookie("monthly");

    expect(cookie.startsWith(`${GOAL_COOKIE}=`)).toBe(true);
    expect(cookie).not.toContain("HttpOnly");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Max-Age=3600");
  });

  it("ignores a plan the site never writes", () => {
    const { sent, cookies } = visit("/", {
      [GOAL_COOKIE]: `${CHECKOUT_STARTED}:weekly`,
    });

    expect(sent).toEqual([]);
    expect(cookies[GOAL_COOKIE]).toBeUndefined();
  });
});

const RETIRED_GOALS = [
  ["map", "interact"],
  ["sound", "on"],
  ["situation", "switch"],
  ["video", "open"],
].map((words) => words.join("_"));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (/\.test\./.test(path)) return [];
    return statSync(path).isDirectory() ? sourceFiles(path) : [path];
  });
}

describe("the app's own counter", () => {
  const root = join(import.meta.dirname, "..");

  it("names DataFast nowhere", () => {
    const named = sourceFiles(root).flatMap((path) => {
      const source = readFileSync(path, "utf8");
      return /datafa\.st|window\.datafast/i.test(source)
        ? [relative(root, path)]
        : [];
    });

    expect(named).toEqual([]);
  });

  it("names no goal it retired", () => {
    const named = sourceFiles(root).flatMap((path) => {
      const source = readFileSync(path, "utf8");
      return RETIRED_GOALS.filter((goal) => source.includes(goal)).map(
        (goal) => `${relative(root, path)} names ${goal}`,
      );
    });

    expect(named).toEqual([]);
  });
});
