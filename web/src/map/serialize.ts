import { storedTitle } from "@/wire/quote";
import {
  type Arc,
  type Board,
  type BoardEvent,
  CLOSURE,
  type ZoneConfig,
} from "./board";
import { closedRing } from "./ring";
import { rubyRound } from "./ruby";

export function zoneValues(zones: ZoneConfig[]) {
  return zones.flatMap((zone) => {
    const polygon = closedRing(zone.polygon);
    return polygon ? [{ ...zone, polygon }] : [];
  });
}

const arcJson = (a: Arc) => ({
  id: a.headline.id,
  from: a.from,
  to: a.to,
  actor: a.actor.name,
  target: a.place?.name ?? null,
  at: a.at,
  departsAt: rubyRound(a.departsAt, 3),
  landsAt: rubyRound(a.landsAt, 3),
  reach: rubyRound(a.reach, 4),
  title: storedTitle(a.headline),
  kind: a.kind,
  speed: a.speed,
  salvo: a.salvo,
  count: a.count,
  tally: a.tally,
  start: rubyRound(a.start, 4),
  open: a.open,
  site: a.origin?.name ?? null,
  cluster: a.cluster,
});

const hitJson = (e: BoardEvent, retold: boolean) => ({
  key: e.key,
  name: e.place.name,
  sea: e.atSea,
  id: e.headline.id,
  lng: e.lng,
  lat: e.lat,
  state: e.state,
  title: storedTitle(e.headline),
  cluster: /\bcluster\b/i.test(storedTitle(e.headline)),
  ...(retold ? { retold: true } : {}),
  vessel_count: e.vesselCount,
  phase: e.impactPhase,
});

export function boardData(board: Board) {
  return {
    defenses: board.defenses.map((d) => ({
      name: d.place.name,
      lng: d.place.lng,
      lat: d.place.lat,
      id: d.headline.id,
      title: storedTitle(d.headline),
      at: d.at,
    })),
    defenseRegions: board.defenseRegions.map((r) => ({
      country: r.country.name,
      directions: r.directions,
      polygon: r.polygon.flatMap((ring) => {
        const closed = closedRing(ring);
        return closed ? [closed] : [];
      }),
      center: r.center,
      id: r.headline.id,
      title: storedTitle(r.headline),
      at: r.at,
    })),
    outbreaks: board.outbreaks.map((o) => ({
      places: o.places.map((p) => p.name),
      center: o.center,
      polygon: o.polygon,
      spots: o.spots,
      id: o.headline.id,
      title: storedTitle(o.headline),
      at: o.at,
    })),
    launches: board.launches.map((l) => ({
      name: l.place.name,
      lng: l.place.lng,
      lat: l.place.lat,
      id: l.headline.id,
      title: storedTitle(l.headline),
      at: l.at,
      live: l.now - l.at < 15 * 60,
    })),
    alerts: board.alerts.map((a) => ({
      name: a.place.name,
      lng: a.place.lng,
      lat: a.place.lat,
      id: a.headline.id,
      title: storedTitle(a.headline),
      at: a.at,
      live: a.now - a.at < 15 * 60,
    })),
    closures: board.closures.map((c) => ({
      name: c.place.name,
      state: c.state,
      lng: c.place.lng,
      lat: c.place.lat,
      id: c.headline.id,
      title: storedTitle(c.headline),
      until: c.at + CLOSURE,
    })),
    outages: board.outages.map((o) => ({
      name: o.place.name,
      family: o.family,
      state: o.state,
      lng: o.place.lng,
      lat: o.place.lat,
      waters: o.place.waters,
      outline: o.place.outline,
      id: o.headline.id,
      title: storedTitle(o.headline),
      until: o.at + CLOSURE,
    })),
    zones: board.zoneEvents.map((e) => ({
      name: e.zone.name,
      id: e.headline.id,
      title: storedTitle(e.headline),
      at: e.at,
      live: e.now - e.at < 15 * 60,
    })),
    arcs: board.arcs.map(arcJson),
    landed: board.landed.map(arcJson),
    loiters: board.loiters
      .filter((l) => l.now - l.at < 15 * 60)
      .map((l) => ({
        id: l.headline.id,
        place: l.place.name,
        lng: l.place.lng,
        lat: l.place.lat,
        kind: l.kind,
        title: storedTitle(l.headline),
        at: l.at,
      })),
    hits: [
      ...board.events.map((e) => hitJson(e, false)),
      ...board.retellings.map((e) => hitJson(e, true)),
    ],
    heat: board.heat,
  };
}

export type BoardData = ReturnType<typeof boardData>;

export const TARGETS = [
  "defenses",
  "defenseRegions",
  "outbreaks",
  "launches",
  "alerts",
  "closures",
  "outages",
  "zones",
  "arcs",
  "landed",
  "loiters",
  "hits",
  "heat",
] as const;

export type BoardTarget = (typeof TARGETS)[number];

export type MergedBoardData = Record<BoardTarget, unknown[]>;

export function mergedBoardData(
  entries: { situation: string; board: Board }[],
): MergedBoardData {
  const out = {} as MergedBoardData;
  for (const target of TARGETS) {
    out[target] = entries.flatMap((entry) => {
      const items = boardData(entry.board)[target] as unknown[];
      return items.map((item) =>
        target === "heat"
          ? [...(item as number[]), entry.situation]
          : {
              ...(item as Record<string, unknown>),
              situation: entry.situation,
            },
      );
    });
  }
  return out;
}
