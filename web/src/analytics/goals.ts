import { PLANS, type Plan } from "@/polar/plans";
import { TRACKER_EVENT_PATH } from "./first-party";

export const GOAL_EVENT_PATH = TRACKER_EVENT_PATH;

export type GoalProperties = Record<string, string | number | boolean>;

export const GOAL_NAMES = [
  "payment",
  "scroll-founder",
  "scroll-wire",
  "scroll-holds",
  "scroll-review",
  "scroll-pricing",
  "scroll-footer",
  "newsletter",
  "free_trial",
  "share_open",
  "checkout_started",
  "signup_page",
  "get_it_live",
  "embed_view",
] as const;

export type GoalName = (typeof GOAL_NAMES)[number];

export function goalName(value: string | null): GoalName | null {
  return GOAL_NAMES.find((known) => known === value) ?? null;
}

export const SHARE_OPEN = "share_open" satisfies GoalName;
export const NEWSLETTER = "newsletter" satisfies GoalName;
export const FREE_TRIAL = "free_trial" satisfies GoalName;
export const CHECKOUT_STARTED = "checkout_started" satisfies GoalName;

export const FIRST_SIGN_IN_GOALS = [NEWSLETTER, FREE_TRIAL] as const;

export type FirstSignInGoal = (typeof FIRST_SIGN_IN_GOALS)[number];

export const GOAL_COOKIE = "situation_goal";

const GOAL_VALUE_SEPARATOR = ":";

export const GOAL_COOKIE_SECONDS = 300;

const CHECKOUT_GOAL_SECONDS = 60 * 60;

export const GOAL_COOKIE_OPTIONS = {
  path: "/",
  httpOnly: false,
  sameSite: "lax",
  secure: true,
  maxAge: GOAL_COOKIE_SECONDS,
} as const;

const GOAL_COOKIE_ATTRIBUTES = [
  `Path=${GOAL_COOKIE_OPTIONS.path}`,
  GOAL_COOKIE_OPTIONS.httpOnly ? "HttpOnly" : "",
  `SameSite=${GOAL_COOKIE_OPTIONS.sameSite === "lax" ? "Lax" : GOAL_COOKIE_OPTIONS.sameSite}`,
  GOAL_COOKIE_OPTIONS.secure ? "Secure" : "",
].filter(Boolean);

const goalCookie = (goal: string, seconds: number) =>
  `${GOAL_COOKIE}=${encodeURIComponent(goal)}; Max-Age=${seconds}; ${GOAL_COOKIE_ATTRIBUTES.join("; ")}`;

const checkoutGoal = (plan: Plan) =>
  `${CHECKOUT_STARTED}${GOAL_VALUE_SEPARATOR}${plan}`;

export const checkoutGoalCookie = (plan: Plan) =>
  goalCookie(checkoutGoal(plan), CHECKOUT_GOAL_SECONDS);

export const SHARE_OPEN_SNIPPET = `(function(){try{var p=new URLSearchParams(location.search);if(!p.has("${SHARE_OPEN}"))return;p.delete("${SHARE_OPEN}");var s=p.toString();history.replaceState(null,"",location.pathname+(s?"?"+s:"")+location.hash);var h=p.get("h");if(h)window.situationGoal("${SHARE_OPEN}",{id:h})}catch(e){}})();`;

export const GOAL_COOKIE_SNIPPET = `(function(){try{var m=document.cookie.match(/(?:^|;\\s*)${GOAL_COOKIE}=([^;]*)/);if(!m)return;document.cookie="${GOAL_COOKIE}=;path=/;max-age=0"+(location.protocol==="https:"?";Secure":"");var g=decodeURIComponent(m[1]);var i=g.indexOf("${GOAL_VALUE_SEPARATOR}");var n=i<0?g:g.slice(0,i);var v=i<0?"":g.slice(i+1);if(${JSON.stringify(FIRST_SIGN_IN_GOALS)}.indexOf(n)>=0){window.situationGoal(n);return}if(n==="${CHECKOUT_STARTED}"&&${JSON.stringify(PLANS)}.indexOf(v)>=0)window.situationGoal("${CHECKOUT_STARTED}",{plan:v})}catch(e){}})();`;

export const sharedDeskPath = (id: string) => `/desk?h=${id}&${SHARE_OPEN}=1`;

export function goalBody(
  site: string,
  goal: string,
  properties: GoalProperties,
): string {
  return JSON.stringify({ site, goal, properties });
}

export function sendGoal(
  goal: GoalName,
  site: string | null,
  properties: GoalProperties = {},
): void {
  if (site === null) return;
  if (typeof navigator === "undefined") return;
  if (typeof navigator.sendBeacon !== "function") return;
  try {
    navigator.sendBeacon(GOAL_EVENT_PATH, goalBody(site, goal, properties));
  } catch {}
}

export function goalReporterSnippet(site: string | null): string {
  const beacon =
    site === null
      ? ""
      : `try{navigator.sendBeacon("${GOAL_EVENT_PATH}",JSON.stringify({site:"${site}",goal:n,properties:p||{}}))}catch(e){}`;
  return `window.situationGoal=window.situationGoal||function(n,p){${beacon}};`;
}
