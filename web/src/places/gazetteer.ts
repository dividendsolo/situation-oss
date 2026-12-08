export type GazetteerPlace = {
  name: string;
  lat: number;
  lng: number;
  country: string | null;
  kind: "capital" | "city";
};

export type Frame = { lon: [number, number]; lat: [number, number] };

export const NO_MATCH = "no gazetteer match";
export const OUTSIDE = "outside the map's frame";
export const NO_ANSWER = "the gazetteer did not answer";

export type Miss = typeof NO_MATCH | typeof OUTSIDE | typeof NO_ANSWER;

export type Answer = { place: GazetteerPlace } | { missed: Miss };

export type Lookup = (name: string, frame: Frame) => Promise<Answer>;

export const GAZETTEER_URL = "https://nominatim.openstreetmap.org/search";

export const GAZETTEER_TIMEOUT_MS = 10_000;

export const AGENT =
  "situation-places/1.0 (+https://situation.dividendsolo.com)";

const SETTLEMENTS = new Set([
  "city",
  "town",
  "village",
  "municipality",
  "borough",
  "suburb",
]);

type Hit = {
  category?: string;
  type?: string;
  addresstype?: string;
  lat?: string;
  lon?: string;
  name?: string;
  namedetails?: Record<string, string>;
  extratags?: Record<string, string>;
  address?: Record<string, string>;
};

const settlement = (hit: Hit) =>
  (hit.category === "place" || hit.category === "boundary") &&
  SETTLEMENTS.has(hit.addresstype ?? hit.type ?? "");

const spelled = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\bst\b\.?/g, "saint")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const OLD_NAME = /^(?:old|historic|was)_name/;

export function namedToday(hit: Hit, asked: string) {
  const wanted = spelled(asked);
  const names = [
    hit.name ?? "",
    ...Object.entries(hit.namedetails ?? {})
      .filter(([key]) => !OLD_NAME.test(key))
      .flatMap(([, value]) => value.split(";")),
  ];
  return names.some((name) => spelled(name) === wanted);
}

export function placeName(name: string) {
  if (/[a-z]/.test(name)) return name;
  return name
    .toLowerCase()
    .split(/([\s.'-])/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

export function inFrame(frame: Frame, lat: number, lng: number) {
  return (
    lat >= frame.lat[0] &&
    lat <= frame.lat[1] &&
    lng >= frame.lon[0] &&
    lng <= frame.lon[1]
  );
}

export function searchUrl(asked: string, frame: Frame | null) {
  const url = new URL(GAZETTEER_URL);
  url.searchParams.set("q", asked);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "5");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("extratags", "1");
  url.searchParams.set("namedetails", "1");
  url.searchParams.set("accept-language", "en");
  if (frame) {
    url.searchParams.set(
      "viewbox",
      [frame.lon[0], frame.lat[1], frame.lon[1], frame.lat[0]].join(","),
    );
    url.searchParams.set("bounded", "1");
  }
  return url;
}

const coordinates = (hit: Hit) => {
  const lat = Number(hit.lat);
  const lng = Number(hit.lon);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
};

export function nominatimLookup(
  fetchFn: typeof fetch = fetch,
  agent = AGENT,
): Lookup {
  const search = async (asked: string, frame: Frame | null) => {
    let response: Response;
    try {
      response = await fetchFn(searchUrl(asked, frame), {
        headers: { "User-Agent": agent, Accept: "application/json" },
        signal: AbortSignal.timeout(GAZETTEER_TIMEOUT_MS),
      });
    } catch {
      return null;
    }
    if (!response.ok) return null;
    const hits = (await response.json()) as Hit[];
    return hits.flatMap((hit) => {
      const at = coordinates(hit);
      return at && settlement(hit) && namedToday(hit, asked)
        ? [{ hit, ...at }]
        : [];
    });
  };
  return async (asked, frame) => {
    const framed = await search(asked, frame);
    if (framed === null) return { missed: NO_ANSWER };
    const found = framed.find((one) => inFrame(frame, one.lat, one.lng));
    if (found) {
      return {
        place: {
          name: placeName(asked),
          lat: found.lat,
          lng: found.lng,
          country: found.hit.address?.country ?? null,
          kind: found.hit.extratags?.capital === "yes" ? "capital" : "city",
        },
      };
    }
    if (framed.length > 0) return { missed: OUTSIDE };
    const anywhere = await search(asked, null);
    if (anywhere === null) return { missed: NO_ANSWER };
    return { missed: anywhere.length > 0 ? OUTSIDE : NO_MATCH };
  };
}

export function pacedFetch(
  fetchFn: typeof fetch,
  sleep: (ms: number) => Promise<void>,
  gapMs = 1100,
  clock: () => number = () => Date.now(),
): typeof fetch {
  let last: number | null = null;
  const paced = async (...args: Parameters<typeof fetch>) => {
    if (last !== null) {
      const wait = last + gapMs - clock();
      if (wait > 0) await sleep(wait);
    }
    last = clock();
    return fetchFn(...args);
  };
  return paced as typeof fetch;
}
