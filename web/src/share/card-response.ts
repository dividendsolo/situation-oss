import { readFile } from "node:fs/promises";
import type { Situation } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { type ShareCard, shareCard } from "./card";
import { cachedCard, OG_PNG } from "./card-file";
import { renderShareCard } from "./card-image";
import { guestShows, lineIsOpen, type ShareLock } from "./lock";
import { findShare, shareId } from "./share";

export type CardRequest = {
  db: AnyDatabase;
  situations: Situation[];
  param: string;
  lock: ShareLock;
  dir?: string;
  render?: (card: ShareCard) => Promise<Buffer>;
};

const PUBLIC_CACHE = "public, max-age=86400";

const PRIVATE_CACHE = "private, max-age=86400";

const png = (body: Uint8Array, cache: string) =>
  new Response(Uint8Array.from(body), {
    headers: { "content-type": "image/png", "cache-control": cache },
  });

export async function cardResponse({
  db,
  situations,
  param,
  lock,
  dir,
  render = renderShareCard,
}: CardRequest) {
  const id = shareId(param);
  const line = id === null ? null : await findShare(db, situations, id);
  if (!line || !lineIsOpen(line, lock))
    return new Response(null, { status: 404 });
  const card = shareCard(line);
  const cache = guestShows(line.at, lock.guestNow)
    ? PUBLIC_CACHE
    : PRIVATE_CACHE;
  try {
    const body = await cachedCard({
      id: line.id,
      card,
      render: () => render(card),
      dir,
    });
    return png(body, cache);
  } catch {
    return png(await readFile(OG_PNG), cache);
  }
}
