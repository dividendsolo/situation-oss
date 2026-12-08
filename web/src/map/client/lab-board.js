import {
  boxRing,
  buildings,
  curve,
  distanceKm,
  flightProgress,
  soundFor,
} from "./deck-data";

export const DEM_URL =
  "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png";
export const PITCH = 55;
export const MAX_PITCH = 80;
export const FLAT_ZOOM = 2.5;
export const TILT_ZOOM = 5;
export function boardPitch(zoom, pitch, wanted, userTilting) {
  const cap = pitchCap(zoom);
  return Math.min(userTilting ? pitch : wanted, cap);
}

export function pitchCap(zoom) {
  if (zoom <= FLAT_ZOOM) return 0;
  if (zoom >= TILT_ZOOM) return MAX_PITCH;
  return (MAX_PITCH * (zoom - FLAT_ZOOM)) / (TILT_ZOOM - FLAT_ZOOM);
}
export const MOBILE = "(max-width: 800px)";

export const DEM_SOURCE = {
  type: "raster-dem",
  tiles: [DEM_URL],
  tileSize: 256,
  encoding: "terrarium",
  maxzoom: 15,
  attribution: "© Mapzen",
};
export const TERRAIN = { source: "dem", exaggeration: 1.4 };
export const RELIEF_LAYER = {
  id: "relief",
  type: "hillshade",
  source: "dem",
  paint: {
    "hillshade-exaggeration": 0.4,
    "hillshade-shadow-color": "#07080b",
    "hillshade-highlight-color": "#29303a",
    "hillshade-accent-color": "#1b2028",
    "hillshade-illumination-direction": 315,
    "hillshade-illumination-anchor": "viewport",
  },
};

export function sky(scheme) {
  return {
    "sky-color": "#04060a",
    "horizon-color": "#131820",
    "fog-color": scheme.bg,
    "fog-ground-blend": 0.35,
    "sky-horizon-blend": 0.6,
    "horizon-fog-blend": 0.5,
    "atmosphere-blend": 0,
  };
}

export function buildingsLayer(scheme) {
  const byKind = [
    "match",
    ["get", "kind"],
    "capital",
    scheme.accent,
    scheme.muted,
  ];
  return {
    id: "buildings",
    type: "fill-extrusion",
    source: "buildings",
    paint: {
      "fill-extrusion-color": ["coalesce", ["get", "tint"], byKind],
      "fill-extrusion-height": ["get", "elevation"],
      "fill-extrusion-base": ["coalesce", ["get", "base"], 0],
      "fill-extrusion-opacity": 0.95,
      "fill-extrusion-vertical-gradient": true,
    },
  };
}

const polygon = (ring, properties) => ({
  type: "Feature",
  geometry: { type: "Polygon", coordinates: [ring] },
  properties,
});

export function tokenBuildings(tokens) {
  return buildings(tokens).flatMap((b) =>
    b.boxes.map((box) =>
      polygon(boxRing({ lng: b.position[0], lat: b.position[1] }, box), {
        kind: b.kind,
        name: b.name,
        elevation: (box.base || 0) + box.h,
        ...(box.base ? { base: box.base } : {}),
        ...(box.tint ? { tint: box.tint } : {}),
      }),
    ),
  );
}

export const ARC_APEX = 0.22;
export const ARC_APEX_MAX_M = 400_000;
export const APEX_ZOOM = 6;
export function apexCap(zoom = APEX_ZOOM) {
  return ARC_APEX_MAX_M / 2 ** Math.max(0, zoom - APEX_ZOOM);
}
export function arcApex(from, to, zoom = APEX_ZOOM) {
  return Math.min(apexCap(zoom), distanceKm(from, to) * 1000 * ARC_APEX);
}
export const arcHeight = (apex, t) =>
  apex * Math.sin(Math.PI * Math.min(1, Math.max(0, t)));

export function liftedCurve(from, to, steps = 48, zoom = APEX_ZOOM) {
  const apex = arcApex(from, to, zoom);
  return curve(from, to, steps).map((p, i) => [
    p[0],
    p[1],
    arcHeight(apex, i / steps),
  ]);
}

