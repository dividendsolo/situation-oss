import { createHmac } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createAuth } from "@/auth/auth";
import type { AnyDatabase } from "@/db/database";
import type { Mail } from "@/mail/mailer";
import { receiveWebhook } from "@/polar/flows";
import { testDatabase } from "@/test/database";
import {
  fileRollbackLog,
  type RollbackEntry,
  type RollbackLog,
  rollbackLogFromEnv,
  silentRollbackLog,
} from "./log";

const SECRET = `whsec_${Buffer.from("rollback-test-bytes-0123456789").toString("base64")}`;
const PRODUCT = "prod-rollback";
const WEBHOOK_ENV = { POLAR_WEBHOOK_SECRET: SECRET, POLAR_PRODUCT_ID: PRODUCT };
const now = new Date("2026-10-18T12:00:00Z");
const baseURL = "http://localhost:4000";

const tempDir = () => mkdtempSync(join(tmpdir(), "rollback-"));

const readEntries = (path: string): RollbackEntry[] =>
  readFileSync(path, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));

const paid = (email: string, id = `order-${email}`) => ({
  type: "order.paid",
  data: { id, product_id: PRODUCT, customer: { email } },
});

let db: AnyDatabase;
let messages = 0;
const sent: Mail[] = [];

beforeAll(async () => {
  db = await testDatabase();
});

const linkIn = (mail: Mail | undefined) => {
  const url = mail?.text.match(/https?:\/\/\S+/)?.[0];
  if (!url) throw new Error("no link in the mail");
  return url;
};

const authWith = (rollbackLog: RollbackLog) =>
  createAuth({
    db,
    sendMail: async (mail) => {
      sent.push(mail);
    },
    baseURL,
    secret: "test-secret-that-is-long-enough-for-better-auth",
    now: () => now,
    rollbackLog,
  });

const deliver = async (
  event: unknown,
  rollbackLog: RollbackLog,
  { key }: { key?: Buffer } = {},
) => {
  const body = JSON.stringify(event);
  const id = `msg_${++messages}`;
  const ts = String(Math.floor(now.getTime() / 1000));
  const sig = createHmac(
    "sha256",
    key ?? Buffer.from(SECRET.slice("whsec_".length), "base64"),
  )
    .update(`${id}.${ts}.${body}`)
    .digest("base64");
  return receiveWebhook({
    db,
    env: WEBHOOK_ENV,
    body,
    headers: new Headers({
      "webhook-id": id,
      "webhook-timestamp": ts,
      "webhook-signature": `v1,${sig}`,
    }),
    now,
    rollbackLog,
  });
};

describe("the rollback log switch", () => {
  it("is off with no ROLLBACK_LOG_PATH: a sign-up and a webhook write no file", async () => {
    const home = tempDir();
    const log = rollbackLogFromEnv({});
    expect(log).toBe(silentRollbackLog);

    const auth = authWith(log);
    await auth.api.signUpEmail({
      body: {
        email: "off@example.com",
        password: "off-password-2026",
        name: "",
      },
    });
    expect(await deliver(paid("off@example.com", "order-off"), log)).toBe(202);

    expect(readdirSync(home)).toEqual([]);
  });

  it("is on with ROLLBACK_LOG_PATH: one JSON line per sign-up and per accepted webhook", async () => {
    const path = join(tempDir(), "rollback.jsonl");
    const log = rollbackLogFromEnv({ ROLLBACK_LOG_PATH: path });
    const auth = authWith(log);

    await auth.api.signUpEmail({
      body: {
        email: "on@example.com",
        password: "on-password-2026",
        name: "",
      },
    });
    await auth.api.signInMagicLink({
      body: { email: "link@example.com" },
      headers: new Headers(),
    });
    await auth.handler(new Request(linkIn(sent.at(-1))));
    expect(await deliver(paid("on@example.com", "order-on"), log)).toBe(202);
    expect(
      await deliver(
        {
          type: "order.created",
          data: paid("on@example.com", "order-on").data,
        },
        log,
      ),
    ).toBe(202);
    expect(
      await deliver(paid("thief@example.com"), log, {
        key: Buffer.from("wrong-key"),
      }),
    ).toBe(403);

    const entries = readEntries(path);
    expect(entries).toEqual([
      { kind: "sign_up", at: now.toISOString(), email: "on@example.com" },
      { kind: "sign_up", at: now.toISOString(), email: "link@example.com" },
      {
        kind: "polar_webhook",
        at: now.toISOString(),
        type: "order.paid",
        email: "on@example.com",
        orderId: "order-on",
        productId: PRODUCT,
      },
      {
        kind: "polar_webhook",
        at: now.toISOString(),
        type: "order.created",
        email: "on@example.com",
        orderId: "order-on",
        productId: PRODUCT,
      },
    ]);
  });
});

describe("the file log", () => {
  it("appends one newline-terminated JSON object per entry, in order", async () => {
    const path = join(tempDir(), "rollback.jsonl");
    const log = fileRollbackLog(path);

    await log.append({
      kind: "sign_up",
      at: "2026-10-18T12:00:00.000Z",
      email: "a@example.com",
    });
    await log.append({
      kind: "sign_up",
      at: "2026-10-18T12:00:01.000Z",
      email: "b@example.com",
    });

    const raw = readFileSync(path, "utf8");
    expect(raw.endsWith("\n")).toBe(true);
    expect(raw.trimEnd().split("\n")).toHaveLength(2);
    expect(readEntries(path).map((entry) => entry.kind)).toEqual([
      "sign_up",
      "sign_up",
    ]);
  });

  it("keeps the sign-up when the file cannot be written", async () => {
    const auth = authWith(fileRollbackLog("/no/such/dir/rollback.jsonl"));
    const response = await auth.api.signUpEmail({
      body: {
        email: "unwritable@example.com",
        password: "unwritable-2026",
        name: "",
      },
    });
    expect(response.user?.email).toBe("unwritable@example.com");
  });
});
