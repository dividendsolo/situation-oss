import { describe, expect, it } from "vitest";
import { loadMapSituation } from "@/config/situations";
import { quotedLine } from "@/test/quoted-line";
import { soundEvent } from "@/wire/sound";
import {
  Board,
  type BoardLine,
  FAMILY_NAMES,
  type Family,
  type Headline,
  hitSound,
  hittablePlaces,
  km,
  Place,
  type ReadableLine,
  readLine,
  replaySounds,
} from "./board";
import fixture from "./board.fixture.json";
import { boardData, zoneValues } from "./serialize";

type Want = Record<string, unknown>;
type Fixture = {
  now: number;
  source: string;
  titles: string[];
  sources: string[];
  corpus: Record<string, [number, number, number, number, string | null][]>;
  single: [string, number, number, number, Want][];
  multi: [string, number, number | null, Want][];
};

const data = fixture as unknown as Fixture;
const WEEK = 7 * 24 * 60 * 60;
const UNORDERED = new Set(["heat", "hits", "arcs", "landed"]);

const lineOf = (title: string, source = "@a"): ReadableLine => ({
  ...quotedLine(title),
  source,
  mediaType: null,
});

const DROPPED = new Set(["title", "departsAt", "landsAt", "reach"]);

const withoutDropped = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(withoutDropped);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !DROPPED.has(key))
        .map(([key, inner]) => [key, withoutDropped(inner)]),
    );
  }
  return value;
};

const close = (a: unknown, b: unknown): boolean => {
  if (typeof a === "number" && typeof b === "number") {
    return a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => close(x, b[i]));
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    return (
      JSON.stringify(ka) === JSON.stringify(kb) &&
      ka.every((k) =>
        close(
          (a as Record<string, unknown>)[k],
          (b as Record<string, unknown>)[k],
        ),
      )
    );
  }
  return a === b;
};

const sorted = (value: unknown) =>
  [...(value as unknown[])]
    .map((item) => JSON.stringify(item))
    .sort()
    .map((item) => JSON.parse(item));

const KINDS_RAILS_NEVER_DREW = new Set(["unknown", "balloon"]);
const FAMILIES_RAILS_NEVER_DREW = new Set<Family>(["power"]);
const PLACES_RAILS_NEVER_DREW = new Set(["Adygea"]);

const withoutNewKinds = (data: Record<string, unknown>) => {
  const rails = (list: unknown) =>
    (list as { kind: string; target?: string }[]).filter(
      (arc) =>
        !KINDS_RAILS_NEVER_DREW.has(arc.kind) &&
        !PLACES_RAILS_NEVER_DREW.has(arc.target ?? ""),
    );
  const families = (list: unknown) =>
    (list as { family: Family }[]).filter(
      (outage) => !FAMILIES_RAILS_NEVER_DREW.has(outage.family),
    );
  return {
    ...data,
    arcs: rails(data.arcs),
    landed: rails(data.landed),
    outages: families(data.outages),
  };
};

function reading(board: Board, shown: Headline[] = board.rows) {
  const drawn = boardData(board) as unknown as Record<string, unknown>;
  const got: Record<string, unknown> = withoutDropped(
    withoutNewKinds(drawn),
  ) as Record<string, unknown>;
  const newFamily = newFamilyLines(board);
  got.rows = shown.map((h) => h.id);
  got.places = shown.map((h) => board.placeFor(h)?.name ?? null);
  got.mapped = [...board.mappedIds].sort((a, b) => a - b);
  got.sorties = [...board.sorties].sort((a, b) => a - b);
  got.withheld = board.withheld
    .filter((h) => !newFamily.has(h.id))
    .map((h) => h.id);
  return got;
}

const RAILS_FAMILIES = FAMILY_NAMES.filter(
  (family) => !FAMILIES_RAILS_NEVER_DREW.has(family),
);

const newFamilyLines = (board: Board) =>
  new Set([
    ...(boardData(board).outages as { id: number; family: Family }[])
      .filter((outage) => FAMILIES_RAILS_NEVER_DREW.has(outage.family))
      .map((outage) => outage.id),
    ...board.withheld
      .filter((line) => !board.isWarfare(line, RAILS_FAMILIES))
      .map((line) => line.id),
  ]);

const railsRows = (board: Board) => {
  const newFamily = newFamilyLines(board);
  return board.rows.filter((h) => !newFamily.has(h.id));
};

