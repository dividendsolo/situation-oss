import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { postgresOptions } from "@/db/pool";
import * as schema from "@/db/schema";
import { renderCampaigns, signUpsByCampaign } from "./acquisition";

const args = process.argv.slice(2);
const index = args.indexOf("--database");
const url =
  (index >= 0 ? args[index + 1] : undefined) ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set and --database was not given");
  process.exit(2);
}

const client = postgres(url, { ...postgresOptions("cli"), onnotice: () => {} });
try {
  console.log(
    renderCampaigns(await signUpsByCampaign(drizzle(client, { schema }))),
  );
} finally {
  await client.end();
}
