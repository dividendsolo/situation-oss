import { beforeAll, describe, expect, it } from "vitest";
import { loadMapSituation, loadSituations } from "@/config/situations";
import { aircraft, headlines } from "@/db/schema";
import { readMap, readMapCounts } from "@/map/data";
import { testDatabase } from "@/test/database";
import { monitorFor } from "./monitor";

const now = new Date("2026-10-12T14:05:00Z");
const minutesAgo = (minutes: number) =>
  new Date(now.getTime() - minutes * 60 * 1000);
const situations = loadSituations();
let db: Awaited<ReturnType<typeof testDatabase>>;

const line = (
  slug: string,
  title: string,
  minutes: number,
  extra: Partial<typeof headlines.$inferInsert> = {},
) => ({
  url: `https://example.com/${slug}`,
  title,
  source: "@PressTV",
  postedAt: minutesAgo(minutes),
  fetchedAt: minutesAgo(minutes),
  ...extra,
});

beforeAll(async () => {
  db = await testDatabase();
  await db.insert(aircraft).values([
    { hex: "fresh1", flight: "A1", seenAt: minutesAgo(1) },
    { hex: "fresh2", flight: "A2", seenAt: minutesAgo(10) },
    { hex: "stale1", flight: "A3", seenAt: minutesAgo(30) },
  ]);
  await db.insert(headlines).values([
    line(
      "hit-strait",
      "Heavy explosions have been reported in the southern Strait of Hormuz",
      90,
    ),
    line("hit-retold", "Explosions reported in the Strait of Hormuz", 100),
    line(
      "hit-other-source",
      "Explosions reported in the Strait of Hormuz",
      100,
      { source: "@IntelCrab" },
    ),
    line("hit-bandar", "Drone strike hits Bandar Abbas port, Iran", 600),
    line("hit-old", "Missile strike hits Bandar Abbas, Iran", 6 * 24 * 60),
    line("hit-gone", "Missile strike hits Bandar Abbas, Iran", 8 * 24 * 60),
    line("hit-locked", "Explosions hit Bandar Abbas, Iran", 20),
    line("hit-report", "Reuters: explosions hit Bandar Abbas, Iran", 200),
    line("hit-feed", "Explosions hit Bandar Abbas in Iran", 200, {
      source: "Al Jazeera",
    }),
    line("hit-media", "Explosions hit Bandar Abbas, Iran", 200, {
      mediaType: "video",
      mediaUrl: "https://example.com/clip.mp4",
    }),
    line("hit-held", "Explosions hit Bandar Abbas, Iran", 90, {
      llmState: "pending",
      fetchedAt: new Date(now.getTime() - 1000),
    }),
    line("hit-llm", "Explosions hit Bandar Abbas, Iran", 300, {
      llmState: "done",
      llmSounds: "",
      llmLaunchKind: "none",
    }),
    line("closed-iran", "Iran closes its airspace to all traffic", 90),
    line("closed-qatar", "Qatar restricts its airspace for some flights", 120),
    line("reopened-qatar", "Qatar reopens its airspace", 100),
    line("closed-old", "Oman closes its airspace", 2 * 24 * 60),
    line("closed-carrier", "Airlines cancel flights to Iran", 90),
    line("plague", "Plague: new suspected case reported near Irkutsk", 90, {
      source: "Meduza",
    }),
    line("quiet", "Iran's foreign minister meets Oman counterpart", 90),
  ]);
});

describe("the monitor's three counts", () => {
  it("equal the full Hormuz map reading's, for a guest an hour behind", async () => {
    const situation = loadMapSituation("hormuz");
    if (!situation) throw new Error("the hormuz map is not in config");
    const access = { live: false };
    const full = await readMap(db, situations, situation, access, now, null);
    const counts = await readMapCounts(db, situations, situation, access, now);
    expect(counts).toEqual({
      aircraft: full.aircraft.length,
      hits: full.board.heat.length,
      closed: full.board.closures.length,
    });
    expect(counts.aircraft).toBe(2);
    expect(counts.hits).toBeGreaterThan(1);
    expect(counts.closed).toBeGreaterThan(0);
  });

  it("equal the full reading's for a live reader too", async () => {
    const situation = loadMapSituation("hormuz");
    if (!situation) throw new Error("the hormuz map is not in config");
    const access = { live: true };
    const full = await readMap(db, situations, situation, access, now, null);
    expect(await readMapCounts(db, situations, situation, access, now)).toEqual(
      {
        aircraft: full.aircraft.length,
        hits: full.board.heat.length,
        closed: full.board.closures.length,
      },
    );
  });

  it("are what the landing monitor shows", async () => {
    const situation = loadMapSituation("hormuz");
    if (!situation) throw new Error("the hormuz map is not in config");
    const full = await readMap(
      db,
      situations,
      situation,
      { live: false },
      now,
      null,
    );
    expect(await monitorFor(db, situations, now)).toEqual({
      aircraft: full.aircraft.length,
      hits: full.board.heat.length,
      closed: full.board.closures.length,
    });
  });
});
