import type { Situation } from "@/config/situations";

export type GlobePlace = {
  key: string;
  name: string;
  short: string;
  lat: number;
  lng: number;
  href: string;
};

export const deskHref = (key: string) => `/desk#${key}`;

export function globePlaces(situations: Situation[]): GlobePlace[] {
  return situations.flatMap((situation) =>
    situation.globe
      ? [
          {
            key: situation.key,
            name: situation.name,
            short: situation.short,
            lat: situation.globe.lat,
            lng: situation.globe.lng,
            href: deskHref(situation.key),
          },
        ]
      : [],
  );
}
