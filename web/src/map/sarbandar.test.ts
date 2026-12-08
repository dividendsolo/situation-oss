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

const SARBANDAR_LINE: BoardLine = {
  id: 78034,
  ...quotedLine(
    "🇮🇷🇧🇭⚡- Iranian ballistic missile launches from Sarbandar, Khuzestan region, southwest Iran.",
  ),
  source: "@officialrnintel",
  at: Date.parse("2026-11-23T12:00:00Z") / 1000,
  mediaType: null,
};

const NOW = SARBANDAR_LINE.at + 60;

const boardOf = (map = hormuzMap()) =>
  new Board(map, [SARBANDAR_LINE], NOW, Number.POSITIVE_INFINITY);

describe("Sarbandar, from the wire of the last week", () => {
  it("is a port of Iran the hormuz map draws, inside its frame", () => {
    const place = (hormuzMap().places ?? []).find(
      (one) => one.name === "Sarbandar",
    );
    expect(place).toBeDefined();
    expect(place?.kind).toBe("port");
    expect(place?.country).toBe("Iran");
    expect(place?.aliases).toContain("Bandar-e Emam Khomeyni");
    expect(place?.aliases).toContain("Bandar Imam Khomeini");
    expect(place?.lat).toBe(30.55);
    expect(place?.lng).toBe(49.06);
    expect(place?.lat).toBeGreaterThanOrEqual(hormuzMap().lat[0]);
    expect(place?.lat).toBeLessThanOrEqual(hormuzMap().lat[1]);
    expect(place?.lng).toBeGreaterThanOrEqual(hormuzMap().lon[0]);
    expect(place?.lng).toBeLessThanOrEqual(hormuzMap().lon[1]);
  });

  it("names the place on the map for the real line that names it (@officialrnintel, row 78034)", () => {
    expect(boardOf().placeFor(SARBANDAR_LINE)?.name).toBe("Sarbandar");
    expect(boardOf(without("Sarbandar")).placeFor(SARBANDAR_LINE)?.name).toBe(
      "Khuzestan",
    );
  });

  it("marks the launch the line reports at Sarbandar only, not also at its province", () => {
    const board = boardOf();
    expect(board.launches.map((launch) => launch.place.name)).toEqual([
      "Sarbandar",
    ]);
    expect([...board.mappedIds]).toEqual([SARBANDAR_LINE.id]);
  });

  it("falls back to the province ring without Sarbandar", () => {
    const before = boardOf(without("Sarbandar"));
    expect(before.launches.map((launch) => launch.place.name)).toEqual([
      "Khuzestan",
    ]);
  });

  it("keeps every province ring a line lists next to a city outside them", () => {
    const launchesOf = (title: string) =>
      new Board(
        hormuzMap(),
        [{ ...SARBANDAR_LINE, ...quotedLine(title) }],
        NOW,
        Number.POSITIVE_INFINITY,
      ).launches.map((launch) => launch.place.name);
    expect(
      launchesOf(
        "Missile launches from Kermanshah, Khuzestan and Fars provinces.",
      ).sort(),
    ).toEqual(["Fars", "Kermanshah", "Khuzestan"]);
    expect(
      launchesOf("Missile launches from Tabriz and West Azerbaijan.").sort(),
    ).toEqual(["Tabriz", "West Azerbaijan"]);
  });

  it("is no longer a place no map knows, for that line", () => {
    expect(
      boardOf()
        .unknownNames(24 * 7)
        .map((found) => found.name),
    ).not.toContain("Sarbandar");
  });
});
