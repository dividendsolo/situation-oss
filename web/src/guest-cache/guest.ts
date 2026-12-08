import { FLASH_ALERT, FLASH_EMAIL } from "@/session/flash";

export const GUEST_COPY_MS = 60_000;

const GUEST_COPY_MAX_STALE_MS = 5 * 60_000;

const maxStaleBuckets = GUEST_COPY_MAX_STALE_MS / GUEST_COPY_MS;

export type GuestRequest = {
  method: string;
  live: boolean;
  signedIn: boolean;
  query: Record<string, string | string[] | undefined>;
  readKeys: readonly string[];
  cookies: { has: (name: string) => boolean };
};

export const ANONYMOUS_GET: GuestRequest = {
  method: "GET",
  live: false,
  signedIn: false,
  query: {},
  readKeys: [],
  cookies: { has: () => false },
};

const asked = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value.some((one) => one !== "") : Boolean(value);

export function servesGuestCopy(request: GuestRequest) {
  if (request.method !== "GET") return false;
  if (request.live || request.signedIn) return false;
  if (request.cookies.has(FLASH_EMAIL) || request.cookies.has(FLASH_ALERT)) {
    return false;
  }
  return request.readKeys.every((key) => !asked(request.query[key]));
}

export const copyBucket = (now: Date) =>
  Math.floor(now.getTime() / GUEST_COPY_MS);

type Held = { bucket: number; value: unknown };

type Copy = {
  held: Held | null;
  building: Promise<unknown> | null;
  started: number;
};

const copies = new Map<string, Copy>();

export const forgetGuestCopies = () => copies.clear();

function buildCopy<T>(
  copy: Copy,
  bucket: number,
  now: Date,
  build: () => Promise<T>,
): Promise<T> {
  if (copy.building) return copy.building as Promise<T>;
  const building = build().then(
    (value) => {
      if (copy.building !== building) return value;
      copy.held = { bucket, value };
      copy.building = null;
      copy.started = 0;
      return value;
    },
    (error: unknown) => {
      if (copy.building === building) {
        copy.building = null;
        copy.started = 0;
      }
      throw error;
    },
  );
  copy.building = building;
  copy.started = now.getTime();
  return building;
}

export function guestCopy<T>(
  key: string,
  now: Date,
  request: GuestRequest,
  build: () => Promise<T>,
): Promise<T> {
  if (!servesGuestCopy(request)) return build();
  const bucket = copyBucket(now);
  const copy = copies.get(key) ?? { held: null, building: null, started: 0 };
  copies.set(key, copy);

  if (!copy.held) return buildCopy(copy, bucket, now, build);

  if (copy.building && now.getTime() - copy.started > GUEST_COPY_MAX_STALE_MS) {
    copy.building = null;
  }

  if (bucket - copy.held.bucket > maxStaleBuckets) {
    return buildCopy(copy, bucket, now, build);
  }

  if (copy.held.bucket !== bucket && !copy.building) {
    buildCopy(copy, bucket, now, build).catch((error: unknown) => {
      console.error("the guest copy could not be rebuilt", error);
    });
  }

  return Promise.resolve(copy.held.value as T);
}
