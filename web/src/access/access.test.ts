import { describe, expect, it } from "vitest";
import { accessFor, FREE_WEEK_MS } from "./access";

const now = new Date("2026-10-11T12:00:00Z");
const endsIn = (ms: number) => new Date(now.getTime() + ms);
const day = 24 * 60 * 60 * 1000;
describe("access", () => {
  it("a guest is one hour behind and asked to start the free week", () => {
    expect(accessFor(null, now)).toEqual({
      state: "guest",
      live: false,
      daysLeft: null,
      ask: "start_free_week",
    });
  });

  it("a signed-in person who never started the week is a guest", () => {
    expect(accessFor({ access: "none", freeWeekEndsAt: null }, now).state).toBe(
      "guest",
    );
  });

  it("day 1 of the free week is live with 6 full days left and a buy option", () => {
    const access = accessFor(
      { access: "free_week", freeWeekEndsAt: endsIn(FREE_WEEK_MS - 1000) },
      now,
    );
    expect(access).toEqual({
      state: "free_week",
      live: true,
      daysLeft: 6,
      ask: "buy",
    });
  });

  it("day 7 of the free week is still live with 0 full days left", () => {
    const access = accessFor(
      { access: "free_week", freeWeekEndsAt: endsIn(day / 2) },
      now,
    );
    expect(access).toMatchObject({ live: true, daysLeft: 0 });
  });

  it("day 8 is week over: one hour behind, asked to buy", () => {
    expect(
      accessFor({ access: "free_week", freeWeekEndsAt: endsIn(-1) }, now),
    ).toEqual({
      state: "week_over",
      live: false,
      daysLeft: null,
      ask: "buy",
    });
  });

  it("lifetime is live with no ask", () => {
    expect(
      accessFor({ access: "lifetime", freeWeekEndsAt: endsIn(-day) }, now),
    ).toEqual({
      state: "lifetime",
      live: true,
      daysLeft: null,
      ask: "none",
    });
  });

  it("viewing as free week carries a full free week left", () => {
    const lifetime = { access: "lifetime" as const, freeWeekEndsAt: null };
    expect(accessFor(lifetime, now, "free_week")).toEqual({
      state: "free_week",
      live: true,
      daysLeft: 7,
      ask: "buy",
    });
    expect(
      accessFor(
        { access: "free_week", freeWeekEndsAt: endsIn(day / 2) },
        now,
        "free_week",
      ).daysLeft,
    ).toBe(7);
  });

  it("a tester can switch to any state", () => {
    const person = { access: "lifetime" as const, freeWeekEndsAt: null };
    expect(accessFor(person, now, "week_over")).toMatchObject({
      state: "week_over",
      live: false,
    });
    expect(accessFor(person, now, "guest")).toMatchObject({
      state: "guest",
      ask: "start_free_week",
    });
  });

  it("a subscription is live with no ask until its period ends", () => {
    expect(
      accessFor(
        {
          access: "subscription",
          freeWeekEndsAt: null,
          subscriptionEndsAt: endsIn(day),
        },
        now,
      ),
    ).toEqual({
      state: "subscription",
      live: true,
      daysLeft: null,
      ask: "none",
    });
  });

  it("a subscription at the moment its period ends reads one hour behind", () => {
    const endsAt = endsIn(-1);
    expect(
      accessFor(
        {
          access: "subscription",
          freeWeekEndsAt: null,
          subscriptionEndsAt: endsAt,
        },
        now,
      ),
    ).toEqual({
      state: "week_over",
      live: false,
      daysLeft: null,
      ask: "buy",
    });
    expect(
      accessFor(
        {
          access: "subscription",
          freeWeekEndsAt: null,
          subscriptionEndsAt: endsAt,
        },
        endsAt,
      ).live,
    ).toBe(false);
  });

  it("lifetime outranks a subscription period that has ended", () => {
    expect(
      accessFor(
        {
          access: "lifetime",
          freeWeekEndsAt: null,
          subscriptionEndsAt: endsIn(-day),
        },
        now,
      ).state,
    ).toBe("lifetime");
  });

  it("a subscription with no period end is one hour behind", () => {
    expect(
      accessFor({ access: "subscription", freeWeekEndsAt: null }, now),
    ).toMatchObject({ state: "week_over", live: false });
  });
});
