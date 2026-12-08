import { getAuth } from "@/auth/server";
import { getDb } from "@/db/server";
import { fromLanding, toWeek } from "@/landing/landing";
import { readForm } from "@/session/form";
import { allow, clientOf, crossSite, LIMITS, sameSite } from "@/session/guard";
import { seeOther } from "@/session/redirect";
import { passwordSignIn, sendsSignUpMail, signOut } from "@/session/sign-in";

export const dynamic = "force-dynamic";

const tooMany = (request: Request, error: "later" | "soon") =>
  seeOther(request, { to: `/session/new?error=${error}`, cookies: [] });

export async function POST(request: Request) {
  if (!sameSite(request)) return crossSite(request);
  const form = await readForm(request);
  if (form.get("_method") === "delete") {
    return seeOther(request, await signOut(getAuth(), request.headers));
  }
  const client = clientOf(request);
  const email = String(form.get("email_address") ?? "");
  if (!allow(LIMITS.signIn, client)) return tooMany(request, "later");
  if (
    (await sendsSignUpMail(getDb(), email)) &&
    !allow(LIMITS.signUp, client)
  ) {
    return tooMany(request, "soon");
  }
  const outcome = await passwordSignIn(
    getAuth(),
    getDb(),
    email,
    String(form.get("password") ?? ""),
    request.headers,
  );
  return seeOther(
    request,
    fromLanding(form) ? toWeek(outcome, "password") : outcome,
  );
}
