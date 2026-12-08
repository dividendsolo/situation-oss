import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadMapSituation } from "@/config/situations";
import { GAZETTEER_URL } from "@/places/gazetteer";
import { addStoredPlaces } from "@/places/store";
import { quotedLine } from "@/test/quoted-line";
import { Board, type BoardLine } from "./board";

const line = (
  id: number,
  title: string,
  source: string,
  at: number,
): BoardLine => ({ id, ...quotedLine(title), source, at, mediaType: null });

const ukraineMap = () => {
  const map = loadMapSituation("ukraine")?.map;
  if (!map) throw new Error("the ukraine map is not in config/situations.yml");
  return map;
};

const without = (name: string) => ({
  ...ukraineMap(),
  places: (ukraineMap().places ?? []).filter((place) => place.name !== name),
});

const boardOf = (lines: BoardLine[], map = ukraineMap(), now = NOW) =>
  new Board(map, lines, now, Number.POSITIVE_INFINITY);

const NOW = 1792600000;

const WITKOFF = line(
  56027,
  "Witkoff Arrives in St. Petersburg for Meeting With Putin",
  "The Moscow Times",
  1792569436,
);

const DRONES = line(
  27616,
  "80 UKRAINIAN DRONES TOWARDS LENINGRAD/ST. PETERSBURG, RUSSIA 🇺🇦🇷🇺‼️",
  "@WW3_Monitor",
  1792448701,
);

const TARGET_LIST = line(
  55866,
  "Ukrainian drones heading towards: Crimea, Krasnodar, Adygea, Rostov, Melitopol, Berdyansk, Luhansk, Donetsk, Bryansk, Kursk, Belgorod, Voronezh, Lipetsk, Oryol, Smolensk, Kaluga, Tula, Ryazan, Mordovia, Nizhny Novgorod, Moscow, Tver, Pskov, Novgorod, Leningrad, St. Petersburg, Vologda, Vladimir, Yaroslavl, Ivanovo 🇺🇦🇷🇺‼️",
  "@WW3_Monitor",
  1792527944,
);

describe("St. Petersburg, from the wire of the last 30 days", () => {
  it("is a place the ukraine map draws, inside its frame", () => {
    const place = (ukraineMap().places ?? []).find(
      (one) => one.name === "St. Petersburg",
    );
    expect(place).toBeDefined();
    expect(place?.kind).toBe("capital");
    expect(place?.aliases).toContain("Leningrad");
    expect(place?.lat).toBeGreaterThanOrEqual(ukraineMap().lat[0]);
    expect(place?.lat).toBeLessThanOrEqual(ukraineMap().lat[1]);
    expect(place?.lng).toBeGreaterThanOrEqual(ukraineMap().lon[0]);
    expect(place?.lng).toBeLessThanOrEqual(ukraineMap().lon[1]);
  });

  it("names the place on the map for a real line that names it (The Moscow Times, 2026-10-21)", () => {
    expect(boardOf([WITKOFF]).placeFor(WITKOFF)?.name).toBe("St. Petersburg");
    expect(
      boardOf([WITKOFF], without("St. Petersburg")).placeFor(WITKOFF),
    ).toBeNull();
  });

  it("draws the real drone line that names it as an arc from Ukraine to St. Petersburg (@WW3_Monitor, 2026-10-19)", () => {
    const flying = boardOf([DRONES], ukraineMap(), DRONES.at + 60);
    expect(
      flying.arcs.map((arc) => [arc.actor.name, arc.place?.name ?? null]),
    ).toEqual([["Ukraine", "St. Petersburg"]]);
    expect([...flying.mappedIds]).toEqual([DRONES.id]);
    const before = boardOf([DRONES], without("St. Petersburg"), DRONES.at + 60);
    expect(before.arcs).toEqual([]);
    expect([...before.mappedIds]).toEqual([]);
  });

  it("is no longer a place no map knows, for that drone line", () => {
    expect(boardOf([DRONES]).unknownNames(24 * 30)).toEqual([]);
  });
});

