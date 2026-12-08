import { randomBytes, randomUUID } from "node:crypto";
import { type Access, readerNow } from "@/access/access";
import {
  loadMapSituation,
  loadMapSituations,
  loadRosterSettings,
  loadSituations,
  type Situation,
} from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { people } from "@/db/schema";
import type { Column, DeskLine } from "@/desk/lines";
import { wireColumns } from "@/desk/wire-columns";
import { guestCopy } from "@/guest-cache/guest";
import { SITUATION_URL } from "@/landing/seo";
import { Board } from "@/map/board";
import { MAP_EMBED_CAMPAIGN, mapEmbedCode } from "@/map/embed";
import { normalizeEmail } from "@/polar/buy";
import {
  DEFAULT_PLAN,
  PLAN_PRICE,
  PLANS,
  type Plan,
  planOf,
} from "@/polar/plans";
import { DATASETS } from "@/public-data/datasets";
import { loadDataset } from "@/public-data/read";
import { rosterLines } from "@/roster/lines";
import { rosterMembers } from "@/roster/members";
import { groupStories } from "@/roster/stories";
import { storedTitle } from "@/wire/quote";

export type ToolContext = {
  db: AnyDatabase;
  now: Date;
  access: Access;
  email: string | null;
  spend: () => boolean;
  confirmDaily: (email: string) => Promise<void>;
  checkoutUrl: (plan: Plan, email: string | null) => Promise<string | null>;
};

export class ToolError extends Error {}

const OVER_LIMIT =
  "Too many requests from this address just now. Try again in a few minutes.";

const demandSpend = (ctx: ToolContext) => {
  if (!ctx.spend()) throw new ToolError(OVER_LIMIT);
};

export const BEHIND_NOTE =
  "One hour behind: the last hour is hidden without live access. Call get_live for the plan.";

const stamp = (at: Date) =>
  `${at.toISOString().slice(0, 16).replace("T", " ")} UTC`;

const titleOf = (line: DeskLine) =>
  storedTitle({
    title: line.title,
    quoteAuthor: line.quoteAuthor,
    quoteText: line.quoteText,
  });

const lineText = (line: DeskLine) =>
  `${stamp(line.postedAt)}  ${line.source}  ${titleOf(line)}`;

export const formatLine = lineText;

const guestRequest = (live: boolean) => ({
  method: "GET",
  live,
  signedIn: false,
  query: {},
  readKeys: [],
  cookies: { has: () => false },
});

const columnsFor = (ctx: ToolContext): Promise<Map<string, Column>> =>
  wireColumns(ctx.db, ctx.access, ctx.now);

function situationOf(value: unknown): Situation | null {
  if (value === undefined || value === null || value === "") return null;
  const wanted = String(value);
  const found = loadSituations().find((situation) => situation.key === wanted);
  if (!found)
    throw new ToolError(
      `No situation called "${wanted}". Keys: ${loadSituations()
        .map((situation) => situation.key)
        .join(", ")}.`,
    );
  return found;
}

function limitOf(value: unknown, fallback: number, most: number) {
  if (value === undefined || value === null) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > most)
    throw new ToolError(`limit must be a whole number from 1 to ${most}.`);
  return number;
}

function situationBlocks(
  situations: Situation[],
  columns: Map<string, Column>,
  each: (lines: DeskLine[]) => string[],
  limit: number,
) {
  const blocks: string[] = [];
  for (const situation of situations) {
    const column = columns.get(situation.key);
    const lines = (column?.visible ?? []).slice(0, limit);
    blocks.push(
      situation.key === situations[0].key
        ? situation.key
        : `\n${situation.key}`,
    );
    const body = each(lines);
    blocks.push(...(body.length ? body : ["  no lines"]));
  }
  return blocks;
}

async function listSituations() {
  return [
    `Situation follows ${loadSituations().length} situations:`,
    ...loadSituations().map(
      (situation) => `- ${situation.key}: ${situation.name}`,
    ),
    "",
    "Read one with get_wire, get_map_events or get_stories, or put its live map on a page with get_map_embed.",
  ].join("\n");
}

async function getWire(ctx: ToolContext, args: Record<string, unknown>) {
  const situation = situationOf(args.situation);
  const limit = limitOf(args.limit, 20, 100);
  const situations = situation ? [situation] : loadSituations();
  const columns = await columnsFor(ctx);
  const hidden = situations.reduce(
    (count, one) => count + (columns.get(one.key)?.locked.length ?? 0),
    0,
  );
  const blocks = situationBlocks(
    situations,
    columns,
    (lines) => lines.map((line) => `  ${lineText(line)}`),
    limit,
  );
  const notes = ctx.access.live ? ["Live, up to now."] : [BEHIND_NOTE];
  if (!ctx.access.live && hidden > 0)
    notes.unshift(
      `${hidden} line${hidden === 1 ? "" : "s"} inside the last hour ${
        hidden === 1 ? "is" : "are"
      } hidden.`,
    );
  return [
    `Situation wire${ctx.access.live ? "" : ", one hour behind"}`,
    ...blocks,
    "",
    ...notes,
  ].join("\n");
}

