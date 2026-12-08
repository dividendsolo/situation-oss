import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { type PoolRole, postgresOptions } from "./pool";
import * as schema from "./schema";

export type Database = ReturnType<typeof connect>;

export function connect(
  url = process.env.DATABASE_URL,
  role: PoolRole = "web",
) {
  if (!url) throw new Error("DATABASE_URL is not set");
  return drizzle(postgres(url, postgresOptions(role)), { schema });
}
