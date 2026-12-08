import type { UnknownName } from "@/map/board";
import { type Frame, GAZETTEER_URL, type Lookup } from "./gazetteer";
import { isPlaceName, NOT_A_PLACE } from "./names";
import type { StoredPlace } from "./store";

export type Candidate = UnknownName & { situation: string };
export type Placed = StoredPlace & {
  lines: number;
  example: UnknownName["example"];
};
export type Unplaced = Candidate & { reason: string };

export const OVER_LIMIT = "over the run's limit";

export async function placeCandidates({
  candidates,
  frames,
  lookup,
  limit,
  now,
}: {
  candidates: Candidate[];
  frames: Record<string, Frame>;
  lookup: Lookup;
  limit: number;
  now: Date;
}) {
  const added: Placed[] = [];
  const unplaced: Unplaced[] = [];
  let lookups = 0;
  for (const candidate of candidates) {
    const frame = frames[candidate.situation];
    if (!frame || !isPlaceName(candidate.name)) {
      unplaced.push({ ...candidate, reason: NOT_A_PLACE });
      continue;
    }
    if (lookups >= limit) {
      unplaced.push({ ...candidate, reason: OVER_LIMIT });
      continue;
    }
    lookups += 1;
    const answer = await lookup(candidate.name, frame);
    if (!("place" in answer)) {
      unplaced.push({ ...candidate, reason: answer.missed });
      continue;
    }
    const { place } = answer;
    added.push({
      name: place.name,
      lat: place.lat,
      lng: place.lng,
      kind: place.kind,
      country: place.country ?? undefined,
      situation: candidate.situation,
      source: GAZETTEER_URL,
      added: now.toISOString(),
      lines: candidate.lines,
      example: candidate.example,
    });
  }
  return { added, unplaced };
}

export function stored(placed: Placed[]): StoredPlace[] {
  return placed.map(({ lines: _lines, example: _example, ...place }) => place);
}
