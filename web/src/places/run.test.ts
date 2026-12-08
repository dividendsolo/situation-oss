import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { loadMapSituation } from "@/config/situations";
import {
  type Frame,
  type Lookup,
  NO_MATCH,
  nominatimLookup,
  OUTSIDE,
} from "./gazetteer";
import { NOT_A_PLACE } from "./names";
import fixture from "./nominatim.fixture.json";
import { type Candidate, OVER_LIMIT, placeCandidates, stored } from "./run";
import { addStoredPlaces, storedPlaces } from "./store";

const recorded = fixture as unknown as Record<string, unknown[]>;

const frameOf = (key: string): Frame => {
  const map = loadMapSituation(key)?.map;
  if (!map) throw new Error(`the ${key} map is not in config/situations.yml`);
  return { lon: map.lon, lat: map.lat };
};

const frames = { ukraine: frameOf("ukraine"), hormuz: frameOf("hormuz") };

const candidate = (name: string, situation = "ukraine"): Candidate => ({
  name,
  situation,
  lines: 2,
  example: { id: 1, source: "@WW3_Monitor", title: `drones towards ${name}` },
});

const NOW = new Date("2026-10-27T13:30:00.000Z");

const recordedFetch = (
  answers: Record<string, { framed: unknown; anywhere?: unknown }>,
) =>
  vi.fn(async (url: URL | string) => {
    const at = new URL(String(url));
    const asked = answers[at.searchParams.get("q") ?? ""];
    const body = at.searchParams.has("viewbox")
      ? asked?.framed
      : asked?.anywhere;
    if (body === undefined) throw new Error(`no recorded answer for ${at}`);
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;

describe("a weekly run of the place check", () => {
  it("writes a place only where its map's frame holds it", async () => {
    const lookup = nominatimLookup(
      recordedFetch({
        Brest: { framed: recorded.brest_in_ukraine_frame },
        Leipzig: {
          framed: recorded.leipzig_in_ukraine_frame,
          anywhere: recorded.leipzig,
        },
        "Kotlas Oblast Qqq": {
          framed: recorded.unknown_in_ukraine_frame,
          anywhere: recorded.unknown,
        },
      }),
    );
    const { added, unplaced } = await placeCandidates({
      candidates: [
        candidate("Brest"),
        candidate("Leipzig"),
        candidate("Kotlas Oblast Qqq"),
      ],
      frames,
      lookup,
      limit: 40,
      now: NOW,
    });
    expect(added.map((place) => [place.name, place.country])).toEqual([
      ["Brest", "Belarus"],
    ]);
    expect(unplaced.map((name) => [name.name, name.reason])).toEqual([
      ["Leipzig", OUTSIDE],
      ["Kotlas Oblast Qqq", NO_MATCH],
    ]);
  });

  it("does not write the world's top Brest, in France, onto a map whose frame does not hold it", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "places-")), "places.json");
    const lookup = nominatimLookup(
      recordedFetch({
        Brest: { framed: recorded.brest, anywhere: recorded.brest },
      }),
    );
    const { added, unplaced } = await placeCandidates({
      candidates: [candidate("Brest", "hormuz")],
      frames,
      lookup,
      limit: 40,
      now: NOW,
    });
    addStoredPlaces(stored(added), path);
    expect(storedPlaces(path)).toEqual([]);
    expect(unplaced).toMatchObject([{ name: "Brest", reason: OUTSIDE }]);
  });

  it("never looks up a name that is not a place, from the live dry run", async () => {
    const lookup = vi.fn<Lookup>();
    const junk = [
      candidate("Strait", "hormuz"),
      candidate("DRONES"),
      candidate("DRONES AND"),
      candidate("KIROV AND PERM"),
      candidate("Hours"),
    ];
    const { added, unplaced } = await placeCandidates({
      candidates: junk,
      frames,
      lookup,
      limit: 40,
      now: NOW,
    });
    expect(lookup).not.toHaveBeenCalled();
    expect(added).toEqual([]);
    expect(unplaced.map((name) => name.reason)).toEqual(
      junk.map(() => NOT_A_PLACE),
    );
  });

  it("stops looking up at the run's limit and leaves the rest for next week", async () => {
    const lookup = vi.fn<Lookup>(async () => ({ missed: NO_MATCH }));
    const { unplaced } = await placeCandidates({
      candidates: [
        candidate("Kotlas"),
        candidate("Vorkuta"),
        candidate("Ukhta"),
      ],
      frames,
      lookup,
      limit: 2,
      now: NOW,
    });
    expect(lookup).toHaveBeenCalledTimes(2);
    expect(unplaced.map((name) => name.reason)).toEqual([
      NO_MATCH,
      NO_MATCH,
      OVER_LIMIT,
    ]);
  });

  it("writes what the store keeps, without the run's counts", async () => {
    const lookup = nominatimLookup(
      recordedFetch({ Minsk: { framed: recorded.minsk_in_ukraine_frame } }),
    );
    const { added } = await placeCandidates({
      candidates: [candidate("Minsk")],
      frames,
      lookup,
      limit: 40,
      now: NOW,
    });
    expect(stored(added)).toEqual([
      {
        name: "Minsk",
        lat: 53.9024716,
        lng: 27.5618225,
        kind: "capital",
        country: "Belarus",
        situation: "ukraine",
        source: "https://nominatim.openstreetmap.org/search",
        added: NOW.toISOString(),
      },
    ]);
  });
});
