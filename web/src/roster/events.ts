import type { Place } from "@/map/board";
import { matchFrom } from "@/map/ruby";
import { ownWords } from "@/wire/quote";

export type MapEvent = {
  place: string;
  kind: string;
  lat: number;
  lng: number;
};

export function namedPlaces(title: string, places: Place[]): Place[] {
  const text = ownWords({ title });
  return places.filter((place) => matchFrom(text, place.pattern));
}

export function mapEvents(title: string, places: Place[]): MapEvent[] {
  return namedPlaces(title, places).map((place) => ({
    place: place.name,
    kind: place.kind,
    lat: place.lat,
    lng: place.lng,
  }));
}

export const eventKey = (event: MapEvent) =>
  `${event.place}\u0000${event.kind}`;

export const sameEvent = (a: MapEvent, b: MapEvent) =>
  eventKey(a) === eventKey(b);

const EARTH_KM = 6371;

export function distanceKm(a: MapEvent, b: MapEvent) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.lat)) *
      Math.cos(radians(b.lat)) *
      Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const sameArea = (a: MapEvent, b: MapEvent, areaKm: number) =>
  a.place === b.place || distanceKm(a, b) <= areaKm;
