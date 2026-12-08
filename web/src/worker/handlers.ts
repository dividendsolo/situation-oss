import type { Env } from "@/config/env";
import {
  loadFeeds,
  loadLiveChannels,
  loadMaps,
  loadMarkets,
  loadSituations,
  loadXSettings,
} from "@/config/situations";
import { loadTickers } from "@/config/tickers";
import { recordMissingDays } from "@/daily/archive";
import { sendDaily } from "@/daily/digest";
import { jevClient } from "@/daily/jev";
import type { AnyDatabase } from "@/db/database";
import { aircraftPace, snapshotAircraft } from "@/jobs/aircraft";
import { refreshDebtClock } from "@/jobs/debt-clock";
import { refreshOil } from "@/jobs/eia-oil";
import { refreshQuotes } from "@/jobs/quotes";
import { refreshLiveState } from "@/jobs/youtube-live";
import { envMailer } from "@/mail/mailer";
import { watchedSymbols, withWatched } from "@/tickers/store";
import { wireLlm } from "@/wire/classifier";
import { refreshWire } from "@/wire/refresh";
import { fetchFeed } from "@/wire/rss";
import { xClient } from "@/x/client";
import { postDaily, xPoster } from "@/x/daily-post";
import { refreshX } from "@/x/refresh";
import { refreshUsage } from "@/x/usage";

export function jobHandlers(
  db: AnyDatabase,
  env: Env,
  now: () => Date = () => new Date(),
) {
  const feeds = loadFeeds();
  const x = loadXSettings();
  const maps = loadMaps();
  const aircraftReads = aircraftPace();
  const markets = loadMarkets();
  const liveChannels = loadLiveChannels();
  const youtubeKey = env.YOUTUBE_API_KEY;
  const { population } = loadTickers();
  const xToken = env.X_BEARER_TOKEN;
  const eiaKey = env.EIA_API_KEY;
  const situations = loadSituations();
  const resendKey = env.RESEND_API_KEY;
  const sameStory = jevClient(env.AI_GATEWAY_API_KEY);
  const baseURL = env.BETTER_AUTH_URL ?? "https://situation.dividendsolo.com";
  const llm = wireLlm({ db, env, situations, now });
  const xUser =
    env.X_CONSUMER_KEY &&
    env.X_CONSUMER_SECRET &&
    env.X_ACCESS_TOKEN &&
    env.X_ACCESS_SECRET
      ? {
          consumerKey: env.X_CONSUMER_KEY,
          consumerSecret: env.X_CONSUMER_SECRET,
          accessToken: env.X_ACCESS_TOKEN,
          accessSecret: env.X_ACCESS_SECRET,
        }
      : null;
  const handlers: Record<string, () => Promise<unknown>> = {
    "wire-refresh": () =>
      refreshWire(
        db,
        feeds,
        (feed) => fetchFeed(feed),
        now(),
        console.warn,
        llm.hold,
        llm.classify,
      ),
    "wire-llm": llm.classify,
    "x-refresh": async () =>
      x.enabled && xToken
        ? refreshX({
            db,
            client: xClient(db, xToken, now),
            handles: x.handles,
            monthlyBudgetUsd: x.monthlyBudgetUsd,
            now,
            hold: llm.hold,
            classify: llm.classify,
          })
        : { skipped: "X is off or X_BEARER_TOKEN is not set" },
    "x-usage": async () =>
      x.enabled && xToken
        ? refreshUsage(db, xClient(db, xToken, now), now())
        : { skipped: "X is off or X_BEARER_TOKEN is not set" },
    aircraft: () => snapshotAircraft(db, maps, now(), aircraftReads),
    quotes: async () =>
      refreshQuotes(db, withWatched(markets, await watchedSymbols(db)), now()),
    "youtube-live": async () =>
      youtubeKey
        ? refreshLiveState(db, liveChannels, youtubeKey, now())
        : { skipped: "YOUTUBE_API_KEY is not set" },
    "debt-clock": () => refreshDebtClock(db, population, now()),
    "eia-oil": async () =>
      eiaKey
        ? refreshOil(db, eiaKey, now())
        : { skipped: "EIA_API_KEY is not set" },
    "daily-digest": async () =>
      resendKey
        ? sendDaily({
            db,
            situations,
            sendMail: envMailer(env),
            sameStory,
            baseURL,
            now: now(),
          })
        : { skipped: "RESEND_API_KEY is not set" },
    "daily-archive": () => recordMissingDays(db, now()),
    "x-daily-post": async () =>
      xUser
        ? postDaily({
            db,
            situations,
            createPost: xPoster(xUser),
            baseURL,
            now: now(),
          })
        : { skipped: "the X_CONSUMER_* and X_ACCESS_* keys are not set" },
  };
  return handlers;
}