const railsWant = (board: Board, want: Want) => {
  const newFamily = newFamilyLines(board);
  const rows = (want.rows ?? []) as number[];
  const places = (want.places ?? []) as (string | null)[];
  const kept = rows
    .map((id, i) => [id, places[i]] as const)
    .filter(([id]) => !newFamily.has(id));
  return {
    ...want,
    rows: kept.map(([id]) => id),
    places: kept.map(([, place]) => place),
  };
};

function misses(got: Record<string, unknown>, want: Want, defaults: Want) {
  const expected = { ...defaults, ...want };
  return Object.keys(got).flatMap((key) => {
    const g = got[key];
    const w = expected[key] ?? [];
    const same = UNORDERED.has(key) ? close(sorted(g), sorted(w)) : close(g, w);
    return same ? [] : [{ key, want: w, got: g }];
  });
}

const maps = new Map(
  Object.keys(data.corpus)
    .concat(["hormuz", "ukraine", "plague"])
    .map((key) => [key, loadMapSituation(key)?.map]),
);

describe("the map's reading of the wire", () => {
  it("reads every line from the Rails tests the way Rails reads it", () => {
    const failed = data.single.flatMap(([key, age, title, id, want]) => {
      const line: BoardLine = {
        id,
        ...quotedLine(data.titles[title] as string),
        source: data.source,
        at: data.now - age,
        mediaType: null,
      };
      const board = new Board(
        maps.get(key) as NonNullable<ReturnType<typeof maps.get>>,
        [line],
        data.now,
        Number.POSITIVE_INFINITY,
      );
      const found = misses(reading(board), want, {
        rows: [id],
        places: [null],
      });
      return found.length > 0 ? [{ key, title: line.title, age, found }] : [];
    });
    expect(failed).toEqual([]);
  });

  const withEveryRow = (board: Board, want: Record<string, unknown>) => {
    const rails = want.rows as number[];
    const places = want.places as (string | null)[];
    return {
      ...want,
      rows: board.log.map((h) => h.id),
      places: board.log.map((h) =>
        rails.includes(h.id)
          ? places[rails.indexOf(h.id)]
          : (board.placeFor(h)?.name ?? null),
      ),
    };
  };

  const weekOf = (key: string, now: number, keep: number | null) => {
    const lines = (data.corpus[key] ?? [])
      .filter(([, , , at]) => at >= now - WEEK)
      .map(
        ([id, title, source, at, media]): BoardLine => ({
          id,
          ...quotedLine(data.titles[title] as string),
          source: data.sources[source] as string,
          at,
          mediaType: media,
        }),
      )
      .sort((a, b) => b.at - a.at || b.id - a.id);
    const board = new Board(
      maps.get(key) as NonNullable<ReturnType<typeof maps.get>>,
      lines,
      now,
      Number.POSITIVE_INFINITY,
      keep === null ? null : String(keep),
    );
    return { board, lines };
  };

  it("reads a week of the real wire the way Rails reads it, with every line of the week in the log", {
    timeout: 120_000,
  }, () => {
    const failed = data.multi.flatMap(([key, now, keep, want]) => {
      const { board } = weekOf(key, now, keep);
      const found = misses(
        reading(board, board.log),
        withEveryRow(board, want),
        {},
      );
      return found.length > 0 ? [{ key, now, found }] : [];
    });
    expect(failed).toEqual([]);
  });

  it("shows a week of the real wire the way Rails shows it, in a wire of the newest 40 rows plus the mapped ones, apart from the power-out lines Rails never drew", {
    timeout: 120_000,
  }, () => {
    const failed = data.multi.flatMap(([key, now, keep, want]) => {
      const { board } = weekOf(key, now, keep);
      const found = misses(
        reading(board, railsRows(board)),
        railsWant(board, want),
        {},
      );
      return found.length > 0 ? [{ key, now, found }] : [];
    });
    expect(failed).toEqual([]);
  });

  it("draws a power-out zone over the place a power line names (#757)", () => {
    const hormuz = maps.get("hormuz") as NonNullable<
      ReturnType<typeof maps.get>
    >;
    const line: BoardLine = {
      id: 1,
      title:
        "Power outage in Kish Island Hormozgan Province, Iran [Delayed Post via FromIran · 120-second delay]",
      source: "@hey_itsmyturn",
      at: data.now - 300,
      mediaType: null,
    };
    expect(readLine(line, hittablePlaces(hormuz)).event.sounds).toEqual([
      "power",
    ]);
    const board = new Board(hormuz, [line], data.now, Number.POSITIVE_INFINITY);
    expect(
      boardData(board).outages.map((o) => [o.name, o.family, o.state]),
    ).toEqual([["Iran", "power", "outage"]]);
  });

  it("does not count an alert or a forecast as a hit", () => {
    const kyiv = new Place({
      name: "Kyiv",
      lat: 50.45,
      lng: 30.52,
      kind: "capital",
    });
    const hitBy = (title: string) => {
      const line = quotedLine(title);
      return kyiv.hitBy(line, soundEvent(line));
    };
    expect(
      hitBy(
        "BIG DEVELOPMENT A RED ALERT HAS BEEN ISSUED IN KYIV FOR BALLISTIC MISSILE ATTACKS FOR TONIGHT",
      ),
    ).toBe(false);
    expect(
      hitBy("Russia may strike Kyiv again this week, officials warn"),
    ).toBe(false);
    expect(hitBy("Explosions rocked Kyiv overnight")).toBe(true);
  });

  it("hides what came after the reader's clock", () => {
    const map = maps.get("ukraine") as NonNullable<ReturnType<typeof maps.get>>;
    const now = 1_800_000_000;
    const lines: BoardLine[] = [
      {
        id: 1,
        title: "Explosions rocked Kyiv overnight",
        source: "@a",
        at: now - 20 * 60,
        mediaType: null,
      },
      {
        id: 2,
        title: "Explosions rocked Kyiv overnight",
        source: "@b",
        at: now - 70 * 60,
        mediaType: null,
      },
    ];
    const live = new Board(map, lines, now, now);
    expect(live.events.map((e) => [e.headline.id, e.state])).toEqual([
      [1, "dim"],
    ]);
    expect(live.withheld).toEqual([]);
    const behind = new Board(map, lines, now - 3600, now);
    expect(behind.events.map((e) => [e.headline.id, e.state])).toEqual([
      [2, "flash"],
    ]);
    expect(behind.withheld.map((h) => h.id)).toEqual([1]);
  });
});

