import { getAuth } from "@/auth/server";
import { resubscribe } from "@/daily/unsubscribe";
import { getDb } from "@/db/server";
import { crossSite, sameSite } from "@/session/guard";
import { backTo, seeOther } from "@/session/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!sameSite(request)) return crossSite(request);
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return seeOther(request, { to: "/session/new", cookies: [] });
  await resubscribe(getDb(), session.user.id, new Date());
  return seeOther(request, {
    to: backTo(request, request.headers.get("referer")),
    cookies: [],
  });
}
