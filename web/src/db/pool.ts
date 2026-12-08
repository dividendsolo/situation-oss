import { cpus } from "node:os";
import { SLOTS_PER_PROCESS } from "@/cluster/door";
import { workersFor } from "@/cluster/plan";
import { SCHEDULE } from "@/worker/schedule";

export type PoolRole = "web" | "worker" | "cli" | "migrate";

export type PoolOptions = {
  max: number;
  connect_timeout: number;
  idle_timeout: number;
  max_lifetime: number;
  statement_timeout: number;
  connection: { application_name: string };
};

export const POSTGRES_CONNECTIONS = 100;

export const WEB_POOL_MAX = SLOTS_PER_PROCESS;
export const WEB_POOLS_PER_PROCESS = 1;
export const WORKER_POOL_MAX = SCHEDULE.length;
export const PGBOSS_POOL_MAX = SCHEDULE.length;
export const CLI_POOL_MAX = 1;

const CONNECT_SECONDS = 10;
const IDLE_SECONDS = 30;
const LIFETIME_SECONDS = 1800;
const STATEMENT_MS = 15_000;
const MIGRATION_STATEMENT_MS = 120_000;

const poolMax: Record<PoolRole, number> = {
  web: WEB_POOL_MAX,
  worker: WORKER_POOL_MAX,
  cli: CLI_POOL_MAX,
  migrate: CLI_POOL_MAX,
};

export function postgresOptions(role: PoolRole): PoolOptions {
  return {
    max: poolMax[role],
    connect_timeout: CONNECT_SECONDS,
    idle_timeout: IDLE_SECONDS,
    max_lifetime: LIFETIME_SECONDS,
    statement_timeout:
      role === "migrate" ? MIGRATION_STATEMENT_MS : STATEMENT_MS,
    connection: { application_name: `situation-${role}` },
  };
}

export function webPoolConnections(
  cores: number = cpus().length,
  asked: string | undefined = process.env.WEB_CONCURRENCY,
) {
  return workersFor(cores, asked) * WEB_POOLS_PER_PROCESS * WEB_POOL_MAX;
}

export function connectionsOnTheBox(
  cores: number = cpus().length,
  asked: string | undefined = process.env.WEB_CONCURRENCY,
) {
  return webPoolConnections(cores, asked) + WORKER_POOL_MAX + PGBOSS_POOL_MAX;
}

export function headroom(
  cores: number = cpus().length,
  asked: string | undefined = process.env.WEB_CONCURRENCY,
) {
  return POSTGRES_CONNECTIONS - connectionsOnTheBox(cores, asked);
}
