import { withSessionCookies } from "@/auth/session-cookie";
import { loadMapSituation } from "@/config/situations";
import { BOARD_QUERY_KEYS } from "@/guest-cache/routes";
import { noStoreJson } from "@/http/json";
import { boardPayload } from "@/map/board-response";
import { guestMapCopy } from "../../load";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const key = (await params).key;
  const situation = loadMapSituation(key);
  if (!situation) return new Response("Not found", { status: 404 });
  const url = new URL(request.url);
  const keep = url.searchParams.get("h");
  const moves = url.searchParams.get("moves");
  const { copy, renewed } = await guestMapCopy(
    `/map/${key}/board`,
    Object.fromEntries(url.searchParams),
    BOARD_QUERY_KEYS,
    (visitor, now) => boardPayload(visitor, now, situation, keep, moves),
  );
  return withSessionCookies(noStoreJson(copy), renewed);
}
