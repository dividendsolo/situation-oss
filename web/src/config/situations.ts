import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { BoardMapConfig } from "@/map/board";
import { storedPlacesFor } from "@/places/store";
import type { ProductPlan } from "@/polar/plans";

export type Feed = { name: string; url: string };

export const situationsConfigPath =
  process.env.SITUATIONS_CONFIG ??
  join(
    import.meta.dirname ?? join(process.cwd(), "src/config"),
    "../../../config/situations.yml",
  );

type XWireConfig = {
  enabled?: boolean;
  poll_seconds?: number;
  monthly_budget_usd?: number;
};

type RosterConfig = {
  grace_days?: number;
  judge_days?: number;
  windows?: number[];
  story_window_minutes?: number;
  same_area_km?: number;
  echo_max_words?: number;
  bars?: {
    x?: { first_to_break_per_week?: number; echo_share_max?: number };
    feed?: { exclusives_per_week?: number };
    pinned?: { exclusives_per_week?: number };
  };
};

type Config = {
  feeds?: Feed[];
  x_wire?: XWireConfig;
  x_global?: string[];
  roster?: RosterConfig;
  standing_war?: string;
  one_map?: string[];
  one_map_center?: [number, number];
  streamers?: Video[];
  situations?: SituationConfig[];
  markets_strip?: MarketGroup[];
  join?: {
    contact_email?: string;
    polar_product_id?: string;
    polar_product_ids?: Partial<Record<ProductPlan, string>>;
  };
  support_url?: string;
  testers?: string[];
};

export type MapLine = {
  name: string;
  kind: string;
  points: [number, number][];
};

export type MapConfig = BoardMapConfig & {
  airliners?: boolean;
  adsb?: { lat: number; lng: number; nm: number };
  column?: { center: [number, number]; zoom: number };
  wind?: number;
  lines?: MapLine[];
};

export type OilThroughHormuz = {
  million_barrels_per_day: number;
  period: string;
  source_url: string;
  source_title: string;
};

export type Stats = { oil_through_hormuz?: OilThroughHormuz };

export type Clock = { label: string; tz: string; lat?: number; lng?: number };

export type GlobeAnchor = { lat: number; lng: number };

export type Video = {
  channel_id?: string;
  video_id?: string;
  embed_url?: string;
  title: string;
  short?: string;
};

type SituationConfig = {
  key: string;
  name?: string;
  short?: string;
  globe?: GlobeAnchor;
  seo_title?: string;
  seo_description?: string;
  stats?: Stats;
  keywords?: string[];
  x_accounts?: string[];
  clocks?: Clock[];
  wins_ties?: boolean;
  map?: MapConfig;
  videos?: Video[];
};

export type Situation = {
  key: string;
  name: string;
  short: string;
  globe: GlobeAnchor | null;
  keywords: string[];
  xAccounts: string[];
  clocks: Clock[];
  winsTies: boolean;
  videos: Video[];
  hasMap: boolean;
};

export type MarketGroup = { group: string; items: MarketItem[] };

export type MarketItem = {
  symbol: string;
  source?: "cnbc" | "yahoo";
  label: string;
  format?: string;
};

type HeldConfig = { size: number; mtimeMs: number; config: Config };

const heldConfigs = new Map<string, HeldConfig>();

const load = (path: string) => {
  const stat = statSync(path);
  const held = heldConfigs.get(path);
  if (held && held.size === stat.size && held.mtimeMs === stat.mtimeMs) {
    return held.config;
  }
  const config = parse(readFileSync(path, "utf8")) as Config;
  heldConfigs.set(path, { size: stat.size, mtimeMs: stat.mtimeMs, config });
  return config;
};

export function loadFeeds(path = situationsConfigPath): Feed[] {
  return load(path).feeds ?? [];
}

export type XSettings = {
  enabled: boolean;
  monthlyBudgetUsd: number | null;
  handles: string[];
};

export function loadXSettings(path = situationsConfigPath): XSettings {
  const config = load(path);
  const handles = [
    ...(config.x_global ?? []),
    ...(config.situations ?? []).flatMap(
      (situation) => situation.x_accounts ?? [],
    ),
  ];
  return {
    enabled: config.x_wire?.enabled ?? false,
    monthlyBudgetUsd: config.x_wire?.monthly_budget_usd ?? null,
    handles: [...new Set(handles)],
  };
}

export function loadXGlobal(path = situationsConfigPath): string[] {
  return load(path).x_global ?? [];
}

export type RosterSettings = {
  graceDays: number;
  judgeDays: number;
  windows: number[];
  storyWindowMinutes: number;
  sameAreaKm: number;
  echoMaxWords: number;
  xBars: { firstToBreakPerWeek: number; echoShareMax: number };
  feedBars: { exclusivesPerWeek: number };
  pinnedBars: { exclusivesPerWeek: number };
};

