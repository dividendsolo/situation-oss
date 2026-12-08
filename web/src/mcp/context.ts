import { accessFor } from "@/access/access";
import { getAuth } from "@/auth/server";
import { getDb } from "@/db/server";
import { startCheckout } from "@/polar/flows";
import { getPolar, polarEnv, siteUrl } from "@/polar/server";
import { bearerKey, keyHolder } from "./keys";
import type { ToolContext } from "./tools";

export async function toolContext(
  request: Request,
  now: Date,
  spend: () => boolean,
): Promise<ToolContext> {
  const db = getDb();
  const key = bearerKey(request.headers.get("authorization"));
  const holder = key ? await keyHolder(db, key, now) : null;
  return {
    db,
    now,
    access: accessFor(holder?.person ?? null, now),
    email: holder?.person.email ?? null,
    spend,
    confirmDaily: async (address) => {
      await getAuth().api.sendVerificationEmail({
        body: { email: address, callbackURL: `${siteUrl()}/desk` },
      });
    },
    checkoutUrl: async (plan, buyerEmail) => {
      const { to, checkoutId } = await startCheckout({
        env: polarEnv(),
        polar: getPolar(),
        baseURL: siteUrl(),
        plan,
        email: buyerEmail,
      });
      return checkoutId ? to : null;
    },
  };
}
