import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { postgresOptions } from "@/db/pool";
import * as schema from "@/db/schema";
import { buildReport, renderJson, renderMarkdown } from "./report";

const args = process.argv.slice(2);

function option(name: string) {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

const format = option("format") ?? "markdown";
if (format !== "markdown" && format !== "json") {
  console.error("--format takes markdown or json");
  process.exit(2);
}
const url = option("database") ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set and --database was not given");
  process.exit(2);
}

const client = postgres(url, { ...postgresOptions("cli"), onnotice: () => {} });
try {
  const report = await buildReport({
    db: drizzle(client, { schema }),
    now: new Date(),
  });
  console.log(format === "json" ? renderJson(report) : renderMarkdown(report));
} finally {
  await client.end();
}
