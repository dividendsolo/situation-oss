import type { Access } from "@/access/access";
import { loadSituations } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { guestCopy } from "@/guest-cache/guest";
import { type Column, deskColumns } from "./lines";

const guestRequest = (live: boolean) => ({
  method: "GET",
  live,
  signedIn: false,
  query: {},
  readKeys: [],
  cookies: { has: () => false },
});

export function wireColumns(
  db: AnyDatabase,
  access: Pick<Access, "live">,
  now: Date,
): Promise<Map<string, Column>> {
  return guestCopy("/mcp/wire", now, guestRequest(access.live), () =>
    deskColumns(db, loadSituations(), access, now),
  );
}
