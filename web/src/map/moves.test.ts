import { describe, expect, it } from "vitest";
import { loadMapSituation } from "@/config/situations";
import { quotedLine } from "@/test/quoted-line";
import { Board, type BoardLine, km, type Point } from "./board";
import { countryOutline } from "./countries";
import { movesFor } from "./moves";

const NOW = 1_791_576_000;

const lineOf = (title: string, id = 18824, at = NOW): BoardLine => ({
  id,
  ...quotedLine(title),
  source: "@WW3_Monitor",
  at,
  mediaType: null,
});

const boardOn = (key: string, lines: BoardLine[], now = NOW) => {
  const map = loadMapSituation(key)?.map;
  if (!map) throw new Error(`no ${key} map`);
  return new Board(map, lines, now, Number.POSITIVE_INFINITY);
};

const boardOf = (lines: BoardLine[], now = NOW) =>
  boardOn("ukraine", lines, now);

const inOutline = (name: string, [x, y]: Point) => {
  const outline = countryOutline(name);
  if (!outline) throw new Error(`no outline for ${name}`);
  let hit = false;
  for (const ring of outline[0]) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i] as Point;
      const [xj, yj] = ring[j] as Point;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        hit = !hit;
      }
    }
  }
  return hit;
};

const bearing = (a: Point, b: Point) =>
  (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) *
    180) /
  Math.PI;

const middle = (points: Point[]): Point => [
  points.reduce((sum, p) => sum + p[0], 0) / points.length,
  points.reduce((sum, p) => sum + p[1], 0) / points.length,
];

const STAGING =
  "THIS LOOKS LIKE A BIG SIGN OF A MASSIVE MISSILE ATTACK ON KYIV, UKRAINE 🇺🇦🇷🇺‼️ «QT @EuromaidanPR: ❗⚠️❗️ We are tracking the delivery of Iskander-M ballistic missiles to the Bryansk and Kursk regions, and KN-23 missiles to the Voronezh region!»";

const BRYANSK: Point = [34.36, 53.24];
const KURSK: Point = [36.19, 51.73];
const VORONEZH: Point = [39.18, 51.67];

describe("a line that reports weapons moved", () => {
  it("drives a truck to each place it names, in the order it names them", () => {
    const moves = movesFor(boardOf([lineOf(STAGING)]));
    expect(moves.map((move) => move.key)).toEqual([
      "18824#Bryansk",
      "18824#Kursk",
      "18824#Voronezh",
    ]);
    expect(moves.map((move) => move.id)).toEqual([18824, 18824, 18824]);
    expect(moves.map((move) => move.at)).toEqual([NOW, NOW, NOW]);
    expect(moves.map((move) => move.to)).toEqual([BRYANSK, KURSK, VORONEZH]);
  });

  it("ends every truck on its own place, driving in from inside the country", () => {
    const moves = movesFor(boardOf([lineOf(STAGING)]));
    for (const move of moves) {
      expect(inOutline("Russia", move.from), JSON.stringify(move)).toBe(true);
      const leg = km(move.from, move.to);
      expect(leg).toBeGreaterThan(100);
      expect(leg).toBeLessThanOrEqual(161);
    }
  });

  it("drives each truck in from the middle of the other places", () => {
    const moves = movesFor(boardOf([lineOf(STAGING)]));
    const all = [BRYANSK, KURSK, VORONEZH];
    moves.forEach((move, index) => {
      const toward = middle(all.filter((_, i) => i !== index));
      const inward = (bearing(move.to, toward) + 180 + 360) % 360;
      const travel = (bearing(move.from, move.to) + 360) % 360;
      expect(Math.abs(travel - inward)).toBeLessThan(2);
    });
  });

  it("reads the trucks from the quoted words, and leaves the line's sound alone", () => {
    const board = boardOf([lineOf(STAGING)]);
    const headline = board.log[0];
    expect(headline?.event.sounds).toEqual(["missile", "explosion"]);
    expect(movesFor(board)).toHaveLength(3);
  });

  it("draws nothing for a line that fires its weapons", () => {
    expect(
      movesFor(boardOf([lineOf("Russia launches missiles at Kyiv")])),
    ).toEqual([]);
    expect(
      movesFor(boardOf([lineOf("Missiles delivered to Bryansk hit Kyiv")])),
    ).toEqual([]);
  });

  it("draws nothing for a line with no move in it", () => {
    const quiet = [
      "EXPLOSIONS IN KYIV, UKRAINE 🇺🇦🇷🇺‼️",
      "Russia has supplied electronic jamming equipment to North Korea",
      "Iran has deployed air defense systems and ballistic missiles throughout Iran",
      "Ukraine struck a refinery in Russia's Ryazan region today",
    ];
    for (const title of quiet) {
      expect(movesFor(boardOf([lineOf(title)])), title).toEqual([]);
    }
  });

  it("draws nothing for a delivery that names no place", () => {
    expect(
      movesFor(boardOf([lineOf("Russia delivered new missiles to the front")])),
    ).toEqual([]);
  });

  it("holds a truck for a day, then forgets it", () => {
    const line = lineOf(STAGING);
    expect(movesFor(boardOf([line], NOW + 23 * 3600))).toHaveLength(3);
    expect(movesFor(boardOf([line], NOW + 25 * 3600))).toEqual([]);
  });

  it("leaves a place on the water out of the convoy", () => {
    expect(
      movesFor(
        boardOn("hormuz", [
          lineOf("Iran delivered new missiles to the Strait of Hormuz"),
        ]),
      ),
    ).toEqual([]);
  });
});