const ADYGEA_LINE = line(
  60358,
  "Ukrainian drones heading towards: Crimea, Krasnodar, Adygea, Melitopol, Berdyansk, Luhansk, Donetsk, Rostov, Volgograd, Astrakhan, Saratov, Tambov, Penza, Samara, Voronezh, Bryansk, Kursk, Belgorod, Oryol, Lipetsk, Smolensk, Kaluga, Tula, Ryazan, Nizhny Novgorod, Moscow, Tver, Pskov, Vladimir, Yaroslavl, Ivanovo 🇺🇦🇷🇺‼️",
  "@WW3_Monitor",
  1793219683,
);

const ADYGEA_NOW = ADYGEA_LINE.at + 60;

const targetsOf = (board: Board) =>
  board.arcs.map((arc) => arc.place?.name ?? null);

describe("Adygea, from the wire of the last week", () => {
  it("is a place the ukraine map draws, inside its frame", () => {
    const place = (ukraineMap().places ?? []).find(
      (one) => one.name === "Adygea",
    );
    expect(place).toBeDefined();
    expect(place?.kind).toBe("region");
    expect(place?.country).toBe("Russia");
    expect(place?.lat).toBeGreaterThanOrEqual(ukraineMap().lat[0]);
    expect(place?.lat).toBeLessThanOrEqual(ukraineMap().lat[1]);
    expect(place?.lng).toBeGreaterThanOrEqual(ukraineMap().lon[0]);
    expect(place?.lng).toBeLessThanOrEqual(ukraineMap().lon[1]);
  });

  it("draws the real drone line that names it as an arc from Ukraine to Adygea (@WW3_Monitor, 2026-10-28)", () => {
    const flying = boardOf([ADYGEA_LINE], ukraineMap(), ADYGEA_NOW);
    expect(targetsOf(flying)).toContain("Adygea");
    expect(
      flying.arcs
        .filter((arc) => arc.place?.name === "Adygea")
        .map((arc) => arc.actor.name),
    ).toEqual(["Ukraine"]);
    const before = boardOf([ADYGEA_LINE], without("Adygea"), ADYGEA_NOW);
    expect(targetsOf(before)).not.toContain("Adygea");
  });

  it("is no longer a place no map knows, for that drone line", () => {
    expect(
      boardOf([ADYGEA_LINE], ukraineMap(), ADYGEA_NOW)
        .unknownNames(24 * 7)
        .map((found) => found.name),
    ).not.toContain("Adygea");
  });
});

const TARGETS_60482 = line(
  60482,
  "UKRAINIAN DRONES HEADING TO: Kirov, Kostroma, Orenburg, Bashkortostan 🇺🇦🇷🇺‼️",
  "@WW3_Monitor",
  NOW - 3600,
);

const placesFile = () =>
  join(mkdtempSync(join(tmpdir(), "places-")), "places.json");

const settlements = (
  path: string,
  towns = [
    { name: "Kirov", lat: 58.6, lng: 49.66 },
    { name: "Kostroma", lat: 57.77, lng: 40.93 },
  ],
) => {
  addStoredPlaces(
    towns.map((place) => ({
      ...place,
      situation: "ukraine",
      kind: "city",
      country: "Russia",
      source: GAZETTEER_URL,
      added: "2026-10-31T00:00:00.000Z",
    })),
    path,
  );
  return path;
};

describe("Orenburg, from the wire of the last week", () => {
  it("is a place the ukraine map draws, a city of Russia east of its frame", () => {
    const place = (ukraineMap().places ?? []).find(
      (one) => one.name === "Orenburg",
    );
    expect(place).toBeDefined();
    expect(place?.kind).toBe("city");
    expect(place?.country).toBe("Russia");
    expect(place?.lat).toBe(51.77);
    expect(place?.lng).toBe(55.1);
  });

  it("reads the row's drone target list through to all four names", () => {
    process.env.PLACES_PATH = settlements(placesFile());
    try {
      const now = TARGETS_60482.at + 60;
      expect(targetsOf(boardOf([TARGETS_60482], ukraineMap(), now))).toEqual([
        "Kirov",
        "Kostroma",
        "Orenburg",
        "Bashkortostan",
      ]);
      expect(
        targetsOf(boardOf([TARGETS_60482], without("Orenburg"), now)),
      ).toEqual(["Kirov", "Kostroma"]);
    } finally {
      delete process.env.PLACES_PATH;
    }
  });
});

