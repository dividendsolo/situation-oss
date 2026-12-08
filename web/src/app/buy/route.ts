import { NextResponse } from "next/server";
import { checkoutGoalCookie } from "@/analytics/goals";
import { analyticsMetadata } from "@/analytics/visitor";
import { getAuth } from "@/auth/server";
import { startCheckout } from "@/polar/flows";
import { mayOpenCheckout } from "@/polar/gate";
import { DEFAULT_PLAN, planOf } from "@/polar/plans";
import { getPolar, polarEnv, siteUrl } from "@/polar/server";
import { flashAlertCookie } from "@/session/flash";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!mayOpenCheckout(request)) {
    return NextResponse.redirect(new URL("/", siteUrl() || request.url), 302);
  }
  const plan =
    planOf(new URL(request.url).searchParams.get("plan")) ?? DEFAULT_PLAN;
  const session = await getAuth().api.getSession({ headers: request.headers });
  const cookie = request.headers.get("cookie");
  const { to, alert, checkoutId } = await startCheckout({
    env: polarEnv(),
    polar: getPolar(),
    baseURL: siteUrl(),
    plan,
    email: session?.user.email,
    metadata: analyticsMetadata(cookie),
  });
  const response = NextResponse.redirect(
    new URL(to, siteUrl() || request.url),
    checkoutId ? 307 : 302,
  );
  response.headers.append("set-cookie", checkoutGoalCookie(plan));
  if (alert) response.headers.append("set-cookie", flashAlertCookie(alert));
  return response;
}
