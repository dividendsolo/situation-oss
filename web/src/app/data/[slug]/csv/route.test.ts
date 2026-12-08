import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { headlines, trafficCounts } from "@/db/schema";
import { testDatabase } from "@/test/database";
import { GET } from "./route";

vi.mock("@/db/server", () => ({ getDb: () => db }));

let db: Awaited<ReturnType<typeof testDatabase>>;
let counter = 0;

beforeAll(async () => {
  db = await testDatabase();
});

beforeEach(async () => {
  await db.delete(headlines);
  await db.delete(trafficCounts);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-01T12:34:00Z"));
});

const line = () => {
  counter += 1;
  return {
    url: `https://example.com/csv-${counter}`,
    title: "Explosions reported near the strait",
    source: "@PressTV",
    postedAt: new Date("2026-10-31T10:00:00Z"),
    fetchedAt: new Date("2026-10-31T10:00:00Z"),
  };
};

const call = (slug: string) =>
  GET(new Request(`http://localhost:3478/data/${slug}/csv`), {
    params: Promise.resolve({ slug }),
  });

describe("a chart's CSV", () => {
  it("downloads the readings as a file named after the chart", async () => {
    await db.insert(headlines).values([line(), line()]);
    const response = await call("wire-volume");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "text/csv; charset=utf-8",
    );
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="situation-wire-volume.csv"',
    );
    const body = await response.text();
    expect(body.split("\n")[0]).toBe("day_utc,lines");
    expect(body).toContain("2026-10-31,2");
    expect(body).not.toContain("2026-11-01");
    expect(body.endsWith("\n")).toBe(true);
  });

  it("downloads a chart of aircraft as its own columns", async () => {
    const response = await call("hormuz-air-traffic");
    expect(response.status).toBe(200);
    expect((await response.text()).split("\n")[0]).toBe("hour_utc,aircraft");
  });

  it("leaves out a reading from inside the last hour, which guests do not see yet", async () => {
    await db.insert(trafficCounts).values([
      {
        situationKey: "hormuz",
        minute: new Date("2026-11-01T10:20:00Z"),
        count: 4,
      },
      {
        situationKey: "hormuz",
        minute: new Date("2026-11-01T11:40:00Z"),
        count: 9,
      },
    ]);
    const body = await (await call("hormuz-air-traffic")).text();
    expect(body).toContain("2026-11-01T10:00Z,4");
    expect(body).not.toContain("2026-11-01T11:00Z");
    expect(body).not.toContain(",9");
  });

  it("is a 404 for a chart nobody wrote", async () => {
    expect((await call("no-such-chart")).status).toBe(404);
  });
});
