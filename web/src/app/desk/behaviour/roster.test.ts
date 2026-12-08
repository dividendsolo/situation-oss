import { describe, expect, it } from "vitest";
import {
  channelChanged,
  readRoster,
  rosterDiff,
  rosterIndex,
  sameRoster,
  upcomingNotes,
} from "./roster";

const channel = (
  key: string,
  url = `https://www.youtube-nocookie.com/embed/${key}`,
) => ({
  key,
  url,
  title: key,
  short: key.toUpperCase(),
});

const MAP = channel("hormuz", "/map/hormuz/embed");
const AL_JAZEERA = channel("UCNye-wNBqNL5ZzHSJj3l8Bg");
const TRT = channel("UC7fWeaHhqgM4Ry-RMpM2YYw");

describe("the roster the desk holds", () => {
  it("reads the roster the page shipped, and nothing from a broken one", () => {
    expect(readRoster(undefined)).toEqual({
      channels: [],
      upcoming: [],
      streamers: [],
    });
    expect(readRoster("{")).toEqual({
      channels: [],
      upcoming: [],
      streamers: [],
    });
    expect(readRoster(JSON.stringify({ channels: [MAP] }))).toEqual({
      channels: [MAP],
      upcoming: [],
      streamers: [],
    });
  });

  it("counts a channel the desk did not hold as gone live", () => {
    const diff = rosterDiff(
      { channels: [MAP, AL_JAZEERA], upcoming: [], streamers: [] },
      { channels: [MAP, AL_JAZEERA, TRT], upcoming: [], streamers: [] },
    );
    expect(diff.live.map((c) => c.key)).toEqual([TRT.key]);
    expect(diff.offline).toEqual([]);
    expect(diff.channels).toEqual([MAP, AL_JAZEERA, TRT]);
  });

  it("counts a channel the refresh no longer lists as offline", () => {
    const diff = rosterDiff(
      { channels: [MAP, AL_JAZEERA], upcoming: [], streamers: [] },
      { channels: [MAP], upcoming: [], streamers: [] },
    );
    expect(diff.offline.map((c) => c.key)).toEqual([AL_JAZEERA.key]);
    expect(diff.live).toEqual([]);
  });

  it("finds nothing in the diff when the roster did not move", () => {
    const roster = { channels: [MAP, AL_JAZEERA], upcoming: [], streamers: [] };
    const diff = rosterDiff(roster, {
      channels: [MAP, AL_JAZEERA],
      upcoming: [],
      streamers: [],
    });
    expect(diff.live).toEqual([]);
    expect(diff.offline).toEqual([]);
    expect(
      sameRoster(roster, {
        channels: diff.channels,
        upcoming: diff.upcoming,
        streamers: [],
      }),
    ).toBe(true);
    expect(
      sameRoster(roster, { channels: [MAP], upcoming: [], streamers: [] }),
    ).toBe(false);
  });

  it("counts a streamer the desk did not hold as on air", () => {
    const MARIO = {
      title: "Mario Nawfal",
      short: "MARIO",
      url: "https://www.youtube.com/watch?v=abc12345678",
    };
    const held = { channels: [MAP], upcoming: [], streamers: [] };
    const diff = rosterDiff(held, {
      channels: [MAP],
      upcoming: [],
      streamers: [MARIO],
    });
    expect(diff.streamers).toEqual([MARIO]);
    expect(diff.live).toEqual([]);
    expect(diff.offline).toEqual([]);
    expect(sameRoster(held, { ...held, streamers: [MARIO] })).toBe(false);
  });

  it("carries every streamer who is live now, even one the desk already holds", () => {
    const MARIO = {
      title: "Mario Nawfal",
      short: "MARIO",
      url: "https://www.youtube.com/watch?v=abc12345678",
    };
    const roster = { channels: [MAP], upcoming: [], streamers: [MARIO] };
    const later = {
      ...MARIO,
      url: "https://www.youtube.com/watch?v=zzz99999999",
    };
    const diff = rosterDiff(roster, {
      channels: [MAP],
      upcoming: [],
      streamers: [later],
    });
    expect(diff.streamers).toEqual([later]);
    expect(
      sameRoster(roster, { channels: [MAP], upcoming: [], streamers: [later] }),
    ).toBe(false);
  });

  it("carries no streamer once the roster says they are offline", () => {
    const MARIO = {
      title: "Mario Nawfal",
      short: "MARIO",
      url: "https://www.youtube.com/watch?v=abc12345678",
    };
    const diff = rosterDiff(
      { channels: [MAP], upcoming: [], streamers: [MARIO] },
      { channels: [MAP], upcoming: [], streamers: [] },
    );
    expect(diff.streamers).toEqual([]);
    expect(diff.streamersOffline).toEqual([MARIO]);
    expect(diff.live).toEqual([]);
    expect(diff.offline).toEqual([]);
  });

  it("carries the upcoming entries the refresh brought", () => {
    const upcoming = [
      { title: "TRT World", startsAt: "2026-10-19T13:00:00.000Z" },
    ];
    const diff = rosterDiff(
      { channels: [MAP], upcoming: [], streamers: [] },
      { channels: [MAP], upcoming, streamers: [] },
    );
    expect(diff.upcoming).toEqual(upcoming);
    expect(diff.live).toEqual([]);
    expect(diff.offline).toEqual([]);
    expect(
      sameRoster(
        { channels: [MAP], upcoming: [], streamers: [] },
        { channels: [MAP], upcoming, streamers: [] },
      ),
    ).toBe(false);
  });
});

describe("the upcoming entries the masthead is handed", () => {
  it("reads a start time as the seconds since the epoch, as Rails does", () => {
    expect(
      upcomingNotes([
        { title: "TRT World", startsAt: "2026-10-19T13:00:00.000Z" },
      ]),
    ).toEqual([
      {
        title: "TRT World",
        startsAt: Math.floor(Date.parse("2026-10-19T13:00:00.000Z") / 1000),
      },
    ]);
  });

  it("keeps an entry with no start time as it is", () => {
    expect(upcomingNotes([{ title: "TRT World", startsAt: null }])).toEqual([
      { title: "TRT World", startsAt: null },
    ]);
  });
});

describe("the channel the player is on", () => {
  it("keeps playing when the roster changes around it", () => {
    expect(channelChanged(AL_JAZEERA, channel(AL_JAZEERA.key))).toBe(false);
  });

  it("moves off a channel that is gone, and off a channel that moved streams", () => {
    expect(channelChanged(AL_JAZEERA, undefined)).toBe(true);
    expect(
      channelChanged(AL_JAZEERA, channel(AL_JAZEERA.key, "https://x/1")),
    ).toBe(true);
    expect(channelChanged(undefined, MAP)).toBe(true);
  });

  it("lands a channel that dropped while playing on the first one still live", () => {
    const channels = [MAP, TRT];
    expect(rosterIndex(channels, AL_JAZEERA.key)).toBe(0);
    expect(
      channelChanged(
        AL_JAZEERA,
        channels[rosterIndex(channels, AL_JAZEERA.key)],
      ),
    ).toBe(true);
    expect(rosterIndex(channels, TRT.key)).toBe(1);
    expect(rosterIndex(channels, null)).toBe(0);
  });
});