export function loadRosterSettings(
  path = situationsConfigPath,
): RosterSettings {
  const roster = load(path).roster ?? {};
  return {
    graceDays: roster.grace_days ?? 14,
    judgeDays: roster.judge_days ?? 30,
    windows: roster.windows ?? [30, 60, 90],
    storyWindowMinutes: roster.story_window_minutes ?? 30,
    sameAreaKm: roster.same_area_km ?? 50,
    echoMaxWords: roster.echo_max_words ?? 3,
    xBars: {
      firstToBreakPerWeek: roster.bars?.x?.first_to_break_per_week ?? 1,
      echoShareMax: roster.bars?.x?.echo_share_max ?? 0.5,
    },
    feedBars: {
      exclusivesPerWeek: roster.bars?.feed?.exclusives_per_week ?? 1,
    },
    pinnedBars: {
      exclusivesPerWeek: roster.bars?.pinned?.exclusives_per_week ?? 1,
    },
  };
}

export function loadMaps(path = situationsConfigPath) {
  return (load(path).situations ?? []).flatMap((situation) =>
    situation.map ? [{ key: situation.key, map: situation.map }] : [],
  );
}

export function loadMarkets(path = situationsConfigPath): MarketItem[] {
  return (load(path).markets_strip ?? []).flatMap((group) => group.items);
}

export function loadSituations(path = situationsConfigPath): Situation[] {
  return (load(path).situations ?? []).map((situation) => ({
    key: situation.key,
    name: situation.name ?? situation.key,
    globe: situation.globe ?? null,
    keywords: situation.keywords ?? [],
    xAccounts: situation.x_accounts ?? [],
    clocks: situation.clocks ?? [],
    winsTies: situation.wins_ties === true,
    videos: situation.videos ?? [],
    hasMap: Boolean(situation.map),
    short: situation.short ?? situation.name ?? situation.key,
  }));
}

export type SunPlace = [number, number];

export function loadSunPlaces(
  path = situationsConfigPath,
): Record<string, SunPlace> {
  return Object.fromEntries(
    (load(path).situations ?? []).flatMap((situation) => {
      const clock = (situation.clocks ?? [])[0];
      return clock?.lat !== undefined && clock.lng !== undefined
        ? [[situation.key, [clock.lat, clock.lng] as SunPlace]]
        : [];
    }),
  );
}

export type LiveChannel = { channelId: string; title: string };

export function loadLiveChannels(path = situationsConfigPath): LiveChannel[] {
  const config = load(path);
  const streams = [
    ...(config.situations ?? []).flatMap((situation) => situation.videos ?? []),
    ...(config.streamers ?? []),
  ];
  const byId = new Map<string, string>();
  for (const video of streams) {
    if (!video.channel_id) continue;
    if (!byId.has(video.channel_id)) byId.set(video.channel_id, video.title);
  }
  return [...byId].map(([channelId, title]) => ({ channelId, title }));
}

export function loadStreamers(path = situationsConfigPath): Video[] {
  return load(path).streamers ?? [];
}

export function loadStandingWar(path = situationsConfigPath): string | null {
  return load(path).standing_war ?? null;
}

export type MapSituation = {
  key: string;
  name: string;
  short: string;
  seoTitle: string | null;
  seoDescription: string | null;
  map: MapConfig;
  stats: Stats | null;
};

export function loadMapSituation(
  key: string,
  path = situationsConfigPath,
): MapSituation | null {
  const situation = (load(path).situations ?? []).find((s) => s.key === key);
  return situation ? mapSituationOf(situation) : null;
}

function mapSituationOf(situation: SituationConfig): MapSituation | null {
  if (!situation.map) return null;
  const configured = situation.map.places ?? [];
  const taken = new Set(configured.map((place) => place.name.toLowerCase()));
  const written = storedPlacesFor(situation.key).filter(
    (place) => !taken.has(place.name.toLowerCase()),
  );
  return {
    key: situation.key,
    name: situation.name ?? situation.key,
    short: situation.short ?? situation.name ?? situation.key,
    seoTitle: situation.seo_title ?? null,
    seoDescription: situation.seo_description ?? null,
    map: { ...situation.map, places: [...configured, ...written] },
    stats: situation.stats ?? null,
  };
}

export function loadMapSituations(path = situationsConfigPath): MapSituation[] {
  return (load(path).situations ?? []).flatMap((situation) => {
    const map = mapSituationOf(situation);
    return map ? [map] : [];
  });
}

export function loadOneMapSituations(
  path = situationsConfigPath,
): MapSituation[] {
  const keys = new Set(load(path).one_map ?? []);
  return loadMapSituations(path).filter((situation) => keys.has(situation.key));
}

export function loadOneMapCenter(
  path = situationsConfigPath,
): [number, number] | null {
  return load(path).one_map_center ?? null;
}

export function loadPolarProductIds(
  path = situationsConfigPath,
): Partial<Record<ProductPlan, string>> {
  const join = load(path).join ?? {};
  const written = join.polar_product_ids ?? {};
  const lifetime = written.lifetime ?? join.polar_product_id;
  return {
    ...written,
    ...(lifetime ? { lifetime } : {}),
  };
}

export function loadPolarProductId(path = situationsConfigPath) {
  return loadPolarProductIds(path).lifetime || undefined;
}

export function loadContactEmail(path = situationsConfigPath) {
  return load(path).join?.contact_email ?? "";
}

export function loadMarketGroups(path = situationsConfigPath): MarketGroup[] {
  return load(path).markets_strip ?? [];
}

export function loadTesters(path = situationsConfigPath) {
  return (load(path).testers ?? []).map((email) => email.toLowerCase());
}

export function loadSupportUrl(path = situationsConfigPath) {
  return load(path).support_url || undefined;
}
