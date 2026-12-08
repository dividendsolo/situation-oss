import { describe, expect, it } from "vitest";
import { type Access, accessFor } from "@/access/access";
import { loadSituations } from "@/config/situations";
import { people, tickers, youtubeLive } from "@/db/schema";
import type { Visitor } from "@/desk/visitor";
import { testDatabase } from "@/test/database";
import { lastKnownStatuses } from "@/youtube/store";
import { channelsFor, rosterFor, streamersFor } from "./data";
import { deskRefresh } from "./refresh";

const now = new Date("2026-10-11T12:00:00Z");
const situations = loadSituations();
const live = accessFor(
  { access: "free_week", freeWeekEndsAt: new Date("2026-10-18T12:00:00Z") },
  now,
);
const guest = accessFor(null, now);

const asVisitor = (
  access: Access,
  person: Visitor["person"] = null,
): Visitor => ({ person, access, tester: false, viewAs: null });

const find = (key: string) => {
  const situation = situations.find((s) => s.key === key);
  if (!situation) throw new Error(key);
  return situation;
};

const AL_JAZEERA = "UCNye-wNBqNL5ZzHSJj3l8Bg";
const MARIO = "UCTWBp-39z6tvz4-LQB-Z_QA";

const status = (
  channelId: string,
  state: "live" | "upcoming" | "offline",
  startsAt: Date | null = null,
) =>
  new Map([
    [
      channelId,
      {
        state,
        videoId: state === "offline" ? null : "vid1",
        title: "Al Jazeera English LIVE",
        startsAt,
      },
    ],
  ]);

const shorts = (roster: ReturnType<typeof rosterFor>) =>
  roster.channels.map((channel) => channel.short);

describe("the roster a situation carries", () => {
  it("is the channel list the page draws, from the one function", () => {
    const found = status(AL_JAZEERA, "live");
    const roster = rosterFor(
      find("hormuz"),
      live,
      found,
      streamersFor(live, found),
    );
    expect(roster.channels).toEqual(channelsFor(find("hormuz"), live, found));
    expect(shorts(roster)).toEqual([
      "MAP",
      "AL JAZEERA",
      "SHIPS",
      "AIR",
      "GPS JAM",
    ]);
  });

  it("carries the upcoming entries of a live reader", () => {
    const startsAt = new Date("2026-10-11T13:00:00Z");
    const roster = rosterFor(
      find("hormuz"),
      live,
      status(AL_JAZEERA, "upcoming", startsAt),
      streamersFor(live, status(AL_JAZEERA, "upcoming", startsAt)),
    );
    expect(roster.upcoming).toEqual([
      { title: "Al Jazeera English", startsAt: startsAt.toISOString() },
    ]);
    expect(shorts(roster)).toEqual(["MAP", "SHIPS", "AIR", "GPS JAM"]);
  });

  it("carries a streamer that is on air, and one that is not", () => {
    const found = status(MARIO, "live");
    const roster = rosterFor(
      find("hormuz"),
      live,
      found,
      streamersFor(live, found),
    );
    expect(roster.streamers).toEqual([
      {
        title: "Mario Nawfal",
        short: "MARIO",
        url: "https://www.youtube.com/watch?v=vid1",
      },
    ]);
    const offline = status(MARIO, "offline");
    expect(
      rosterFor(find("hormuz"), live, offline, streamersFor(live, offline))
        .streamers,
    ).toEqual([]);
    const soon = status(MARIO, "upcoming");
    expect(
      rosterFor(find("hormuz"), live, soon, streamersFor(live, soon)).streamers,
    ).toEqual([]);
    expect(
      rosterFor(find("hormuz"), guest, found, streamersFor(guest, found))
        .streamers,
    ).toEqual([]);
  });

  it("gives a guest the map alone, and no upcoming entries", () => {
    const upcoming = status(
      AL_JAZEERA,
      "upcoming",
      new Date("2026-10-11T13:00:00Z"),
    );
    const roster = rosterFor(
      find("hormuz"),
      guest,
      upcoming,
      streamersFor(guest, upcoming),
    );
    expect(roster.channels.map((channel) => channel.url)).toEqual([
      "/map/hormuz/embed",
    ]);
    expect(roster.upcoming).toEqual([]);
    expect(roster.streamers).toEqual([]);
  });
});

