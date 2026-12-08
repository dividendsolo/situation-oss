import { expect, it } from "vitest";
import { closedRing, ringVertices } from "./ring";

it("closes an open ring", () => {
  expect(
    closedRing([
      [0, 0],
      [1, 0],
      [1, 1],
    ]),
  ).toEqual([
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 0],
  ]);
});

it("keeps an already-closed ring, so it is idempotent", () => {
  const open = [
    [0, 0],
    [1, 0],
    [1, 1],
  ] satisfies [number, number][];
  const once = closedRing(open);
  expect(once).toEqual([
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 0],
  ]);
  expect(once && closedRing(once)).toEqual(once);
});

it("reads the vertices of a closed ring without its repeated point", () => {
  const open = [
    [0, 0],
    [1, 0],
    [1, 1],
  ] satisfies [number, number][];
  expect(ringVertices(open)).toEqual(open);
  expect(
    ringVertices([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
    ]),
  ).toEqual(open);
  expect(ringVertices([[3, 4]])).toEqual([[3, 4]]);
  expect(ringVertices([])).toEqual([]);
});

it("rejects a ring with fewer than three distinct points", () => {
  expect(closedRing([])).toBeNull();
  expect(
    closedRing([
      [0, 0],
      [1, 1],
    ]),
  ).toBeNull();
  expect(
    closedRing([
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ]),
  ).toBeNull();
  expect(
    closedRing([
      [0, 0],
      [1, 1],
      [0, 0],
    ]),
  ).toBeNull();
});