describe("Bashkortostan, from the wire of the last week", () => {
  const AT_BASHKORTOSTAN = line(
    60483,
    "Ukrainian drones heading towards Bashkortostan",
    "@WW3_Monitor",
    NOW - 3600,
  );

  it("is a place the ukraine map draws, a republic of Russia at Ufa", () => {
    const place = (ukraineMap().places ?? []).find(
      (one) => one.name === "Bashkortostan",
    );
    expect(place).toBeDefined();
    expect(place?.kind).toBe("region");
    expect(place?.country).toBe("Russia");
    expect(place?.aliases).toContain("Bashkiria");
    expect(place?.lat).toBe(54.73);
    expect(place?.lng).toBe(55.95);
  });

  it("names the place on the map for the real line that names it (@WW3_Monitor, row 60482)", () => {
    expect(boardOf([TARGETS_60482]).placeFor(TARGETS_60482)?.name).toBe(
      "Bashkortostan",
    );
    expect(
      boardOf([TARGETS_60482], without("Bashkortostan")).placeFor(TARGETS_60482)
        ?.name,
    ).toBe("Ukraine");
  });

  it("draws a drone line flown at it as an arc from Ukraine to Bashkortostan, while it flies", () => {
    const flying = boardOf(
      [AT_BASHKORTOSTAN],
      ukraineMap(),
      AT_BASHKORTOSTAN.at + 60,
    );
    expect(
      flying.arcs.map((arc) => [arc.actor.name, arc.place?.name ?? null]),
    ).toEqual([["Ukraine", "Bashkortostan"]]);
    expect([...flying.mappedIds]).toEqual([AT_BASHKORTOSTAN.id]);
    const before = boardOf(
      [AT_BASHKORTOSTAN],
      without("Bashkortostan"),
      AT_BASHKORTOSTAN.at + 60,
    );
    expect(before.arcs).toEqual([]);
    expect([...before.mappedIds]).toEqual([]);
  });

  it("is no longer a place no map knows, over the week the wire check reads", () => {
    expect(
      boardOf([TARGETS_60482])
        .unknownNames(24 * 7)
        .map((found) => found.name),
    ).not.toContain("Bashkortostan");
    expect(
      boardOf([AT_BASHKORTOSTAN])
        .unknownNames(24 * 7)
        .map((found) => found.name),
    ).toEqual([]);
  });
});

const TARGET_LIST_82033 = line(
  82033,
  "Ukrainian drones heading towards: Crimea, Krasnodar, Adygea, Berdyansk, Melitopol, Luhansk, Donetsk, Rostov, Volgograd, Astrakhan, Voronezh, Bryansk, Kursk, Belgorod, Oryol, Lipetsk, Voronezh, Ryazan, Moscow, Tula, Kaluga, Smolensk, Tver, Pskov, Novgorod, Vladimir, Ivanovo, Vologda, Nizhny Novgorod, Samara, Saratov, Penza, Tambov, Orenburg, Mordovia, Tatarstan, Mari El, Chuvash, Ulyanovsk, Yaroslavl 🇺🇦🇷🇺‼️",
  "@WW3_Monitor",
  1795911480,
);

const NOW_82033 = TARGET_LIST_82033.at + 60;

