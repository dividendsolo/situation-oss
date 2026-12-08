import { describe, expect, it, vi } from "vitest";
import { loadMapSituation } from "@/config/situations";
import {
  AGENT,
  type Answer,
  type Frame,
  GAZETTEER_URL,
  NO_ANSWER,
  NO_MATCH,
  nominatimLookup,
  OUTSIDE,
  pacedFetch,
  placeName,
} from "./gazetteer";
import fixture from "./nominatim.fixture.json";

const recorded = fixture as unknown as Record<string, unknown[]>;

const ukraineFrame = (): Frame => {
  const map = loadMapSituation("ukraine")?.map;
  if (!map) throw new Error("the ukraine map is not in config/situations.yml");
  return { lon: map.lon, lat: map.lat };
};

const answers = (byFrame: { framed: unknown; anywhere?: unknown }) => {
  const asked: URL[] = [];
  const fetchFn = vi.fn(async (url: URL | string) => {
    const at = new URL(String(url));
    asked.push(at);
    const body = at.searchParams.has("viewbox")
      ? byFrame.framed
      : byFrame.anywhere;
    if (body === undefined) throw new Error(`no recorded answer for ${at}`);
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  return { fetchFn, asked };
};

const placed = (answer: Answer) => ("place" in answer ? answer.place : null);

describe("the gazetteer", () => {
  it("asks as the app, held to the map's frame", async () => {
    const { fetchFn, asked } = answers({
      framed: recorded.brest_in_ukraine_frame,
    });
    await nominatimLookup(fetchFn)("Brest", ukraineFrame());
    expect(asked).toHaveLength(1);
    const [url] = asked;
    expect(`${url?.origin}${url?.pathname}`).toBe(GAZETTEER_URL);
    expect(url?.searchParams.get("q")).toBe("Brest");
    expect(url?.searchParams.get("viewbox")).toBe("22,60.5,51,42");
    expect(url?.searchParams.get("bounded")).toBe("1");
    expect(url?.searchParams.get("accept-language")).toBe("en");
    expect(url?.searchParams.get("namedetails")).toBe("1");
    expect(AGENT).toContain("situation-places");
  });

  it("places an ambiguous name where the map's frame holds it: Brest in Belarus, not in France", async () => {
    const { fetchFn } = answers({ framed: recorded.brest_in_ukraine_frame });
    expect(await nominatimLookup(fetchFn)("Brest", ukraineFrame())).toEqual({
      place: {
        name: "Brest",
        lat: 52.093751,
        lng: 23.6851851,
        country: "Belarus",
        kind: "city",
      },
    });
  });

  it("never places a match that is outside the map's frame: the world's top Brest is in France", async () => {
    const top = recorded.brest?.[0] as { address: { country: string } };
    expect(top.address.country).toBe("France");
    const { fetchFn } = answers({ framed: recorded.brest });
    const answer = await nominatimLookup(fetchFn)("Brest", {
      lon: [60, 70],
      lat: [10, 20],
    });
    expect(answer).toEqual({ missed: OUTSIDE });
  });

  it("calls a place outside the map's frame outside, not a missing place: Leipzig on the ukraine map", async () => {
    const { fetchFn, asked } = answers({
      framed: recorded.leipzig_in_ukraine_frame,
      anywhere: recorded.leipzig,
    });
    expect(await nominatimLookup(fetchFn)("Leipzig", ukraineFrame())).toEqual({
      missed: OUTSIDE,
    });
    expect(asked.map((url) => url.searchParams.has("viewbox"))).toEqual([
      true,
      false,
    ]);
  });

  it("does not take a town that only used to have the name", async () => {
    const serpneve = recorded.leipzig_in_ukraine_frame?.[0] as {
      name: string;
      namedetails: Record<string, string>;
    };
    expect(serpneve.name).toBe("Serpneve");
    expect(serpneve.namedetails["old_name:de"]).toBe("Leipzig");
    const { fetchFn } = answers({
      framed: recorded.leipzig_in_ukraine_frame,
      anywhere: [],
    });
    expect(await nominatimLookup(fetchFn)("Leipzig", ukraineFrame())).toEqual({
      missed: NO_MATCH,
    });
  });

  it("matches the wire's spelling to the gazetteer's, St. to Saint", async () => {
    const { fetchFn } = answers({
      framed: recorded.st_petersburg_in_ukraine_frame,
    });
    const answer = await nominatimLookup(fetchFn)(
      "ST. PETERSBURG",
      ukraineFrame(),
    );
    expect(placed(answer)).toMatchObject({
      name: "St. Petersburg",
      country: "Russia",
    });
  });

  it("reads a capital, and the country as a map's actors name it", async () => {
    const minsk = answers({ framed: recorded.minsk_in_ukraine_frame });
    expect(
      placed(await nominatimLookup(minsk.fetchFn)("Minsk", ukraineFrame())),
    ).toMatchObject({ kind: "capital", country: "Belarus" });
    const kirov = answers({ framed: recorded.kirov_in_ukraine_frame });
    const russia = placed(
      await nominatimLookup(kirov.fetchFn)("Kirov", ukraineFrame()),
    );
    expect(russia).toMatchObject({ kind: "city", lat: 58.6035661 });
    const actors = (loadMapSituation("ukraine")?.map.actors ?? []).map(
      (actor) => actor.name,
    );
    expect(actors).toContain(russia?.country);
  });

  it("answers no match only when no place anywhere has the name", async () => {
    const { fetchFn } = answers({
      framed: recorded.unknown_in_ukraine_frame,
      anywhere: recorded.unknown,
    });
    expect(
      await nominatimLookup(fetchFn)("Kotlas Oblast Qqq", ukraineFrame()),
    ).toEqual({ missed: NO_MATCH });
    const water = answers({
      framed: [
        { category: "natural", type: "water", lat: "50", lon: "30", name: "X" },
      ],
      anywhere: [],
    });
    expect(await nominatimLookup(water.fetchFn)("X", ukraineFrame())).toEqual({
      missed: NO_MATCH,
    });
  });

  it("does not take a country for a city", async () => {
    const { fetchFn } = answers({
      framed: recorded.iran_in_hormuz_frame,
      anywhere: recorded.iran_in_hormuz_frame,
    });
    expect(
      await nominatimLookup(fetchFn)("Iran", { lon: [34, 62], lat: [12, 38] }),
    ).toEqual({ missed: NO_MATCH });
  });

  it("says the gazetteer did not answer when it fails", async () => {
    const down = vi.fn(
      async () => new Response("busy", { status: 503 }),
    ) as unknown as typeof fetch;
    expect(await nominatimLookup(down)("Brest", ukraineFrame())).toEqual({
      missed: NO_ANSWER,
    });
  });

  it("writes the name the wire used, in its own case", () => {
    expect(placeName("Tver")).toBe("Tver");
    expect(placeName("ST. PETERSBURG")).toBe("St. Petersburg");
    expect(placeName("VELIKY NOVGOROD")).toBe("Veliky Novgorod");
  });

  it("waits a second between two calls, as the gazetteer asks", async () => {
    const slept: number[] = [];
    let now = 0;
    const fetchFn = vi.fn(
      async () => new Response("[]", { status: 200 }),
    ) as unknown as typeof fetch;
    const paced = pacedFetch(
      fetchFn,
      async (ms) => {
        slept.push(ms);
        now += ms;
      },
      1100,
      () => now,
    );
    await nominatimLookup(paced)("Kotlas", ukraineFrame());
    await nominatimLookup(paced)("Tver", ukraineFrame());
    expect(fetchFn).toHaveBeenCalledTimes(4);
    expect(slept).toEqual([1100, 1100, 1100]);
  });
});
