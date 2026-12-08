import { type ChildProcess, spawn } from "node:child_process";
import { get } from "node:http";
import { cpus } from "node:os";
import { errorDocument } from "@/http/error-document";
import { startBalancer } from "./balancer";
import { PATIENCE_MS, SLOTS_PER_PROCESS } from "./door";
import { portsFor, workersFor } from "./plan";
import { WARM_PATHS, warmUp } from "./warm";

const WEB_HEALTH_PATH = "/session/new";
const PROBE_MS = 1_000;
const READY_MS = 30_000;
const RESTART_MS = 1_000;
const CLOSE_MS = 4_000;
const DRAIN_MS = 5_000;

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
const upstreamHost = process.env.HOSTNAME || "127.0.0.1";
const ports = portsFor(
  port,
  workersFor(cpus().length, process.env.WEB_CONCURRENCY),
);

const balancer = startBalancer({
  port,
  host: "0.0.0.0",
  upstreamHost,
  upstreams: ports,
  door: {
    slots: SLOTS_PER_PROCESS,
    patienceMs: PATIENCE_MS,
    busyPage: errorDocument("503"),
  },
});

const children = new Map<number, ChildProcess>();
let stopping = false;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const answers = (one: number) =>
  new Promise<boolean>((resolve) => {
    const probe = get(
      {
        host: upstreamHost,
        port: one,
        path: WEB_HEALTH_PATH,
        timeout: PROBE_MS,
      },
      (reply) => {
        reply.resume();
        resolve(true);
      },
    );
    probe.on("timeout", () => probe.destroy(new Error("no answer")));
    probe.on("error", () => resolve(false));
  });

const answerBy = async (one: number) => {
  const deadline = Date.now() + READY_MS;
  while (Date.now() < deadline) {
    if (await answers(one)) return true;
    await sleep(100);
  }
  return false;
};

const isUp = (one: number, child: ChildProcess) => children.get(one) === child;

const startWeb = (one: number) => {
  const child = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, PORT: String(one) },
    stdio: "inherit",
  });
  children.set(one, child);
  balancer.down(one);
  child.on("exit", (code, signal) => {
    if (!isUp(one, child)) return;
    children.delete(one);
    if (stopping) return;
    console.error(
      `[cluster] web ${one} stopped (${signal ?? code}), starting it again`,
    );
    if (children.size === 0) {
      console.error("[cluster] no web process is left");
      process.exit(1);
    }
    void sleep(RESTART_MS).then(() => {
      if (!stopping) void revive(one);
    });
  });
  return child;
};

const revive = async (one: number) => {
  const child = startWeb(one);
  while (!stopping && isUp(one, child)) {
    if (await answerBy(one)) {
      await warmUp(upstreamHost, one, WARM_PATHS);
      if (!isUp(one, child)) return;
      balancer.up(one);
      console.log(`[cluster] web ${one} is answering again`);
      return;
    }
  }
};

const stop = async (signal: NodeJS.Signals, code: number) => {
  stopping = true;
  await Promise.race([balancer.close(), sleep(CLOSE_MS)]);
  for (const child of children.values()) child.kill(signal);
  const deadline = Date.now() + DRAIN_MS;
  while (children.size > 0 && Date.now() < deadline) await sleep(50);
  process.exit(code);
};

process.on("SIGTERM", () => {
  void stop("SIGTERM", 0);
});
process.on("SIGINT", () => {
  void stop("SIGINT", 0);
});

for (const one of ports) startWeb(one);

const answered = await Promise.all(ports.map(answerBy));
if (answered.some((ok) => !ok)) {
  console.error("[cluster] a web process never answered");
  await stop("SIGKILL", 1);
}
await Promise.all(ports.map((one) => warmUp(upstreamHost, one, WARM_PATHS)));
for (const one of ports) balancer.up(one);

console.log(
  `[cluster] ${ports.length} web processes on ${ports.join(", ")}, ` +
    `listening on ${await balancer.listening}`,
);
