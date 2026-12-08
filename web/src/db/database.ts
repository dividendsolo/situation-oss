import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

export type AnyDatabase = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;
