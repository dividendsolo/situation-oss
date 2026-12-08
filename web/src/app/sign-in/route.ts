import { getAuth } from "@/auth/server";
import { fromLanding, toWeek, weekAlert } from "@/landing/landing";
import { allow, clientOf, crossSite, LIMITS, sameSite } from "@/session/guard";
import { seeOther } from "@/session/redirect";
import { EMAIL, normalEmail, sendMagicLink } from "@/session/sign-in";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!sameSite(request)) return crossSite(request);
  if (!allow(LIMITS.magicLink, clientOf(request))) {
    return seeOther(request, { to: "/session/new?error=soon", cookies: [] });
  }
  const form = await request.formData();
  const email = String(form.get("email_address") ?? "");
  const landing = fromLanding(form);
  if (landing && !EMAIL.test(normalEmail(email))) {
    return seeOther(request, weekAlert("link", "link", normalEmail(email)));
  }
  const outcome = await sendMagicLink(getAuth(), email, request.headers);
  return seeOther(request, landing ? toWeek(outcome, "link") : outcome);
}