export const DEMO_TICK_MS = 12_000;
const DEMO_SPAWN_MIN = { missile: 8, drone: 20 };
const DEMO_ARCS = [
  ["Bandar Abbas", "Al Dhafra", "missile", 1, 7],
  ["Sirik", "Manama", "missile", 0.2, 13],
  ["Jask", "Fujairah", "drone", 50, 51],
  ["Isfahan", "Dubai", "drone", 120, 292],
  ["Kermanshah", "Erbil", "missile", 0.05, 7],
  ["Bushehr", "Camp Arifjan", "missile", 3, 6],
];
const DEMO_LANDED = [
  ["Bandar Abbas", "Dubai", "missile", 130, 5],
  ["Jask", "Abu Dhabi", "drone", 400, 119],
  ["Al Dhafra", "Natanz", "jets", 200, 73],
  ["Qeshm", "Sheikh Isa", "missile", 70, 11],
];
const DEMO_HITS = [
  ["Al Dhafra", 2],
  ["Dubai", 40],
  ["Natanz", 300],
  ["Sheikh Isa", 8],
  ["Fordow", 900],
  ["Strait of Hormuz", 5],
];
const DEMO_LAUNCHES = ["Bandar Abbas", "Sirik", "Kermanshah"];
const DEMO_ALERTS = ["Manama", "Abu Dhabi", "Tehran", "Doha"];
let demoId = 900000;

const arcRow = (a, b, kind, at, minutes) => {
  demoId += 1;
  return {
    id: demoId,
    from: [a.lng, a.lat],
    to: [b.lng, b.lat],
    actor: a.name,
    target: b.name,
    at,
    departsAt: at,
    landsAt: at + minutes * 60,
    title: `${kind.toUpperCase()} ${a.name} → ${b.name} [DEMO]`,
    kind,
    salvo: false,
    count: 1,
    tally: "",
    start: 0,
    open: false,
    site: null,
    cluster: false,
    sounds: soundFor({ kind }),
  };
};

export function demoBoard(tokens, now = Date.now()) {
  const byName = Object.fromEntries(tokens.map((t) => [t.name, t]));
  const at = (minutesAgo) => Math.round(now / 1000 - minutesAgo * 60);
  const flight = ([from, to, kind, ago, minutes]) =>
    byName[from] && byName[to]
      ? arcRow(byName[from], byName[to], kind, at(ago), minutes)
      : null;
  const spot = ([name, ago]) => {
    const p = byName[name];
    if (!p) return null;
    const age = ago * 60;
    demoId += 1;
    return {
      key: `demo-${name}`,
      name,
      sea: p.kind === "strait" || p.kind === "waters",
      id: demoId,
      lng: p.lng,
      lat: p.lat,
      state: age < 15 * 60 ? "flash" : age < 60 * 60 ? "dim" : "day",
      title: `Strike on ${name} [DEMO]`,
      cluster: false,
    };
  };
  const beacon = (name, ago = 3) => {
    const p = byName[name];
    if (!p) return null;
    demoId += 1;
    return {
      name,
      lng: p.lng,
      lat: p.lat,
      id: demoId,
      title: `${name} [DEMO]`,
      at: at(ago),
      live: true,
    };
  };
  return {
    tokens,
    arcs: DEMO_ARCS.map(flight).filter(Boolean),
    landed: DEMO_LANDED.map(flight).filter(Boolean),
    hits: DEMO_HITS.map(spot).filter(Boolean),
    launches: DEMO_LAUNCHES.map((n) => beacon(n)).filter(Boolean),
    alerts: DEMO_ALERTS.map((n) => beacon(n)).filter(Boolean),
    defenses: [],
    closures: [],
  };
}

export function demoTick(board, now = Date.now()) {
  const from = board.tokens.filter(
    (t) =>
      ["base", "site", "port"].includes(t.kind) &&
      !/^(Al |Camp |Ali )/.test(t.name),
  );
  const pickFrom = from[Math.floor(Math.random() * from.length)];
  const to = board.tokens.filter(
    (t) =>
      ["us_base", "city", "capital", "port"].includes(t.kind) &&
      t.name !== pickFrom?.name,
  );
  const pickTo = to[Math.floor(Math.random() * to.length)];
  const landed = [],
    hits = [];
  board.arcs = board.arcs.filter((a) => {
    if (flightProgress(a, now) < 1) return true;
    landed.push(a);
    hits.push({
      key: `demo-hit-${a.id}`,
      name: a.target,
      sea: false,
      id: a.id,
      lng: a.to[0],
      lat: a.to[1],
      state: "flash",
      title: `${a.title} landed`,
      cluster: false,
    });
    return false;
  });
  board.landed = [...landed, ...board.landed].slice(0, 12);
  board.hits = [...hits, ...board.hits].slice(0, 16);
  if (pickFrom && pickTo && board.arcs.length < 8) {
    const kind = Math.random() < 0.6 ? "missile" : "drone";
    const arc = arcRow(
      pickFrom,
      pickTo,
      kind,
      Math.round(now / 1000),
      DEMO_SPAWN_MIN[kind],
    );
    board.arcs.push(arc);
    board.launches = [
      {
        name: pickFrom.name,
        lng: pickFrom.lng,
        lat: pickFrom.lat,
        id: arc.id,
        title: `${pickFrom.name} [DEMO]`,
        at: Math.round(now / 1000),
        live: true,
      },
      ...board.launches,
    ].slice(0, 6);
  }
  return hits;
}
