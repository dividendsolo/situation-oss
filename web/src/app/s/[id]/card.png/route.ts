import { loadSituations } from "@/config/situations";
import { getDb } from "@/db/server";
import { cardResponse } from "@/share/card-response";
import { lockFor } from "@/share/lock";
import { SHARE_TOKEN_PARAM, tokenFrom } from "@/share/share";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const token = tokenFrom(
    new URL(request.url).searchParams.get(SHARE_TOKEN_PARAM),
  );
  return cardResponse({
    db: getDb(),
    situations: loadSituations(),
    param: (await params).id,
    lock: await lockFor(token),
  });
}
