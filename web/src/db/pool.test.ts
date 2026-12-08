import { describe, expect, it } from "vitest";
import { SLOTS_PER_PROCESS } from "@/cluster/door";
import { workersFor } from "@/cluster/plan";
import { SCHEDULE } from "@/worker/schedule";
import {
  CLI_POOL_MAX,
  connectionsOnTheBox,
  headroom,
  PGBOSS_POOL_MAX,
  POSTGRES_CONNECTIONS,
  postgresOptions,
  WEB_POOL_MAX,
  WEB_POOLS_PER_PROCESS,
  WORKER_POOL_MAX,
} from "./pool";

const BOX_CORES = 4;

describe("the pool the web processes share", () => {
  it("is one connection per slot the door lets in, per process", () => {
    expect(WEB_POOL_MAX).toBe(SLOTS_PER_PROCESS);
    expect(postgresOptions("web").max).toBe(SLOTS_PER_PROCESS);
  });

  it("is the process's only pool, so the pages and auth share it", () => {
    expect(WEB_POOLS_PER_PROCESS).toBe(1);
  });

  it("adds up to the cores the box runs, four processes on a four-core box", () => {
    expect(workersFor(BOX_CORES, undefined)).toBe(BOX_CORES);
    expect(workersFor(BOX_CORES, undefined) * WEB_POOL_MAX).toBe(
      BOX_CORES * SLOTS_PER_PROCESS,
    );
  });
});

describe("the pool the worker holds", () => {
  it("is one connection per scheduled queue, and the same again for pg-boss", () => {
    expect(WORKER_POOL_MAX).toBe(SCHEDULE.length);
    expect(PGBOSS_POOL_MAX).toBe(SCHEDULE.length);
    expect(postgresOptions("worker").max).toBe(SCHEDULE.length);
  });

  it("is one connection for an operator's CLI or a migration", () => {
    expect(postgresOptions("cli").max).toBe(CLI_POOL_MAX);
    expect(postgresOptions("migrate").max).toBe(CLI_POOL_MAX);
  });
});

describe("every connection the box opens", () => {
  it("fits the Postgres accessory with room for psql", () => {
    expect(connectionsOnTheBox(BOX_CORES, undefined)).toBe(
      BOX_CORES * SLOTS_PER_PROCESS + 2 * SCHEDULE.length,
    );
    expect(headroom(BOX_CORES, undefined)).toBeGreaterThan(
      0.2 * POSTGRES_CONNECTIONS,
    );
  });

  it("stays inside the box even when WEB_CONCURRENCY asks for more", () => {
    expect(connectionsOnTheBox(BOX_CORES, "64")).toBeLessThan(
      POSTGRES_CONNECTIONS,
    );
    expect(headroom(BOX_CORES, "64")).toBeGreaterThan(0);
  });
});

describe("every connection carries its own timeouts", () => {
  it("gives up on a connect, an idle session and a long statement", () => {
    for (const role of ["web", "worker", "cli", "migrate"] as const) {
      const options = postgresOptions(role);
      expect(options.connect_timeout).toBeGreaterThan(0);
      expect(options.idle_timeout).toBeGreaterThan(0);
      expect(options.max_lifetime).toBeGreaterThan(0);
      expect(options.statement_timeout).toBeGreaterThan(0);
      expect(options.connection.application_name).toContain("situation-");
    }
  });

  it("gives a migration longer than a request, still bounded", () => {
    expect(postgresOptions("migrate").statement_timeout).toBeGreaterThan(
      postgresOptions("web").statement_timeout,
    );
    expect(postgresOptions("migrate").statement_timeout).toBeLessThan(600_000);
  });
});
