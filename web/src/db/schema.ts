import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const at = (name: string) => timestamp(name, { withTimezone: true });

export const accessLevels = [
  "none",
  "free_week",
  "lifetime",
  "subscription",
] as const;

export const liveStates = ["live", "upcoming", "offline"] as const;

export type LiveState = (typeof liveStates)[number];

export const people = pgTable("people", {
  id: text("id").primaryKey(),
  name: text("name").notNull().default(""),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  access: text("access", { enum: accessLevels }).notNull().default("none"),
  freeWeekEndsAt: at("free_week_ends_at"),
  subscriptionEndsAt: at("subscription_ends_at"),
  refundedPeriodStart: at("refunded_period_start"),
  confirmedAt: at("confirmed_at"),
  dailySubscribed: boolean("daily_subscribed").notNull().default(false),
  unsubscribedAt: at("unsubscribed_at"),
  unsubscribeToken: text("unsubscribe_token").notNull().unique(),
  polarOrderId: text("polar_order_id").unique(),
  signedInAt: at("signed_in_at"),
  landingPath: text("landing_path"),
  referrer: text("referrer"),
  utmSource: text("utm_source"),
  utmMedium: text("utm_medium"),
  utmCampaign: text("utm_campaign"),
  utmTerm: text("utm_term"),
  utmContent: text("utm_content"),
  firstSeenAt: at("first_seen_at"),
  createdAt: at("created_at").notNull().defaultNow(),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    userId: text("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    expiresAt: at("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (table) => [index("sessions_person_id_idx").on(table.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    password: text("password"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: at("access_token_expires_at"),
    refreshTokenExpiresAt: at("refresh_token_expires_at"),
    scope: text("scope"),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (table) => [index("accounts_person_id_idx").on(table.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: at("expires_at").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)],
);

export const headlines = pgTable(
  "headlines",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    url: text("url").notNull().unique(),
    title: text("title").notNull(),
    source: text("source").notNull(),
    postedAt: at("posted_at").notNull(),
    editedAt: at("edited_at"),
    fetchedAt: at("fetched_at").notNull(),
    mediaType: text("media_type"),
    mediaUrl: text("media_url"),
    mediaPreviewUrl: text("media_preview_url"),
    quoteAuthor: text("quote_author"),
    quoteText: text("quote_text"),
    llmState: text("llm_state"),
    llmClaimedAt: at("llm_claimed_at"),
    llmSounds: text("llm_sounds"),
    llmLaunchKind: text("llm_launch_kind"),
    llmReason: text("llm_reason"),
  },
  (table) => [index("headlines_posted_at_idx").on(table.postedAt)],
);

export type DailyIssueSection = {
  situation: string;
  entries: {
    id: number;
    source: string;
    postedAt: string;
    displayText: string;
  }[];
};

export const dailyIssues = pgTable("daily_issues", {
  day: text("day").primaryKey(),
  sentAt: at("sent_at").notNull(),
  sections: jsonb("sections").$type<DailyIssueSection[]>().notNull(),
});

export const wireLlmUsage = pgTable("wire_llm_usage", {
  day: text("day").primaryKey(),
  calls: integer("calls").notNull().default(0),
});

export const aircraft = pgTable(
  "aircraft",
  {
    hex: text("hex").primaryKey(),
    flight: text("flight"),
    registration: text("registration"),
    type: text("type"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    alt: doublePrecision("alt"),
    gs: doublePrecision("gs"),
    track: doublePrecision("track"),
    seenAt: at("seen_at").notNull(),
  },
  (table) => [index("aircraft_seen_at_idx").on(table.seenAt)],
);

export const oilStats = pgTable("oil_stats", {
  seriesId: text("series_id").primaryKey(),
  label: text("label").notNull(),
  unit: text("unit").notNull(),
  frequency: text("frequency"),
  value: numeric("value", { precision: 14, scale: 4 }),
  previousValue: numeric("previous_value", { precision: 14, scale: 4 }),
  ageText: text("age_text"),
  highlightStart: text("highlight_start"),
  highlightEnd: text("highlight_end"),
  fetchedAt: at("fetched_at").notNull(),
});

export const trafficCounts = pgTable(
  "traffic_counts",
  {
    situationKey: text("situation_key").notNull(),
    minute: at("minute").notNull(),
    count: integer("count").notNull(),
  },
  (table) => [primaryKey({ columns: [table.situationKey, table.minute] })],
);

export const xHandles = pgTable("x_handles", {
  handle: text("handle").primaryKey(),
  userId: text("user_id").notNull(),
  lookedUpAt: at("looked_up_at").notNull(),
});

export const xDailyPosts = pgTable("x_daily_posts", {
  day: text("day").primaryKey(),
  headlineId: bigint("headline_id", { mode: "number" }).notNull(),
  postId: text("post_id"),
  claimedAt: at("claimed_at").notNull(),
});

export const xWireState = pgTable("x_wire_state", {
  id: integer("id").primaryKey().default(1),
  holdUntil: at("hold_until"),
  downReason: text("down_reason"),
  downUntil: at("down_until"),
  downSince: at("down_since"),
  downMarkedAt: at("down_marked_at"),
  usagePosts: bigint("usage_posts", { mode: "number" }),
  usageCap: bigint("usage_cap", { mode: "number" }),
  usageResetDay: integer("usage_reset_day"),
  usageCheckedAt: at("usage_checked_at"),
});

export const quotes = pgTable(
  "quotes",
  {
    source: text("source").notNull(),
    symbol: text("symbol").notNull(),
    price: doublePrecision("price").notNull(),
    changePct: doublePrecision("change_pct"),
    lastTime: at("last_time"),
    fetchedAt: at("fetched_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.source, table.symbol] })],
);

export const tickers = pgTable(
  "tickers",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    personId: text("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    addedAt: at("added_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("tickers_person_symbol_idx").on(table.personId, table.symbol),
    index("tickers_symbol_idx").on(table.symbol),
  ],
);

export const debtReadings = pgTable("debt_readings", {
  key: text("key").primaryKey(),
  base: doublePrecision("base").notNull(),
  at: at("at").notNull(),
  perSecond: doublePrecision("per_second").notNull(),
  source: text("source").notNull(),
  released: text("released").notNull(),
  fetchedAt: at("fetched_at").notNull(),
});

export const shareHits = pgTable(
  "share_hits",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    headlineId: bigint("headline_id", { mode: "number" })
      .notNull()
      .references(() => headlines.id, { onDelete: "cascade" }),
    at: at("at").notNull().defaultNow(),
  },
  (table) => [index("share_hits_headline_id_idx").on(table.headlineId)],
);

export const youtubeLive = pgTable("youtube_live", {
  channelId: text("channel_id").primaryKey(),
  state: text("state", { enum: liveStates }).notNull(),
  videoId: text("video_id"),
  title: text("title"),
  startsAt: at("starts_at"),
  checkedAt: at("checked_at").notNull(),
});

export const mcpKeys = pgTable(
  "mcp_keys",
  {
    id: text("id").primaryKey(),
    personId: text("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    keyHash: text("key_hash").notNull().unique(),
    createdAt: at("created_at").notNull().defaultNow(),
    lastUsedAt: at("last_used_at"),
  },
  (table) => [index("mcp_keys_person_id_idx").on(table.personId)],
);
