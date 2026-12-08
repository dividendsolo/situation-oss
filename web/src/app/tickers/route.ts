import { getAuth } from "@/auth/server";
import { getDb } from "@/db/server";
import { stripFor } from "@/desk/data";
import { noStoreJson } from "@/http/json";
import { crossSite, sameSite } from "@/session/guard";
import { addTicker, removeTicker } from "@/tickers/store";

export const dynamic = "force-dynamic";

export const SIGN_IN_FIRST = "Sign in to keep your own tickers.";

const signedOut = () =>
  new Response(JSON.stringify({ error: SIGN_IN_FIRST, strip: null }), {
    status: 403,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });

export async function POST(request: Request) {
  if (!sameSite(request)) return crossSite(request);
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return signedOut();
  const form = await request.formData();
  const symbol = String(form.get("symbol") ?? "");
  const db = getDb();
  const now = new Date();
  const personId = session.user.id;
  let error: string | null = null;
  if (form.get("action") === "remove") {
    await removeTicker(db, personId, symbol);
  } else {
    error = (await addTicker({ db, personId, raw: symbol, now })).error;
  }
  const strip = await stripFor(db, now, personId);
  return noStoreJson({ error, strip });
}
