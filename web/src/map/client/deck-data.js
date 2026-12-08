import { closedRing } from "../ring";

export const GHOST_MS = 4000;

export const COLOR = {
  bg: [11, 12, 14],
  land: [21, 24, 28],
  border: [43, 47, 54],
  muted: [139, 145, 154],
  accent: [245, 184, 66],
  text: [232, 234, 237],
  down: [248, 113, 113],
  orange: [251, 146, 60],
};

export const FLAG = { red: "#b22234", white: "#ffffff", blue: "#3c3b6e" };
const COLOR_HEX = { text: "#e8eaed" };

export const TOKEN = {
  base: {
    boxes: [
      { w: 34000, h: 350, d: 4500 },
      { w: 4500, h: 9000, d: 4500, x: -14000 },
    ],
    color: COLOR.muted,
  },
  us_base: {
    boxes: [
      { w: 34000, h: 300, d: 4500 },
      { w: 34000, h: 240, d: 4500, y: 7500 },
      { w: 6000, h: 11000, d: 6000, y: -8000 },
      { w: 350, h: 14000, d: 350, x: 20000, y: -8000, tint: COLOR_HEX.text },
      {
        w: 5400,
        h: 1100,
        d: 220,
        x: 22900,
        y: -8000,
        base: 12800,
        tint: FLAG.red,
      },
      {
        w: 5400,
        h: 1100,
        d: 220,
        x: 22900,
        y: -8000,
        base: 11700,
        tint: FLAG.white,
      },
      {
        w: 5400,
        h: 1100,
        d: 220,
        x: 22900,
        y: -8000,
        base: 10600,
        tint: FLAG.red,
      },
      {
        w: 2200,
        h: 2200,
        d: 240,
        x: 21300,
        y: -8000,
        base: 11700,
        tint: FLAG.blue,
      },
    ],
    color: COLOR.text,
  },
  port: {
    boxes: [
      { w: 5000, h: 400, d: 16000 },
      { w: 14000, h: 500, d: 5000, y: 9000 },
    ],
    color: COLOR.muted,
  },
  capital: {
    boxes: [
      { star: 5, r2: 9500, w: 30000, h: 900, d: 30000 },
      { star: 5, r2: 5000, w: 16000, h: 3500, d: 16000 },
      { w: 3500, h: 14000, d: 3500 },
    ],
    color: COLOR.accent,
  },
  city: {
    boxes: [
      { w: 9000, h: 9000, d: 9000 },
      { w: 7000, h: 13000, d: 7000, y: -11000 },
      { w: 7000, h: 10000, d: 7000, y: 11000 },
    ],
    color: COLOR.muted,
  },
  site: {
    boxes: [
      { w: 16000, h: 500, d: 16000 },
      { w: 8000, h: 2500, d: 8000 },
    ],
    color: COLOR.muted,
  },
  strait: { boxes: [], color: COLOR.text },
  waters: { boxes: [], color: COLOR.muted },
};
const _FALLBACK_TOKEN = null;

const BLOCK =
  /<script type="application\/json" data-map-target="([a-z]+)">([\s\S]*?)<\/script>/g;

export function parseBoard(html) {
  const board = {};
  for (const m of html.matchAll(BLOCK)) {
    try {
      board[m[1]] = JSON.parse(m[2]);
    } catch {}
  }
  return board;
}

export function buildings(tokens) {
  return tokens.flatMap((t) => {
    const spec = TOKEN[t.kind];
    if (!spec) return [];
    const boxes = t.kind === "city" ? cityBoxes(t.name, t.size) : spec.boxes;
    return [
      { ...spec, boxes, position: [t.lng, t.lat], name: t.name, kind: t.kind },
    ];
  });
}

