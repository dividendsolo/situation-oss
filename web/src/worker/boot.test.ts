import { describe, expect, it } from "vitest";
import { debtReadings, oilStats } from "@/db/schema";
import { testDatabase } from "@/test/database";
import { BOOT_JOBS, runBootJobs } from "./boot";
import { SCHEDULE } from "./schedule";

const sentJobs = () => {
  const sent: string[] = [];
  return {
    sent,
    send: async (name: string) => {
      sent.push(name);
    },
  };
};

const quiet = () => {};

describe("the worker's boot jobs", () => {
  it("names only jobs the schedule knows", () => {
    const scheduled = SCHEDULE.map((job) => job.name);
    for (const { name } of BOOT_JOBS) expect(scheduled).toContain(name);
  });

  it("sends the debt clock and EIA once when their tables are empty", async () => {
    const { sent, send } = sentJobs();
    await runBootJobs(await testDatabase(), send, quiet);
    expect(sent).toEqual(["debt-clock", "eia-oil"]);
  });

  it("sends only the job whose table is empty", async () => {
    const db = await testDatabase();
    await db.insert(oilStats).values({
      seriesId: "WCESTUS1",
      label: "US crude in storage",
      unit: "million barrels",
      frequency: "weekly",
      value: "400",
      previousValue: "401",
      ageText: "weekly, as of Oct 3",
      fetchedAt: new Date("2026-10-11T12:00:00Z"),
    });
    const { sent, send } = sentJobs();
    await runBootJobs(db, send, quiet);
    expect(sent).toEqual(["debt-clock"]);
  });

  it("sends nothing when both tables hold a reading", async () => {
    const db = await testDatabase();
    await db.insert(oilStats).values({
      seriesId: "WCESTUS1",
      label: "US crude in storage",
      unit: "million barrels",
      fetchedAt: new Date("2026-10-11T12:00:00Z"),
    });
    await db.insert(debtReadings).values({
      key: "national_debt",
      base: 38e12,
      at: new Date("2026-10-08T04:00:00Z"),
      perSecond: 1000,
      source: "Treasury",
      released: "8 Oct 2026",
      fetchedAt: new Date("2026-10-11T12:00:00Z"),
    });
    const { sent, send } = sentJobs();
    await runBootJobs(db, send, quiet);
    expect(sent).toEqual([]);
  });
});