describe("the map and the ear agree (#384)", () => {
  it("draws a hit for a line exactly when the ear plays the hit sound", {
    timeout: 120_000,
  }, () => {
    const keys = ["hormuz", "ukraine", "plague"];
    const titles = [
      ...data.titles.map((title) => [title, data.source] as const),
      ...Object.values(data.corpus)
        .flat()
        .map(
          ([, title, source]) =>
            [
              data.titles[title] as string,
              data.sources[source] as string,
            ] as const,
        ),
    ];
    const disagree = titles.flatMap(([title, source]) =>
      keys.flatMap((key) => {
        const map = maps.get(key) as NonNullable<ReturnType<typeof maps.get>>;
        const line: BoardLine = {
          id: 1,
          ...quotedLine(title),
          source,
          at: data.now - 300,
          mediaType: null,
        };
        const board = new Board(
          map,
          [line],
          data.now,
          Number.POSITIVE_INFINITY,
        );
        const ear =
          hitSound(line, readLine(line, hittablePlaces(map)).event) !== null;
        const drawn = board.events.length > 0;
        return ear === drawn ? [] : [{ key, title, ear, drawn }];
      }),
    );
    expect(disagree).toEqual([]);
  });

  it("plays no hit sound where no map can draw it", () => {
    const silent = data.titles.filter(
      (title) =>
        hitSound(
          lineOf(title, data.source),
          readLine(lineOf(title, data.source), hittablePlaces(null)).event,
        ) !== null,
    );
    expect(silent).toEqual([]);
  });
});