const seconds = (at: Date) => Math.floor(at.getTime() / 1000);

function boardFor(
  map: NonNullable<ReturnType<typeof loadMapSituation>>["map"],
  lines: DeskLine[],
  readerAt: Date,
  now: Date,
) {
  return new Board(
    map,
    lines.map((line) => ({
      id: line.id,
      title: line.title,
      quoteAuthor: line.quoteAuthor,
      quoteText: line.quoteText,
      source: line.source,
      at: seconds(line.postedAt),
      mediaType: line.mediaType,
      llm: line.llm ?? null,
    })),
    seconds(readerAt),
    seconds(now),
    null,
  );
}

async function getMapEvents(ctx: ToolContext, args: Record<string, unknown>) {
  const situation = situationOf(args.situation);
  const situations = (situation ? [situation] : loadSituations()).filter(
    (one) => one.hasMap,
  );
  const readerAt = readerNow(ctx.access, ctx.now);
  if (args.since === undefined)
    return guestCopy(
      `/mcp/map-events/${situation?.key ?? ""}`,
      ctx.now,
      guestRequest(ctx.access.live),
      () =>
        mapEventsText(
          ctx,
          situations,
          new Date(readerAt.getTime() - 24 * 60 * 60 * 1000),
          readerAt,
        ),
    );
  const since = new Date(String(args.since));
  if (Number.isNaN(since.getTime()))
    throw new ToolError(
      "since must be a date, for example 2026-11-09T12:00:00Z.",
    );
  return mapEventsText(ctx, situations, since, readerAt);
}

async function mapEventsText(
  ctx: ToolContext,
  situations: Situation[],
  since: Date,
  readerAt: Date,
) {
  const columns = await columnsFor(ctx);
  const lines: string[] = [];
  for (const one of situations) {
    const map = loadMapSituation(one.key)?.map;
    if (!map) continue;
    const drawn = (columns.get(one.key)?.visible ?? []).filter(
      (line) => line.postedAt >= since,
    );
    const events = boardFor(map, drawn, readerAt, ctx.now).events.filter(
      (event) => event.at * 1000 >= since.getTime(),
    );
    const newest = new Map<string, (typeof events)[number]>();
    for (const event of events) {
      const held = newest.get(event.place.name);
      if (!held || event.at > held.at) newest.set(event.place.name, event);
    }
    const rows = [...newest.values()].sort((a, b) => b.at - a.at).slice(0, 50);
    lines.push(`\n${one.key}`);
    lines.push(
      ...(rows.length
        ? rows.map(
            (event) =>
              `  ${stamp(new Date(event.at * 1000))}  ${event.place.name} (${event.place.kind})`,
          )
        : ["  no events"]),
    );
  }
  return [
    `Situation map events${ctx.access.live ? "" : ", one hour behind"}, from ${stamp(since)}`,
    ...lines,
    "",
    ...(ctx.access.live ? ["Live, up to now."] : [BEHIND_NOTE]),
  ].join("\n");
}

const mapKeys = () =>
  loadMapSituations()
    .map((situation) => situation.key)
    .join(", ");

async function getMapEmbed(args: Record<string, unknown>) {
  const situation = situationOf(args.situation);
  const map = situation ? loadMapSituation(situation.key) : null;
  if (!map)
    throw new ToolError(
      situation
        ? `No map for "${situation.key}". Maps: ${mapKeys()}.`
        : `situation is required: one key from list_situations with a map. Maps: ${mapKeys()}.`,
    );
  return [
    `Situation live map embed for ${map.key}, ${map.name}. Paste this markup into the page:`,
    "",
    mapEmbedCode(map),
    "",
    `The frame is the same live map the desk shows, refreshed about once a minute. The line under it credits Situation with a plain link to ${SITUATION_URL}/, and on a page that is not Situation itself the frame's SITUATION and OPEN THE MAP chips open ${SITUATION_URL}/ and ${SITUATION_URL}/map. All three links carry the embed campaign (${MAP_EMBED_CAMPAIGN}), so the site that shows the map is named.`,
  ].join("\n");
}

const noSameStory = async () => null;

async function storiesFor(ctx: ToolContext) {
  return guestCopy(
    "/mcp/stories",
    ctx.now,
    guestRequest(ctx.access.live),
    async () => {
      const settings = loadRosterSettings();
      const readerAt = readerNow(ctx.access, ctx.now);
      const since = new Date(readerAt.getTime() - 24 * 60 * 60 * 1000);
      const lines = await rosterLines(
        ctx.db,
        rosterMembers(),
        loadSituations(),
        since,
        readerAt,
      );
      return groupStories(lines, {
        sameStory: noSameStory,
        windowMs: settings.storyWindowMinutes * 60 * 1000,
        areaKm: settings.sameAreaKm,
      });
    },
  );
}

