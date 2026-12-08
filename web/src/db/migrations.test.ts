import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate } from "./migrate";
import * as schema from "./schema";

const client = new PGlite();
const db = drizzle(client, { schema });
const run = (script: string) => client.exec(script);
const readApplied = async () =>
  (
    await client.query<{ tag: string }>("SELECT tag FROM schema_migrations")
  ).rows.map((row) => row.tag);

beforeAll(async () => {
  expect(await migrate(run, readApplied)).toContain("0000_init");
});

const line = {
  url: "https://example.com/a",
  title: "Explosions heard in Kyiv",
  source: "Example",
  postedAt: new Date("2026-10-11T12:00:00Z"),
  fetchedAt: new Date("2026-10-11T12:01:00Z"),
};

describe("the migrations", () => {
  it("apply each migration once", async () => {
    expect(await migrate(run, readApplied)).toEqual([]);
  });

  it("store a headline with its source time and fetch time", async () => {
    await db.insert(schema.headlines).values(line);
    const [row] = await db
      .select()
      .from(schema.headlines)
      .where(eq(schema.headlines.url, line.url));
    expect(row.postedAt).toEqual(line.postedAt);
    expect(row.fetchedAt).toEqual(line.fetchedAt);
    expect(row.editedAt).toBeNull();
  });

  it("refuse a second headline with the same url", async () => {
    await expect(db.insert(schema.headlines).values(line)).rejects.toThrow();
  });

  it("keep one briefing a day, with the sections it went out with", async () => {
    const issue = {
      day: "2026-11-24",
      sentAt: new Date("2026-11-24T12:00:00Z"),
      sections: [
        {
          situation: "hormuz",
          entries: [
            {
              id: 1,
              source: "Example",
              postedAt: "2026-11-24T10:30:00.000Z",
              displayText: "Explosions heard in Kyiv",
            },
          ],
        },
      ],
    };
    await db.insert(schema.dailyIssues).values(issue);

    const [row] = await db.select().from(schema.dailyIssues);
    expect(row.sentAt).toEqual(issue.sentAt);
    expect(row.sections).toEqual(issue.sections);
    await expect(db.insert(schema.dailyIssues).values(issue)).rejects.toThrow();
  });

  it("keep one traffic count per situation and minute", async () => {
    const count = {
      situationKey: "hormuz",
      minute: new Date("2026-10-11T12:00:00Z"),
      count: 3,
    };
    await db.insert(schema.trafficCounts).values(count);
    await expect(
      db.insert(schema.trafficCounts).values(count),
    ).rejects.toThrow();
  });
});
