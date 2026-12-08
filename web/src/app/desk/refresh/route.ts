import { withSessionCookies } from "@/auth/session-cookie";
import { loadSituations } from "@/config/situations";
import { getDb } from "@/db/server";
import { sharedIdOf } from "@/desk/lines";
import { deskRefresh } from "@/desk/refresh";
import { guestRequest, readVisitor } from "@/desk/visitor";
import { guestCopy } from "@/guest-cache/guest";
import { DESK_REFRESH_QUERY_KEYS } from "@/guest-cache/routes";
import { noStoreJson } from "@/http/json";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const now = new Date();
  const { visitor, renewed } = await readVisitor(now);
  const h = new URL(request.url).searchParams.get("h");
  const payload = await guestCopy(
    "/desk/refresh",
    now,
    await guestRequest(
      visitor,
      request.method,
      h === null ? {} : { h },
      DESK_REFRESH_QUERY_KEYS,
    ),
    () => deskRefresh(getDb(), loadSituations(), visitor, now, sharedIdOf(h)),
  );
  return withSessionCookies(noStoreJson(payload), renewed);
}
