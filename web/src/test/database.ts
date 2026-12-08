import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "@/db/migrate";
import * as schema from "@/db/schema";

type Db = ReturnType<typeof drizzle<typeof schema>>;

type Booted = { client: PGlite; db: Db };

async function tableList(client: PGlite) {
  const { rows } = await client.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations' ORDER BY tablename",
  );
  return rows.map((row) => `"${row.tablename}"`).join(", ");
}

async function boot(): Promise<Booted> {
  const client = new PGlite();
  await migrate(
    (script) => client.exec(script),
    async () =>
      (
        await client.query<{ tag: string }>("SELECT tag FROM schema_migrations")
      ).rows.map((row) => row.tag),
  );
  return { client, db: drizzle(client, { schema }) };
}

async function truncate({ client }: Booted) {
  await client.exec(
    `TRUNCATE ${await tableList(client)} RESTART IDENTITY CASCADE`,
  );
}

const booting = new Map<string, Promise<Booted>>();

async function database(slot: string): Promise<Db> {
  const pending = booting.get(slot) ?? boot();
  booting.set(slot, pending);
  const ready = await pending;
  await truncate(ready);
  return ready.db;
}

export const testDatabase = () => database("test");

export const separateDatabase = () => database("separate");
