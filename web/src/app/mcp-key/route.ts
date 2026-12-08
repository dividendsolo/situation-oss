import { getAuth } from "@/auth/server";
import { getDb } from "@/db/server";
import { createKey, listKeys, revokeKey } from "@/mcp/keys";
import { crossSite, sameSite } from "@/session/guard";

export const dynamic = "force-dynamic";

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });

const signedIn = async (request: Request) => {
  const session = await getAuth().api.getSession({ headers: request.headers });
  return session?.user.id ?? null;
};

export async function GET(request: Request) {
  const personId = await signedIn(request);
  if (!personId) return json({ error: "Sign in first." }, 401);
  const keys = await listKeys(getDb(), personId);
  return json({
    keys: keys.map((key) => ({
      id: key.id,
      createdAt: key.createdAt,
      lastUsedAt: key.lastUsedAt,
    })),
  });
}

export async function POST(request: Request) {
  if (!sameSite(request)) return crossSite(request);
  const personId = await signedIn(request);
  if (!personId) return json({ error: "Sign in first." }, 401);
  const made = await createKey(getDb(), personId, new Date());
  return json({ id: made.id, key: made.key });
}

export async function DELETE(request: Request) {
  if (!sameSite(request)) return crossSite(request);
  const personId = await signedIn(request);
  if (!personId) return json({ error: "Sign in first." }, 401);
  let id = "";
  try {
    id = String((await request.json())?.id ?? "");
  } catch {
    return json({ error: "An id is required." }, 400);
  }
  if (!id) return json({ error: "An id is required." }, 400);
  await revokeKey(getDb(), personId, id);
  return json({ revoked: id });
}
