import { readFileSync } from "node:fs";
import { join } from "node:path";

type RunScript = (script: string) => Promise<unknown>;
type ReadApplied = () => Promise<string[]>;

type Journal = { entries: { tag: string }[] };

export const migrationsFolder = join(import.meta.dirname, "../../drizzle");

const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;

export async function migrate(
  run: RunScript,
  readApplied: ReadApplied,
  folder = migrationsFolder,
) {
  await run(
    "CREATE TABLE IF NOT EXISTS schema_migrations (tag text PRIMARY KEY)",
  );
  const applied = new Set(await readApplied());
  const journal: Journal = JSON.parse(
    readFileSync(join(folder, "meta/_journal.json"), "utf8"),
  );
  const pending = journal.entries.filter((entry) => !applied.has(entry.tag));
  for (const { tag } of pending) {
    const body = readFileSync(join(folder, `${tag}.sql`), "utf8");
    await run(
      `BEGIN;\n${body}\nINSERT INTO schema_migrations (tag) VALUES (${quote(tag)});\nCOMMIT;`,
    );
  }
  return pending.map((entry) => entry.tag);
}
