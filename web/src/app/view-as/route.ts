import { VIEW_AS_COOKIE, viewAsState } from "@/access/access";
import { getAuth } from "@/auth/server";
import { isTester } from "@/desk/visitor";
import { crossSite, sameSite } from "@/session/guard";
import { seeOther } from "@/session/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!sameSite(request)) return crossSite(request);
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session || !isTester(session.user.email)) {
    return new Response("Testers only", { status: 403 });
  }
  const form = await request.formData();
  const state = viewAsState(String(form.get("state") ?? ""));
  const cookie = state
    ? `${VIEW_AS_COOKIE}=${state}; Path=/; HttpOnly; SameSite=Lax`
    : `${VIEW_AS_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  return seeOther(request, { to: "/desk", cookies: [cookie] });
}