describe("Tatarstan, from the wire of the last week", () => {
  it("is a place the ukraine map draws, a republic of Russia at Kazan", () => {
    const place = (ukraineMap().places ?? []).find(
      (one) => one.name === "Tatarstan",
    );
    expect(place).toBeDefined();
    expect(place?.kind).toBe("region");
    expect(place?.country).toBe("Russia");
    expect(place?.lat).toBe(55.79);
    expect(place?.lng).toBe(49.11);
  });

  it("draws the real line that names it as an arc from Ukraine to Tatarstan, through the settlements the weekly job writes (@WW3_Monitor, row 82033)", () => {
    process.env.PLACES_PATH = settlements(placesFile(), [
      { name: "Tver", lat: 56.86, lng: 35.91 },
      { name: "Novgorod", lat: 58.52, lng: 31.27 },
      { name: "Vladimir", lat: 56.13, lng: 40.4 },
      { name: "Ivanovo", lat: 57.0, lng: 40.97 },
      { name: "Nizhny Novgorod", lat: 56.33, lng: 44.0 },
    ]);
    try {
      const flying = boardOf([TARGET_LIST_82033], ukraineMap(), NOW_82033);
      expect(targetsOf(flying)).toContain("Tatarstan");
      expect(
        flying.arcs
          .filter((arc) => arc.place?.name === "Tatarstan")
          .map((arc) => arc.actor.name),
      ).toEqual(["Ukraine"]);
      const before = boardOf(
        [TARGET_LIST_82033],
        without("Tatarstan"),
        NOW_82033,
      );
      expect(targetsOf(before)).not.toContain("Tatarstan");
    } finally {
      delete process.env.PLACES_PATH;
    }
  });

  it("is no longer a place no map knows, over the week the wire check reads", () => {
    expect(
      boardOf([TARGET_LIST_82033], ukraineMap(), NOW_82033)
        .unknownNames(24 * 7)
        .map((found) => found.name),
    ).not.toContain("Tatarstan");
  });
});

describe("Chuvash, from the wire of the last week", () => {
  const AT_CHUVASH = line(
    82034,
    "Ukrainian drones heading towards Chuvash",
    "@WW3_Monitor",
    NOW - 3600,
  );

  it("is a place the ukraine map draws, a republic of Russia at Cheboksary", () => {
    const place = (ukraineMap().places ?? []).find(
      (one) => one.name === "Chuvash",
    );
    expect(place).toBeDefined();
    expect(place?.kind).toBe("region");
    expect(place?.country).toBe("Russia");
    expect(place?.aliases).toContain("Chuvashia");
    expect(place?.lat).toBe(56.13);
    expect(place?.lng).toBe(47.25);
  });

  it("draws a drone line flown at it as an arc from Ukraine to Chuvash, while it flies", () => {
    const flying = boardOf([AT_CHUVASH], ukraineMap(), AT_CHUVASH.at + 60);
    expect(
      flying.arcs.map((arc) => [arc.actor.name, arc.place?.name ?? null]),
    ).toEqual([["Ukraine", "Chuvash"]]);
    expect([...flying.mappedIds]).toEqual([AT_CHUVASH.id]);
    const before = boardOf(
      [AT_CHUVASH],
      without("Chuvash"),
      AT_CHUVASH.at + 60,
    );
    expect(before.arcs).toEqual([]);
    expect([...before.mappedIds]).toEqual([]);
  });

  it("is no longer a place no map knows, over the week the wire check reads (@WW3_Monitor, row 82033)", () => {
    expect(
      boardOf([TARGET_LIST_82033], ukraineMap(), NOW_82033)
        .unknownNames(24 * 7)
        .map((found) => found.name),
    ).not.toContain("Chuvash");
    expect(
      boardOf([AT_CHUVASH], ukraineMap(), AT_CHUVASH.at + 60)
        .unknownNames(24 * 7)
        .map((found) => found.name),
    ).toEqual([]);
  });
});

