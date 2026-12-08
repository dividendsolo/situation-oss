import { describe, expect, it } from "vitest";
import { loadMapSituation } from "@/config/situations";
import { quotedLine } from "@/test/quoted-line";
import { Board, type BoardLine } from "./board";

const hormuzMap = () => {
  const map = loadMapSituation("hormuz")?.map;
  if (!map) throw new Error("the hormuz map is not in config/situations.yml");
  return map;
};

const without = (name: string) => ({
  ...hormuzMap(),
  places: (hormuzMap().places ?? []).filter((place) => place.name !== name),
});

const KHUZESTAN_LINE: BoardLine = {
  id: 78034,
  ...quotedLine(
    "🇮🇷🇧🇭⚡- Iranian ballistic missile launches from Sarbandar, Khuzestan region, southwest Iran. «QT @officialrnintel: 🇮🇷🇧🇭⚡- Renewed alerts in Bahrain.»",
  ),
  source: "@officialrnintel",
  at: Date.parse("2026-11-21T20:40:00Z") / 1000,
  mediaType: null,
};

const PROVINCE_LINE: BoardLine = {
  id: 78035,
  ...quotedLine(
    "🇮🇷🇧🇭⚡- Iranian ballistic missile launches from Khuzestan region, southwest Iran.",
  ),
  source: "@officialrnintel",
  at: Date.parse("2026-11-21T20:40:00Z") / 1000,
  mediaType: null,
};

const NOW = KHUZESTAN_LINE.at + 60;

const boardOf = (map = hormuzMap(), line = KHUZESTAN_LINE) =>
  new Board(map, [line], NOW, Number.POSITIVE_INFINITY);

describe("Khuzestan, from the wire of the last week", () => {
  it("is a region of Iran the hormuz map draws, inside its frame", () => {
    const place = (hormuzMap().places ?? []).find(
      (one) => one.name === "Khuzestan",
    );
    expect(place).toBeDefined();
    expect(place?.kind).toBe("region");
    expect(place?.country).toBe("Iran");
    expect(place?.aliases).toContain("Khuzestan Province");
    expect(place?.aliases).toContain("Khuzestan region");
    expect(place?.lat).toBe(31.556);
    expect(place?.lng).toBe(49.006);
    expect(place?.lat).toBeGreaterThanOrEqual(hormuzMap().lat[0]);
    expect(place?.lat).toBeLessThanOrEqual(hormuzMap().lat[1]);
    expect(place?.lng).toBeGreaterThanOrEqual(hormuzMap().lon[0]);
    expect(place?.lng).toBeLessThanOrEqual(hormuzMap().lon[1]);
  });

  it("draws a launch that names only the province as a ring at Khuzestan, and nothing without it", () => {
    const board = boardOf(hormuzMap(), PROVINCE_LINE);
    expect(
      board.launches.map((spot) => [spot.place.name, spot.headline.id]),
    ).toEqual([["Khuzestan", PROVINCE_LINE.id]]);
    expect([...board.mappedIds]).toEqual([PROVINCE_LINE.id]);
    const before = boardOf(without("Khuzestan"), PROVINCE_LINE);
    expect(before.launches).toEqual([]);
    expect([...before.mappedIds]).toEqual([]);
  });

  it("gives way to the site the real launch names inside it (@officialrnintel, 2026-11-21)", () => {
    const board = boardOf();
    expect(
      board.launches.map((spot) => [spot.place.name, spot.headline.id]),
    ).toEqual([["Sarbandar", KHUZESTAN_LINE.id]]);
    expect([...board.mappedIds]).toEqual([KHUZESTAN_LINE.id]);
  });

  it("is no longer a place no map knows, for that line", () => {
    expect(
      boardOf()
        .unknownNames(24 * 7)
        .map((found) => found.name),
    ).not.toContain("Khuzestan");
  });
});
