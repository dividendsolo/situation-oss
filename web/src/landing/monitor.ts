import { loadMapSituation, type Situation } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { type MapCounts, readMapCounts } from "@/map/data";

export type Monitor = MapCounts;

export async function monitorFor(
  db: AnyDatabase,
  situations: Situation[],
  now: Date,
): Promise<Monitor | null> {
  const situation = loadMapSituation("hormuz");
  if (!situation) return null;
  return readMapCounts(db, situations, situation, { live: false }, now);
}