describe("Mari El, from the wire of the last week", () => {
  const AT_MARI_EL = line(
    82035,
    "Ukrainian drones heading towards Mari El",
    "@WW3_Monitor",
    NOW - 3600,
  );

  it("is a place the ukraine map draws, a republic of Russia at Yoshkar-Ola", () => {
    const place = (ukraineMap().places ?? []).find(
      (one) => one.name === "Mari El",
    );
    expect(place).toBeDefined();
    expect(place?.kind).toBe("region");
    expect(place?.country).toBe("Russia");
    expect(place?.aliases).toContain("Mari El Republic");
    expect(place?.lat).toBe(56.63);
    expect(place?.lng).toBe(47.9);
  });

  it("draws a drone line flown at it as an arc from Ukraine to Mari El, while it flies", () => {
    const flying = boardOf([AT_MARI_EL], ukraineMap(), AT_MARI_EL.at + 60);
    expect(
      flying.arcs.map((arc) => [arc.actor.name, arc.place?.name ?? null]),
    ).toEqual([["Ukraine", "Mari El"]]);
    expect([...flying.mappedIds]).toEqual([AT_MARI_EL.id]);
    const before = boardOf(
      [AT_MARI_EL],
      without("Mari El"),
      AT_MARI_EL.at + 60,
    );
    expect(before.arcs).toEqual([]);
    expect([...before.mappedIds]).toEqual([]);
  });

  it("draws the card's own row through to Mari El, the name its run stopped at (@WW3_Monitor, row 82033)", () => {
    process.env.PLACES_PATH = settlements(placesFile(), [
      { name: "Tver", lat: 56.86, lng: 35.91 },
      { name: "Novgorod", lat: 58.52, lng: 31.27 },
      { name: "Vladimir", lat: 56.13, lng: 40.4 },
      { name: "Ivanovo", lat: 57.0, lng: 40.97 },
      { name: "Nizhny Novgorod", lat: 56.33, lng: 44.0 },
    ]);
    try {
      const flying = boardOf([TARGET_LIST_82033], ukraineMap(), NOW_82033);
      expect(targetsOf(flying)).toContain("Mari El");
      expect(targetsOf(flying)).toContain("Chuvash");
      expect(
        flying.arcs
          .filter((arc) => arc.place?.name === "Mari El")
          .map((arc) => arc.actor.name),
      ).toEqual(["Ukraine"]);
      const before = boardOf(
        [TARGET_LIST_82033],
        without("Mari El"),
        NOW_82033,
      );
      expect(targetsOf(before)).not.toContain("Mari El");
      expect(targetsOf(before)).not.toContain("Chuvash");
    } finally {
      delete process.env.PLACES_PATH;
    }
  });

  it("is no longer a place no map knows, over the week the wire check reads (@WW3_Monitor, row 82033)", () => {
    expect(
      boardOf([TARGET_LIST_82033], ukraineMap(), NOW_82033)
        .unknownNames(24 * 7)
        .map((found) => found.name),
    ).not.toContain("Mari El");
    expect(
      boardOf([AT_MARI_EL], ukraineMap(), AT_MARI_EL.at + 60)
        .unknownNames(24 * 7)
        .map((found) => found.name),
    ).toEqual([]);
  });
});

describe("a name the reach cuts in two", () => {
  const filler = (length: number) => "x ".repeat(length / 2);

  it("is read to the end of its word after from", () => {
    const cut = line(
      6,
      `Ukrainian drones heading towards Vorkuta from ${filler(76)}Kotlas`,
      "@WW3_Monitor",
      NOW - 3600,
    );
    const names = boardOf([cut])
      .unknownNames(24)
      .map((found) => found.name);
    expect(names).toEqual(["Kotlas", "Vorkuta"]);
  });

  it("is read to the end of its word after towards", () => {
    const cut = line(
      7,
      `Ukrainian drones heading towards ${filler(76)}Kotlas`,
      "@WW3_Monitor",
      NOW - 3600,
    );
    const names = boardOf([cut])
      .unknownNames(24)
      .map((found) => found.name);
    expect(names).toEqual(["Kotlas"]);
  });
});

