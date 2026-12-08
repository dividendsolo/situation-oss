import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { headlines } from "@/db/schema";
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
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-01T12:34:00Z"));
});

const line = () => {
  counter += 1;
  return {
    url: `https://example.com/svg-${counter}`,
    title: "Explosions reported near the strait",
    source: "@PressTV",
    postedAt: new Date("2026-10-31T10:00:00Z"),
    fetchedAt: new Date("2026-10-31T10:00:00Z"),
  };
};

const call = (slug: string) =>
  GET(new Request(`http://localhost:3478/data/${slug}/chart.svg`), {
    params: Promise.resolve({ slug }),
  });

describe("a chart's own image", () => {
  it("answers an SVG that stands on its own, loading in another site's page", async () => {
    await db.insert(headlines).values([line(), line()]);
    const response = await call("wire-volume");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "image/svg+xml; charset=utf-8",
    );
    expect(response.headers.get("cache-control")).toContain("max-age");
    const body = await response.text();
    expect(body.startsWith("<svg")).toBe(true);
    expect(body.endsWith("</svg>")).toBe(true);
    expect(body).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(body).toContain("<polyline");
    expect(body).toContain("Lines on the wire, per day");
    expect(body).toContain("Situation's own roster");
    expect(body).toContain("readings to 2026-10-31");
    expect(body).toContain("situation.dividendsolo.com/data/wire-volume");
  });

  it("says a chart has no readings yet rather than serving a broken image", async () => {
    const body = await (await call("roster-members")).text();
    expect(body).toContain("No readings yet.");
    expect(body).toContain("The members filing the most lines");
    expect(body).not.toContain("<polyline");
  });

  it("is a 404 for a chart nobody wrote", async () => {
    expect((await call("no-such-chart")).status).toBe(404);
  });
});
