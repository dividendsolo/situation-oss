import { readFileSync, statSync, writeFileSync } from "node:fs";
import type { PlaceConfig } from "@/map/board";

export type StoredPlace = PlaceConfig & {
  situation: string;
  source: string;
  added: string;
};

export function placesPath(
  env: Record<string, string | undefined> = process.env,
): string | null {
  return env.PLACES_PATH || null;
}

const isStoredPlace = (value: unknown): value is StoredPlace => {
  const place = value as StoredPlace;
  return (
    typeof place?.name === "string" &&
    typeof place.situation === "string" &&
    Number.isFinite(place.lat) &&
    Number.isFinite(place.lng)
  );
};

type Cache = {
  path: string;
  size: number;
  mtimeMs: number;
  places: StoredPlace[];
};

let cache: Cache | null = null;

export function storedPlaces(path = placesPath()): StoredPlace[] {
  if (!path) return [];
  try {
    const stat = statSync(path);
    if (
      cache?.path === path &&
      cache.size === stat.size &&
      cache.mtimeMs === stat.mtimeMs
    ) {
      return cache.places;
    }
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    const places = Array.isArray(parsed) ? parsed.filter(isStoredPlace) : [];
    cache = { path, size: stat.size, mtimeMs: stat.mtimeMs, places };
    return places;
  } catch {
    return [];
  }
}

export function storedPlacesFor(key: string, path = placesPath()) {
  return storedPlaces(path).filter((place) => place.situation === key);
}

export function addStoredPlaces(
  places: StoredPlace[],
  path = placesPath(),
): StoredPlace[] {
  if (!path) throw new Error("PLACES_PATH is not set");
  const held = storedPlaces(path);
  const seen = new Set(
    held.map((place) => `${place.situation}\u0000${place.name.toLowerCase()}`),
  );
  const fresh = places.filter(
    (place) =>
      !seen.has(`${place.situation}\u0000${place.name.toLowerCase()}`) &&
      isStoredPlace(place),
  );
  if (fresh.length === 0) return [];
  writeFileSync(path, `${JSON.stringify([...held, ...fresh], null, 1)}\n`);
  cache = null;
  return fresh;
}