describe("what counts as a hit (#384 A2)", () => {
  const hormuz = maps.get("hormuz") as NonNullable<ReturnType<typeof maps.get>>;
  const read = (title: string, source = "@a") =>
    readLine(lineOf(title, source), hittablePlaces(hormuz));

  it.each([
    [
      "Heavy explosions have been reported in the southern Strait of Hormuz",
      "explosion",
      "Strait of Hormuz",
    ],
    ["Airstrikes reported on Houthi targets in Sanaa", "jets", "Sanaa"],
    ["Houthi strikes hit Riyadh airport", "explosion", "Riyadh"],
    [
      "A tanker was struck by a mine in the Strait of Hormuz",
      "explosion",
      "Strait of Hormuz",
    ],
  ])("draws %s and plays its sound", (title, sound, place) => {
    const { event, hits } = read(title);
    expect(hitSound(lineOf(title), event)).toBe(sound);
    expect(hits.map((p) => p.name)).toContain(place);
  });

  it("keeps a news report silent and off the map", () => {
    const { event, hits } = read(
      "Houthi strikes hit Riyadh airport",
      "Al Jazeera",
    );
    expect(event.sounds).toEqual([]);
    expect(hits).toEqual([]);
  });
});

describe("the config's places (#445)", () => {
  it("reads Mordovia, Bashkortostan, Tatarstan, Chuvash and Mari El as regions of Russia, not cities", () => {
    const map = maps.get("ukraine") as NonNullable<ReturnType<typeof maps.get>>;
    const mordovia = hittablePlaces(map).find((p) => p.name === "Mordovia");
    expect(mordovia?.kind).toBe("region");
    expect(mordovia?.country).toBe("Russia");
    expect(mordovia?.lat).toBeCloseTo(54.19, 2);
    expect(mordovia?.lng).toBeCloseTo(45.18, 2);
    const bashkortostan = hittablePlaces(map).find(
      (p) => p.name === "Bashkortostan",
    );
    expect(bashkortostan?.kind).toBe("region");
    expect(bashkortostan?.country).toBe("Russia");
    expect(bashkortostan?.lat).toBeCloseTo(54.73, 2);
    expect(bashkortostan?.lng).toBeCloseTo(55.95, 2);
    const tatarstan = hittablePlaces(map).find((p) => p.name === "Tatarstan");
    expect(tatarstan?.kind).toBe("region");
    expect(tatarstan?.country).toBe("Russia");
    expect(tatarstan?.lat).toBeCloseTo(55.79, 2);
    expect(tatarstan?.lng).toBeCloseTo(49.11, 2);
    const chuvash = hittablePlaces(map).find((p) => p.name === "Chuvash");
    expect(chuvash?.kind).toBe("region");
    expect(chuvash?.country).toBe("Russia");
    expect(chuvash?.lat).toBeCloseTo(56.13, 2);
    expect(chuvash?.lng).toBeCloseTo(47.25, 2);
    const mariEl = hittablePlaces(map).find((p) => p.name === "Mari El");
    expect(mariEl?.kind).toBe("region");
    expect(mariEl?.country).toBe("Russia");
    expect(mariEl?.lat).toBeCloseTo(56.63, 2);
    expect(mariEl?.lng).toBeCloseTo(47.9, 2);
    expect(
      hittablePlaces(map)
        .filter((p) => p.kind === "region")
        .map((p) => p.name),
    ).toEqual([
      "Adygea",
      "Mordovia",
      "Bashkortostan",
      "Tatarstan",
      "Chuvash",
      "Mari El",
    ]);
  });
});

describe("a line about an attack someone is planning (#1042)", () => {
  const hormuz = maps.get("hormuz") as NonNullable<ReturnType<typeof maps.get>>;
  const NOW = 1_800_000_000;

  const readAt = (title: string) =>
    new Board(
      hormuz,
      [
        {
          id: 1042,
          ...quotedLine(title),
          source: "@a",
          at: NOW,
          mediaType: null,
        },
      ],
      NOW + 60,
      Number.POSITIVE_INFINITY,
    );

  it("draws no launch for the place it names, where the same attack in the past tense does", () => {
    expect(
      readAt(
        "Israeli intelligence services believe that Iran is planning a drone attack on Bandar Abbas",
      ).launches,
    ).toEqual([]);
    expect(
      readAt("Iran launched a drone attack on Bandar Abbas").launches.map(
        (spot) => spot.place.name,
      ),
    ).toEqual(["Bandar Abbas"]);
  });
});