async function getStories(ctx: ToolContext, args: Record<string, unknown>) {
  const situation = situationOf(args.situation);
  const stories = await storiesFor(ctx);
  const rows = stories
    .filter((story) => story.situation !== null)
    .filter((story) => !situation || story.situation === situation.key)
    .sort(
      (a, b) =>
        b.lines[b.lines.length - 1].postedAt.getTime() -
        a.lines[a.lines.length - 1].postedAt.getTime(),
    )
    .slice(0, 25);
  const body = rows.map((story) => {
    const first = story.lines[0];
    const sources = new Set(story.lines.map((line) => line.source));
    const exclusive =
      sources.size === 1 ? "exclusive, one source" : `${sources.size} sources`;
    return [
      `  ${stamp(first.postedAt)}  ${story.situation}  first to break ${first.source}`,
      `    ${first.title}`,
      `    ${story.lines.length} line${story.lines.length === 1 ? "" : "s"}, ${exclusive}`,
    ].join("\n");
  });
  return [
    `Situation stories, the last 24 hours${ctx.access.live ? "" : ", one hour behind"}`,
    ...(body.length ? body : ["  no stories"]),
    "",
    ...(ctx.access.live ? ["Live, up to now."] : [BEHIND_NOTE]),
  ].join("\n");
}

async function getData(ctx: ToolContext, args: Record<string, unknown>) {
  const slug = String(args.slug ?? "");
  const dataset = await loadDataset(ctx.db, slug, ctx.now);
  if (!dataset)
    throw new ToolError(
      `No data series called "${slug}". Slugs: ${DATASETS.map((one) => one.slug).join(", ")}.`,
    );
  return [
    `${dataset.heading}, ${dataset.about}`,
    `Situation data, /data/${dataset.slug}, from ${stamp(dataset.points[0]?.at ?? ctx.now)} to ${stamp(dataset.to ?? ctx.now)}`,
    ...dataset.points.map(
      (point) => `  ${point.label}  ${point.value} ${dataset.unit}`,
    ),
  ].join("\n");
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function subscribeDaily(ctx: ToolContext, args: Record<string, unknown>) {
  const address = normalizeEmail(String(args.email ?? ""));
  if (!EMAIL.test(address))
    throw new ToolError("email must be one email address.");
  demandSpend(ctx);
  await ctx.db
    .insert(people)
    .values({
      id: randomUUID(),
      email: address,
      unsubscribeToken: randomBytes(24).toString("base64url"),
      createdAt: ctx.now,
      updatedAt: ctx.now,
    })
    .onConflictDoNothing({ target: people.email });
  await ctx.confirmDaily(address);
  return [
    `If ${address} is new to Situation, a confirm email is on its way and Situation Daily starts when you click the link in it. Nothing is subscribed before that.`,
    "If you already have an account, turn Situation Daily on in the account menu.",
  ].join("\n");
}

async function getLive(ctx: ToolContext, args: Record<string, unknown>) {
  const asked = args.plan === undefined ? DEFAULT_PLAN : String(args.plan);
  const plan = planOf(asked);
  if (!plan)
    throw new ToolError(
      `No plan called "${asked}". Plans: ${PLANS.map((one) => PLAN_PRICE[one]).join(", ")}.`,
    );
  if (ctx.access.live)
    return `You are live already (${ctx.access.state}). Nothing to buy.`;
  const price = PLAN_PRICE[plan];
  const plans = PLANS.filter((one) => one !== plan).map(
    (one) => `${one} is ${PLAN_PRICE[one]}`,
  );
  const shape = [
    `Situation live access, ${plan}: ${price}.`,
    `${plans.join(", ")}.`,
  ];
  if (args.confirmPaymentSpend !== true)
    return [
      ...shape,
      "Nothing has been charged. Call get_live again with plan and confirmPaymentSpend: true for the Polar checkout link, or open https://situation.dividendsolo.com/buy?plan=" +
        plan +
        ".",
    ].join("\n");
  demandSpend(ctx);
  const url = await ctx.checkoutUrl(plan, ctx.email);
  if (!url)
    return [
      ...shape,
      "Polar is not answering right now, so there is no checkout link. Try again later.",
    ].join("\n");
  return [
    ...shape,
    `Polar checkout for ${plan}: ${url}`,
    "Open it to pay. Nothing is charged before you pay on Polar's own page.",
  ].join("\n");
}

export async function runTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<string> {
  switch (name) {
    case "list_situations":
      return await listSituations();
    case "get_wire":
      return await getWire(ctx, args);
    case "get_map_events":
      return await getMapEvents(ctx, args);
    case "get_map_embed":
      return await getMapEmbed(args);
    case "get_stories":
      return await getStories(ctx, args);
    case "get_data":
      return await getData(ctx, args);
    case "subscribe_daily":
      return await subscribeDaily(ctx, args);
    case "get_live":
      return await getLive(ctx, args);
    default:
      throw new ToolError(`No tool called "${name}".`);
  }
}
