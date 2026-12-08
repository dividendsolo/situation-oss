import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { ShareCard } from "./card";

const VERSION = 1;

export const OG_PNG = join(process.cwd(), "public", "og.png");

export type CardFile = {
  id: string;
  card: ShareCard;
  render: () => Promise<Buffer>;
  dir?: string;
};

const cacheDir = (dir?: string) =>
  dir ?? process.env.SHARE_CARD_DIR ?? join(tmpdir(), "situation-share-cards");

export function cardFileName(id: string, card: ShareCard) {
  const reading = [
    VERSION,
    card.situation,
    card.source,
    card.clock,
    card.headline,
    card.host,
  ];
  const hash = createHash("sha256")
    .update(JSON.stringify(reading))
    .digest("hex")
    .slice(0, 16);
  return `${id}-${hash}.png`;
}

async function write(path: string, png: Buffer) {
  await mkdir(dirname(path), { recursive: true });
  const part = `${path}.${process.pid}.part`;
  await writeFile(part, png);
  await rename(part, path);
}

export async function cachedCard({ id, card, render, dir }: CardFile) {
  const path = join(cacheDir(dir), cardFileName(id, card));
  const drawn = await readFile(path).catch(() => null);
  if (drawn) return drawn;
  const png = await render();
  await write(path, png);
  return png;
}