describe("a hit keeps its flight (#384 A2)", () => {
  const hormuz = maps.get("hormuz") as NonNullable<ReturnType<typeof maps.get>>;
  it.each([
    "Israeli jets striking targets in Tehran, explosions heard across the capital",
    "The Yemeni PLC air force carried out strikes on Hodeidah",
    "Israeli fighter jets strike Houthi targets in Hodeidah port, Yemen, sixth raid",
  ])("flies the sortie for %s as Rails does", (title) => {
    const line: BoardLine = {
      id: 7,
      title,
      source: "@a",
      at: data.now - 300,
      mediaType: null,
    };
    const board = new Board(hormuz, [line], data.now, Number.POSITIVE_INFINITY);
    expect(board.arcs.length + board.landed.length).toBeGreaterThan(0);
    expect([...board.sorties]).toEqual([7]);
  });
});

describe("an arc carries the server's flight timing (#387)", () => {
  const NOW = 1_800_000_000;
  const MINUTE = 60;
  const HOUR = 60 * MINUTE;

  const payloadFor = (key: string, title: string, now = NOW + MINUTE) => {
    const map = maps.get(key) as NonNullable<ReturnType<typeof maps.get>>;
    const line: BoardLine = {
      id: 7,
      ...quotedLine(title),
      source: "@a",
      at: NOW,
      mediaType: null,
    };
    return boardData(new Board(map, [line], now, Number.POSITIVE_INFINITY));
  };

  const arcFor = (key: string, title: string, now = NOW + MINUTE) => {
    const read = payloadFor(key, title, now);
    return [...read.arcs, ...read.landed][0];
  };

  const flightOf = (arc: { from: number[]; to: number[]; speed: number }) =>
    (km(arc.from as [number, number], arc.to as [number, number]) / arc.speed) *
    HOUR;

  it("flies a missile for its own flight time, timed from the moment it left", () => {
    const missile = arcFor("hormuz", "Iran launches missiles at Israel");
    expect(missile.departsAt).toBe(missile.at);
    expect(missile.landsAt - missile.departsAt).toBeCloseTo(
      flightOf(missile),
      3,
    );
  });

  it("times a sighted missile from before the line and lands it on the flash", () => {
    const sighted = arcFor(
      "hormuz",
      "Iran has launched missiles at the Strait of Hormuz",
    );
    expect(sighted.departsAt).toBeLessThan(sighted.at);
    expect(sighted.landsAt).toBe(sighted.at + 15 * MINUTE);
  });

  it.each([
    ["a capped drone", "hormuz", "Iran fires drones at Dubai"],
    [
      "a capped sortie",
      "hormuz",
      "Israeli jets striking targets in Tehran, explosions heard across the capital",
    ],
    [
      "a capped open launch",
      "ukraine",
      "Russia launches missiles from Belgorod",
    ],
  ])("lands %s four hours after the line", (_what, key, title) => {
    const arc = arcFor(key, title);
    expect(arc.landsAt).toBe(NOW + 4 * HOUR);
  });

  it("sends how far along the extended path an open launch reaches by lands-at", () => {
    const arc = arcFor("ukraine", "Russia launches missiles from Belgorod");
    expect(arc.open).toBe(true);
    const length = km(arc.from as [number, number], arc.to as [number, number]);
    expect(arc.reach).toBeCloseTo((arc.speed * 4 * HOUR) / HOUR / length, 3);
  });

  it("lands an arc on lands-at and not a moment before", () => {
    const title = "Iran fires drones at Dubai";
    const flying = payloadFor("hormuz", title, NOW + 4 * HOUR - 1);
    expect(flying.arcs.map((a) => a.landsAt)).toEqual([NOW + 4 * HOUR]);
    expect(flying.landed).toEqual([]);
    const landed = payloadFor("hormuz", title, NOW + 4 * HOUR + 1);
    expect(landed.arcs).toEqual([]);
    expect(landed.landed.map((a) => a.landsAt)).toEqual([NOW + 4 * HOUR]);
  });
});

