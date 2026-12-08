import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { testDatabase } from "@/test/database";
import { xClient } from "@/x/client";
import { refreshX } from "@/x/refresh";
import {
  loadSituations,
  loadXGlobal,
  loadXSettings,
  situationsConfigPath,
} from "./situations";

const ADDED = [
  "MenchOsint",
  "IranObserver0",
  "bricsinfo",
  "me_observer",
  "beamTracker_",
  "cym27s",
  "Worldsource24",
  "ItsTheEnforcer",
  "officialrnintel",
];

const HANDLE = /^[A-Za-z0-9_]{1,15}$/;

function handleLists() {
  const config = parse(readFileSync(situationsConfigPath, "utf8")) as Record<
    string,
    unknown
  >;
  const situations = new Set(
    loadSituations().map((situation) => situation.key),
  );
  return Object.entries(config).flatMap(([key, value]) =>
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (item) =>
        typeof item === "string" && HANDLE.test(item) && !situations.has(item),
    )
      ? [{ key, list: value as string[] }]
      : [],
  );
}

describe("the X roster", () => {
  it("polls every handle James added", () => {
    const polled = new Set(loadXSettings().handles);
    expect(ADDED.filter((handle) => !polled.has(handle))).toEqual([]);
  });

  it("carries them as global accounts, not pins", () => {
    const global = loadXGlobal();
    const pinned = loadSituations().flatMap((situation) => situation.xAccounts);
    expect(ADDED.filter((handle) => !global.includes(handle))).toEqual([]);
    expect(ADDED.filter((handle) => pinned.includes(handle))).toEqual([]);
  });

  it("keeps every handle in a list the poll reads", () => {
    const polled = new Set(loadXSettings().handles);
    const unread = handleLists().flatMap(({ key, list }) =>
      list
        .filter((handle) => !polled.has(handle))
        .map((handle) => `${key}: ${handle}`),
    );
    expect(unread).toEqual([]);
  });

  it("never repeats a handle on the roster", () => {
    const global = loadXGlobal();
    expect(global.length).toBe(new Set(global).size);
  });

  it("asks X for every handle on the roster", async () => {
    const db = await testDatabase();
    const now = new Date("2026-10-22T12:00:00.000Z");
    const calls: URL[] = [];
    const fetcher = (async (input: string | URL | Request) => {
      const url = new URL(String(input));
      calls.push(url);
      const body = url.pathname.startsWith("/2/users/by/username/")
        ? { data: { id: "1" } }
        : { data: [] };
      return new Response(JSON.stringify(body), {
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch;
    await refreshX({
      db,
      client: xClient(
        db,
        "token",
        () => now,
        fetcher,
        () => {},
      ),
      handles: loadXSettings().handles,
      monthlyBudgetUsd: null,
      now: () => now,
      warn: () => {},
    });
    const asked = calls
      .filter((url) => url.pathname.startsWith("/2/users/by/username/"))
      .map((url) => url.pathname.split("/").at(-1) ?? "");
    expect(ADDED.filter((handle) => !asked.includes(handle))).toEqual([]);
  });
});
