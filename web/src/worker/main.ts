import { PgBoss } from "pg-boss";
import { workerEnv } from "@/config/env";
import { connect } from "@/db/client";
import { PGBOSS_POOL_MAX } from "@/db/pool";
import { runBootJobs } from "./boot";
import { jobHandlers } from "./handlers";
import { queuePolicy, SCHEDULE } from "./schedule";

export const QUEUE_CONNECT_TIMEOUT_MS = 10_000;
export const QUEUE_STATEMENT_TIMEOUT_MS = 30_000;

const { databaseUrl } = workerEnv();

const db = connect(databaseUrl, "worker");
const handlers = jobHandlers(db, process.env);

const boss = new PgBoss({
  connectionString: databaseUrl,
  application_name: "situation-worker-queue",
  max: PGBOSS_POOL_MAX,
  connectionTimeoutMillis: QUEUE_CONNECT_TIMEOUT_MS,
  options: `-c statement_timeout=${QUEUE_STATEMENT_TIMEOUT_MS}`,
});
boss.on("error", (error) => console.error("worker:", error));
await boss.start();

for (const job of SCHEDULE) {
  const handler = handlers[job.name];
  if (!handler) throw new Error(`no handler for scheduled job ${job.name}`);
  await boss.createQueue(job.name, queuePolicy(job));
  await boss.schedule(job.name, job.cron, null, {
    tz: job.tz,
    ...queuePolicy(job),
  });
  await boss.work(job.name, async () => {
    const result = await handler();
    console.log(`worker: ${job.name}`, JSON.stringify(result));
  });
}

if (process.argv.includes("--now")) {
  for (const { name } of SCHEDULE) await boss.send(name, {});
} else {
  await runBootJobs(db, (name) => boss.send(name, {}));
}

console.log(`worker: running ${SCHEDULE.map((job) => job.name).join(", ")}`);
