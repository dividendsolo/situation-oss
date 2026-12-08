import type { Board } from "@/map/board";

export type PlaceHit = {
  name: string;
  kind: string;
  atSea: boolean;
  reports: number;
  at: Date;
};

export function placesHit(board: Board, since: Date): PlaceHit[] {
  const tally = new Map<string, PlaceHit>();
  for (const line of board.log) {
    const at = new Date(line.at * 1000);
    if (at < since) continue;
    for (const place of line.hits) {
      const held = tally.get(place.name);
      tally.set(place.name, {
        name: place.name,
        kind: place.kind,
        atSea: place.waters !== null,
        reports: (held?.reports ?? 0) + 1,
        at: held && held.at > at ? held.at : at,
      });
    }
  }
  return [...tally.values()].sort((a, b) => b.at.getTime() - a.at.getTime());
}
