import { getDb } from "@/db/server";
import { receiveWebhook } from "@/polar/flows";
import { polarEnv } from "@/polar/server";
import { rollbackLogFromEnv } from "@/rollback/log";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const status = await receiveWebhook({
    db: getDb(),
    env: polarEnv(),
    body: await request.text(),
    headers: request.headers,
    now: new Date(),
    rollbackLog: rollbackLogFromEnv(process.env),
  });
  return new Response(null, { status });
}