describe("a launch whose weapon the map does not know still flies (#651)", () => {
  const ukraine = maps.get("ukraine") as NonNullable<
    ReturnType<typeof maps.get>
  >;
  const NOW = 1_800_000_000;
  const MINUTE = 60;
  const HOUR = 60 * MINUTE;
  const UNKNOWN_KMH = 900;
  const nameless = "Ukraine has launched an attack on Moscow";

  const readAt = (now: number) =>
    boardData(
      new Board(
        ukraine,
        [
          {
            id: 651,
            ...quotedLine(nameless),
            source: "@a",
            at: NOW,
            mediaType: null,
          },
        ],
        now,
        Number.POSITIVE_INFINITY,
      ),
    );

  it("flies from the launcher to the place the line hit, as an unknown weapon", () => {
    const arc = readAt(NOW + MINUTE).arcs[0];
    expect(arc).toBeDefined();
    expect(arc.kind).toBe("unknown");
    expect(arc.speed).toBe(UNKNOWN_KMH);
    expect(arc.actor).toBe("Ukraine");
    expect(arc.target).toBe("Moscow");
    expect(arc.from).toEqual([32, 49]);
    expect(arc.to).toEqual([37.62, 55.76]);
  });

  it("times the flight at that speed, from the line", () => {
    const arc = readAt(NOW + MINUTE).arcs[0];
    expect(arc.departsAt).toBe(NOW);
    expect(arc.landsAt).toBeCloseTo(
      NOW +
        (km(arc.from as [number, number], arc.to as [number, number]) /
          UNKNOWN_KMH) *
          HOUR,
      0,
    );
  });

  it("keeps it flying while it flies, then lands it for the hover ghost", () => {
    expect(readAt(NOW + MINUTE).arcs.map((a) => a.kind)).toEqual(["unknown"]);
    const flown = readAt(NOW + 2 * HOUR);
    expect(flown.arcs).toEqual([]);
    expect(flown.landed.map((a) => a.kind)).toEqual(["unknown"]);
  });

  const unknownFlights = (key: string, lines: BoardLine[], now: number) =>
    new Board(
      maps.get(key) as NonNullable<ReturnType<typeof maps.get>>,
      lines,
      now,
      Number.POSITIVE_INFINITY,
    ).flights
      .filter((a) => a.kind === "unknown")
      .map((a) => [key, a.headline.id, a.actor.name, a.place?.name ?? null]);

  it("flies no unknown arc for a line in the Rails fixtures now that balloons are named", {
    timeout: 120_000,
  }, () => {
    const keys = ["hormuz", "ukraine", "plague"];
    const fixtures = keys.flatMap((key) =>
      data.single.flatMap(([, age, title, id]) =>
        unknownFlights(
          key,
          [
            {
              id,
              ...quotedLine(data.titles[title] as string),
              source: data.source,
              at: data.now - age,
              mediaType: null,
            },
          ],
          data.now,
        ),
      ),
    );
    const weeks = keys.flatMap((key) =>
      data.multi
        .filter(([entry]) => entry === key)
        .flatMap(([, now]) =>
          unknownFlights(
            key,
            (data.corpus[key] ?? [])
              .filter(([, , , at]) => at >= now - WEEK)
              .map(
                ([id, title, source, at, media]): BoardLine => ({
                  id,
                  ...quotedLine(data.titles[title] as string),
                  source: data.sources[source] as string,
                  at,
                  mediaType: media,
                }),
              ),
            now,
          ),
        ),
    );
    expect([...fixtures, ...weeks]).toEqual([]);
  });
});

