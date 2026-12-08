import type { PgTable } from "drizzle-orm/pg-core";
import type { AnyDatabase } from "@/db/database";
import { debtReadings, oilStats } from "@/db/schema";

export type BootJob = { name: string; table: PgTable };

export const BOOT_JOBS: BootJob[] = [
  { name: "debt-clock", table: debtReadings },
  { name: "eia-oil", table: oilStats },
];

export async function jobsMissingAtBoot(db: AnyDatabase) {
  const missing: string[] = [];
  for (const { name, table } of BOOT_JOBS) {
    if ((await db.$count(table)) === 0) missing.push(name);
  }
  return missing;
}

export async function runBootJobs(
  db: AnyDatabase,
  send: (name: string) => Promise<unknown>,
  log: (message: string) => void = console.log,
) {
  for (const name of await jobsMissingAtBoot(db)) {
    log(`worker: boot ${name}`);
    await send(name);
  }
}
