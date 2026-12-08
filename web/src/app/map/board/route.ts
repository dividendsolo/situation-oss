import { withSessionCookies } from "@/auth/session-cookie";
import { BOARD_QUERY_KEYS } from "@/guest-cache/routes";
import { noStoreJson } from "@/http/json";
import { boardPayload } from "@/map/board-response";
import { guestMapCopy } from "../load";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const keep = url.searchParams.get("h");
  const moves = url.searchParams.get("moves");
  const { copy, renewed } = await guestMapCopy(
    "/map/board",
    Object.fromEntries(url.searchParams),
    BOARD_QUERY_KEYS,
    (visitor, now) => boardPayload(visitor, now, null, keep, moves),
  );
  return withSessionCookies(noStoreJson(copy), renewed);
}
