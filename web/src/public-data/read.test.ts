import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { headlines, trafficCounts } from "@/db/schema";
import { testDatabase } from "@/test/database";
import { DATASETS } from "./datasets";
import { loadDataset, loadDatasets } from "./read";

const now = new Date("2026-11-01T12:34:00Z");

let db: Awaited<ReturnType<typeof testDatabase>>;

beforeAll(async () => {
  db = await testDatabase();
});

beforeEach(async () => {
  await db.delete(headlines);
  await db.delete(trafficCounts);
});

let counter = 0;
const line = (at: string, source = "@PressTV") => {
  counter += 1;
  return {
    url: `https://example.com/${counter}`,
    title: "Explosions reported near the strait",
    source,
    postedAt: new Date(at),
    fetchedAt: new Date(at),
  };
};

const reading = (situationKey: string, minute: string, count: number) => ({
  situationKey,
  minute: new Date(minute),
  count,
});

const read = async (slug: string) => {
  const dataset = await loadDataset(db, slug, now);
  if (!dataset) throw new Error(`no ${slug} chart`);
  return dataset;
};

describe("the chart registry", () => {
  it("names each chart once, and every chart has a reader", async () => {
    expect(DATASETS.length).toBeGreaterThanOrEqual(3);
    const slugs = DATASETS.map((dataset) => dataset.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) {
      expect(await loadDataset(db, slug, now), slug).not.toBeNull();
    }
  });

  it("has no chart for a slug nobody wrote", async () => {
    expect(await loadDataset(db, "no-such-chart", now)).toBeNull();
  });

  it("draws every chart with no readings yet and no date, on a quiet database", async () => {
    for (const dataset of await loadDatasets(db, now)) {
      expect(dataset.points, dataset.slug).toEqual([]);
      expect(dataset.to, dataset.slug).toBeNull();
    }
  });
});

describe("lines on the wire, per day", () => {
  it("counts each of the last 30 complete UTC days, ending yesterday, and drops what is outside", async () => {
    await db
      .insert(headlines)
      .values([
        line("2026-11-01T10:00:00Z"),
        line("2026-11-01T11:00:00Z"),
        line("2026-10-31T22:00:00Z"),
        line("2026-10-31T01:00:00Z"),
        line("2026-10-01T10:00:00Z"),
        line("2026-11-05T10:00:00Z"),
      ]);

    const dataset = await read("wire-volume");
    const counted = new Map(
      dataset.points.map((point) => [point.key, point.value]),
    );
    expect(dataset.points).toHaveLength(30);
    expect(dataset.points[0].key).toBe("2026-10-02");
    expect(dataset.points.at(-1)?.key).toBe("2026-10-31");
    expect(counted.has("2026-11-01")).toBe(false);
    expect(counted.get("2026-10-31")).toBe(2);
    expect(counted.get("2026-10-30")).toBe(0);
    expect(dataset.points[0].label).toBe("2 Oct");
    expect(dataset.to).toEqual(new Date("2026-10-31T00:00:00Z"));
    expect(dataset.keyColumn).toBe("day_utc");
  });

  it("leaves out the day that has only just begun, on the guest clock", async () => {
    await db
      .insert(headlines)
      .values([
        line("2026-11-01T00:10:00Z"),
        line("2026-10-31T23:40:00Z"),
        line("2026-10-31T12:00:00Z"),
        line("2026-10-30T12:00:00Z"),
      ]);

    const early = await loadDataset(
      db,
      "wire-volume",
      new Date("2026-11-01T00:30:00Z"),
    );
    const counted = new Map(
      early?.points.map((point) => [point.key, point.value]),
    );
    expect(early?.points.at(-1)?.key).toBe("2026-10-30");
    expect(counted.has("2026-10-31")).toBe(false);
    expect(counted.get("2026-10-30")).toBe(1);
    expect(early?.to).toEqual(new Date("2026-10-30T00:00:00Z"));

    const later = await loadDataset(
      db,
      "wire-volume",
      new Date("2026-11-01T01:30:00Z"),
    );
    expect(later?.points.at(-1)).toMatchObject({ key: "2026-10-31", value: 2 });
  });
});

describe("aircraft over the Strait of Hormuz", () => {
  it("averages the minute counts into complete hours, for one situation at a time, an hour behind", async () => {
    await db
      .insert(trafficCounts)
      .values([
        reading("hormuz", "2026-11-01T09:05:00Z", 6),
        reading("hormuz", "2026-11-01T09:40:00Z", 5),
        reading("hormuz", "2026-11-01T10:02:00Z", 3),
        reading("hormuz", "2026-11-01T11:10:00Z", 7),
        reading("hormuz", "2026-11-01T11:50:00Z", 8),
        reading("hormuz", "2026-11-01T12:10:00Z", 9),
        reading("ukraine", "2026-11-01T10:05:00Z", 99),
        reading("hormuz", "2026-10-20T10:05:00Z", 99),
      ]);

    const dataset = await read("hormuz-air-traffic");
    expect(dataset.points.map((point) => point.key)).toEqual([
      "2026-11-01T09:00Z",
      "2026-11-01T10:00Z",
    ]);
    expect(dataset.points.map((point) => point.value)).toEqual([6, 3]);
    expect(dataset.points[0].label).toBe("1 Nov 09:00");
    expect(dataset.to).toEqual(new Date("2026-11-01T10:00:00Z"));
    expect(dataset.keyColumn).toBe("hour_utc");
  });
});

describe("the members filing the most lines", () => {
  it("ranks the busiest 15 of the 7 days to the guest clock", async () => {
    const rows = Array.from({ length: 16 }, (_, i) => {
      const source = `@member${String(i).padStart(2, "0")}`;
      return Array.from({ length: i + 1 }, () =>
        line("2026-10-30T10:00:00Z", source),
      );
    }).flat();
    await db
      .insert(headlines)
      .values([
        ...rows,
        line("2026-10-01T10:00:00Z", "@gone"),
        line("2026-11-01T12:00:00Z", "@tooNew"),
        line("2026-11-01T12:00:00Z", "@tooNew"),
        line("2026-11-01T12:00:00Z", "@tooNew"),
        line("2026-11-01T12:00:00Z", "@tooNew"),
        line("2026-11-01T12:00:00Z", "@tooNew"),
      ]);

    const dataset = await read("roster-members");
    expect(dataset.points).toHaveLength(15);
    expect(dataset.points[0]).toMatchObject({ key: "@member15", value: 16 });
    expect(dataset.points.map((point) => point.key)).not.toContain("@member00");
    expect(dataset.points.map((point) => point.key)).not.toContain("@gone");
    expect(dataset.points.map((point) => point.key)).not.toContain("@tooNew");
    expect(dataset.points.map((point) => point.value)).toEqual([
      16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2,
    ]);
    expect(dataset.kind).toBe("bar");
    expect(dataset.to).toEqual(new Date("2026-10-30T10:00:00Z"));
  });
});
