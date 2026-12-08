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

const SITRA_LINE: BoardLine = {
  id: 73095,
  ...quotedLine(
    "BREAKING: Iran launches cruise missiles and drones toward the Sitra Oil Port in Bahrain, with 3 explosions heard minutes ago, per initial reports. At least one likely impact at the port, one local source says.",
  ),
  source: "@HormuzLetter",
  at: Date.parse("2026-11-15T04:51:15Z") / 1000,
  mediaType: null,
};

const NOW = SITRA_LINE.at + 60;

const boardOf = (map = hormuzMap()) =>
  new Board(map, [SITRA_LINE], NOW, Number.POSITIVE_INFINITY);

describe("Sitra Oil Port, from the wire of the last week", () => {
  it("is a port of Bahrain the hormuz map draws, inside its frame", () => {
    const place = (hormuzMap().places ?? []).find(
      (one) => one.name === "Sitra",
    );
    expect(place).toBeDefined();
    expect(place?.kind).toBe("port");
    expect(place?.country).toBe("Bahrain");
    expect(place?.aliases).toContain("Sitra Oil Port");
    expect(place?.lat).toBe(26.15);
    expect(place?.lng).toBe(50.63);
    expect(place?.lat).toBeGreaterThanOrEqual(hormuzMap().lat[0]);
    expect(place?.lat).toBeLessThanOrEqual(hormuzMap().lat[1]);
    expect(place?.lng).toBeGreaterThanOrEqual(hormuzMap().lon[0]);
    expect(place?.lng).toBeLessThanOrEqual(hormuzMap().lon[1]);
  });

  it("draws the real line that names it as an arc from Iran to Sitra (@HormuzLetter, 2026-11-15)", () => {
    const board = boardOf();
    expect(
      board.arcs.map((arc) => [arc.actor.name, arc.place?.name ?? null]),
    ).toContainEqual(["Iran", "Sitra"]);
    expect([...board.mappedIds]).toEqual([SITRA_LINE.id]);
    const before = boardOf(without("Sitra"));
    expect(before.arcs.map((arc) => arc.place?.name ?? null)).not.toContain(
      "Sitra",
    );
  });

  it("is no longer a place no map knows, for that line", () => {
    expect(
      boardOf()
        .unknownNames(24 * 7)
        .map((found) => found.name),
    ).not.toContain("Sitra Oil Port");
  });
});
