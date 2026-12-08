export type QueuePolicy = {
  expireInSeconds: number;
  retryLimit: number;
  retryDelay: number;
  retryBackoff: boolean;
  retryDelayMax?: number;
};

export type Scheduled = QueuePolicy & {
  name: string;
  cron: string;
  tz: string;
};

export const DAILY_SEND_HOUR = 7;
export const DAILY_ZONE = "America/New_York";

export const POLL_EXPIRY_SECONDS = 300;
export const DAILY_EXPIRY_SECONDS = 900;
export const POLL_RETRY_LIMIT = 2;
export const POLL_RETRY_DELAY_SECONDS = 30;
export const POLL_RETRY_DELAY_MAX_SECONDS = 600;

const POLL: QueuePolicy = {
  expireInSeconds: POLL_EXPIRY_SECONDS,
  retryLimit: POLL_RETRY_LIMIT,
  retryDelay: POLL_RETRY_DELAY_SECONDS,
  retryBackoff: true,
  retryDelayMax: POLL_RETRY_DELAY_MAX_SECONDS,
};

const POLL_NO_RETRY: QueuePolicy = {
  expireInSeconds: POLL_EXPIRY_SECONDS,
  retryLimit: 0,
  retryDelay: 0,
  retryBackoff: false,
};

const DAILY_NO_RETRY: QueuePolicy = {
  ...POLL_NO_RETRY,
  expireInSeconds: DAILY_EXPIRY_SECONDS,
};

export const queuePolicy = ({
  expireInSeconds,
  retryLimit,
  retryDelay,
  retryBackoff,
  retryDelayMax,
}: Scheduled): QueuePolicy => ({
  expireInSeconds,
  retryLimit,
  retryDelay,
  retryBackoff,
  ...(retryDelayMax === undefined ? {} : { retryDelayMax }),
});

export const SCHEDULE: Scheduled[] = [
  { name: "wire-refresh", cron: "* * * * *", tz: "UTC", ...POLL },
  { name: "wire-llm", cron: "* * * * *", tz: "UTC", ...POLL_NO_RETRY },
  { name: "x-refresh", cron: "* * * * *", tz: "UTC", ...POLL_NO_RETRY },
  { name: "aircraft", cron: "* * * * *", tz: "UTC", ...POLL },
  { name: "quotes", cron: "* * * * *", tz: "UTC", ...POLL },
  { name: "x-usage", cron: "*/15 * * * *", tz: "UTC", ...POLL },
  { name: "youtube-live", cron: "*/2 * * * *", tz: "UTC", ...POLL },
  { name: "debt-clock", cron: "7 * * * *", tz: "UTC", ...POLL },
  { name: "eia-oil", cron: "17 */6 * * *", tz: "UTC", ...POLL },
  {
    name: "daily-digest",
    cron: `0 ${DAILY_SEND_HOUR} * * *`,
    tz: DAILY_ZONE,
    ...DAILY_NO_RETRY,
  },
  {
    name: "daily-archive",
    cron: "*/30 * * * *",
    tz: "UTC",
    ...POLL,
  },
  {
    name: "x-daily-post",
    cron: "0 8 * * *",
    tz: "America/New_York",
    ...DAILY_NO_RETRY,
  },
];
