import { getDb } from "@/db/server";
import { mediaResponse } from "@/media/proxy";
import { SHARE_TOKEN_PARAM, tokenFrom } from "@/share/share";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return mediaResponse({
    db: getDb(),
    id: (await params).id,
    range: request.headers.get("range"),
    token: tokenFrom(new URL(request.url).searchParams.get(SHARE_TOKEN_PARAM)),
  });
}
