import { getAuth } from "@/auth/server";
import { getDb } from "@/db/server";
import { readForm } from "@/session/form";
import { allow, clientOf, crossSite, LIMITS, sameSite } from "@/session/guard";
import { requestReset, resetLater } from "@/session/passwords";
import { seeOther } from "@/session/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!sameSite(request)) return crossSite(request);
  const form = await readForm(request);
  const email = String(form.get("email_address") ?? "");
  if (!allow(LIMITS.passwordReset, clientOf(request))) {
    return seeOther(request, resetLater(email));
  }
  const outcome = await requestReset(
    getAuth(),
    getDb(),
    email,
    request.headers,
  );
  return seeOther(request, outcome);
}