describe("a balloons line draws a balloon to its target (#652)", () => {
  const ukraine = maps.get("ukraine") as NonNullable<
    ReturnType<typeof maps.get>
  >;
  const NOW = 1_800_000_000;
  const MINUTE = 60;
  const HOUR = 60 * MINUTE;
  const BALLOON_KMH = 144;
  const balloons =
    "Moscow is being attacked by balloons: Ukraine has launched a large-scale campaign to block Russian airspace. Reports indicate that 200 people have been detained and 100 flights have been canceled, according to monitoring reports. 🇺🇦🇷🇺‼️";

  const readAt = (now: number) =>
    boardData(
      new Board(
        ukraine,
        [
          {
            id: 652,
            ...quotedLine(balloons),
            source: "@a",
            at: NOW,
            mediaType: null,
          },
        ],
        now,
        Number.POSITIVE_INFINITY,
      ),
    );

  it("flies from the launcher to the place the line hit, as a balloon", () => {
    const arc = readAt(NOW + MINUTE).arcs[0];
    expect(arc).toBeDefined();
    expect(arc.kind).toBe("balloon");
    expect(arc.speed).toBe(BALLOON_KMH);
    expect(arc.actor).toBe("Ukraine");
    expect(arc.target).toBe("Moscow");
    expect(arc.from).toEqual([32, 49]);
    expect(arc.to).toEqual([37.62, 55.76]);
  });

  it("times the flight at balloon speed, from the line", () => {
    const arc = readAt(NOW + MINUTE).arcs[0];
    expect(arc.departsAt).toBe(NOW);
    expect(
      km(arc.from as [number, number], arc.to as [number, number]),
    ).toBeGreaterThan(BALLOON_KMH * 4);
    expect(arc.landsAt).toBe(NOW + 4 * HOUR);
  });

  it("keeps it flying while it flies, then lands it for the hover ghost", () => {
    expect(readAt(NOW + MINUTE).arcs.map((a) => a.kind)).toEqual(["balloon"]);
    const flown = readAt(NOW + 2 * HOUR);
    expect(flown.arcs.map((a) => a.kind)).toEqual(["balloon"]);
    expect(flown.landed).toEqual([]);
    const landed = readAt(NOW + 4 * HOUR + MINUTE);
    expect(landed.arcs).toEqual([]);
    expect(landed.landed.map((a) => a.kind)).toEqual(["balloon"]);
  });

  it("flies a balloons line the ear names from the launcher to its target", () => {
    const arc = boardData(
      new Board(
        ukraine,
        [
          {
            id: 653,
            ...quotedLine("Ukraine has launched a wave of balloons at Moscow"),
            source: "@a",
            at: NOW,
            mediaType: null,
          },
        ],
        NOW + MINUTE,
        Number.POSITIVE_INFINITY,
      ),
    ).arcs[0];
    expect(arc.kind).toBe("balloon");
    expect(arc.speed).toBe(BALLOON_KMH);
    expect(arc.actor).toBe("Ukraine");
    expect(arc.from).toEqual([32, 49]);
    expect(arc.to).toEqual([37.62, 55.76]);
    expect(arc.departsAt).toBeLessThan(NOW);
    expect(arc.landsAt).toBe(NOW + 15 * MINUTE);
  });

  const balloonFlights = (key: string, lines: BoardLine[], now: number) =>
    new Board(
      maps.get(key) as NonNullable<ReturnType<typeof maps.get>>,
      lines,
      now,
      Number.POSITIVE_INFINITY,
    ).flights
      .filter((a) => a.kind === "balloon")
      .map((a) => [key, a.headline.id, a.actor.name, a.place?.name ?? null]);

  it("flies the Rails fixtures as a balloon on the balloons line, and nowhere else", {
    timeout: 120_000,
  }, () => {
    const keys = ["hormuz", "ukraine", "plague"];
    const fixtures = keys.flatMap((key) =>
      data.single.flatMap(([, age, title, id]) =>
        balloonFlights(
          key,
          [
            {
              id,
              ...quotedLine(data.titles[title] as string),
              source: data.source,
              at: data.now - age,
              mediaType: null,
            },
          ],
          data.now,
        ),
      ),
    );
    const weeks = keys.flatMap((key) =>
      data.multi
        .filter(([entry]) => entry === key)
        .flatMap(([, now]) =>
          balloonFlights(
            key,
            (data.corpus[key] ?? [])
              .filter(([, , , at]) => at >= now - WEEK)
              .map(
                ([id, title, source, at, media]): BoardLine => ({
                  id,
                  ...quotedLine(data.titles[title] as string),
                  source: data.sources[source] as string,
                  at,
                  mediaType: media,
                }),
              ),
            now,
          ),
        ),
    );
    const found = [...new Set([...fixtures, ...weeks].map((a) => a.join("|")))]
      .map((a) => a.split("|"))
      .map(([key, id, actor, target]) => [key, Number(id), actor, target]);
    expect(found).toEqual([["ukraine", 1009211, "Ukraine", "Moscow"]]);
  });
});

describe("the rings the client receives (#427)", () => {
  const hormuz = maps.get("hormuz") as NonNullable<ReturnType<typeof maps.get>>;

  it("serializes every zone as a closed ring and drops one that cannot close", () => {
    const zones = hormuz.zones ?? [];
    expect(zones.length).toBeGreaterThan(0);
    const closed = zoneValues(zones);
    expect(closed).toHaveLength(zones.length);
    for (const zone of closed) {
      expect(zone.polygon[0]).toEqual(zone.polygon.at(-1));
    }
    expect(
      zoneValues([
        {
          name: "degenerate",
          polygon: [
            [56, 26],
            [57, 27],
          ],
        },
      ]),
    ).toEqual([]);
  });

  it("serializes every defense region ring closed", () => {
    const line: BoardLine = {
      id: 1495,
      title: data.titles[498] as string,
      source: data.source,
      at: data.now - 300,
      mediaType: null,
    };
    const board = new Board(hormuz, [line], data.now, Number.POSITIVE_INFINITY);
    const regions = boardData(board).defenseRegions;
    expect(regions.length).toBeGreaterThan(0);
    for (const region of regions) {
      for (const ring of region.polygon) {
        expect(ring[0]).toEqual(ring.at(-1));
      }
    }
  });
});

