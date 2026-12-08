import { NextResponse } from "next/server";
import { getAuth } from "@/auth/server";
import { getDb } from "@/db/server";
import { confirmCheckout } from "@/polar/flows";
import { getPolar, polarEnv, siteUrl } from "@/polar/server";
import { allow, LIMITS } from "@/session/guard";
import { sendMagicLink } from "@/session/sign-in";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const checkoutId = new URL(request.url).searchParams.get("checkout_id") ?? "";
  const confirmed = await confirmCheckout({
    db: getDb(),
    env: polarEnv(),
    polar: getPolar(),
    checkoutId,
    now: new Date(),
  });
  const thanks = (path: string) =>
    NextResponse.redirect(new URL(path, siteUrl() || request.url), 303);
  if (!confirmed) return thanks("/bought/thanks");
  const { buyer, checkout } = confirmed;
  const auth = getAuth();
  const session = await auth.api.getSession({ headers: request.headers });
  if (session?.user.id === buyer.id) return thanks("/bought/thanks");
  if (allow(LIMITS.boughtLink, checkout.id))
    await sendMagicLink(auth, buyer.email, request.headers);
  return thanks("/bought/thanks?check=email");
}
