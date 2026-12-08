import { toolContext } from "@/mcp/context";
import { answerMessages, MAX_BODY_BYTES } from "@/mcp/server";
import { allow, clientOf, LIMITS } from "@/session/guard";

export const dynamic = "force-dynamic";

const JSON_HEADERS = {
  "content-type": "application/json",
  "cache-control": "no-store",
};

const refusal = (status: number, code: number, message: string) =>
  new Response(
    JSON.stringify({ jsonrpc: "2.0", id: null, error: { code, message } }),
    { status, headers: JSON_HEADERS },
  );

async function boundedText(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function POST(request: Request) {
  const text = await boundedText(request);
  if (text === null)
    return refusal(
      413,
      -32600,
      `Invalid Request: the body is over ${MAX_BODY_BYTES} bytes`,
    );
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return refusal(400, -32700, "Parse error");
  }
  const client = clientOf(request);
  const answer = await answerMessages(
    body,
    await toolContext(request, new Date(), () => allow(LIMITS.mcpMail, client)),
  );
  if (answer.body === null)
    return new Response(null, { status: answer.status });
  return new Response(answer.body, {
    status: answer.status,
    headers: JSON_HEADERS,
  });
}

export async function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