describe("a line carries REPLAY exactly when the map draws or the ear plays (#323)", () => {
  const ukraine = maps.get("ukraine") as NonNullable<
    ReturnType<typeof maps.get>
  >;
  const hormuz = maps.get("hormuz") as NonNullable<ReturnType<typeof maps.get>>;
  const now = 1_800_000_000;
  const at = now - 600;

  const board = (map: typeof ukraine, lines: BoardLine[]) =>
    new Board(map, lines, now, Number.POSITIVE_INFINITY, null);
  const soundFor = (
    map: typeof ukraine,
    id: number,
    title: string,
    source = "@a",
  ) =>
    replaySounds(board(map, [{ id, title, source, at, mediaType: null }])).get(
      id,
    );

  it("hands the ear's sound to a launch, a hit and an outage line", () => {
    expect(soundFor(hormuz, 1, "Iran launches missiles at Israel")).toBe(
      "missile",
    );
    expect(
      soundFor(hormuz, 2, "Explosions rocked Bandar Abbas overnight"),
    ).toBe("explosion");
    expect(soundFor(hormuz, 3, "Iran shuts down the internet nationwide")).toBe(
      "internet",
    );
    expect(soundFor(ukraine, 4, "Russian drones over Kharkiv")).toBe("drone");
  });

  it("hands an air defense line and an air raid alert their own sounds", () => {
    expect(
      soundFor(hormuz, 10, "Iran's air defense intercepts drones over Isfahan"),
    ).toBe("airdefense");
    expect(soundFor(hormuz, 11, "Air raid sirens sound across Tel Aviv")).toBe(
      "siren",
    );
  });

  it("hands a drawn closure a REPLAY with no sound of its own", () => {
    expect(soundFor(hormuz, 5, "Iran closes its airspace to all traffic")).toBe(
      "",
    );
  });

  it("hands nothing to a plain line or to a report of one", () => {
    expect(
      soundFor(hormuz, 6, "Talks continue in Geneva on the Iran nuclear file"),
    ).toBeUndefined();
    expect(
      soundFor(
        hormuz,
        7,
        "Explosions rocked Bandar Abbas overnight",
        "Reuters",
      ),
    ).toBeUndefined();
  });

  it("draws no REPLAY for a line the reader is not allowed to see yet", () => {
    const lines: BoardLine[] = [
      {
        id: 8,
        title: "Explosions rocked Kyiv overnight",
        source: "@a",
        at: now + 60,
        mediaType: null,
      },
    ];
    const behind = new Board(ukraine, lines, now, now + 60, null);
    expect(behind.withheld.map((h) => h.id)).toEqual([8]);
    expect(replaySounds(behind).get(8)).toBeUndefined();
  });

  it("keeps the jets button's sounds: the sortie's explosion too", () => {
    expect(
      soundFor(
        hormuz,
        9,
        "Israeli jets striking targets in Tehran, explosions heard across the capital",
      ),
    ).toBe("jets explosion");
  });
});

describe("a run of commas after a target reads in linear time (#936)", () => {
  const hormuz = maps.get("hormuz") as NonNullable<ReturnType<typeof maps.get>>;
  it("reads Tehran then 26, then 200, comma pairs without stalling", () => {
    for (const pairs of [26, 200]) {
      const line: BoardLine = {
        id: 9,
        title: `Israel launched strikes on Tehran${", ".repeat(pairs)}x`,
        source: "@a",
        at: data.now - 300,
        mediaType: null,
      };
      const started = performance.now();
      const board = new Board(
        hormuz,
        [line],
        data.now,
        Number.POSITIVE_INFINITY,
      );
      const drawn = board.arcs.length + board.landed.length;
      board.unknownNames(24);
      expect(performance.now() - started).toBeLessThan(250);
      expect(drawn).toBeGreaterThan(0);
    }
  });
});