describe("the desk refresh payload", () => {
  it("carries every situation's roster beside its wire", async () => {
    const db = await testDatabase();
    const payload = await deskRefresh(db, situations, asVisitor(guest), now);
    expect(Object.keys(payload.rosters).join(",")).toBe(
      "hormuz,ukraine,us_debt,plague,weather,ai_hacking",
    );
    expect(Object.keys(payload.rosters).sort()).toEqual(
      Object.keys(payload.panels).sort(),
    );
    expect(payload.rosters.hormuz?.channels).toEqual(
      rosterFor(find("hormuz"), guest, new Map(), []).channels,
    );
  });

  it("carries the reader state the page was drawn for", async () => {
    const db = await testDatabase();
    const guestPayload = await deskRefresh(
      db,
      situations,
      asVisitor(guest),
      now,
    );
    expect(guestPayload.reader).toBe("out:guest");
    const quiet = await deskRefresh(
      db,
      situations,
      asVisitor(accessFor({ access: "none", freeWeekEndsAt: null }, now), {
        id: "qa",
        email: "qa@example.com",
        access: "none",
        freeWeekEndsAt: null,
        subscriptionEndsAt: null,
        confirmedAt: now,
        dailySubscribed: false,
        unsubscribeToken: "qa-token",
        hasPassword: false,
      }),
      now,
    );
    expect(quiet.reader).toBe("in:guest");
    const livePayload = await deskRefresh(
      db,
      situations,
      asVisitor(live, {
        id: "qa",
        email: "qa@example.com",
        access: "free_week",
        freeWeekEndsAt: new Date("2026-10-18T12:00:00Z"),
        subscriptionEndsAt: null,
        confirmedAt: now,
        dailySubscribed: true,
        unsubscribeToken: "qa-token",
        hasPassword: false,
      }),
      now,
    );
    expect(livePayload.reader).toBe("in:free_week");
  });

  it("carries the same roster the page load draws, live channels and all", async () => {
    const db = await testDatabase();
    await db.insert(youtubeLive).values([
      {
        channelId: AL_JAZEERA,
        state: "live",
        videoId: "aj7",
        title: "Al Jazeera English LIVE",
        startsAt: null,
        checkedAt: now,
      },
      {
        channelId: MARIO,
        state: "live",
        videoId: "mario7",
        title: "Mario Nawfal",
        startsAt: null,
        checkedAt: now,
      },
    ]);
    const payload = await deskRefresh(db, situations, asVisitor(live), now);
    const statuses = await lastKnownStatuses(db);
    for (const situation of situations) {
      expect(payload.rosters[situation.key]).toEqual(
        rosterFor(
          situation,
          live as Access,
          statuses,
          streamersFor(live as Access, statuses),
        ),
      );
    }
    expect(
      shorts(
        payload.rosters.hormuz ?? { channels: [], upcoming: [], streamers: [] },
      ),
    ).toEqual(["MAP", "AL JAZEERA", "SHIPS", "AIR", "GPS JAM"]);
    expect(payload.rosters.hormuz?.streamers).toEqual([
      {
        title: "Mario Nawfal",
        short: "MARIO",
        url: "https://www.youtube.com/watch?v=mario7",
      },
    ]);
  });

  it("carries the person's own tickers, and a guest's refresh carries none", async () => {
    const db = await testDatabase();
    await db.insert(people).values({
      id: "qa",
      email: "qa@example.com",
      unsubscribeToken: "qa-token",
    });
    await db.insert(tickers).values({ personId: "qa", symbol: "AAPL" });
    const mine = await deskRefresh(
      db,
      situations,
      asVisitor(live, {
        id: "qa",
        email: "qa@example.com",
        access: "free_week",
        freeWeekEndsAt: new Date("2026-10-18T12:00:00Z"),
        subscriptionEndsAt: null,
        confirmedAt: now,
        dailySubscribed: true,
        unsubscribeToken: "qa-token",
        hasPassword: true,
      }),
      now,
    );
    expect(mine.strip).toContain("MY TICKERS");
    expect(mine.strip).toContain('data-ticker="AAPL"');
    expect(
      (await deskRefresh(db, situations, asVisitor(guest), now)).strip,
    ).not.toContain("MY TICKERS");
  });
});
