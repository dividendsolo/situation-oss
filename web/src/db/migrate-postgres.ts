import postgres from "postgres";
import { migrate } from "./migrate";
import { postgresOptions } from "./pool";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const sql = postgres(url, {
  ...postgresOptions("migrate"),
  onnotice: () => {},
});
const applied = await migrate(
  (script) => sql.unsafe(script).simple(),
  async () =>
    (await sql`SELECT tag FROM schema_migrations`).map(
      (row) => row.tag as string,
    ),
);
console.log(
  applied.length ? `migrated: ${applied.join(", ")}` : "migrations: up to date",
);
await sql.end();
