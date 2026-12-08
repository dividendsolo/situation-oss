import { describe, expect, it } from "vitest";
import {
  BOARD_QUERY_KEYS,
  DESK_QUERY_KEYS,
  guestPageOf,
  LANDING_QUERY_KEYS,
  MAP_QUERY_KEYS,
} from "./routes";

describe("the pages a guest's own copy covers", () => {
  it("is the landing page, the desk and the desk's refresh", () => {
    expect(guestPageOf("/")).toEqual({
      key: "/",
      readKeys: LANDING_QUERY_KEYS,
    });
    expect(guestPageOf("/desk")).toEqual({
      key: "/desk",
      readKeys: DESK_QUERY_KEYS,
    });
    expect(guestPageOf("/desk/refresh")).toEqual({
      key: "/desk/refresh",
      readKeys: ["h"],
    });
  });

  it("is every map page: the one map, a situation's map, its embed and its board", () => {
    for (const path of [
      "/map",
      "/map/board",
      "/map/hormuz",
      "/map/hormuz/embed",
      "/map/hormuz/board",
    ]) {
      expect(guestPageOf(path)).toEqual({
        key: path,
        readKeys: MAP_QUERY_KEYS,
      });
    }
  });

  it("reads every key a map page reads, the board's included", () => {
    expect(BOARD_QUERY_KEYS.every((key) => MAP_QUERY_KEYS.includes(key))).toBe(
      true,
    );
    expect(DESK_QUERY_KEYS.length).toBeGreaterThan(0);
    expect(LANDING_QUERY_KEYS.length).toBeGreaterThan(0);
  });

  it("is no other page", () => {
    for (const path of [
      "/privacy",
      "/session/new",
      "/buy",
      "/changelog",
      "/map/hormuz/extra",
      "/map/hormuz/embed/extra",
      "/desk/refresh/all",
      "/s/12",
    ]) {
      expect(guestPageOf(path)).toBeNull();
    }
  });
});
