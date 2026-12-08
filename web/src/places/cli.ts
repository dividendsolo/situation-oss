import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { loadMapSituations, loadSituations } from "@/config/situations";
import { postgresOptions } from "@/db/pool";
import * as schema from "@/db/schema";
import { readMaps } from "@/map/data";
import { nominatimLookup, pacedFetch } from "./gazetteer";
import { type Candidate, placeCandidates, stored } from "./run";
import { addStoredPlaces, placesPath } from "./store";

const args = process.argv.slice(2);

const option = (name: string) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};

const flag = (name: string) => args.includes(`--${name}`);

const hours = Number(option("hours") ?? 24 * 7);
const limit = Number(option("limit") ?? 40);
const dryRun = flag("dry-run");

if (!Number.isFinite(hours) || hours <= 0) {
  console.error("--hours takes a number of hours");
  process.exit(2);
}

const url = option("database") ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set and --database was not given");
  process.exit(2);
}

const path = placesPath();
if (!path && !dryRun) {
  console.error("PLACES_PATH is not set: name the place list to write");
  process.exit(2);
}

const client = postgres(url, { ...postgresOptions("cli"), onnotice: () => {} });

try {
  const db = drizzle(client, { schema });
  const now = new Date();
  const readings = await readMaps(
    db,
    loadSituations(),
    loadMapSituations(),
    [],
    { live: true },
    now,
    null,
  );
  const candidates: Candidate[] = readings.entries.flatMap((entry) =>
    entry.board
      .unknownNames(hours)
      .map((found) => ({ ...found, situation: entry.situation.key })),
  );

  const frames = Object.fromEntries(
    readings.entries.map((entry) => [
      entry.situation.key,
      { lon: entry.situation.map.lon, lat: entry.situation.map.lat },
    ]),
  );
  const lookup = nominatimLookup(
    pacedFetch(fetch, (ms) => new Promise((done) => setTimeout(done, ms))),
  );
  const { added, unplaced } = await placeCandidates({
    candidates,
    frames,
    lookup,
    limit,
    now,
  });

  if (!dryRun) addStoredPlaces(stored(added));

  console.log(
    JSON.stringify(
      { at: now.toISOString(), hours, dryRun, added, unplaced },
      null,
      1,
    ),
  );
} finally {
  await client.end();
}
