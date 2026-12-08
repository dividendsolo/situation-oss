import type { IncomingHttpHeaders } from "node:http";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { copyBucket } from "@/guest-cache/guest";

export type Encoding = "br" | "gzip" | "identity";

export const encodingFor = (
  acceptEncoding: string | null | undefined,
): Encoding => {
  const accepts = acceptEncoding ?? "";
  if (/\bbr\b/.test(accepts)) return "br";
  if (/\bgzip\b/.test(accepts)) return "gzip";
  return "identity";
};

export type GuestCopy = {
  bucket: number;
  status: number;
  headers: [string, string][];
  bodies: Record<Encoding, Buffer>;
};

export const MAX_COPY_BYTES = 2 * 1024 * 1024;

const CACHEABLE_TYPES = /^(?:text\/html|application\/json)\b/;

const DROPPED = new Set([
  "set-cookie",
  "content-length",
  "content-encoding",
  "transfer-encoding",
  "connection",
  "keep-alive",
  "date",
]);

const varied = (held: string | undefined) => {
  if (!held) return "Accept-Encoding";
  if (/(^|,)\s*accept-encoding\s*(,|$)/i.test(held)) return held;
  return `${held}, Accept-Encoding`;
};

export const REDIRECT = 307;

export function packCopy(
  bucket: number,
  status: number | undefined,
  headers: IncomingHttpHeaders,
  body: Buffer,
  query = "",
): GuestCopy | null {
  const redirect = status === REDIRECT;
  if (!redirect && status !== 200) return null;
  if (redirect && (query !== "" || !headers.location)) return null;
  if (body.length > MAX_COPY_BYTES) return null;
  if (
    !redirect &&
    !CACHEABLE_TYPES.test(String(headers["content-type"] ?? ""))
  ) {
    return null;
  }
  const kept = new Map<string, string>();
  for (const [name, value] of Object.entries(headers)) {
    if (DROPPED.has(name) || value === undefined) continue;
    kept.set(name, Array.isArray(value) ? value.join(", ") : String(value));
  }
  kept.set("vary", varied(kept.get("vary")));
  return {
    bucket,
    status,
    headers: [...kept],
    bodies: {
      identity: body,
      br: brotliCompressSync(body, {
        params: { [constants.BROTLI_PARAM_QUALITY]: 5 },
      }),
      gzip: gzipSync(body),
    },
  };
}

export type GuestTurn =
  | { copy: GuestCopy }
  | { wait: Promise<GuestCopy | null> }
  | {
      bucket: number;
      built: Promise<GuestCopy | null>;
      land: (copy: GuestCopy | null) => void;
    };

type Held = {
  bucket: number;
  built: Promise<GuestCopy | null>;
  land: (copy: GuestCopy | null) => void;
};

export function createGuestCopies() {
  const copies = new Map<string, GuestCopy>();
  const building = new Map<string, Held>();

  const turn = (key: string, now: Date): GuestTurn => {
    const bucket = copyBucket(now);
    const held = copies.get(key);
    if (held && held.bucket === bucket) return { copy: held };
    const running = building.get(key);
    if (running && running.bucket === bucket) return { wait: running.built };
    let settle: (copy: GuestCopy | null) => void = () => {};
    const built = new Promise<GuestCopy | null>((resolve) => {
      settle = resolve;
    });
    let landed = false;
    const entry: Held = {
      bucket,
      built,
      land: (copy) => {
        if (landed) return;
        landed = true;
        if (building.get(key) === entry) building.delete(key);
        if (copy) copies.set(key, copy);
        settle(copy);
      },
    };
    building.set(key, entry);
    return { bucket, built, land: entry.land };
  };

  return { turn };
}
