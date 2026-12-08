export type AccessLevel = "none" | "free_week" | "lifetime" | "subscription";

export type AccessState =
  | "guest"
  | "free_week"
  | "week_over"
  | "lifetime"
  | "subscription";

export type Ask = "start_free_week" | "buy" | "none";

export type Person = {
  access: AccessLevel;
  freeWeekEndsAt: Date | null;
  subscriptionEndsAt?: Date | null;
};

export type Access = {
  state: AccessState;
  live: boolean;
  daysLeft: number | null;
  ask: Ask;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export const FREE_WEEK_MS = 7 * DAY_MS;

export const FREE_WEEK_DAYS = FREE_WEEK_MS / DAY_MS;

const byState: Record<AccessState, Omit<Access, "daysLeft">> = {
  guest: { state: "guest", live: false, ask: "start_free_week" },
  free_week: { state: "free_week", live: true, ask: "buy" },
  week_over: { state: "week_over", live: false, ask: "buy" },
  lifetime: { state: "lifetime", live: true, ask: "none" },
  subscription: { state: "subscription", live: true, ask: "none" },
};

const subscriptionIsLive = (person: Person, now: Date) =>
  Boolean(person.subscriptionEndsAt && person.subscriptionEndsAt > now);

export function stateOf(person: Person | null, now: Date): AccessState {
  if (!person) return "guest";
  if (person.access === "lifetime") return "lifetime";
  if (person.access === "subscription")
    return subscriptionIsLive(person, now) ? "subscription" : "week_over";
  if (person.access === "free_week" && person.freeWeekEndsAt) {
    return person.freeWeekEndsAt > now ? "free_week" : "week_over";
  }
  return "guest";
}

function daysLeftIn(
  person: Person | null,
  now: Date,
  state: AccessState,
  viewAs: boolean,
) {
  if (state !== "free_week") return null;
  if (viewAs) return FREE_WEEK_DAYS;
  if (!person?.freeWeekEndsAt) return null;
  return Math.floor((person.freeWeekEndsAt.getTime() - now.getTime()) / DAY_MS);
}

export function accessFor(
  person: Person | null,
  now: Date,
  testerOverride?: AccessState,
): Access {
  const state = testerOverride ?? stateOf(person, now);
  return {
    ...byState[state],
    daysLeft: daysLeftIn(person, now, state, Boolean(testerOverride)),
  };
}

export const GUEST_DELAY_MS = 60 * 60 * 1000;

export const VIEW_AS_COOKIE = "qa_view_as";

export const VIEW_AS_STATES: AccessState[] = [
  "guest",
  "free_week",
  "week_over",
  "subscription",
  "lifetime",
];

export const viewAsState = (value: string | undefined) =>
  VIEW_AS_STATES.find((state) => state === value);

export const isLiveState = (state: AccessState) => byState[state].live;

export const readerNow = (access: Pick<Access, "live">, now: Date) =>
  access.live ? now : new Date(now.getTime() - GUEST_DELAY_MS);
