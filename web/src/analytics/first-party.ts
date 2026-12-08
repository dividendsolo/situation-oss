export const COLLECTOR_ORIGIN = "https://analytics.dividendsolo.com";

export const TRACKER_PREFIX = "/a";

export const TRACKER_PATH = `${TRACKER_PREFIX}/script.js`;

export const TRACKER_EVENT_PATH = `${TRACKER_PREFIX}/event`;

export const REPLAY_PATH = `${TRACKER_PREFIX}/replay.js`;

export function firstPartyTrackerRewrites() {
  return [
    {
      source: `${TRACKER_PREFIX}/:path*`,
      destination: `${COLLECTOR_ORIGIN}${TRACKER_PREFIX}/:path*`,
    },
  ];
}