export const CITY_MAX = 5;
export function cityBoxes(name, size) {
  let seed = 2166136261;
  for (const ch of String(name))
    seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const count = size
    ? Math.min(CITY_MAX, Math.max(1, size))
    : 1 + Math.floor(next() * CITY_MAX);
  const boxes = [];
  const spin = next() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const side = 5000 + Math.round(next() * 4000);
    const h = 6000 + Math.round(next() * 8000);
    const r = count === 1 ? 0 : 6500 + next() * 1500;
    const a = spin + (i * Math.PI * 2) / count;
    boxes.push({
      w: side,
      h,
      d: side,
      x: Math.round(r * Math.cos(a)),
      y: Math.round(r * Math.sin(a)),
    });
  }
  return boxes;
}

export function boxRing(place, box) {
  const lngScale = Math.cos((place.lat * Math.PI) / 180);
  const cx = place.lng + (box.x || 0) / (111320 * lngScale);
  const cy = place.lat + (box.y || 0) / 111320;
  const hw = box.w / 2 / (111320 * lngScale);
  const hd = box.d / 2 / 111320;
  const ring = box.star
    ? starRing(cx, cy, box, lngScale)
    : [
        [cx - hw, cy - hd],
        [cx + hw, cy - hd],
        [cx + hw, cy + hd],
        [cx - hw, cy + hd],
      ];
  const closed = closedRing(ring) ?? ring;
  closed.elevation = box.h;
  return closed;
}

function starRing(cx, cy, box, lngScale) {
  const outer = box.w / 2,
    inner = box.r2;
  const ring = [];
  for (let i = 0; i < box.star * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = Math.PI / 2 + (i * Math.PI) / box.star;
    ring.push([
      cx + (r * Math.cos(a)) / (111320 * lngScale),
      cy + (r * Math.sin(a)) / 111320,
    ]);
  }
  return ring;
}

export function distanceKm([x0, y0], [x1, y1]) {
  const r = Math.PI / 180,
    dLat = (y1 - y0) * r,
    dLng = (x1 - x0) * r;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(y0 * r) * Math.cos(y1 * r) * Math.sin(dLng / 2) ** 2;
  return Math.max(2 * 6371 * Math.asin(Math.sqrt(h)), 1);
}

export function curve([x0, y0], [x1, y1], steps = 48) {
  const mx = (x0 + x1) / 2,
    my = (y0 + y1) / 2;
  const dx = x1 - x0,
    dy = y1 - y0;
  const bow = 0.18;
  const cx = mx - dy * bow,
    cy = my + dx * bow;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps,
      u = 1 - t;
    return [
      u * u * x0 + 2 * u * t * cx + t * t * x1,
      u * u * y0 + 2 * u * t * cy + t * t * y1,
    ];
  });
}

export function pointAt(pts, t) {
  const i = Math.min(Math.floor(t * (pts.length - 1)), pts.length - 2);
  const f = t * (pts.length - 1) - i;
  const [x0, y0] = pts[i],
    [x1, y1] = pts[i + 1];
  const bearing =
    (Math.atan2((x1 - x0) * Math.cos((y0 * Math.PI) / 180), y1 - y0) * 180) /
    Math.PI;
  return { tip: [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f], bearing };
}

export const GUEST_DELAY_MS = 60 * 60 * 1000;

export function boardNow(behind, realNow = Date.now()) {
  return behind ? realNow - GUEST_DELAY_MS : realNow;
}

export function flightProgress(arc, now = Date.now()) {
  const flight = arc.landsAt - arc.departsAt;
  if (!(flight > 0)) return 1;
  return (now / 1000 - arc.departsAt) / flight;
}

export const MOVE_MS = 12000;

export function moveProgress(move, now = Date.now(), replayAt = null) {
  return (now - (replayAt ?? move.at * 1000)) / MOVE_MS;
}

export function ghostT(arc, phase) {
  const from = arc.kind === "jets" ? 0 : arc.start || 0;
  return from + phase * (1 - from);
}

export function soundFor(arc) {
  if (arc.kind === "jets") return ["jets", "explosion"];
  if (arc.kind === "drone") return ["drone"];
  return ["missile"];
}