describe("the names a map does not know", () => {
  it("counts a name once, with its lines and one example", () => {
    const found = boardOf([TARGET_LIST]).unknownNames(24 * 30);
    expect(found.length).toBeGreaterThan(0);
    expect(found.map((name) => name.name)).not.toContain("Moscow");
    expect(found.map((name) => name.name)).not.toContain("Russia");
    for (const name of found) {
      expect(name.lines).toBe(1);
      expect(name.example).toMatchObject({
        id: TARGET_LIST.id,
        source: "@WW3_Monitor",
      });
    }
  });

  it("reads only the lines inside the window", () => {
    const old = line(
      1,
      "Ukrainian drones heading towards: Kotlas and Vorkuta",
      "@WW3_Monitor",
      NOW - 8 * 24 * 60 * 60,
    );
    expect(boardOf([old]).unknownNames(24 * 7)).toEqual([]);
    expect(
      boardOf([old])
        .unknownNames(24 * 30)
        .map((f) => f.name),
    ).toEqual(["Kotlas", "Vorkuta"]);
  });

  it("leaves out a lookback line", () => {
    const lookback = line(
      2,
      "Ukrainian drones heading towards Kotlas were reported last week",
      "@WW3_Monitor",
      NOW - 3600,
    );
    expect(boardOf([lookback]).unknownNames(24 * 30)).toEqual([]);
  });

  it("leaves out a name the map knows under another spelling", () => {
    const alias = line(
      3,
      "Ukrainian drones heading towards Vorkuta and Orel",
      "@WW3_Monitor",
      NOW - 3600,
    );
    expect(
      boardOf([alias])
        .unknownNames(24)
        .map((f) => f.name),
    ).toEqual(["Vorkuta"]);
  });

  it("leaves out a country, an actor and the initials the wire writes", () => {
    const noise = line(
      4,
      "Ukrainian drones heading towards Russia and Belarus and Kotlas",
      "@WW3_Monitor",
      NOW - 3600,
    );
    expect(
      boardOf([noise])
        .unknownNames(24)
        .map((f) => f.name),
    ).toEqual(["Kotlas"]);
    const initials = line(
      5,
      "Ukrainian drones heading towards ST and Kotlas",
      "@WW3_Monitor",
      NOW - 3600,
    );
    expect(
      boardOf([initials])
        .unknownNames(24)
        .map((f) => f.name),
    ).toEqual(["Kotlas"]);
  });
});

describe("Trump, from the wire of the last week", () => {
  const hormuzMap = () => {
    const map = loadMapSituation("hormuz")?.map;
    if (!map) throw new Error("the hormuz map is not in config/situations.yml");
    return map;
  };

  const PLANNING = line(
    72875,
    "⚡️BREAKING: Israeli intelligence services believe that Iran is planning a drone attack targeting several senior officials in the Trump administration, including President Trump President Trump cancell",
    "@IranObserver0",
    NOW - 3600,
  );

  it("is not a place: a line about an attack Iran is planning names no place no map knows (@IranObserver0, row 72875)", () => {
    expect(
      boardOf([PLANNING], hormuzMap())
        .unknownNames(168)
        .map((f) => f.name),
    ).toEqual([]);
  });
});

describe("Germany's Rheinmetall, from the wire of the last week", () => {
  const hormuzMap = () => {
    const map = loadMapSituation("hormuz")?.map;
    if (!map) throw new Error("the hormuz map is not in config/situations.yml");
    return map;
  };

  const KUWAIT_BASE = line(
    80849,
    "BREAKING: Iran struck a Kuwaiti military base with drones, killing 2 Italian workers from Germany's Rheinmetall and causing major material damage, per ANSA.",
    "@HormuzLetter",
    NOW - 3600,
  );

  const FROM_LEBANON = line(
    80850,
    "Iran fired missiles at Kuwait from Dezful, killing 2 workers",
    "@HormuzLetter",
    NOW - 3600,
  );

  it("is not a place: the workers it killed came from a company, and no launch came from it (@HormuzLetter, row 80849)", () => {
    expect(
      boardOf([KUWAIT_BASE], hormuzMap())
        .unknownNames(168)
        .map((f) => f.name),
    ).toEqual([]);
  });

  it("still lists an unknown launch site named before the casualties", () => {
    expect(
      boardOf([FROM_LEBANON], hormuzMap())
        .unknownNames(168)
        .map((f) => f.name),
    ).toEqual(["Dezful"]);
  });
});
