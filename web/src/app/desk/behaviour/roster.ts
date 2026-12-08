export type RosterChannel = {
  key: string;
  url: string;
  title: string;
  short: string;
};

export const isMapSurface = (url: string) => url.startsWith("/map/");

export type RosterUpcoming = { title: string; startsAt: string | null };

export type RosterStreamer = { title: string; short: string; url: string };

export type Roster = {
  channels: RosterChannel[];
  upcoming: RosterUpcoming[];
  streamers: RosterStreamer[];
};

export type RosterDiff = {
  channels: RosterChannel[];
  upcoming: RosterUpcoming[];
  streamers: RosterStreamer[];
  streamersOffline: RosterStreamer[];
  live: RosterChannel[];
  offline: RosterChannel[];
};

export type UpcomingNotice = { title: string; startsAt: number | null };

export const upcomingNotes = (upcoming: RosterUpcoming[]): UpcomingNotice[] =>
  upcoming.map(({ title, startsAt }) => ({
    title,
    startsAt: startsAt ? Math.floor(Date.parse(startsAt) / 1000) : null,
  }));

export const EMPTY_ROSTER: Roster = {
  channels: [],
  upcoming: [],
  streamers: [],
};

export function readRoster(json: string | undefined): Roster {
  if (!json) return EMPTY_ROSTER;
  try {
    const roster = JSON.parse(json) as Partial<Roster>;
    return {
      channels: roster.channels ?? [],
      upcoming: roster.upcoming ?? [],
      streamers: roster.streamers ?? [],
    };
  } catch {
    return EMPTY_ROSTER;
  }
}

export const sameRoster = (a: Roster, b: Roster) =>
  JSON.stringify(a) === JSON.stringify(b);

export function rosterDiff(current: Roster, incoming: Roster): RosterDiff {
  const held = new Set(current.channels.map((channel) => channel.key));
  const after = new Set(incoming.channels.map((channel) => channel.key));
  const onAir = new Set(incoming.streamers.map((streamer) => streamer.title));
  return {
    channels: incoming.channels,
    upcoming: incoming.upcoming,
    streamers: incoming.streamers,
    streamersOffline: current.streamers.filter(
      (streamer) => !onAir.has(streamer.title),
    ),
    live: incoming.channels.filter((channel) => !held.has(channel.key)),
    offline: current.channels.filter((channel) => !after.has(channel.key)),
  };
}

export const rosterIndex = (
  channels: RosterChannel[],
  key: string | null | undefined,
) => {
  const at = key ? channels.findIndex((channel) => channel.key === key) : -1;
  return at < 0 ? 0 : at;
};

export const channelChanged = (
  current: RosterChannel | undefined,
  next: RosterChannel | undefined,
) => !current || !next || current.key !== next.key || current.url !== next.url;
