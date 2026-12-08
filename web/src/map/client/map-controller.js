import { Controller } from "@hotwired/stimulus";
import { scheme } from "@/desk/clock";
import { countryOutlines, flagShapes } from "@/map/flag-bands";
import { closedRing, ringVertices } from "@/map/ring";
import { boardNow, flightProgress, moveProgress, pointAt } from "./deck-data";
import {
  ALL,
  frameFor,
  heatFor,
  itemsFor,
  keeps,
  nextSituation,
  wireCountFor,
} from "./one-map";
import { applySchemeIndicator } from "./scheme-indicator";

export const PRIORITY = {
  capital: 1,
  strait: 1,
  base: 1,
  us_base: 1,
  port: 2,
  site: 2,
  city: 3,
  region: 3,
};
export const KINDS = [...Object.keys(PRIORITY), "sea"];
export const FLYER_KINDS = ["drone", "missile", "jets", "balloon", "unknown"];
export const STATES = ["none", "day", "dim", "flash"];
export const SMALL_LABEL_KINDS = ["city", "region"];
export function tokenTextSize(kinds = SMALL_LABEL_KINDS) {
  const small = ["in", ["get", "kind"], ["literal", kinds]];
  return [
    "interpolate",
    ["linear"],
    ["zoom"],
    4,
    ["case", small, 9, 10],
    7,
    ["case", small, 12, 13],
    10,
    18,
  ];
}
export function standingHover(features) {
  const line = features.find((f) => f.layer.id === "lines-hit");
  if (line) return [line.properties.name, ""];
  const zone = features.find((f) => f.layer.id === "zones");
  return ["", zone ? zone.properties.name : ""];
}
export const TOKEN_BANDS = [5, 6.5];
export function tokensFilter(bands = TOKEN_BANDS) {
  return [
    "all",
    ["!=", ["get", "kind"], "sea"],
    ["!=", ["get", "state"], "flash"],
    [
      "any",
      ["==", ["get", "active"], true],
      [
        "<=",
        ["get", "priority"],
        ["step", ["zoom"], 1, ...bands.flatMap((z, i) => [z, i + 2])],
      ],
    ],
  ];
}
export const OVERSHOOT = 1.25;

export function flyover([x0, y0], [x1, y1]) {
  return straightLine(
    [x0, y0],
    [x0 + (x1 - x0) * OVERSHOOT, y0 + (y1 - y0) * OVERSHOOT],
    60,
  );
}

function fadePast(planes, reach) {
  const fade = Math.max(0, 1 - (reach - 1) / (OVERSHOOT - 1));
  for (const plane of planes) plane.properties.fade = Math.min(fade, 1);
  return planes;
}

export function straightLine([x0, y0], [x1, y1], steps = 48) {
  return Array.from({ length: steps + 1 }, (_, i) => [
    x0 + ((x1 - x0) * i) / steps,
    y0 + ((y1 - y0) * i) / steps,
  ]);
}
const SCHEME_KEY = "situation-map-scheme";
export const LOCK_KEY = "situation-map-lock";
export function soundAction(data) {
  if (data?.situationReplay?.id != null) {
    return { replay: data.situationReplay.id };
  }
  if (data?.situationReplayBoom?.id != null) {
    return { replayBoom: data.situationReplayBoom.id };
  }
  if (data?.situationReplaySortie?.id != null) {
    const { id, duration } = data.situationReplaySortie;
    return { sortie: id, duration };
  }
  if (!data?.situationSound) return null;
  const { sound, id, duration } = data.situationSound;
  if (sound === "jets") return { sortie: id, duration };
  if (sound === "explosion") return { boom: id };
  return null;
}
const KEY_OPEN = "situation.map.key-open";
export function readKeyOpen(storage) {
  try {
    if (storage === undefined) storage = localStorage;
    return storage.getItem(KEY_OPEN) === "1";
  } catch {
    return false;
  }
}
export function writeKeyOpen(open, storage) {
  try {
    if (storage === undefined) storage = localStorage;
    storage.setItem(KEY_OPEN, open ? "1" : "0");
  } catch {}
}

export function readLock(storage) {
  try {
    if (storage === undefined) storage = localStorage;
    return storage.getItem(LOCK_KEY) === "1";
  } catch {
    return false;
  }
}
export function writeLock(locked, storage) {
  try {
    if (storage === undefined) storage = localStorage;
    locked ? storage.setItem(LOCK_KEY, "1") : storage.removeItem(LOCK_KEY);
  } catch {}
}
const REPLAY_BOOM_WAIT_MS = 15000;
const REPLAY_SOUND_WAIT_MS = 1500;
const SORTIE_MS = 4000,
  TRAIL_MS = 7000;
const GHOST_MS = 4000;
const STILL_STEP_MS = 1000;
const REPLAY_RELEASE_MS = 9000;
const REPLAY_LOCK_MAX_MS = 30000;
const REPLAY_ZOOM = 6;
const LOCKED_HANDLERS = [
  "dragPan",
  "scrollZoom",
  "boxZoom",
  "dragRotate",
  "keyboard",
  "doubleClickZoom",
  "touchZoomRotate",
  "touchPitch",
];
const TAPER = 16;
const FLOCK = 7;
const LOITER = {
  drone: { count: 3, span: 30, period: 120 },
  jets: { count: 2, span: 40, period: 80 },
};
const WAKE_S = 12,
  WAKE_STEPS = 16;
const jitter = (n) => {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};
export function loiterPoint(center, path, theta) {
  const rad = Math.PI / 180;
  const x = path.a * Math.sin(theta),
    y = path.b * Math.sin(2 * theta);
  const ex = x * Math.cos(path.tilt) - y * Math.sin(path.tilt),
    ny = x * Math.sin(path.tilt) + y * Math.cos(path.tilt);
  return [
    center.lng + ex / (111 * Math.cos(center.lat * rad)),
    center.lat + ny / 111,
  ];
}
export function loiterPaths(l) {
  const cfg = LOITER[l.kind] || LOITER.drone;
  return Array.from({ length: cfg.count }, (_, i) => {
    const seed = (l.id || 0) * 7 + i * 3;
    return {
      a: cfg.span * (0.6 + 0.4 * jitter(seed)),
      b: cfg.span * (0.35 + 0.35 * jitter(seed + 1)),
      tilt: jitter(seed + 2) * Math.PI,
      period: cfg.period * (0.8 + 0.4 * jitter(seed + 3)),
      phase: jitter(seed + 4) * 2 * Math.PI,
      dir: jitter(seed + 5) < 0.5 ? 1 : -1,
    };
  });
}
const TRAIL = 5;
const COMPASS = [
  "N",
  "NNE",
  "NE",
  "ENE",
  "E",
  "ESE",
  "SE",
  "SSE",
  "S",
  "SSW",
  "SW",
  "WSW",
  "W",
  "WNW",
  "NW",
  "NNW",
];
const WIRE_PX = 352;
const STATS_PX = 312;
export const DASH = [
  [0, 4, 3],
  [0.5, 4, 2.5],
  [1, 4, 2],
  [1.5, 4, 1.5],
  [2, 4, 1],
  [2.5, 4, 0.5],
  [3, 4, 0],
  [0, 0.5, 3, 3.5],
  [0, 1, 3, 3],
  [0, 1.5, 3, 2.5],
  [0, 2, 3, 2],
  [0, 2.5, 3, 1.5],
  [0, 3, 3, 1],
  [0, 3.5, 3, 0.5],
];
const FOCUS_MS = 150;
const LOCAL_NAME = ["coalesce", ["get", "name:latin"], ["get", "name"]];
export const COUNTRY_NAME = [
  "case",
  ["==", ["length", ["coalesce", ["get", "name:en"], ""]], 1],
  LOCAL_NAME,
  ["coalesce", ["get", "name:en"], LOCAL_NAME],
];
export const COUNTRY_LABEL = [
  "case",
  ["==", COUNTRY_NAME, "United Arab Emirates"],
  "UAE",
  COUNTRY_NAME,
];
export const WIDE_REGIONS = [
  ["Levant", 36.6, 33.4],
  ["Gulf States", 52.6, 25.0],
  ["Caucasus", 45.0, 41.6],
  ["Horn of Africa", 44.0, 9.5],
  ["Balkans", 21.0, 42.8],
  ["Baltics", 24.8, 57.2],
  ["Central Asia", 68.5, 40.5],
  ["Benelux", 5.0, 51.7],
  ["Central Europe", 17.0, 48.5],
  ["West Africa", -3.0, 8.5],
  ["Great Lakes", 30.5, -1.5],
];
const WIDE_TEXT_SIZE = ["interpolate", ["linear"], ["zoom"], 2, 10, 4, 13];
export const SCHEMES = {
  night: {
    bg: "#0b0c0e",
    land: "#15181c",
    border: "#2b2f36",
    muted: "#8b919a",
    text: "#e8eaed",
    halo: "#0b0c0e",
    water: "#0b0c0e",
    accent: "#f5b842",
    down: "#f87171",
    orange: "#fb923c",
    arc: "#f5b842",
  },
  dawn: {
    bg: "#9a875f",
    land: "#b9a477",
    border: "#8f7c58",
    muted: "#3a3018",
    text: "#201a10",
    halo: "rgba(0,0,0,0)",
    water: "#6f8ca3",
    accent: "#f5b842",
    down: "#f87171",
    orange: "#fb923c",
    arc: "#201a10",
  },
  day: {
    bg: "#f6f0dd",
    land: "#e8dcba",
    border: "#b99f6d",
    muted: "#635c45",
    text: "#26241c",
    halo: "rgba(0,0,0,0)",
    water: "#a3c6de",
    accent: "#f5b842",
    down: "#f87171",
    orange: "#fb923c",
    arc: "#26241c",
  },
  dusk: {
    bg: "#4c4030",
    land: "#aa9761",
    border: "#8f7c58",
    muted: "#2e2716",
    text: "#1e1810",
    halo: "rgba(0,0,0,0)",
    water: "#4a6175",
    accent: "#f5b842",
    down: "#f87171",
    orange: "#fb923c",
    arc: "#0f0c08",
  },
};
export const HEAT = {
  color: [
    "interpolate",
    ["linear"],
    ["heatmap-density"],
    0,
    "rgba(248,113,113,0)",
    0.3,
    "rgba(251,146,60,0.45)",
    0.65,
    "rgba(248,113,113,0.85)",
    1,
    "rgba(185,28,28,1)",
  ],
  intensity: ["interpolate", ["linear"], ["zoom"], 4, 0.9, 8, 1.6, 12, 2.2],
  radius: ["interpolate", ["linear"], ["zoom"], 4, 26, 8, 44, 12, 68],
  max: 0.8,
};
const SCATTER = 6;
const SCATTER_KM = 28;
function scatter(lng, lat, weight, i) {
  const out = [];
  let seed =
    Math.floor((lng * 1000 + lat * 7919 + i * 104729) % 2147483647) || 1;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  const kmLat = 1 / 111,
    kmLng = 1 / (111 * Math.cos((lat * Math.PI) / 180));
  for (let k = 0; k < SCATTER; k++) {
    const a = rand() * Math.PI * 2,
      d = Math.sqrt(rand()) * SCATTER_KM;
    out.push({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [
          lng + Math.cos(a) * d * kmLng,
          lat + Math.sin(a) * d * kmLat,
        ],
      },
      properties: { weight: ((weight * (0.6 + rand() * 0.8)) / SCATTER) * 2 },
    });
  }
  return out;
}

const DEGREES = Math.PI / 180;
export const OUTBREAK_STAIN_KM = 11;
export const OUTBREAK_STAIN_REFERENCE_LAT = 52;
const OUTBREAK_STAIN_Z0_PX = 0.23;
const OUTBREAK_STAIN_Z12_PX = 942;
export const OUTBREAK_STAIN_RADIUS = [
  "interpolate",
  ["exponential", 2],
  ["zoom"],
  0,
  ["*", OUTBREAK_STAIN_Z0_PX, ["get", "scale"]],
  12,
  ["*", OUTBREAK_STAIN_Z12_PX, ["get", "scale"]],
];
export function outbreakStainScale(lat) {
  return (
    Math.cos(OUTBREAK_STAIN_REFERENCE_LAT * DEGREES) / Math.cos(lat * DEGREES)
  );
}
let ACTIVE = SCHEMES.night;
const SMOKE = {
  night: "200, 204, 210",
  dawn: "132, 110, 76",
  day: "92, 76, 50",
  dusk: "104, 88, 62",
};

export const MAP_OPENED_EVENT = "map:opened";
export function boardOpensTheMap(element) {
  return element.matches("[data-controller~='lab-board']");
}

export const GLYPH_LAYERS = [
  "tokens-focus",
  "sea",
  "aircraft",
  "defense-ring-a",
  "defense-ring-b",
  "defense-core",
  "launches",
  "alerts",
  "pulse",
  "arcs",
  "arcs-hover",
  "ghost",
  "sorties",
  "move-pins",
  "move-pins-label",
  "moves",
  "wakes",
  "trails",
  "flyers",
];

export default class extends Controller {
  static targets = [
    "canvas",
    "hits",
    "heat",
    "arcs",
    "landed",
    "loiters",
    "moves",
    "closures",
    "outages",
    "defenses",
    "defenseRegions",
    "outbreaks",
    "launches",
    "alerts",
    "vessels",
    "aircraft",
    "traffic",
    "trafficChip",
    "zones",
    "behind",
    "frame",
    "corner",
    "schemes",
    "lock",
    "schemeIndicator",
    "zoom",
    "statsPanel",
    "statsChip",
    "wireCount",
    "wireCounts",
    "situationChip",
    "situationLabel",
    "hero",
  ];
  static values = {
    bounds: Array,
    places: Array,
    countries: Array,
    waters: Array,
    wind: Number,
    lines: Array,
    zones: Array,
    embed: Boolean,
    column: Object,
    sun: Object,
    guest: Boolean,
    behind: Boolean,
    stamp: Number,
    frames: Array,
    situation: String,
  };

  connect() {
    this.linkedId =
      Number(new URLSearchParams(window.location.search).get("h")) || null;
    const [[w, s], [e, n]] = this.boundsValue;
    this.sunFallback = { lat: (s + n) / 2, lng: (w + e) / 2 };
    const place = this.sunPlace();
    this.schemeName =
      this.pinnedScheme() || scheme(new Date(), place.lat, place.lng);
    ACTIVE = SCHEMES[this.schemeName];
    this.markScheme();
    this.applyScheme(this.schemeName);
    this.wire =
      !this.embedValue && !window.matchMedia("(max-width: 800px)").matches
        ? WIRE_PX
        : 0;
    this.keyOpen = Boolean(
      this.hasStatsPanelTarget &&
        !this.embedValue &&
        readKeyOpen() &&
        !window.matchMedia("(max-width: 800px)").matches,
    );
    this.paintPanels();
    this.syncRows();
    this.syncWireCount();
    this.paintSituation();
    try {
      this.map = new maplibregl.Map({
        container: this.canvasTarget,
        style: this.style(),
        minZoom: 2,
        maxZoom: 12,
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
      });
    } catch {
      this.announceOpened();
      return;
    }
    this.moveToFrame(0);
    this.reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    this.locked = readLock();
    this.syncLock();
    this.map.touchZoomRotate.disableRotation();
    this.map.keyboard.disableRotation();
    this.smoke = {};
    this.pulseKeys = new Set();
    if (this.embedValue && this.columnValue.center)
      this.map.jumpTo({
        center: this.columnValue.center,
        zoom: this.columnValue.zoom,
      });
    this.map.on("zoom", () => this.showZoom());
    this.boardOpens = boardOpensTheMap(this.element);
    this.map.once("error", () => {
      if (!this.map.loaded()) this.announceOpened();
    });
    this.map.once("load", () => this.showZoom());
    this.map.on("load", () => {
      this.foldCredit();
      this.map.addSource("heat", { type: "geojson", data: this.heatGeojson() });
      this.map.addLayer(
        {
          id: "heat",
          type: "heatmap",
          source: "heat",
          paint: {
            "heatmap-weight": ["get", "weight"],
            "heatmap-intensity": HEAT.intensity,
            "heatmap-color": HEAT.color,
            "heatmap-radius": HEAT.radius,
            "heatmap-opacity": HEAT.max,
          },
        },
        "countries",
      );
      KINDS.forEach(
        (kind) =>
          void STATES.forEach(
            (state) =>
              void this.map.addImage(
                `${kind}-${state}`,
                this.glyph(kind, state),
                {
                  pixelRatio: 2,
                },
              ),
          ),
      );
      this.map.addImage("plane-closed", this.plane(ACTIVE.down), {
        pixelRatio: 2,
      });
      this.map.addImage("plane-restricted", this.plane(ACTIVE.orange), {
        pixelRatio: 2,
      });
      this.map.addSource("countries", {
        type: "geojson",
        data: `/maps/countries.geojson?v=${this.stampValue}`,
      });
      this.map.addLayer({
        id: "airspace",
        type: "fill",
        source: "countries",
        filter: ["in", ["get", "name"], ["literal", []]],
        paint: { "fill-color": ACTIVE.down, "fill-opacity": 0.14 },
      });
      this.map.addLayer({
        id: "airspace-edge",
        type: "line",
        source: "countries",
        filter: ["in", ["get", "name"], ["literal", []]],
        paint: {
          "line-color": ACTIVE.down,
          "line-opacity": 0.5,
          "line-width": 1,
          "line-dasharray": [3, 2],
        },
      });
      this.map.addLayer({
        id: "countries-hit",
        type: "fill",
        source: "countries",
        paint: { "fill-opacity": 0 },
      });
      this.map.on("mousemove", ["flag-hit", "countries-hit"], (e) =>
        this.showCountry(
          e.features[0].properties.name,
          e.features[0].properties.label,
          e.features[0].properties.code,
        ),
      );
      this.map.on("mouseleave", ["flag-hit", "countries-hit"], () =>
        this.showCountry(""),
      );
      this.map.addSource("closures", {
        type: "geojson",
        data: this.closuresGeojson(),
      });
      this.map.addSource("defenses", {
        type: "geojson",
        data: this.defensesGeojson(),
      });
      ["defense-ring-a", "defense-ring-b"].forEach(
        (id) =>
          void this.map.addLayer({
            id,
            type: "circle",
            source: "defenses",
            paint: {
              "circle-color": "rgba(0,0,0,0)",
              "circle-stroke-color": ACTIVE.text,
              "circle-stroke-width": 1.2,
              "circle-radius": 6,
              "circle-stroke-opacity": 0.8,
              "circle-pitch-alignment": "map",
            },
          }),
      );
      this.map.addLayer({
        id: "defense-core",
        type: "circle",
        source: "defenses",
        paint: {
          "circle-color": ACTIVE.bg,
          "circle-radius": 3.5,
          "circle-stroke-color": ACTIVE.text,
          "circle-stroke-width": 1.4,
        },
      });
      this.map.addImage("shield", this.shieldGlyph(), { pixelRatio: 2 });
      this.map.addSource("defense-regions", {
        type: "geojson",
        data: this.defenseRegionsGeojson(),
      });
      this.map.addLayer({
        id: "defense-region",
        type: "fill",
        source: "defense-regions",
        filter: ["==", ["get", "kind"], "polygon"],
        paint: { "fill-color": ACTIVE.text, "fill-opacity": 0.1 },
      });
      this.map.addLayer({
        id: "defense-region-edge",
        type: "line",
        source: "defense-regions",
        filter: ["==", ["get", "kind"], "polygon"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ACTIVE.text,
          "line-width": 1,
          "line-opacity": 0.5,
          "line-dasharray": [3, 2],
        },
      });
      this.map.addLayer({
        id: "defense-region-glyph",
        type: "symbol",
        source: "defense-regions",
        filter: ["==", ["get", "kind"], "glyph"],
        layout: {
          "icon-image": "shield",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "icon-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            0.8,
            7,
            1.1,
            10,
            1.5,
          ],
        },
      });
      this.map.addSource("outbreaks", {
        type: "geojson",
        data: this.outbreaksGeojson(),
      });
      this.map.addLayer({
        id: "outbreak-stain",
        type: "heatmap",
        source: "outbreaks",
        filter: ["==", ["get", "kind"], "spot"],
        paint: {
          "heatmap-weight": ["get", "weight"],
          "heatmap-intensity": 1,
          "heatmap-radius": OUTBREAK_STAIN_RADIUS,
          "heatmap-opacity": 0.85,
          "heatmap-color": [
            "interpolate",
            ["linear"],
            ["heatmap-density"],
            0,
            "rgba(0,0,0,0)",
            0.08,
            "rgba(122,10,18,0.12)",
            0.25,
            "rgba(122,10,18,0.4)",
            0.45,
            "rgba(110,8,16,0.7)",
            0.7,
            "#5a0008",
            1,
            "#2a0306",
          ],
        },
      });
      this.map.addLayer({
        id: "outbreak",
        type: "fill",
        source: "outbreaks",
        filter: ["==", ["get", "kind"], "polygon"],
        paint: { "fill-color": "#000", "fill-opacity": 0 },
      });
      this.map.addLayer({
        id: "airspace-planes",
        type: "symbol",
        source: "closures",
        layout: {
          "icon-image": ["concat", "plane-", ["get", "state"]],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "text-field": ["upcase", ["get", "state"]],
          "text-font": ["Noto Sans Bold"],
          "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            9,
            7,
            12,
            10,
            16,
          ],
          "icon-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            0.9,
            7,
            1.2,
            10,
            1.6,
          ],
          "text-letter-spacing": 0.15,
          "text-offset": [0, 1.6],
          "text-optional": true,
        },
        paint: {
          "text-color": [
            "case",
            ["==", ["get", "state"], "closed"],
            ACTIVE.down,
            ACTIVE.orange,
          ],
          "text-opacity": 0.8,
          "text-halo-color": ACTIVE.halo,
          "text-halo-width": 1,
        },
      });
      this.constructor.OUTAGE_FAMILIES.forEach(
        (family) =>
          void this.map.addImage(`outage-${family}`, this.outageGlyph(family), {
            pixelRatio: 2,
          }),
      );
      this.map.addSource("outages", {
        type: "geojson",
        data: this.outagesGeojson(),
      });
      this.map.addSource("outage-waters", {
        type: "geojson",
        data: this.outageWatersGeojson(),
      });
      this.map.addLayer({
        id: "outage",
        type: "fill",
        source: "countries",
        filter: ["in", ["get", "name"], ["literal", []]],
        paint: { "fill-color": ACTIVE.muted, "fill-opacity": 0.14 },
      });
      this.map.addLayer({
        id: "outage-edge",
        type: "line",
        source: "countries",
        filter: ["in", ["get", "name"], ["literal", []]],
        paint: {
          "line-color": ACTIVE.muted,
          "line-opacity": 0.5,
          "line-width": 1,
          "line-dasharray": [3, 2],
        },
      });
      this.map.addLayer({
        id: "outage-waters",
        type: "fill",
        source: "outage-waters",
        filter: ["in", ["get", "name"], ["literal", []]],
        paint: { "fill-color": ACTIVE.muted, "fill-opacity": 0.14 },
      });
      this.map.addLayer({
        id: "outage-waters-edge",
        type: "line",
        source: "outage-waters",
        filter: ["in", ["get", "name"], ["literal", []]],
        paint: {
          "line-color": ACTIVE.muted,
          "line-opacity": 0.5,
          "line-width": 1,
          "line-dasharray": [3, 2],
        },
      });
      this.map.addLayer({
        id: "outage-glyphs",
        type: "symbol",
        source: "outages",
        layout: {
          "icon-image": ["concat", "outage-", ["get", "family"]],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "icon-offset": ["get", "offset"],
          "icon-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            ["*", 0.9, ["get", "scale"]],
            7,
            ["*", 1.2, ["get", "scale"]],
            10,
            ["*", 1.6, ["get", "scale"]],
          ],
        },
        paint: { "icon-opacity": 0.22 },
      });
      fetch(`/maps/countries.geojson?v=${this.stampValue}`)
        .then((r) => r.json())
        .then((geo) => {
          this.spans = Object.fromEntries(
            geo.features.map((f) => [
              f.properties.name,
              this.span(
                f.geometry.coordinates.flat(
                  f.geometry.type === "MultiPolygon" ? 2 : 1,
                ),
              ),
            ]),
          );
          this.map.getSource("outages")?.setData(this.outagesGeojson());
        })
        .catch(() => {});
      if (!this.hideAircraft()) {
        this.map.addSource("traffic-box", {
          type: "geojson",
          data: this.trafficBoxGeojson(false),
        });
        this.map.addLayer({
          id: "traffic-box",
          type: "fill",
          source: "traffic-box",
          filter: ["!=", ["get", "label"], true],
          paint: { "fill-color": ACTIVE.orange, "fill-opacity": 0.14 },
        });
        this.map.addLayer({
          id: "traffic-box-edge",
          type: "line",
          source: "traffic-box",
          filter: ["!=", ["get", "label"], true],
          paint: {
            "line-color": ACTIVE.orange,
            "line-opacity": 0.5,
            "line-width": 1,
            "line-dasharray": [3, 2],
          },
        });
        this.map.addLayer({
          id: "traffic-box-planes",
          type: "symbol",
          source: "traffic-box",
          filter: ["==", ["get", "label"], true],
          layout: {
            "icon-image": "plane-restricted",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
            "text-field": ["literal", "TRAFFIC STOPPED"],
            "text-font": ["Noto Sans Bold"],
            "text-size": [
              "interpolate",
              ["linear"],
              ["zoom"],
              4,
              9,
              7,
              12,
              10,
              16,
            ],
            "icon-size": [
              "interpolate",
              ["linear"],
              ["zoom"],
              4,
              0.9,
              7,
              1.2,
              10,
              1.6,
            ],
            "text-letter-spacing": 0.15,
            "text-offset": [0, 1.6],
            "text-optional": true,
          },
          paint: {
            "text-color": ACTIVE.orange,
            "text-opacity": 0.8,
            "text-halo-color": ACTIVE.halo,
            "text-halo-width": 1,
          },
        });
      }
      this.map.addSource("launches", {
        type: "geojson",
        data: this.launchesGeojson(),
      });
      this.map.addLayer({
        id: "launches",
        type: "circle",
        source: "launches",
        filter: ["==", ["get", "live"], true],
        paint: {
          "circle-color": "rgba(0,0,0,0)",
          "circle-stroke-color": ACTIVE.text,
          "circle-stroke-width": 1.6,
          "circle-radius": 6,
          "circle-stroke-opacity": 0.9,
          "circle-pitch-alignment": "map",
        },
      });
      this.map.addSource("alerts", {
        type: "geojson",
        data: this.alertsGeojson(),
      });
      this.map.addLayer({
        id: "alerts",
        type: "circle",
        source: "alerts",
        filter: ["==", ["get", "live"], true],
        paint: {
          "circle-color": ACTIVE.down,
          "circle-radius": 16,
          "circle-blur": 0.9,
          "circle-opacity": 0.6,
          "circle-pitch-alignment": "map",
        },
      });
      this.addFlagLayers();
      this.map.addImage("truck", this.truck(ACTIVE.accent, ACTIVE.bg), {
        pixelRatio: 2,
      });
      this.map.addSource("moves", {
        type: "geojson",
        data: this.movesGeojson(),
      });
      this.map.addLayer({
        id: "move-pins",
        type: "circle",
        source: "moves",
        filter: ["==", ["get", "kind"], "pin"],
        paint: {
          "circle-color": ACTIVE.bg,
          "circle-radius": 5.5,
          "circle-stroke-color": ACTIVE.accent,
          "circle-stroke-width": 2.2,
          "circle-pitch-alignment": "map",
        },
      });
      this.map.addLayer({
        id: "move-pins-label",
        type: "symbol",
        source: "moves",
        filter: ["==", ["get", "kind"], "target"],
        layout: {
          "text-field": ["upcase", ["get", "name"]],
          "text-font": ["Noto Sans Bold"],
          "text-size": tokenTextSize(),
          "text-letter-spacing": 0.1,
          "text-anchor": "left",
          "text-offset": [0.9, 0],
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: {
          "text-color": ACTIVE.text,
          "text-halo-color": ACTIVE.halo,
          "text-halo-width": 1.6,
        },
      });
      this.map.addLayer({
        id: "moves",
        type: "symbol",
        source: "moves",
        filter: ["==", ["get", "kind"], "truck"],
        layout: {
          "icon-image": "truck",
          "icon-rotate": ["get", "bearing"],
          "icon-rotation-alignment": "map",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "icon-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            0.8,
            7,
            1,
            10,
            1.3,
          ],
        },
      });
      this.map.addSource("places", { type: "geojson", data: this.geojson() });
      this.map.addSource("arcs", { type: "geojson", data: this.arcsGeojson() });
      FLYER_KINDS.forEach(
        (kind) =>
          void this.map.addImage(`flyer-${kind}`, this.flyer(kind), {
            pixelRatio: 2,
          }),
      );
      this.map.addSource("flyers", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      this.map.addSource("waters", {
        type: "geojson",
        data: this.watersGeojson(),
      });
      this.map.addLayer({
        id: "waters",
        type: "symbol",
        source: "waters",
        minzoom: 4.5,
        layout: {
          "text-field": ["upcase", ["get", "name"]],
          "text-font": ["Noto Sans Italic"],
          "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4.5,
            11,
            7,
            15,
            10,
            22,
          ],
          "text-letter-spacing": 0.25,
          "text-max-width": 6,
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: { "text-color": ACTIVE.muted, "text-opacity": 0.5 },
      });
      this.map.addSource("lines", {
        type: "geojson",
        data: this.linesGeojson(),
      });
      this.map.addLayer({
        id: "lines",
        type: "line",
        source: "lines",
        filter: ["==", ["get", "kind"], "blockade"],
        layout: { "line-cap": "round" },
        paint: {
          "line-color": ACTIVE.text,
          "line-width": ["interpolate", ["linear"], ["zoom"], 4, 1.5, 8, 3],
          "line-opacity": 0.85,
          "line-dasharray": [2, 2],
        },
      });
      this.map.addLayer({
        id: "lines-focus",
        type: "line",
        source: "lines",
        filter: ["==", ["get", "name"], ""],
        layout: { "line-cap": "round" },
        paint: {
          "line-color": ACTIVE.text,
          "line-width": ["interpolate", ["linear"], ["zoom"], 4, 2.2, 8, 4],
          "line-opacity": 0,
          "line-opacity-transition": { duration: FOCUS_MS, delay: 0 },
          "line-dasharray": [2, 2],
        },
      });
      this.map.addLayer({
        id: "lines-hit",
        type: "line",
        source: "lines",
        filter: ["==", ["get", "kind"], "blockade"],
        paint: { "line-width": 30, "line-offset": -13, "line-opacity": 0 },
      });
      this.map.addLayer({
        id: "lines-label",
        type: "symbol",
        source: "lines",
        filter: ["==", ["get", "name"], ""],
        layout: {
          "text-field": ["upcase", ["get", "name"]],
          "text-font": ["Noto Sans Bold"],
          "text-offset": [0, 1],
          "text-anchor": "top",
          "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4.5,
            9,
            7,
            12,
            10,
            18,
          ],
          "text-letter-spacing": 0.15,
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: {
          "text-color": ACTIVE.text,
          "text-opacity": 0,
          "text-opacity-transition": { duration: FOCUS_MS, delay: 0 },
          "text-halo-color": ACTIVE.halo,
          "text-halo-width": 1.6,
        },
      });
      this.map.addSource("zones", {
        type: "geojson",
        data: this.zoneGeojson(),
      });
      this.map.addLayer({
        id: "zones",
        type: "fill",
        source: "zones",
        filter: ["==", ["get", "kind"], "polygon"],
        paint: { "fill-color": ACTIVE.down, "fill-opacity": 0.14 },
      });
      this.map.addLayer({
        id: "zones-edge",
        type: "line",
        source: "zones",
        filter: ["==", ["get", "kind"], "polygon"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ACTIVE.down,
          "line-width": ["interpolate", ["linear"], ["zoom"], 4, 1.5, 8, 3],
          "line-opacity": 0.85,
          "line-dasharray": [2, 2],
        },
      });
      this.map.addLayer({
        id: "zones-glow",
        type: "fill",
        source: "zones",
        filter: ["in", ["get", "name"], ["literal", []]],
        paint: { "fill-color": ACTIVE.down, "fill-opacity": 0 },
      });
      this.map.addLayer({
        id: "zones-glow-edge",
        type: "line",
        source: "zones",
        filter: ["in", ["get", "name"], ["literal", []]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ACTIVE.down,
          "line-width": ["interpolate", ["linear"], ["zoom"], 4, 2.2, 8, 4],
          "line-opacity": 0,
          "line-dasharray": [2, 2],
        },
      });
      this.map.addLayer({
        id: "zones-focus-edge",
        type: "line",
        source: "zones",
        filter: ["==", ["get", "name"], ""],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ACTIVE.text,
          "line-width": ["interpolate", ["linear"], ["zoom"], 4, 2.2, 8, 4],
          "line-opacity": 0,
          "line-opacity-transition": { duration: FOCUS_MS, delay: 0 },
          "line-dasharray": [2, 2],
        },
      });
      this.map.addLayer({
        id: "zones-label",
        type: "symbol",
        source: "zones",
        filter: ["==", ["get", "name"], ""],
        layout: {
          "text-field": [
            "upcase",
            [
              "concat",
              ["get", "name"],
              "\nDECLARED BY ",
              ["get", "declared_by"],
            ],
          ],
          "text-font": ["Noto Sans Bold"],
          "text-line-height": 1.2,
          "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4.5,
            9,
            7,
            12,
            10,
            18,
          ],
          "text-letter-spacing": 0.15,
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: {
          "text-color": ACTIVE.text,
          "text-opacity": 0,
          "text-opacity-transition": { duration: FOCUS_MS, delay: 0 },
          "text-halo-color": ACTIVE.halo,
          "text-halo-width": 1.6,
        },
      });
      this.map.on("mousemove", (e) => {
        const [line, zone] = standingHover(
          this.map.queryRenderedFeatures(e.point, {
            layers: ["lines-hit", "zones"],
          }),
        );
        this.focusStanding("lines", line);
        this.focusStanding("zones", zone);
      });
      this.map.getCanvas().addEventListener("mouseleave", () => {
        this.focusStanding("lines", "");
        this.focusStanding("zones", "");
      });
      this.map.addImage("vessel-tanker", this.vessel(ACTIVE.accent), {
        pixelRatio: 2,
      });
      this.map.addImage("vessel-ship", this.vessel(ACTIVE.muted), {
        pixelRatio: 2,
      });
      this.map.addSource("vessels", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      this.map.addLayer({
        id: "vessels",
        type: "symbol",
        source: "vessels",
        layout: {
          "icon-image": ["concat", "vessel-", ["get", "type"]],
          "icon-rotate": ["get", "heading"],
          "icon-rotation-alignment": "map",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "icon-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            0.7,
            7,
            1,
            10,
            1.4,
          ],
        },
      });
      if (!this.hideAircraft()) {
        this.map.addImage("aircraft", this.plane(ACTIVE.arc), {
          pixelRatio: 2,
        });
        this.map.addSource("aircraft", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        this.map.addLayer({
          id: "aircraft",
          type: "symbol",
          source: "aircraft",
          layout: {
            "icon-image": "aircraft",
            "icon-rotate": ["get", "track"],
            "icon-rotation-alignment": "map",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
            "icon-size": [
              "interpolate",
              ["linear"],
              ["zoom"],
              4,
              0.7,
              7,
              1,
              10,
              1.4,
            ],
          },
        });
      }
      this.map.addLayer({
        id: "arcs",
        type: "line",
        source: "arcs",
        filter: ["==", ["get", "part"], "piece"],
        layout: { "line-cap": "butt" },
        paint: {
          "line-color": ACTIVE.arc,
          "line-width": ["get", "width"],
          "line-opacity": ["get", "opacity"],
          "line-dasharray": [0, 4, 3],
        },
      });
      this.map.addLayer({
        id: "arcs-hover",
        type: "line",
        source: "arcs",
        filter: ["==", ["get", "part"], "whole"],
        paint: { "line-width": 14, "line-opacity": 0 },
      });
      this.map.addSource("ghost", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      this.map.addLayer({
        id: "ghost",
        type: "line",
        source: "ghost",
        layout: { "line-cap": "butt" },
        paint: {
          "line-color": ACTIVE.arc,
          "line-width": ["get", "width"],
          "line-opacity": ["*", 0.7, ["get", "opacity"]],
          "line-dasharray": [0, 4, 3],
        },
      });
      this.map.addSource("sorties", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      this.map.addLayer({
        id: "sorties",
        type: "line",
        source: "sorties",
        layout: { "line-cap": "butt" },
        paint: {
          "line-color": ACTIVE.text,
          "line-width": ["get", "width"],
          "line-opacity": ["get", "opacity"],
          "line-blur": 1.5,
        },
      });
      this.map.addSource("wakes", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      this.map.addLayer({
        id: "wakes",
        type: "line",
        source: "wakes",
        layout: { "line-cap": "round" },
        paint: {
          "line-color": ACTIVE.arc,
          "line-width": ["get", "width"],
          "line-opacity": ["get", "opacity"],
        },
      });
      this.map.addSource("trails", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      this.map.addLayer({
        id: "trails",
        type: "line",
        source: "trails",
        layout: { "line-cap": "round" },
        paint: {
          "line-color": ACTIVE.text,
          "line-width": 2,
          "line-opacity": 0.8,
          "line-blur": 1.5,
          "line-dasharray": [2, 2],
        },
      });
      this.map.addLayer({
        id: "flyers",
        type: "symbol",
        source: "flyers",
        layout: {
          "icon-image": ["concat", "flyer-", ["get", "kind"]],
          "icon-rotate": ["get", "bearing"],
          "icon-rotation-alignment": "map",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "icon-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            3,
            1,
            7,
            1.5,
            10,
            2.2,
          ],
          "text-field": ["get", "tally"],
          "text-font": ["Noto Sans Bold"],
          "text-size": 10,
          "text-offset": [1.1, 0],
          "text-anchor": "left",
          "text-allow-overlap": true,
          "text-ignore-placement": true,
          "text-optional": true,
        },
        paint: {
          "text-color": ACTIVE.text,
          "text-halo-color": ACTIVE.halo,
          "text-halo-width": 1.2,
          "icon-opacity": ["coalesce", ["get", "fade"], 1],
          "text-opacity": ["coalesce", ["get", "fade"], 1],
        },
      });
      this.map.addLayer({
        id: "sea",
        type: "symbol",
        source: "places",
        filter: ["==", ["get", "kind"], "sea"],
        layout: {
          "icon-image": ["concat", "sea-", ["get", "state"]],
          "symbol-sort-key": ["get", "priority"],
          "icon-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            0.9,
            7,
            1.15,
            10,
            1.6,
          ],
        },
      });
      const tokens = {
        id: "tokens",
        type: "symbol",
        source: "places",
        filter: tokensFilter(),
        layout: {
          "icon-image": ["concat", ["get", "kind"], "-", ["get", "state"]],
          "icon-allow-overlap": true,
          "text-field": ["upcase", ["get", "name"]],
          "text-font": [
            "case",
            ["==", ["get", "state"], "none"],
            ["literal", ["Noto Sans Regular"]],
            ["literal", ["Noto Sans Bold"]],
          ],
          "text-size": tokenTextSize(),
          "icon-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            0.9,
            7,
            1.15,
            10,
            1.6,
          ],
          "text-letter-spacing": 0.1,
          "text-anchor": "left",
          "text-offset": [0.9, 0],
          "text-optional": true,
          "symbol-sort-key": ["get", "priority"],
        },
        paint: {
          "text-color": [
            "case",
            ["==", ["get", "state"], "none"],
            ACTIVE.muted,
            ACTIVE.text,
          ],
          "text-halo-color": ACTIVE.halo,
          "text-halo-width": 1.2,
        },
      };
      this.map.addLayer(tokens);
      this.map.addLayer({
        ...tokens,
        id: "flash",
        filter: ["==", ["get", "state"], "flash"],
      });
      this.map.addLayer({
        id: "tokens-focus",
        type: "symbol",
        source: "places",
        filter: ["==", ["get", "name"], ""],
        layout: {
          ...tokens.layout,
          "icon-image": "",
          "text-font": ["literal", ["Noto Sans Bold"]],
          "text-allow-overlap": true,
          "text-ignore-placement": true,
          "text-optional": false,
        },
        paint: {
          "text-color": ACTIVE.text,
          "text-halo-color": ACTIVE.halo,
          "text-halo-width": 1.6,
          "text-opacity": 0,
          "text-opacity-transition": { duration: FOCUS_MS, delay: 0 },
        },
      });
      this.map.addLayer(
        {
          id: "borders-focus",
          type: "line",
          source: "countries",
          filter: ["==", ["get", "name"], ""],
          paint: {
            "line-color": ACTIVE.text,
            "line-width": 2.2,
            "line-opacity": 0,
            "line-opacity-transition": { duration: FOCUS_MS, delay: 0 },
          },
        },
        "tokens",
      );
      this.map.addLayer(this.countryFocusLayer());
      this.map.addSource("pulse", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      this.map.addLayer({
        id: "pulse",
        type: "circle",
        source: "pulse",
        paint: {
          "circle-color": ACTIVE.arc,
          "circle-opacity": 0.12,
          "circle-radius": 12,
          "circle-stroke-color": ACTIVE.arc,
          "circle-stroke-width": 2,
          "circle-stroke-opacity": 0.9,
          "circle-pitch-alignment": "map",
        },
      });
      GLYPH_LAYERS.forEach((id) => {
        if (this.map.getLayer(id)) this.map.moveLayer(id);
      });
      this.hit();
      this.syncScheme();
      if (this.linkedId) {
        this.focus(this.linkedId);
        this.linkedId = null;
      }
      const idOf = (f) =>
        f.properties.id ??
        this.closures.find((c) => c.name === f.properties.name)?.id ??
        this.outages.find((o) => o.name === f.properties.name)?.id;
      this.eta = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 14,
        className: "civ-eta",
        maxWidth: "none",
      });
      this.map.on("mousemove", "flyers", (e) =>
        this.tag(e.features[0], e.lngLat),
      );
      this.map.on("mouseleave", "flyers", () => this.eta.remove());
      ["airspace", "airspace-planes"].forEach((layer) => {
        this.map.on("mousemove", layer, (e) =>
          this.tagClosure(e.features[0].properties.name, e.lngLat),
        );
        this.map.on("mouseleave", layer, () => this.eta.remove());
      });
      ["outage", "outage-glyphs", "outage-waters"].forEach((layer) => {
        this.map.on("mousemove", layer, (e) =>
          this.tagOutage(e.features[0].properties.name, e.lngLat),
        );
        this.map.on("mouseleave", layer, () => this.eta.remove());
      });
      this.map.on("mousemove", "vessels", (e) =>
        this.tagVessel(e.features[0], e.lngLat),
      );
      this.map.on("mouseleave", "vessels", () => this.eta.remove());
      if (!this.hideAircraft()) {
        this.map.on("mousemove", "aircraft", (e) =>
          this.tagAircraft(e.features[0], e.lngLat),
        );
        this.map.on("mouseleave", "aircraft", () => this.eta.remove());
      }
      const hoverLayers = [
        "arcs-hover",
        "sea",
        "tokens",
        "flash",
        "airspace-planes",
        "airspace",
        "outage",
        "outage-glyphs",
        "outage-waters",
        "defense-core",
        "defense-region",
        "defense-region-edge",
        "defense-region-glyph",
        "outbreak",
        "launches",
        "alerts",
        "flyers",
      ];
      this.pointLayers = new Set(hoverLayers);
      hoverLayers.forEach((layer) => {
        const area =
          layer === "defense-region" ||
          layer === "defense-region-edge" ||
          layer === "airspace";
        const under = (e) =>
          area &&
          this.map
            .queryRenderedFeatures(e.point)
            .some(
              (f) =>
                !f.layer.id.startsWith("defense-region") &&
                f.layer.id !== "airspace" &&
                this.pointLayers.has(f.layer.id) &&
                idOf(f) != null,
            );
        this.map.on("mousemove", layer, (e) => {
          if (!under(e)) this.point(idOf(e.features[0]));
        });
        this.map.on("mouseleave", layer, () => this.point(null));
        this.map.on("click", layer, (e) => {
          if (!under(e)) this.point(idOf(e.features[0]));
        });
      });
      if (!this.boardOpens) this.announceOpened();
      this.breathe = this.breathe.bind(this);
      this.raf = requestAnimationFrame(this.breathe);
    });
    this.onFrameLoad = () => {
      this.hit();
      this.syncScheme();
      this.locked = readLock();
      this.syncLock();
      this.syncRows();
      this.syncWireCount();
    };
    this.onRowOver = (e) => this.rowOver(e);
    this.onRowOut = (e) => this.rowOut(e);
    this.onKey = (e) => this.key(e);
    this.element.addEventListener("keydown", this.onKey);
    this.element.addEventListener("mouseover", this.onRowOver);
    this.element.addEventListener("mouseout", this.onRowOut);
    this.onMediaClick = (event) => {
      const button = event.target.closest(".wire-media");
      if (!button) return;
      this.showMedia(button);
    };
    this.onLockClick = (event) => {
      if (event.target.closest(".civ-lock")) this.toggleLock();
      if (event.target.closest(".civ-wire-close")) this.toggleWire(false);
    };
    this.element.addEventListener("click", this.onMediaClick);
    this.element.addEventListener("click", this.onLockClick);
    this.sorties = {};
    this.onMessage = (e) => {
      if (e.origin !== location.origin) return;
      const action = soundAction(e.data);
      if (!action) return;
      if ("replay" in action) this.replay(action.replay);
      else if ("replayBoom" in action) {
        if (action.replayBoom !== this.pendingBoom) return;
        this.pendingBoom = null;
        this.boomFor(action.replayBoom);
      } else if ("sortie" in action) {
        if (action.sortie === this.pendingSortie) this.pendingSortie = null;
        this.sortie(action.sortie, action.duration);
      } else this.boomFor(action.boom);
    };
    window.addEventListener("message", this.onMessage);
    this.element.addEventListener("wire:landed", this.onFrameLoad);
  }

  announceOpened() {
    if (this.opened) return;
    this.opened = true;
    this.element.dataset.mapOpened = "true";
    this.element.dispatchEvent(new CustomEvent(MAP_OPENED_EVENT));
  }

  foldCredit() {
    const credit = this.canvasTarget.querySelector(".maplibregl-ctrl-attrib");
    if (credit) {
      credit.removeAttribute("open");
      credit.classList.remove("maplibregl-compact-show");
    }
    this.canvasTarget.classList.add("credit-folded");
  }

  addFlagLayers() {
    const emptySource = () => ({
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    this.map.addSource("flags", emptySource());
    this.map.addSource("flag-outlines", emptySource());
    this.map.addLayer({
      id: "flag-hit",
      type: "fill",
      source: "flags",
      paint: { "fill-opacity": 0 },
    });
    this.map.addLayer({
      id: "flag",
      type: "fill",
      source: "flags",
      filter: ["==", ["get", "name"], ""],
      paint: { "fill-color": ["get", "color"], "fill-opacity": 0.28 },
    });
    this.map.addLayer({
      id: "flag-outline",
      type: "line",
      source: "flag-outlines",
      filter: ["==", ["get", "name"], ""],
      layout: { "line-join": "round" },
      paint: {
        "line-color": ACTIVE.text,
        "line-width": 2.2,
        "line-opacity": 0,
        "line-opacity-transition": { duration: FOCUS_MS, delay: 0 },
      },
    });
    [
      "outage",
      "outage-edge",
      "outage-waters",
      "outage-waters-edge",
      "outage-glyphs",
      "airspace",
      "airspace-edge",
      "airspace-planes",
      "traffic-box",
      "traffic-box-edge",
      "traffic-box-planes",
    ].forEach((l) => {
      if (this.map.getLayer(l)) this.map.moveLayer(l);
    });
    this.map.moveLayer("countries");
    this.map.moveLayer("countries-wide");
    this.map.moveLayer("regions");
    this.map.addLayer(
      {
        id: "flag-focus",
        type: "fill",
        source: "flags",
        filter: ["==", ["get", "name"], ""],
        paint: {
          "fill-color": ["get", "color"],
          "fill-opacity": 0,
          "fill-opacity-transition": { duration: FOCUS_MS, delay: 0 },
        },
      },
      "flag",
    );
    this.loadFlags();
  }

  loadFlags() {
    fetch(`/maps/flags.geojson?v=${this.stampValue}`)
      .then((r) => r.json())
      .then((geo) => {
        const features = geo.features ?? [];
        this.map.getSource("flags")?.setData({
          type: "FeatureCollection",
          features: flagShapes(features),
        });
        this.map.getSource("flag-outlines")?.setData({
          type: "FeatureCollection",
          features: countryOutlines(features),
        });
      })
      .catch(() => {});
  }

  disconnect() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.replayTimer);
    this.clearMedia();
    this.element.removeEventListener("wire:landed", this.onFrameLoad);
    window.removeEventListener("message", this.onMessage);
    this.element.removeEventListener("mouseover", this.onRowOver);
    this.element.removeEventListener("keydown", this.onKey);
    this.element.removeEventListener("mouseout", this.onRowOut);
    if (this.onMediaClick)
      this.element.removeEventListener("click", this.onMediaClick);
    if (this.onLockClick)
      this.element.removeEventListener("click", this.onLockClick);
    this.map?.remove();
  }

  get situation() {
    return this.situationValue ?? ALL;
  }

  get frames() {
    return this.framesValue ?? [];
  }

  items(target) {
    if (!target?.textContent) return [];
    try {
      return itemsFor(JSON.parse(target.textContent), this.situation);
    } catch {
      return [];
    }
  }

  mine(list) {
    return itemsFor(list ?? [], this.situation);
  }

  watersGeojson() {
    return {
      type: "FeatureCollection",
      features: this.mine(this.watersValue).map((w) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [w.lng, w.lat] },
        properties: { name: w.name, situation: w.situation ?? ALL },
      })),
    };
  }

  linesGeojson() {
    return {
      type: "FeatureCollection",
      features: this.mine(this.linesValue).flatMap((l) => [
        {
          type: "Feature",
          geometry: { type: "LineString", coordinates: l.points },
          properties: {
            name: l.name,
            kind: l.kind,
            situation: l.situation ?? ALL,
          },
        },
        {
          type: "Feature",
          geometry: {
            type: "Point",
            coordinates: l.points[Math.floor(l.points.length / 2)],
          },
          properties: {
            name: l.name,
            kind: "label",
            situation: l.situation ?? ALL,
          },
        },
      ]),
    };
  }

  keyPanels() {
    return this.hasStatsPanelTarget ? this.statsPanelTargets : [];
  }

  keyPanel() {
    return (
      this.keyPanels().find(
        (panel) => (panel.dataset.situation ?? "") === this.situation,
      ) ?? null
    );
  }

  paintPanels() {
    const active = this.keyPanel();
    for (const panel of this.keyPanels())
      panel.toggleAttribute("hidden", panel !== active || !this.keyOpen);
  }

  paintSituation() {
    const frame =
      this.frames.find((one) => one.key === this.situation) ?? this.frames[0];
    if (!frame) return;
    if (this.hasSituationLabelTarget)
      this.situationLabelTarget.textContent = frame.label;
    if (this.hasSituationChipTarget)
      this.situationChipTarget.setAttribute(
        "aria-label",
        `Filter the map and the wire: ${frame.name}`,
      );
    if (this.hasHeroTarget) this.heroTarget.textContent = frame.name;
    if (this.hasStatsChipTarget)
      this.statsChipTarget.setAttribute(
        "aria-label",
        `Open the panel: ${frame.stats ? "oil stats and " : ""}the legend`,
      );
    if (frame.wind !== null)
      this.element.style.setProperty("--wind", `${frame.wind}deg`);
  }

  syncRows() {
    for (const row of this.element.querySelectorAll(
      ".civ-wire [data-situation]",
    )) {
      row.classList.toggle(
        "map-off",
        !keeps(this.situation, row.dataset.situation),
      );
    }
  }

  frameNow() {
    return frameFor(
      this.frames,
      this.situation,
      this.boundsValue,
      this.columnValue,
    );
  }

  goToFrame() {
    this.moveToFrame(this.reduceMotion ? 0 : 900);
  }

  moveToFrame(duration) {
    const frame = this.frameNow();
    if (frame.bounds)
      return this.map.fitBounds(frame.bounds.flat(), {
        padding: this.fit(),
        duration,
      });
    if (frame.center)
      return this.map.flyTo({
        center: frame.center,
        zoom: frame.zoom,
        offset: this.offset(),
        duration,
        essential: true,
      });
  }

  cycleSituation() {
    const keys = this.frames.map((frame) => frame.key);
    if (keys.length === 0) return;
    this.situationValue = nextSituation(keys, this.situation);
    this.applySituation();
  }

  applySituation() {
    if (!this.map) return;
    this.syncScheme();
    this.paintSituation();
    this.syncRows();
    this.paintPanels();
    this.syncWireCount();
    this.goToFrame();
    for (const source of ["waters", "lines", "zones"])
      if (this.map.getSource(source))
        this.map
          .getSource(source)
          .setData(
            source === "waters"
              ? this.watersGeojson()
              : source === "lines"
                ? this.linesGeojson()
                : this.zoneGeojson(),
          );
    this.hit();
    this.element.dispatchEvent(new CustomEvent("map:situation"));
  }

  get hits() {
    return this.items(this.hitsTarget);
  }

  get heat() {
    return this.hasHeatTarget
      ? heatFor(JSON.parse(this.heatTarget.textContent || "[]"), this.situation)
      : [];
  }

  geojson() {
    const hits = this.hits.filter((h) => !h.retold);
    const byName = Object.fromEntries(
      hits.filter((h) => !h.sea).map((h) => [h.name, h]),
    );
    const active = new Set();
    for (const h of hits) if (!h.sea) active.add(h.name);
    for (const l of this.launches) if (l.live) active.add(l.name);
    for (const a of this.alerts) if (a.live) active.add(a.name);
    for (const a of this.arcs) {
      if (a.target) active.add(a.target);
      if (a.site) active.add(a.site);
      for (const spot of [a.from, a.to]) if (spot) active.add(spot.join(","));
    }
    for (const [lng, lat] of this.heat) active.add([lng, lat].join(","));
    for (const l of this.loiters || []) if (l.place) active.add(l.place);
    const places = this.mine(this.placesValue).map((p) => {
      const h = byName[p.name];
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates: [p.lng, p.lat] },
        properties: {
          name: p.name,
          kind: p.kind,
          state: h?.state || "none",
          title: h?.title || "",
          id: h?.id || null,
          priority: h ? 0 : (p.priority ?? PRIORITY[p.kind]),
          active: active.has(p.name) || active.has([p.lng, p.lat].join(",")),
        },
      };
    });
    const sea = hits
      .filter((h) => h.sea || h.vessel_count > 0)
      .map((h) => ({
        type: "Feature",
        id: h.key,
        geometry: { type: "Point", coordinates: [h.lng, h.lat] },
        properties: {
          name: h.sea ? "" : h.name,
          kind: "sea",
          state: h.state,
          title: h.title,
          id: h.id,
          priority: 0,
          phase: h.phase || 0,
          vessel_count: h.vessel_count || 0,
        },
      }));
    return { type: "FeatureCollection", features: [...places, ...sea] };
  }

  heatGeojson() {
    return {
      type: "FeatureCollection",
      features: this.heat.flatMap(([lng, lat, weight], i) =>
        scatter(lng, lat, weight, i),
      ),
    };
  }

  hit() {
    if (!this.map.getLayer("flyers")) return;
    this.map.getSource("places").setData(this.geojson());
    this.map.getSource("arcs").setData(this.arcsGeojson());
    this.map.getSource("heat").setData(this.heatGeojson());

    this.smokeOver(this.hits);
    const names = this.closures.map((c) => c.name);
    const closed = this.closures
      .filter((c) => c.state === "closed")
      .map((c) => c.name);
    const tint = [
      "case",
      ["in", ["get", "name"], ["literal", closed]],
      ACTIVE.down,
      ACTIVE.orange,
    ];
    this.map.setFilter("airspace", ["in", ["get", "name"], ["literal", names]]);
    this.map.setFilter("airspace-edge", [
      "in",
      ["get", "name"],
      ["literal", names],
    ]);
    this.map.setPaintProperty("airspace", "fill-color", tint);
    this.map.setPaintProperty("airspace-edge", "line-color", tint);
    this.map.getSource("closures").setData(this.closuresGeojson());
    const outageNames = this.outages
      .filter((o) => !o.waters)
      .map((o) => o.name);
    const waterNames = this.outages.filter((o) => o.waters).map((o) => o.name);
    this.map.setFilter("outage", [
      "in",
      ["get", "name"],
      ["literal", outageNames],
    ]);
    this.map.setFilter("outage-edge", [
      "in",
      ["get", "name"],
      ["literal", outageNames],
    ]);
    this.map.setFilter("outage-waters", [
      "in",
      ["get", "name"],
      ["literal", waterNames],
    ]);
    this.map.setFilter("outage-waters-edge", [
      "in",
      ["get", "name"],
      ["literal", waterNames],
    ]);
    this.map.getSource("outages").setData(this.outagesGeojson());
    this.map.getSource("outage-waters").setData(this.outageWatersGeojson());
    this.map.getSource("defenses").setData(this.defensesGeojson());
    this.map
      .getSource("defense-regions")
      ?.setData(this.defenseRegionsGeojson());
    this.map.getSource("outbreaks")?.setData(this.outbreaksGeojson());
    this.map.getSource("launches").setData(this.launchesGeojson());
    this.map.getSource("moves")?.setData(this.movesGeojson());
    this.map.getSource("alerts").setData(this.alertsGeojson());
    this.map.getSource("vessels").setData(this.vesselsGeojson());
    if (this.map.getSource("aircraft"))
      this.map.getSource("aircraft").setData(this.aircraftGeojson());
    this.trafficChip();
    this.glowZones();
  }

  glowZones() {
    const zoneNames = [
      ...new Set([
        ...this.zones.filter((z) => z.live).map((z) => z.name),
        ...(this.zoneHover || []),
      ]),
    ];
    this.map.setFilter("zones-glow", [
      "in",
      ["get", "name"],
      ["literal", zoneNames],
    ]);
    this.map.setFilter("zones-glow-edge", [
      "in",
      ["get", "name"],
      ["literal", zoneNames],
    ]);
    if (this.reduceMotion) {
      this.map.setPaintProperty(
        "zones-glow",
        "fill-opacity",
        zoneNames.length ? 0.18 : 0,
      );
      this.map.setPaintProperty(
        "zones-glow-edge",
        "line-opacity",
        zoneNames.length ? 0.7 : 0,
      );
    }
  }

  sunPlace() {
    const place = this.sunValue?.[this.situation];
    return place ? { lat: place[0], lng: place[1] } : this.sunFallback;
  }

  syncScheme() {
    const place = this.sunPlace();
    const name =
      this.pinnedScheme() || scheme(new Date(), place.lat, place.lng);
    this.element.dataset.scheme = name;
    this.element.style.setProperty("--smoke", SMOKE[name]);
    if (name !== this.schemeName) this.recolor(name);
    this.markScheme();
    this.applyScheme(name);
  }

  applyScheme(name) {
    if (this.hasSchemeIndicatorTarget)
      applySchemeIndicator(this.schemeIndicatorTarget, name);
    const label = this.element?.querySelector?.("[data-scheme-label]");
    if (label)
      label.textContent = `${this.pinnedScheme() ? "" : "AUTO → "}${name.toUpperCase()}`;
  }

  pickScheme(event) {
    const name = event.params.name;
    try {
      name === "auto"
        ? localStorage.removeItem(SCHEME_KEY)
        : localStorage.setItem(SCHEME_KEY, name);
    } catch {}
    this.syncScheme();
  }

  pinnedScheme() {
    if (this.embedValue || !this.hasSchemesTarget) return null;
    try {
      const v = localStorage.getItem(SCHEME_KEY);
      return v in SCHEMES ? v : null;
    } catch {
      return null;
    }
  }

  markScheme() {
    if (!this.hasSchemesTarget) return;
    const pinned = this.pinnedScheme() || "auto";
    this.schemesTarget
      .querySelectorAll("button")
      .forEach(
        (b) => void b.classList.toggle("on", b.dataset.mapNameParam === pinned),
      );
  }

  recolor(name) {
    const c = SCHEMES[name];
    this.schemeName = name;
    ACTIVE = c;
    const ms = this.reduceMotion ? 0 : 250;
    const ease = (layer, prop, value) => {
      if (!this.map.getLayer(layer)) return;
      this.map.setPaintProperty(layer, `${prop}-transition`, {
        duration: ms,
        delay: 0,
      });
      this.map.setPaintProperty(layer, prop, value);
    };
    ease("bg", "background-color", c.land);
    ease("water", "fill-color", c.water);
    ease("waterway", "line-color", c.water);
    ease("borders", "line-color", c.border);
    ease("borders-disputed", "line-color", c.border);
    ease("countries", "text-color", c.muted);
    ease("countries", "text-halo-color", c.land);
    ease("countries-wide", "text-color", c.muted);
    ease("countries-wide", "text-halo-color", c.land);
    ease("regions", "text-color", c.muted);
    ease("regions", "text-halo-color", c.land);
    ease("waters", "text-color", c.muted);
    ["defense-ring-a", "defense-ring-b"].forEach(
      (id) => void ease(id, "circle-stroke-color", c.text),
    );
    ease("defense-core", "circle-color", c.bg);
    ease("defense-core", "circle-stroke-color", c.text);
    ease("defense-region", "fill-color", c.text);
    ease("defense-region-edge", "line-color", c.text);
    ease("launches", "circle-stroke-color", c.text);
    ease("flag-outline", "line-color", c.text);
    ease("sorties", "line-color", c.text);
    ease("trails", "line-color", c.text);
    ease("arcs", "line-color", c.arc);
    ease("wakes", "line-color", c.arc);
    ease("ghost", "line-color", c.arc);
    ease("pulse", "circle-color", c.arc);
    ease("pulse", "circle-stroke-color", c.arc);
    ease("move-pins", "circle-color", c.bg);
    ease("move-pins", "circle-stroke-color", c.accent);
    ease("move-pins-label", "text-color", c.text);
    ease("move-pins-label", "text-halo-color", c.halo);
    ease("flyers", "text-color", c.text);
    ease("flyers", "text-halo-color", c.halo);
    ease("airspace-planes", "text-halo-color", c.halo);
    ease("traffic-box-planes", "text-halo-color", c.halo);
    ease("lines", "line-color", c.text);
    ease("lines-label", "text-color", c.text);
    ease("lines-label", "text-halo-color", c.halo);
    ease("outage", "fill-color", c.muted);
    ease("outage-edge", "line-color", c.muted);
    ease("outage-waters", "fill-color", c.muted);
    ease("outage-waters-edge", "line-color", c.muted);
    ease("zones", "fill-color", c.down);
    ease("zones-edge", "line-color", c.down);
    ease("zones-glow", "fill-color", c.down);
    ease("zones-glow-edge", "line-color", c.down);
    ease("lines-focus", "line-color", c.text);
    ease("zones-focus-edge", "line-color", c.text);
    ease("zones-label", "text-color", c.text);
    ease("zones-label", "text-halo-color", c.halo);
    const tokensPaint = [
      "case",
      ["==", ["get", "state"], "none"],
      c.muted,
      c.text,
    ];
    ease("tokens", "text-color", tokensPaint);
    ease("tokens", "text-halo-color", c.halo);
    ease("flash", "text-color", tokensPaint);
    ease("flash", "text-halo-color", c.halo);
    ease("tokens-focus", "text-color", c.text);
    ease("tokens-focus", "text-halo-color", c.halo);
    ease("countries-focus", "text-color", c.text);
    ease("countries-focus", "text-halo-color", c.halo);
    ease("borders-focus", "line-color", c.text);
    KINDS.forEach(
      (kind) =>
        void STATES.forEach((state) => {
          const id = `${kind}-${state}`;
          if (this.map.hasImage(id))
            this.map.updateImage(id, this.glyph(kind, state));
        }),
    );
    FLYER_KINDS.forEach((kind) => {
      const id = `flyer-${kind}`;
      if (this.map.hasImage(id)) this.map.updateImage(id, this.flyer(kind));
    });
    if (this.map.hasImage("vessel-tanker"))
      this.map.updateImage("vessel-tanker", this.vessel(c.accent));
    if (this.map.hasImage("vessel-ship"))
      this.map.updateImage("vessel-ship", this.vessel(c.muted));
    this.constructor.OUTAGE_FAMILIES.forEach((family) => {
      const id = `outage-${family}`;
      if (this.map.hasImage(id))
        this.map.updateImage(id, this.outageGlyph(family));
    });
    if (this.map.hasImage("aircraft"))
      this.map.updateImage("aircraft", this.plane(c.arc));
    if (this.map.hasImage("truck"))
      this.map.updateImage("truck", this.truck(c.accent, c.bg));
    if (this.map.hasImage("shield"))
      this.map.updateImage("shield", this.shieldGlyph(c.text));
  }

  get alerts() {
    return this.items(this.alertsTarget);
  }

  alertsGeojson() {
    return {
      type: "FeatureCollection",
      features: this.alerts.map((a) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [a.lng, a.lat] },
        properties: { name: a.name, id: a.id, title: a.title, live: a.live },
      })),
    };
  }
  get launches() {
    return this.items(this.launchesTarget);
  }

  launchesGeojson() {
    return {
      type: "FeatureCollection",
      features: this.launches.map((l) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [l.lng, l.lat] },
        properties: { name: l.name, id: l.id, title: l.title, live: l.live },
      })),
    };
  }

  get vessels() {
    return this.items(this.vesselsTarget);
  }

  vesselsGeojson() {
    return {
      type: "FeatureCollection",
      features: this.vessels.map((v) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [v.lng, v.lat] },
        properties: {
          mmsi: v.mmsi,
          name: v.name || "",
          type: v.type,
          heading: v.heading ?? 0,
          speed: v.speed ?? null,
        },
      })),
    };
  }

  get aircraft() {
    return this.items(this.aircraftTarget);
  }

  aircraftGeojson() {
    return {
      type: "FeatureCollection",
      features: this.aircraft.map((a) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [a.lng, a.lat] },
        properties: {
          hex: a.hex,
          type: a.type || "",
          registration: a.registration || "",
          alt: a.alt ?? null,
          gs: a.gs ?? null,
          track: a.track ?? 0,
        },
      })),
    };
  }

  get traffic() {
    if (!this.hasTrafficTarget) return null;
    try {
      return (
        JSON.parse(this.trafficTarget.textContent || "{}")[this.situation] ??
        null
      );
    } catch {
      return null;
    }
  }

  hideAircraft() {
    return this.embedValue && window.matchMedia("(max-width: 800px)").matches;
  }

  trafficChip() {
    if (!this.hasTrafficChipTarget) return;
    const t = this.traffic;
    if (!t) {
      this.trafficChipTarget.setAttribute("hidden", "");
      if (this.map?.getSource("traffic-box"))
        this.map
          .getSource("traffic-box")
          .setData({ type: "FeatureCollection", features: [] });
      return;
    }
    this.trafficChipTarget.removeAttribute("hidden");
    const empty = t.state === "empty";
    const chip = this.trafficChipTarget,
      n = t.count ?? 0;
    chip.textContent = `AIRLINERS ALOFT ${n}${empty ? " · EMPTY" : ""}`;
    const b = t.box || {};
    chip.dataset.tip = `${n} airliners above ${Number(b.floor ?? 0).toLocaleString("en-US")} ft within ${Math.round(b.nm ?? 0)} nautical miles of ${b.around ?? "the map"}, the ring on the map. When this falls to nothing, the airspace has emptied.`;
    this.trafficChipTarget.classList.toggle("empty", empty);
    if (this.map.getSource("traffic-box"))
      this.map.getSource("traffic-box").setData(this.trafficBoxGeojson(empty));
    if (this.map.getLayer("traffic-box")) {
      this.map.setPaintProperty("traffic-box", "fill-color", ACTIVE.orange);
      this.map.setPaintProperty(
        "traffic-box-edge",
        "line-color",
        ACTIVE.orange,
      );
      this.map.setPaintProperty(
        "traffic-box-planes",
        "text-color",
        ACTIVE.orange,
      );
      this.map.setPaintProperty(
        "traffic-box-planes",
        "text-halo-color",
        ACTIVE.halo,
      );
    }
  }

  showRadius() {
    const b = this.traffic?.box;
    if (!b || !this.map) return;
    if (!this.map.getSource("traffic-radius")) {
      this.map.addSource("traffic-radius", {
        type: "geojson",
        data: this.radiusGeojson(b),
      });
      this.map.addLayer({
        id: "traffic-radius",
        type: "line",
        source: "traffic-radius",
        paint: {
          "line-color": ACTIVE.text,
          "line-opacity": 0.7,
          "line-width": 1.5,
          "line-dasharray": [4, 3],
        },
      });
    } else {
      this.map.getSource("traffic-radius").setData(this.radiusGeojson(b));
      this.map.setPaintProperty("traffic-radius", "line-color", ACTIVE.text);
      this.map.setLayoutProperty("traffic-radius", "visibility", "visible");
    }
  }

  hideRadius() {
    if (this.map?.getLayer("traffic-radius"))
      this.map.setLayoutProperty("traffic-radius", "visibility", "none");
  }

  radiusGeojson({ lat, lng, nm }) {
    const km = nm * 1.852,
      R = 6371,
      d = km / R,
      r = Math.PI / 180;
    const lat1 = lat * r,
      lng1 = lng * r,
      ring = [];
    for (let i = 0; i <= 72; i++) {
      const brg = (i / 72) * 2 * Math.PI;
      const lat2 = Math.asin(
        Math.sin(lat1) * Math.cos(d) +
          Math.cos(lat1) * Math.sin(d) * Math.cos(brg),
      );
      const lng2 =
        lng1 +
        Math.atan2(
          Math.sin(brg) * Math.sin(d) * Math.cos(lat1),
          Math.cos(d) - Math.sin(lat1) * Math.sin(lat2),
        );
      ring.push([lng2 / r, lat2 / r]);
    }
    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: { type: "LineString", coordinates: ring },
          properties: {},
        },
      ],
    };
  }

  trafficBoxGeojson(empty) {
    if (!empty) return { type: "FeatureCollection", features: [] };
    const [[w, s], [e, n]] = this.boundsValue;
    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "Polygon",
            coordinates: [
              [
                [w, s],
                [e, s],
                [e, n],
                [w, n],
                [w, s],
              ],
            ],
          },
          properties: {},
        },
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [(w + e) / 2, (s + n) / 2] },
          properties: { label: true },
        },
      ],
    };
  }

  get closures() {
    return this.items(this.closuresTarget);
  }

  get defenses() {
    return this.items(this.defensesTarget);
  }

  defensesGeojson() {
    return {
      type: "FeatureCollection",
      features: this.defenses.map((d) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [d.lng, d.lat] },
        properties: { name: d.name, id: d.id, title: d.title },
      })),
    };
  }

  get defenseRegions() {
    return this.items(this.defenseRegionsTarget);
  }

  defenseRegionsGeojson() {
    const regions = this.defenseRegions;
    const features = [];
    for (const r of regions) {
      if (!r.polygon?.length) continue;
      for (const ring of r.polygon) {
        features.push({
          type: "Feature",
          geometry: { type: "Polygon", coordinates: [ring] },
          properties: {
            kind: "polygon",
            id: r.id,
            title: r.title,
            country: r.country,
          },
        });
      }
      if (r.center) {
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: r.center },
          properties: {
            kind: "glyph",
            id: r.id,
            title: r.title,
            country: r.country,
          },
        });
      }
    }
    return { type: "FeatureCollection", features };
  }

  get outbreaks() {
    return this.items(this.outbreaksTarget);
  }

  outbreaksGeojson() {
    const features = [];
    for (const o of this.outbreaks) {
      if (!o.polygon?.length) continue;
      const props = {
        id: o.id,
        title: o.title,
        name: (o.places || []).join(", "),
      };
      features.push({
        type: "Feature",
        geometry: { type: "Polygon", coordinates: [o.polygon] },
        properties: { kind: "polygon", ...props },
      });
      for (const [lng, lat, weight] of o.spots || [])
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [lng, lat] },
          properties: {
            kind: "spot",
            weight,
            scale: outbreakStainScale(lat),
            ...props,
          },
        });
    }
    return { type: "FeatureCollection", features };
  }

  shieldGlyph(color = ACTIVE.text) {
    const size = 48;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d");
    g.translate(size / 2, size / 2);
    g.scale(2, 2);
    g.lineJoin = "round";
    g.beginPath();
    g.moveTo(-9, -9.5);
    g.lineTo(9, -9.5);
    g.quadraticCurveTo(10, -9.5, 10, -8.5);
    g.lineTo(10, -1);
    g.quadraticCurveTo(10, 6.5, 0, 11);
    g.quadraticCurveTo(-10, 6.5, -10, -1);
    g.lineTo(-10, -8.5);
    g.quadraticCurveTo(-10, -9.5, -9, -9.5);
    g.closePath();
    g.globalAlpha = 0.25;
    g.fillStyle = color;
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = color;
    g.lineWidth = 1.4;
    g.stroke();
    g.save();
    g.translate(0, 0.5);
    g.scale(0.72, 0.72);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, -8);
    g.lineTo(1.6, -5);
    g.lineTo(1.6, -2);
    g.lineTo(8, 2);
    g.lineTo(8, 3.5);
    g.lineTo(1.6, 1.5);
    g.lineTo(1.2, 5.5);
    g.lineTo(3.5, 7);
    g.lineTo(3.5, 8);
    g.lineTo(0, 7);
    g.lineTo(-3.5, 8);
    g.lineTo(-3.5, 7);
    g.lineTo(-1.2, 5.5);
    g.lineTo(-1.6, 1.5);
    g.lineTo(-8, 3.5);
    g.lineTo(-8, 2);
    g.lineTo(-1.6, -2);
    g.lineTo(-1.6, -5);
    g.closePath();
    g.fill();
    g.restore();
    return g.getImageData(0, 0, size, size);
  }

  get zones() {
    return this.items(this.zonesTarget);
  }

  zoneAnchor(polygon) {
    const vertices = ringVertices(polygon);
    const n = vertices.length;
    return [
      vertices.reduce((t, p) => t + p[0], 0) / n,
      vertices.reduce((t, p) => t + p[1], 0) / n,
    ];
  }

  zoneGeojson() {
    return {
      type: "FeatureCollection",
      features: this.mine(this.zonesValue).flatMap((z) => {
        const anchor = this.zoneAnchor(z.polygon);
        return [
          {
            type: "Feature",
            geometry: { type: "Polygon", coordinates: [z.polygon] },
            properties: { name: z.name, kind: "polygon" },
          },
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: anchor },
            properties: {
              name: z.name,
              kind: "label",
              declared_by: z.declared_by,
            },
          },
        ];
      }),
    };
  }

  closuresGeojson() {
    return {
      type: "FeatureCollection",
      features: this.closures.map((c) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [c.lng, c.lat] },
        properties: { name: c.name, state: c.state, id: c.id, title: c.title },
      })),
    };
  }

  get outages() {
    return this.items(this.outagesTarget);
  }

  outagesGeojson() {
    const BOX = 135;
    const GLYPH = BOX * 1.05;
    const LIFT = BOX * 0.45;
    const seen = {};
    this.outages.forEach((o) => {
      seen[o.name] = (seen[o.name] || 0) + 1;
    });
    const placed = {};
    return {
      type: "FeatureCollection",
      features: this.outages.map((o) => {
        placed[o.name] = (placed[o.name] || 0) + 1;
        const i = placed[o.name];
        const offset = [(i - 1 - (seen[o.name] - 1) / 2) * GLYPH, -LIFT];
        const scale = Math.max(0.3, this.outageScale(o) / seen[o.name]);
        return {
          type: "Feature",
          geometry: { type: "Point", coordinates: [o.lng, o.lat] },
          properties: {
            name: o.name,
            family: o.family,
            state: o.state,
            id: o.id,
            title: o.title,
            until: o.until,
            scale,
            offset,
          },
        };
      }),
    };
  }

  span(points) {
    const lngs = points.map((p) => p[0]),
      lats = points.map((p) => p[1]);
    return Math.hypot(
      Math.max(...lngs) - Math.min(...lngs),
      Math.max(...lats) - Math.min(...lats),
    );
  }

  outageScale(o) {
    const ring = o.outline || (o.waters && [o.waters[0], o.waters[1]]);
    const span = ring ? this.span(ring) : this.spans?.[o.name];
    return span ? Math.min(1, Math.max(0.3, span / 24)) : 1;
  }

  outageWatersGeojson() {
    return {
      type: "FeatureCollection",
      features: this.outages
        .filter((o) => o.waters)
        .map((o) => ({
          type: "Feature",
          geometry: {
            type: "Polygon",
            coordinates: [
              o.outline
                ? (closedRing(o.outline) ?? o.outline)
                : [
                    [o.waters[0][0], o.waters[0][1]],
                    [o.waters[1][0], o.waters[0][1]],
                    [o.waters[1][0], o.waters[1][1]],
                    [o.waters[0][0], o.waters[1][1]],
                    [o.waters[0][0], o.waters[0][1]],
                  ],
            ],
          },
          properties: {
            name: o.name,
            family: o.family,
            state: o.state,
            id: o.id,
            until: o.until,
          },
        })),
    };
  }
  smokeOver(hits) {
    hits = hits.filter((h) => !h.retold);
    const keep = new Set();
    hits.forEach((h) => {
      const key = h.key;
      keep.add(key);
      let marker = this.smoke[key];
      if (!marker) {
        const el = document.createElement("div");
        el.className = "smoke";
        el.style.setProperty("--wind", `${this.windValue}deg`);
        el.innerHTML = Array.from(
          { length: 4 },
          (_, i) => `<i style="--i:${i}"></i>`,
        ).join("");
        marker = this.smoke[key] = new maplibregl.Marker({
          element: el,
          anchor: "bottom",
          offset: [0, -4],
        })
          .setLngLat([h.lng, h.lat])
          .addTo(this.map);
      }
      marker.getElement().classList.toggle("thin", h.state === "dim");
      marker.getElement().classList.toggle("faint", h.state === "day");
    });
    Object.keys(this.smoke).forEach((key) => {
      if (!keep.has(key)) {
        this.smoke[key].remove();
        delete this.smoke[key];
      }
    });
  }

  showMedia(button) {
    const { mediaUrl, mediaType } = button.dataset;
    this.clearMedia();
    const box = document.createElement("div");
    box.className = "civ-media";
    const media =
      mediaType === "video"
        ? Object.assign(document.createElement("video"), {
            src: mediaUrl,
            controls: true,
            autoplay: true,
            playsInline: true,
          })
        : Object.assign(document.createElement("img"), {
            src: mediaUrl,
            alt: "",
          });
    const backToLive = this.hasCornerTarget;
    const close = backToLive
      ? Object.assign(document.createElement("button"), {
          type: "button",
          className: "went-live",
          textContent: "◂ BACK TO LIVE",
        })
      : Object.assign(document.createElement("button"), {
          type: "button",
          className: "civ-media-close",
          textContent: "×",
          title: "Close (Esc)",
        });
    close.addEventListener("click", () => this.closeMedia(backToLive));
    box.append(media, close);
    this.canvasTarget.append(box);
    this.mediaBox = box;
    if (backToLive) this.cornerTarget.hidden = true;
    this.onEsc = (e) => {
      if (e.key === "Escape") this.closeMedia(backToLive);
    };
    document.addEventListener("keydown", this.onEsc);
  }

  closeMedia(backToLive) {
    this.clearMedia();
    if (backToLive) this.cornerTarget.hidden = false;
  }

  clearMedia() {
    this.mediaBox?.remove();
    this.mediaBox = null;
    if (this.onEsc) document.removeEventListener("keydown", this.onEsc);
  }

  centerOn(id) {
    let spots = [
      ...this.arcs
        .concat(this.landed)
        .filter((a) => a.id === id && !a.open)
        .map((a) => a.to),
      ...this.loiters.filter((l) => l.id === id).map((l) => [l.lng, l.lat]),
      ...this.hits
        .concat(this.alerts, this.launches, this.defenses)
        .filter((h) => h.id === id)
        .map((h) => [h.lng, h.lat]),
    ];
    this.zones
      .filter((z) => z.id === id)
      .forEach((z) => {
        const cfg = this.mine(this.zonesValue).find((x) => x.name === z.name);
        if (cfg) spots.push(this.zoneAnchor(cfg.polygon));
      });
    const li = this.element.querySelector(
      `.civ-wire li[data-headline-id="${id}"]`,
    );
    if (!spots.length && li?.dataset.lng)
      spots = [[Number(li.dataset.lng), Number(li.dataset.lat)]];
    if (spots.length)
      this.map.easeTo({
        center: [
          spots.reduce((t, p) => t + p[0], 0) / spots.length,
          spots.reduce((t, p) => t + p[1], 0) / spots.length,
        ],
        zoom: this.homeZoom(),
        offset: this.offset(),
        duration: this.reduceMotion ? 0 : 250,
      });
  }

  static FOCUSED = [
    "arcs",
    "arcs-hover",
    "flyers",
    "sorties",
    "trails",
    "defense-ring-a",
    "defense-ring-b",
    "defense-core",
    "launches",
    "alerts",
  ];
  focus(id, { pan = true } = {}) {
    if (this.replaying != null && id !== this.replaying) return;
    if (id === this.focused) return;
    this.focused = id;
    if (!this.map.getLayer?.("flyers")) return;
    this.baseFilters ||= Object.fromEntries(
      this.constructor.FOCUSED.map((l) => [l, this.map.getFilter(l) ?? null]),
    );
    this.constructor.FOCUSED.forEach((layer) => {
      const base = this.baseFilters[layer];
      if (id == null) {
        this.map.setFilter(layer, base);
        return;
      }
      const mine = ["==", ["get", "id"], id];
      this.map.setFilter(
        layer,
        base && !["launches", "alerts"].includes(layer)
          ? ["all", base, mine]
          : mine,
      );
    });
    const landed =
      id != null && !this.arcs.some((a) => a.id === id)
        ? this.landed.filter((a) => a.id === id)
        : [];
    this.ghost = landed.length ? { arcs: landed, start: Date.now() } : null;
    this.ghostPhase = null;
    if (!this.ghost) {
      this.ghostJets = [];
      this.map
        .getSource("ghost")
        .setData({ type: "FeatureCollection", features: [] });
    }
    if (id != null && pan) this.centerOn(id);
    this.spotlight(id);
    const mine = id != null ? this.outages.filter((o) => o.id === id) : [];
    const lit = mine.length > 0;
    const names = lit
      ? mine.map((o) => o.name)
      : this.outages.filter((o) => !o.waters).map((o) => o.name);
    const waters = lit
      ? mine.filter((o) => o.waters).map((o) => o.name)
      : this.outages.filter((o) => o.waters).map((o) => o.name);
    this.map.setFilter("outage", ["in", ["get", "name"], ["literal", names]]);
    this.map.setFilter("outage-edge", [
      "in",
      ["get", "name"],
      ["literal", names],
    ]);
    this.map.setFilter("outage-waters", [
      "in",
      ["get", "name"],
      ["literal", waters],
    ]);
    this.map.setFilter("outage-waters-edge", [
      "in",
      ["get", "name"],
      ["literal", waters],
    ]);
    this.map.setPaintProperty("outage", "fill-opacity", lit ? 0.3 : 0.14);
    this.map.setPaintProperty(
      "outage-waters",
      "fill-opacity",
      lit ? 0.3 : 0.14,
    );
    this.map.setPaintProperty(
      "outage-glyphs",
      "icon-opacity",
      lit ? ["case", ["==", ["get", "id"], id], 0.9, 0.22] : 0.22,
    );
    const still =
      id != null && !this.ghost && !this.arcs.some((a) => a.id === id)
        ? this.hits.filter((h) => h.id === id)
        : [];
    const pulse = still.map((h) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [h.lng, h.lat] },
      properties: { id: h.id },
    }));
    this.map
      .getSource("pulse")
      .setData({ type: "FeatureCollection", features: pulse });
    this.zoneHover = this.zones.filter((z) => z.id === id).map((z) => z.name);
    this.glowZones();
    this.focusStanding("zones", this.zoneHover[0] || "");
  }

  get landed() {
    return this.items(this.landedTarget);
  }

  spotlight(id) {
    if (!this.map.getLayer("tokens-focus")) return;
    const events =
      id == null
        ? []
        : [
            ...this.arcs
              .concat(this.landed)
              .filter((a) => a.id === id)
              .map((a) => (a.open ? a.site : a.target)),
            ...this.loiters.filter((l) => l.id === id).map((l) => l.place),
            ...this.hits
              .concat(this.alerts, this.launches, this.defenses)
              .filter((h) => h.id === id)
              .map((h) => h.name),
          ];
    let names = events;
    const li =
      id == null
        ? null
        : this.element.querySelector(`.civ-wire li[data-headline-id="${id}"]`);
    if (!names.length && li?.dataset.place) names = [li.dataset.place];
    names = [...new Set(names)];
    const on = names.length > 0 && !events.length;
    this.spotlit = on;
    if (on)
      this.map.setFilter("tokens-focus", [
        "in",
        ["get", "name"],
        ["literal", names],
      ]);
    this.fadeFocus("tokens-focus", "text-opacity", 1, on);
    this.focusCountry(names, on);
  }

  countryFocusLayer() {
    return {
      id: "countries-focus",
      type: "symbol",
      source: "omt",
      "source-layer": "place",
      filter: ["==", COUNTRY_NAME, ""],
      layout: {
        "text-field": COUNTRY_LABEL,
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 3, 12, 5, 16, 7, 26],
        "text-letter-spacing": 0.3,
        "text-transform": "uppercase",
        "text-allow-overlap": true,
        "text-ignore-placement": true,
      },
      paint: {
        "text-color": ACTIVE.text,
        "text-halo-color": ACTIVE.halo,
        "text-halo-width": 1.6,
        "text-opacity": 0,
        "text-opacity-transition": { duration: FOCUS_MS, delay: 0 },
      },
    };
  }

  showCountry(name, label = name, code = "") {
    const key = `${name}|${label}|${code}`;
    if (key === this.flagged) return;
    this.flagged = key;
    if (this.map.getLayer("flag"))
      this.map.setFilter("flag", ["==", ["get", "name"], name]);
    if (name) this.focusCountry([name], true, [label], code ? [code] : []);
    else if (!this.spotlit) this.focusCountry([], false);
  }

  focusCountry(names, on, labels = names, codes = []) {
    const roster = this.mine(this.countriesValue).filter((c) =>
      names.includes(c.name),
    );
    const countries = names.length
      ? roster.length
        ? roster.flatMap((c) => [c.name, ...(c.aliases || [])])
        : labels
      : [];
    const country = names.length
      ? roster.length
        ? roster.map((c) => c.name)
        : names
      : [];
    const flag = this.map.getLayer("flag-focus") ? "flag-focus" : null;
    const outline = this.map.getLayer("flag-outline") ? "flag-outline" : null;
    const drawn = country.length ? country : [""];
    if (on) {
      this.map.setFilter("countries-focus", [
        "all",
        ["==", ["get", "class"], "country"],
        [
          "any",
          [
            "in",
            COUNTRY_NAME,
            ["literal", countries.length ? countries : [""]],
          ],
          ["in", ["get", "iso_a2"], ["literal", roster.length ? [] : codes]],
        ],
      ]);
      this.map.setFilter("borders-focus", [
        "in",
        ["get", "name"],
        ["literal", drawn],
      ]);
      if (outline)
        this.map.setFilter(outline, [
          "in",
          ["get", "name"],
          ["literal", drawn],
        ]);
      if (flag)
        this.map.setFilter(flag, ["in", ["get", "name"], ["literal", drawn]]);
    }
    this.fadeFocus("countries-focus", "text-opacity", 1, on);
    this.fadeFocus("borders-focus", "line-opacity", 0.9, on);
    if (outline) this.fadeFocus(outline, "line-opacity", 0.9, on);
    if (flag) this.fadeFocus(flag, "fill-opacity", 0.28, on);
  }

  focusStanding(source, name) {
    const key = `${source}Focused`;
    if (this[key] === name) return;
    this[key] = name;
    const edge = source === "lines" ? "lines-focus" : "zones-focus-edge";
    const on = !!name;
    if (on) {
      this.map.setFilter(edge, ["==", ["get", "name"], name]);
      this.map.setFilter(`${source}-label`, [
        "all",
        ["==", ["get", "kind"], "label"],
        ["==", ["get", "name"], name],
      ]);
    }
    this.fadeFocus(edge, "line-opacity", 0.9, on);
    this.fadeFocus(`${source}-label`, "text-opacity", 1, on);
  }

  fadeFocus(layer, prop, to, on) {
    const ms = this.reduceMotion ? 0 : FOCUS_MS;
    this.map.setPaintProperty(layer, `${prop}-transition`, {
      duration: ms,
      delay: 0,
    });
    this.map.setPaintProperty(layer, prop, on ? to : 0);
  }

  ghostGeojson() {
    const { arcs, start } = this.ghost;
    const phase = ((Date.now() - start) % GHOST_MS) / GHOST_MS;
    if (this.ghostPhase != null && phase < this.ghostPhase) {
      arcs.filter((a) => a.cluster).forEach((a) => void this.scatter(a.to));
    }
    this.ghostPhase = phase;
    this.ghostJets = [];
    const features = arcs.map((a) => {
      const from = a.kind === "jets" ? 0 : a.start || 0;
      const t = from + phase * (1 - from);
      const pts =
        a.kind === "jets" ? flyover(a.from, a.to) : this.curve(a.from, a.to);
      const i = Math.min(Math.floor(t * (pts.length - 1)), pts.length - 2);
      const f = t * (pts.length - 1) - i;
      const [x0, y0] = pts[i],
        [x1, y1] = pts[i + 1];
      const tip = [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
      const planes = this.formation(tip, this.heading(pts, i, tip, a), a);
      if (a.kind === "jets") fadePast(planes, t * OVERSHOOT);
      this.ghostJets.push(...planes);
      if (a.kind !== "jets") return this.taper(pts, { id: a.id });
      const line = [...pts.slice(0, i + 1), tip];
      return this.shifts(planes, tip).flatMap((shift) =>
        this.taper(
          line.map(([x, y]) => [x + shift[0], y + shift[1]]),
          { id: a.id },
        ),
      );
    });
    return { type: "FeatureCollection", features: features.flat() };
  }

  tag(feature, at) {
    const id = feature.properties.id;
    if (feature.properties.loiter) {
      const l = this.loiters.find((x) => x.id === id);
      if (!l) return;
      this.eta
        .setLngLat(at)
        .setText(
          `${l.kind === "jets" ? "JET" : "DRONE"} ACTIVITY OVER ${l.place.toUpperCase()}`,
        )
        .addTo(this.map);
      return;
    }
    const mine = (list) =>
      list.find((x) => x.id === id && x.site === feature.properties.site) ||
      list.find((x) => x.id === id);
    const a = mine(this.arcs) || mine(this.landed);
    if (!a) return;
    if (a.open) {
      const point =
        COMPASS[
          Math.round(
            ((((feature.properties.bearing || 0) % 360) + 360) % 360) / 22.5,
          ) % COMPASS.length
        ];
      const site = (feature.properties.site || a.site || "?").toUpperCase();
      this.eta
        .setLngLat(at)
        .setText(`${a.kind.toUpperCase()} FROM ${site} · HEADING ${point}`)
        .addTo(this.map);
      return;
    }
    let eta = "SORTIE";
    if (this.ghost?.arcs.some((x) => x.id === id)) eta = "LANDED";
    else if (a.kind !== "jets") {
      const min = Math.round((a.landsAt - this.boardClock() / 1000) / 60);
      eta =
        min < 1
          ? "LANDING"
          : min < 60
            ? `ETA ${min} MIN`
            : `ETA ${Math.floor(min / 60)} H ${min % 60} MIN`;
    }
    const what =
      a.kind === "jets" ? "JETS" : a.salvo ? "MISSILES" : a.kind.toUpperCase();
    this.eta
      .setLngLat(at)
      .setText(
        `${what} · ${a.actor.toUpperCase()} → ${a.target.toUpperCase()} · ${eta}`,
      )
      .addTo(this.map);
  }

  showZoom() {
    if (this.hasZoomTarget)
      this.zoomTarget.textContent = this.map.getZoom().toFixed(1);
  }

  toggleStats() {
    this.keyOpen = !this.keyOpen;
    this.paintPanels();
    if (this.keyOpen && !this.wire) this.toggleWire(false);
    writeKeyOpen(this.keyOpen);
  }

  static MAPPED_ROW = ".civ-wire li[data-headline-id][data-mapped]";
  rowOver(e) {
    const li = e.target.closest?.(this.constructor.MAPPED_ROW);
    if (li) this.focus(Number(li.dataset.headlineId));
    const card = e.target.closest?.(".civ-wire li[data-headline-id]");
    if (card && card !== this.hoverCard) {
      this.hoverCard = card;
      this.showWholeCard(card);
    }
  }

  showWholeCard(card) {
    const wire = card.closest?.(".civ-wire");
    if (!wire?.scrollBy) return;
    const box = wire.getBoundingClientRect();
    const row = card.getBoundingClientRect();
    const top = row.top - box.top;
    const bottom = row.bottom - box.bottom;
    const by = top < 0 ? top : bottom > 0 ? Math.min(bottom, top) : 0;
    if (by !== 0)
      wire.scrollBy({
        top: by,
        behavior: this.reduceMotion ? "auto" : "smooth",
      });
  }

  rowOut(e) {
    if (this.hoverCard && !this.hoverCard.contains(e.relatedTarget))
      this.hoverCard = null;
    const li = e.target.closest?.(this.constructor.MAPPED_ROW);
    if (this.replayTimer) return;
    if (li && !li.contains(e.relatedTarget)) this.focus(null);
  }

  toggleWire(open) {
    const desk = this.element?.querySelector?.(".civ-desk");
    if (!desk) return;
    const on =
      typeof open === "boolean" ? open : !desk.classList.contains("wire-open");
    desk.classList.toggle("wire-open", on);
    if (on && this.hasStatsPanelTarget) {
      this.keyOpen = false;
      this.paintPanels();
    }
  }

  wireCounts() {
    const text = this.hasWireCountsTarget
      ? this.wireCountsTarget.textContent
      : null;
    if (!text) return null;
    try {
      const counts = JSON.parse(text);
      return counts && typeof counts === "object" ? counts : null;
    } catch {
      return null;
    }
  }

  syncWireCount() {
    const counts = this.wireCounts();
    const n =
      counts !== null
        ? String(wireCountFor(counts, this.situation))
        : (this.element.querySelector(".civ-log-count")?.textContent?.trim() ??
          "0");
    if (this.hasWireCountTarget) this.wireCountTarget.textContent = n;
    for (const el of this.element.querySelectorAll(".civ-log-count"))
      el.textContent = n;
  }

  selectTab(e) {
    const name = e.params.tab;
    const panel = this.keyPanel();
    if (!panel) return;
    panel
      .querySelectorAll("[role=tab]")
      .forEach(
        (tab) =>
          void tab.setAttribute(
            "aria-selected",
            String(tab.dataset.mapTabParam === name),
          ),
      );
    panel
      .querySelectorAll("[data-pane]")
      .forEach(
        (pane) =>
          void pane.toggleAttribute("hidden", pane.dataset.pane !== name),
      );
  }

  homeZoom() {
    const frame = this.frameNow();
    if (frame.zoom) return frame.zoom;
    const camera = this.map.cameraForBounds(frame.bounds.flat(), {
      padding: this.fit(),
    });
    return camera?.zoom ?? this.map.getZoom();
  }

  key(event) {
    if (
      event.key === "Enter" &&
      !event.target.closest("a, button, input, textarea")
    )
      this.homeIn(0);
  }

  home() {
    this.homeIn(this.reduceMotion ? 0 : 700);
  }

  homeIn(duration) {
    this.moveToFrame(duration);
  }

  fit() {
    return {
      top: 24,
      bottom: 24,
      left: 24 + this.stats(),
      right: 24 + this.wire,
    };
  }

  offset() {
    const { top, bottom, left, right } = this.fit();
    return [(left - right) / 2, (top - bottom) / 2];
  }

  stats() {
    if (!this.wire || !this.hasStatsPanelTarget) return 0;
    const panel = this.keyPanel();
    return panel && !panel.hasAttribute("hidden") ? STATS_PX : 0;
  }

  tagClosure(name, at) {
    const c = this.closures.find((x) => x.name === name);
    if (!c) return;
    const min = Math.max(Math.round((c.until * 1000 - Date.now()) / 60000), 0);
    const left =
      min < 60
        ? `${min} MIN LEFT`
        : `${Math.floor(min / 60)} H ${min % 60} MIN LEFT`;
    this.eta
      .setLngLat(at)
      .setText(
        `AIRSPACE ${c.state.toUpperCase()} · ${c.name.toUpperCase()} · ${left}`,
      )
      .addTo(this.map);
  }

  static FAMILY_NAMES = {
    internet: "INTERNET",
    gps: "GPS",
    cyber: "CYBER ATTACK",
    ew: "COMMUNICATIONS",
    power: "POWER",
  };
  static OUTAGE_FAMILIES = ["internet", "gps", "cyber", "ew", "power"];
  tagOutage(name, at) {
    const mine = this.outages.filter((x) => x.name === name);
    if (!mine.length) return;
    const esc = (t) =>
      t.replace(
        /[&<>"]/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
      );
    const lines = mine.map((o) => {
      const min = Math.max(
        Math.round((o.until * 1000 - Date.now()) / 60000),
        0,
      );
      const left =
        min < 60
          ? `${min} MIN LEFT`
          : `${Math.floor(min / 60)} H ${min % 60} MIN LEFT`;
      return `<div>${esc(this.constructor.FAMILY_NAMES[o.family] || o.family.toUpperCase())} ${esc(o.state.toUpperCase())} · ${left}</div>`;
    });
    this.eta
      .setLngLat(at)
      .setHTML(`<div>${esc(name.toUpperCase())}</div>${lines.join("")}`)
      .addTo(this.map);
  }

  tagVessel(feature, at) {
    const v = feature.properties;
    const name = (v.name || "VESSEL").toUpperCase();
    const kind = v.type === "tanker" ? "TANKER" : "SHIP";
    const speed = v.speed != null ? ` · ${Math.round(v.speed)} KN` : "";
    this.eta.setLngLat(at).setText(`${name} · ${kind}${speed}`).addTo(this.map);
  }

  tagAircraft(feature, at) {
    const a = feature.properties;
    const type = (a.type || "A/C").toUpperCase();
    const reg = a.registration ? `, ${a.registration}` : "";
    const alt =
      a.alt != null ? `, ${Math.round(a.alt).toLocaleString("en-US")} FT` : "";
    const gs = a.gs != null ? `, ${Math.round(a.gs)} KT` : "";
    this.eta.setLngLat(at).setText(`${type}${reg}${alt}${gs}`).addTo(this.map);
  }

  syncLock() {
    if (!this.hasLockTarget) return;
    this.lockTarget.setAttribute("aria-pressed", String(this.locked));
    this.lockTarget.title = this.locked
      ? "Unlock the wire: hovering the map scrolls to the event"
      : "Lock the wire: exploring the map will not scroll it";
    this.lockTarget.setAttribute("aria-label", this.lockTarget.title);
  }

  toggleLock() {
    this.locked = !this.locked;
    writeLock(this.locked);
    this.syncLock();
    if (this.locked)
      this.element
        .querySelector(".civ-wire")
        ?.scrollTo({ top: 0, behavior: this.reduceMotion ? "auto" : "smooth" });
  }

  point(id) {
    if (id === this.pointed) return;
    this.pointed = id;
    this.map.getCanvas().style.cursor = id ? "pointer" : "";
    this.focus(id ?? null, { pan: false });
    this.element
      .querySelectorAll(".civ-wire li.pointed")
      .forEach((li) => void li.classList.remove("pointed"));
    if (!id) return;
    const li = this.element.querySelector(
      `.civ-wire li[data-headline-id="${id}"]`,
    );
    if (!li) return;
    li.classList.add("pointed");
    if (!this.locked)
      li.scrollIntoView({
        block: "center",
        behavior: this.reduceMotion ? "auto" : "smooth",
      });
  }

  boardClock() {
    return boardNow(this.behindValue);
  }

  get arcs() {
    return this.items(this.arcsTarget);
  }

  get loiters() {
    return this.items(this.loitersTarget) ?? [];
  }

  get moves() {
    return this.items(this.movesTarget) ?? [];
  }

  truckProgress(move, now = this.boardClock()) {
    return moveProgress(move, now, this.replays?.[move.key] ?? null);
  }

  truckPath(move) {
    this.movePaths ??= {};
    this.movePaths[move.key] ??= straightLine(move.from, move.to);
    return this.movePaths[move.key];
  }

  movesGeojson(now = this.boardClock()) {
    const features = [];
    for (const move of this.moves) {
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: move.to },
        properties: {
          kind: "target",
          id: move.id,
          key: move.key,
          name: move.key.slice(move.key.indexOf("#") + 1),
        },
      });
      const t = this.reduceMotion ? 1 : this.truckProgress(move, now);
      if (t < 1) {
        const { tip, bearing } = pointAt(this.truckPath(move), Math.max(t, 0));
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: tip },
          properties: { kind: "truck", bearing, id: move.id, key: move.key },
        });
        continue;
      }
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: move.to },
        properties: { kind: "pin", id: move.id, key: move.key },
      });
    }
    return { type: "FeatureCollection", features };
  }

  loiterFeatures() {
    const t = Date.now() / 1000;
    const out = [];
    const wakes = [];
    for (const l of this.loiters || []) {
      for (const path of loiterPaths(l)) {
        const theta = path.phase + path.dir * (t / path.period) * 2 * Math.PI;
        const tip = loiterPoint(l, path, theta);
        const ahead = loiterPoint(l, path, theta + path.dir * 0.01);
        const bearing =
          (Math.atan2(
            (ahead[0] - tip[0]) * Math.cos((tip[1] * Math.PI) / 180),
            ahead[1] - tip[1],
          ) *
            180) /
          Math.PI;
        out.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: tip },
          properties: {
            kind: l.kind,
            bearing,
            id: l.id,
            tally: "",
            site: l.place,
            loiter: true,
          },
        });
        const step = (WAKE_S / WAKE_STEPS / path.period) * 2 * Math.PI;
        let ahead2 = tip;
        for (let k = 1; k <= WAKE_STEPS; k++) {
          const behind = loiterPoint(l, path, theta - path.dir * k * step);
          const life = 1 - (k - 0.5) / WAKE_STEPS;
          wakes.push({
            type: "Feature",
            geometry: { type: "LineString", coordinates: [behind, ahead2] },
            properties: {
              id: l.id,
              opacity: 0.8 * life,
              width: 0.8 + 1.6 * life,
            },
          });
          ahead2 = behind;
        }
      }
    }
    this.wakeData = wakes;
    return out;
  }

  arcsGeojson() {
    return {
      type: "FeatureCollection",
      features: this.arcs
        .filter((a) => a.kind !== "jets" && !a.open)
        .flatMap((a) => {
          const props = {
            id: a.id,
            title: a.title,
            actor: a.actor,
            target: a.target,
            at: a.at,
          };
          const pts = this.curve(a.from, a.to);
          return [
            {
              type: "Feature",
              geometry: { type: "LineString", coordinates: pts },
              properties: { ...props, part: "whole" },
            },
            ...this.taper(pts, props),
          ];
        }),
    };
  }

  taper(pts, props) {
    const per = (pts.length - 1) / TAPER;
    return Array.from({ length: TAPER }, (_, i) => {
      const t = (i + 1) / TAPER;
      return {
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: pts.slice(
            Math.round(i * per),
            Math.round((i + 1) * per) + 1,
          ),
        },
        properties: {
          ...props,
          part: "piece",
          width: 0.6 + 1.9 * t,
          opacity: 0.12 + 0.83 * t,
        },
      };
    });
  }

  curve([x0, y0], [x1, y1], steps = 48) {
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

  plane(color) {
    const c = document.createElement("canvas");
    c.width = c.height = 40;
    const g = c.getContext("2d");
    g.translate(20, 20);
    g.scale(2, 2);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, -8);
    g.lineTo(1.6, -5);
    g.lineTo(1.6, -2);
    g.lineTo(8, 2);
    g.lineTo(8, 3.5);
    g.lineTo(1.6, 1.5);
    g.lineTo(1.2, 5.5);
    g.lineTo(3.5, 7);
    g.lineTo(3.5, 8);
    g.lineTo(0, 7);
    g.lineTo(-3.5, 8);
    g.lineTo(-3.5, 7);
    g.lineTo(-1.2, 5.5);
    g.lineTo(-1.6, 1.5);
    g.lineTo(-8, 3.5);
    g.lineTo(-8, 2);
    g.lineTo(-1.6, -2);
    g.lineTo(-1.6, -5);
    g.closePath();
    g.fill();
    return g.getImageData(0, 0, 40, 40);
  }

  outageGlyph(family) {
    const c = document.createElement("canvas");
    const size = 270;
    c.width = c.height = size;
    const g = c.getContext("2d");
    g.translate(size / 2, size / 2);
    g.scale(size / 20, size / 20);
    g.strokeStyle = ACTIVE.muted;
    g.fillStyle = ACTIVE.muted;
    g.lineWidth = 1.4;
    g.lineCap = "round";
    g.lineJoin = "round";
    if (family === "internet") {
      g.beginPath();
      g.arc(0, 6, 1.2, 0, Math.PI * 2);
      g.fill();
      [3.5, 6.5, 9.5].forEach((r) => {
        g.beginPath();
        g.arc(0, 6, r, Math.PI + 0.25, Math.PI * 2 - 0.25);
        g.stroke();
      });
    } else if (family === "gps") {
      g.fillRect(-2.5, -5, 5, 10);
      g.fillRect(-7, -2.5, 4, 5);
      g.fillRect(3, -2.5, 4, 5);
    } else if (family === "cyber") {
      g.beginPath();
      g.moveTo(-3.2, -4.3);
      g.lineTo(-6.3, 0);
      g.lineTo(-3.2, 4.3);
      g.moveTo(3.2, -4.3);
      g.lineTo(6.3, 0);
      g.lineTo(3.2, 4.3);
      g.moveTo(-1.5, 4.3);
      g.lineTo(1.5, -4.3);
      g.stroke();
    } else if (family === "power") {
      g.beginPath();
      g.moveTo(2, -8);
      g.lineTo(-4, 0);
      g.lineTo(-0.5, 0);
      g.lineTo(-2, 8);
      g.lineTo(4, 0);
      g.lineTo(0.5, 0);
      g.closePath();
      g.fill();
    } else {
      g.beginPath();
      g.moveTo(-5, 9);
      g.lineTo(0, -4);
      g.lineTo(5, 9);
      g.stroke();
      g.beginPath();
      g.moveTo(-2.4, 3);
      g.lineTo(2.4, 3);
      g.moveTo(-3.6, 6.5);
      g.lineTo(3.6, 6.5);
      g.stroke();
      g.beginPath();
      g.arc(0, -5, 1.2, 0, Math.PI * 2);
      g.fill();
      [3.5, 6].forEach((r) => {
        g.beginPath();
        g.arc(0, -5, r, Math.PI * 0.8, Math.PI * 1.2);
        g.stroke();
        g.beginPath();
        g.arc(0, -5, r, Math.PI * 1.8, Math.PI * 2.2);
        g.stroke();
      });
    }
    return g.getImageData(0, 0, size, size);
  }

  vessel(color) {
    const c = document.createElement("canvas");
    c.width = c.height = 36;
    const g = c.getContext("2d");
    g.translate(18, 18);
    g.scale(2, 2);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, -7);
    g.lineTo(5.5, 5);
    g.lineTo(-5.5, 5);
    g.closePath();
    g.fill();
    return g.getImageData(0, 0, 36, 36);
  }

  truck(color, edge) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    g.translate(32, 32);
    g.scale(2, 2);
    const wheels = [
      [-7.5, -10.5, 2.5, 3.5],
      [5, -10.5, 2.5, 3.5],
      [-7.5, 3.5, 2.5, 3.5],
      [5, 3.5, 2.5, 3.5],
      [-7.5, 8.5, 2.5, 3.5],
      [5, 8.5, 2.5, 3.5],
    ];
    const body = [
      [-5, -12.5, 10, 8.5],
      [-5.5, -3, 11, 16],
    ];
    g.lineJoin = "round";
    g.fillStyle = edge;
    g.strokeStyle = color;
    g.lineWidth = 1;
    for (const wheel of wheels) {
      g.fillRect(...wheel);
      g.strokeRect(...wheel);
    }
    g.strokeStyle = edge;
    g.lineWidth = 2;
    for (const part of body) g.strokeRect(...part);
    g.fillStyle = color;
    for (const part of body) g.fillRect(...part);
    g.fillStyle = edge;
    g.fillRect(-3.8, -10.5, 7.6, 2.4);
    return g.getImageData(0, 0, 64, 64);
  }

  pulseOn(key, opacity) {
    this.map.setFeatureState({ source: "places", id: key }, { opacity });
    this.pulseKeys.add(key);
  }

  pulseOff(key) {
    if (!this.pulseKeys.delete(key)) return;
    this.map.removeFeatureState({ source: "places", id: key }, "opacity");
  }

  breathe(now) {
    if (!this.reduceMotion) {
      const v = (1 + Math.cos((now / 2000) * Math.PI * 2)) / 2;
      const opacity = 0.25 + 0.75 * v;
      this.map.setPaintProperty("flash", "icon-opacity", opacity);
      this.hits.forEach((h) => {
        if (h.vessel_count > 1) {
          if (h.state === "flash") {
            const phase = (h.phase || 0) * 2;
            const shiftedV =
              (1 + Math.cos((now / 2000 + phase) * Math.PI * 2)) / 2;
            const shiftedOpacity = 0.25 + 0.75 * shiftedV;
            this.pulseOn(h.key, shiftedOpacity);
          } else if (h.state === "dim") {
            this.pulseOn(h.key, 0.25);
          } else {
            this.pulseOff(h.key);
          }
        }
      });
      this.map.setPaintProperty("sea", "icon-opacity", [
        "case",
        ["!=", ["feature-state", "opacity"], null],
        ["feature-state", "opacity"],
        ["case", ["==", ["get", "state"], "flash"], opacity, 1],
      ]);
      [
        ["defense-ring-a", 0],
        ["defense-ring-b", 0.5],
      ].forEach(([id, shift]) => {
        const phase = (now / 2000 + shift) % 1;
        this.map.setPaintProperty(id, "circle-radius", 5 + 22 * phase);
        this.map.setPaintProperty(
          id,
          "circle-stroke-opacity",
          0.85 * (1 - phase),
        );
      });
      const tick = (now % 2000) / 2000;
      const blink = tick < 0.5 ? Math.abs(Math.sin(tick * Math.PI * 4)) : 0;
      this.map.setPaintProperty("alerts", "circle-opacity", 0.12 + 0.6 * blink);
      this.map.setPaintProperty("alerts", "circle-radius", 12 + 8 * blink);
      const lift = (now / 1600) % 1;
      this.map.setPaintProperty("launches", "circle-radius", 4 + 18 * lift);
      this.map.setPaintProperty(
        "launches",
        "circle-stroke-opacity",
        0.9 * (1 - lift),
      );
      const beat = (now / 1200) % 1;
      this.map.setPaintProperty("pulse", "circle-radius", 10 + 26 * beat);
      this.map.setPaintProperty(
        "pulse",
        "circle-stroke-opacity",
        0.95 * (1 - beat),
      );
      this.map.setPaintProperty("pulse", "circle-opacity", 0.18 * (1 - beat));
      this.map.setPaintProperty("zones-glow", "fill-opacity", 0.08 + 0.16 * v);
      this.map.setPaintProperty(
        "zones-glow-edge",
        "line-opacity",
        0.35 + 0.55 * v,
      );
      const step = Math.floor((now / 80) % DASH.length);
      if (step !== this.dashStep) {
        this.dashStep = step;
        this.map.setPaintProperty("arcs", "line-dasharray", DASH[step]);
        this.map.setPaintProperty("ghost", "line-dasharray", DASH[step]);
      }
      this.pushFlights();
      this.map.triggerRepaint();
    } else if (!(now - (this.stillStepAt ?? -Infinity) < STILL_STEP_MS)) {
      this.stillStepAt = now;
      this.pushFlights();
    }
    this.raf = requestAnimationFrame(this.breathe);
  }

  flyersGeojson() {
    const now = this.boardClock();
    this.trailData = [];
    const arcs = this.arcs || [];
    this.clusterT ||= {};
    const live = new Set();
    arcs.forEach((a) => {
      if (!a.cluster) return;
      const key = `${a.id}:${a.target}`;
      live.add(key);
      const t = this.progress(a, now);
      if (this.clusterT[key] != null && this.clusterT[key] < 1 && t >= 1)
        this.scatter(a.to);
      this.clusterT[key] = t;
    });
    Object.keys(this.clusterT).forEach((k) => {
      if (!live.has(k)) delete this.clusterT[k];
    });
    return {
      type: "FeatureCollection",
      features: (this.sortieJets || []).concat(
        this.ghostJets || [],
        this.loiterFeatures(),
        arcs.flatMap((a) => {
          if (a.kind === "jets") return [];
          const t = this.progress(a, now);
          if (t < 0 || t >= 1) return [];
          if (a.open) {
            const { flyers, trail } = this.openFlight(a, t);
            if (trail) this.trailData.push(trail);
            return flyers;
          }
          const pts = this.curve(a.from, a.to);
          const i = Math.min(Math.floor(t * (pts.length - 1)), pts.length - 2);
          const f = t * (pts.length - 1) - i;
          const [x0, y0] = pts[i],
            [x1, y1] = pts[i + 1];
          const bearing =
            (Math.atan2((x1 - x0) * Math.cos((y0 * Math.PI) / 180), y1 - y0) *
              180) /
            Math.PI;
          const tip = [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
          return this.formation(tip, bearing, a);
        }),
      ),
    };
  }

  trailsGeojson() {
    return { type: "FeatureCollection", features: this.trailData || [] };
  }

  pushFlights() {
    if (Object.keys(this.sorties).length || this.sortieJets?.length) {
      this.map.getSource("sorties")?.setData(this.sortiesGeojson());
    }
    if (this.moves.length) {
      this.map.getSource("moves")?.setData(this.movesGeojson());
    }
    if (this.ghost) this.map.getSource("ghost")?.setData(this.ghostGeojson());
    this.pushIfChanged("flyers", this.flyersGeojson());
    this.pushIfChanged("trails", this.trailsGeojson());
    this.pushIfChanged("wakes", {
      type: "FeatureCollection",
      features: this.wakeData || [],
    });
  }

  pushIfChanged(id, collection) {
    this.sentFeatures ||= {};
    const count = collection.features.length;
    if (count === 0 && !this.sentFeatures[id]) return;
    this.sentFeatures[id] = count;
    this.map.getSource(id)?.setData(collection);
  }

  openFlight(a, t) {
    const pts = this.openPath(a);
    const i = Math.min(Math.floor(t * (pts.length - 1)), pts.length - 2);
    const f = t * (pts.length - 1) - i;
    const [x0, y0] = pts[i],
      [x1, y1] = pts[i + 1];
    const tip = [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
    const bearing =
      (Math.atan2((x1 - x0) * Math.cos((y0 * Math.PI) / 180), y1 - y0) * 180) /
      Math.PI;
    const trail = {
      type: "Feature",
      geometry: {
        type: "LineString",
        coordinates: [...pts.slice(Math.max(i - TRAIL, 0), i), tip],
      },
      properties: { id: a.id },
    };
    return { flyers: this.formation(tip, bearing, a), trail };
  }

  openPath(a) {
    const reach = a.reach || 1;
    const [[w, s], [e, n]] = this.boundsValue;
    const [x0, y0] = a.from,
      [x1, y1] = a.to;
    const mx = (x0 + x1) / 2,
      my = (y0 + y1) / 2;
    const dx = x1 - x0,
      dy = y1 - y0;
    const bow = 0.18;
    const cx = mx - dy * bow,
      cy = my + dx * bow;
    const steps = Math.min(Math.max(48, Math.ceil(48 * reach)), 4608);
    return Array.from({ length: steps + 1 }, (_, i) => {
      const t = (i / steps) * reach,
        u = 1 - t;
      return [
        Math.min(Math.max(u * u * x0 + 2 * u * t * cx + t * t * x1, w), e),
        Math.min(Math.max(u * u * y0 + 2 * u * t * cy + t * t * y1, s), n),
      ];
    });
  }

  jets(id) {
    return this.arcs
      .concat(this.landed)
      .filter((a) => a.id === id && a.kind === "jets");
  }

  draws(id) {
    if (id == null) return false;
    const rows = [
      this.arcs,
      this.landed,
      this.hits,
      this.alerts,
      this.launches,
      this.defenses,
      this.defenseRegions,
      this.closures,
      this.outages,
      this.zones,
      this.loiters,
      this.moves,
      this.outbreaks,
    ];
    return rows.some((list) => (list ?? []).some((row) => row.id === id));
  }

  replay(id) {
    if (id == null || !this.map?.getLayer?.("flyers")) return;
    if (!this.draws(id)) return;
    this.endReplay({ refocus: false });
    this.focused = null;
    this.focus(id);
    this.frameReplay(id);
    this.lockMap(id);
    const drawn = this.arcs.concat(this.landed).filter((a) => a.id === id);
    if (drawn.length) {
      this.replays ??= {};
      for (const arc of drawn)
        if (arc.kind !== "jets") this.replays[id] = this.boardClock();
    }
    const trucks = this.moves.filter((m) => m.id === id);
    if (trucks.length) {
      this.replays ??= {};
      for (const move of trucks) this.replays[move.key] = this.boardClock();
      this.map.getSource?.("moves")?.setData(this.movesGeojson());
    }
    const hit = this.hits.some((h) => h.id === id);
    const jets = this.jets(id).length > 0;
    if (jets) {
      if (this.sorties) delete this.sorties[id];
      this.ghost = null;
      this.ghostJets = [];
      this.map
        .getSource?.("ghost")
        ?.setData({ type: "FeatureCollection", features: [] });
      this.sortieAfterSound(id);
      if (hit) this.boomAfterSortie(id);
    } else if (hit) this.boomFor(id);
    this.replayTimer = setTimeout(
      () => this.endReplay(),
      jets ? REPLAY_LOCK_MAX_MS : REPLAY_RELEASE_MS,
    );
  }

  endReplay({ refocus = true } = {}) {
    const running = this.replayTimer != null || this.replaying != null;
    clearTimeout(this.replayTimer);
    this.replayTimer = null;
    for (const name of this.lockedHandlers || []) this.map?.[name]?.enable?.();
    this.lockedHandlers = [];
    this.replaying = null;
    if (refocus && running) this.focus(null);
  }

  lockMap(id) {
    this.replaying = id;
    this.lockedHandlers = LOCKED_HANDLERS.filter((name) =>
      this.map[name]?.isEnabled?.(),
    );
    for (const name of this.lockedHandlers) this.map[name].disable();
  }

  frameReplay(id) {
    if (!this.map.cameraForBounds) return;
    const pts = [];
    for (const a of this.jets(id))
      pts.push(a.from, flyover(a.from, a.to).at(-1));
    for (const a of this.arcs.concat(this.landed))
      if (a.id === id && a.kind !== "jets" && a.from && a.to)
        pts.push(a.from, a.to);
    for (const h of this.hits) if (h.id === id) pts.push([h.lng, h.lat]);
    for (const move of this.moves)
      if (move.id === id) pts.push(move.from, move.to);
    if (!pts.length) return;
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    const bounds = [
      Math.min(...xs),
      Math.min(...ys),
      Math.max(...xs),
      Math.max(...ys),
    ];
    const camera = this.map.cameraForBounds(bounds, { padding: this.fit() });
    this.map.easeTo({
      center: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2],
      zoom: Math.min(camera?.zoom ?? REPLAY_ZOOM, REPLAY_ZOOM),
      offset: [(this.stats() - this.wire) / 2, 0],
      duration: this.reduceMotion ? 0 : 600,
    });
  }

  progress(a, now = this.boardClock()) {
    const since = this.replays?.[a.id];
    if (since == null) return flightProgress(a, now);
    return flightProgress(a, a.departsAt * 1000 + (now - since));
  }

  sortieAfterSound(id) {
    this.pendingSortie = id;
    clearTimeout(this.sortieTimer);
    this.sortieTimer = setTimeout(() => {
      if (this.pendingSortie !== id) return;
      this.pendingSortie = null;
      this.sortie(id);
    }, REPLAY_SOUND_WAIT_MS);
  }

  boomAfterSortie(id) {
    this.pendingBoom = id;
    clearTimeout(this.boomTimer);
    this.boomTimer = setTimeout(() => {
      if (this.pendingBoom !== id) return;
      this.pendingBoom = null;
      this.boomFor(id);
    }, REPLAY_BOOM_WAIT_MS);
  }

  sortie(id, ms) {
    if (this.jets(id).length)
      this.sorties[id] = { start: Date.now(), ms: ms || SORTIE_MS };
  }

  sortiesGeojson() {
    const now = Date.now();
    const features = [];
    const jets = [];
    Object.entries(this.sorties).forEach(([id, { start, ms }]) => {
      const age = now - start;
      const flights = this.jets(Number(id));
      const span = ms * OVERSHOOT;
      if (!flights.length || age > span + TRAIL_MS) {
        delete this.sorties[id];
        return;
      }
      flights.forEach((a) => {
        const pts = flyover(a.from, a.to);
        const t = Math.min(age / span, 1);
        const i = Math.min(Math.floor(t * (pts.length - 1)), pts.length - 2);
        const f = t * (pts.length - 1) - i;
        const [x0, y0] = pts[i],
          [x1, y1] = pts[i + 1];
        const tip = [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
        const laid = [...pts.slice(0, i + 1), tip];
        const planes = fadePast(
          this.formation(tip, this.heading(pts, i, tip, a), a),
          age / ms,
        );
        for (const shift of this.shifts(planes, tip)) {
          const own = laid.map(([x, y]) => [x + shift[0], y + shift[1]]);
          for (let k = 0; k < own.length - 1; k++) {
            const life =
              1 - (age - ((k + 0.5) / (pts.length - 1)) * span) / TRAIL_MS;
            if (life <= 0) continue;
            features.push({
              type: "Feature",
              geometry: {
                type: "LineString",
                coordinates: [own[k], own[k + 1]],
              },
              properties: {
                id: a.id,
                opacity: 0.85 * life,
                width: 1 + 2.5 * life,
              },
            });
          }
        }
        if (age < span) jets.push(...planes);
        else if (this.replaying === a.id) this.endReplay();
      });
    });
    this.sortieJets = jets;
    return { type: "FeatureCollection", features };
  }

  boomFor(id) {
    if (!id) return;
    const jets = this.jets(id);
    if (jets.length) return jets.forEach((a) => void this.boom(a.to));
    const clusterArcs = this.arcs
      .concat(this.landed)
      .filter((a) => a.id === id && a.cluster);
    if (clusterArcs.length)
      return clusterArcs.forEach((a) => void this.scatter(a.to));
    const clusterHits = this.hits.filter((h) => h.id === id && h.cluster);
    if (clusterHits.length)
      return clusterHits.forEach((h) => void this.scatter([h.lng, h.lat]));
    this.hits
      .filter((h) => h.id === id)
      .forEach((h) => void this.boom([h.lng, h.lat]));
  }

  boom(at) {
    if (this.reduceMotion) return;
    const count = 2 + Math.floor(Math.random() * 4);
    const p = this.map.project(at);
    for (let i = 0; i < count; i++) {
      const spot =
        i === 0
          ? at
          : this.map
              .unproject([
                p.x + (Math.random() - 0.5) * 44,
                p.y + (Math.random() - 0.5) * 44,
              ])
              .toArray();
      setTimeout(
        () => {
          const el = document.createElement("div");
          el.className = "boom";
          el.style.setProperty("--size", `${0.7 + Math.random() * 0.6}`);
          el.innerHTML = "<b></b><i></i><i></i><i></i><i></i><i></i><i></i>";
          const marker = new maplibregl.Marker({ element: el })
            .setLngLat(spot)
            .addTo(this.map);
          setTimeout(() => marker.remove(), 1400);
        },
        i === 0 ? 0 : 120 + i * 170 + Math.random() * 160,
      );
    }
  }

  scatter(at) {
    if (this.reduceMotion) return;
    const count = 8 + Math.floor(Math.random() * 5);
    const p = this.map.project(at);
    for (let i = 0; i < count; i++) {
      const spot =
        i === 0
          ? at
          : this.map
              .unproject([
                p.x + (Math.random() - 0.5) * 110,
                p.y + (Math.random() - 0.5) * 110,
              ])
              .toArray();
      setTimeout(
        () => {
          const el = document.createElement("div");
          el.className = "boom";
          el.style.setProperty("--size", `${0.5 + Math.random() * 0.5}`);
          el.innerHTML = "<b></b><i></i><i></i><i></i><i></i><i></i><i></i>";
          const marker = new maplibregl.Marker({ element: el })
            .setLngLat(spot)
            .addTo(this.map);
          setTimeout(() => marker.remove(), 1400);
        },
        i === 0 ? 0 : 120 + i * 170 + Math.random() * 160,
      );
    }
  }

  heading(pts, i, tip, a) {
    const bearingTo = ([x0, y0], [x1, y1]) =>
      (Math.atan2((x1 - x0) * Math.cos((y0 * Math.PI) / 180), y1 - y0) * 180) /
      Math.PI;
    const far = 0.05;
    for (let k = i + 1; k < pts.length; k++) {
      const [x, y] = pts[k];
      if (Math.hypot(x - tip[0], y - tip[1]) >= far)
        return bearingTo(tip, pts[k]);
    }
    return bearingTo(a.from, a.to);
  }

  shifts(planes, tip) {
    return planes.map(
      ({
        geometry: {
          coordinates: [x, y],
        },
      }) => [x - tip[0], y - tip[1]],
    );
  }

  formation(tip, bearing, a) {
    const flyer = (at, tally) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: at },
      properties: {
        kind: a.kind || "missile",
        bearing,
        id: a.id,
        tally: tally ? `×${tally}` : "",
        site: a.site,
      },
    });
    const count = a.count || (a.kind === "jets" ? 2 : a.salvo ? 3 : 1);
    if (count < 2) return [flyer(tip)];
    const rad = (bearing * Math.PI) / 180,
      ahead = [Math.sin(rad), Math.cos(rad)],
      side = [Math.cos(rad), -Math.sin(rad)];
    const cosLat = Math.cos((tip[1] * Math.PI) / 180);
    const perPixel =
      (78271.52 * cosLat) / 2 ** (this.map.getZoom?.() ?? 4) / 111320;
    const wing = (s, rank) => {
      const east = -ahead[0] * 13 * rank + side[0] * s * 10 * rank;
      const north = -ahead[1] * 13 * rank + side[1] * s * 10 * rank;
      return [tip[0] + (east * perPixel) / cosLat, tip[1] + north * perPixel];
    };
    const drawn = Math.min(count, FLOCK);
    return [
      flyer(tip, count > FLOCK ? a.tally || count : null),
      ...Array.from({ length: drawn - 1 }, (_, i) =>
        flyer(wing(i % 2 ? -1 : 1, Math.ceil((i + 1) / 2))),
      ),
    ];
  }

  flyer(kind) {
    const c = document.createElement("canvas");
    c.width = c.height = 36;
    const g = c.getContext("2d");
    g.translate(18, 18);
    g.scale(2, 2);
    g.fillStyle = ACTIVE.text;
    g.strokeStyle = ACTIVE.arc;
    g.lineWidth = 0.7;
    g.lineCap = "round";
    g.lineJoin = "round";
    if (kind === "unknown") {
      g.strokeStyle = ACTIVE.text;
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(0, -6.5);
      g.lineTo(3.4, 0);
      g.lineTo(0, 6.5);
      g.lineTo(-3.4, 0);
      g.closePath();
      g.stroke();
      g.fillStyle = ACTIVE.text;
      g.beginPath();
      g.arc(0, 0, 1.1, 0, Math.PI * 2);
      g.fill();
    } else if (kind === "drone") {
      g.strokeStyle = ACTIVE.text;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(0, -5);
      g.lineTo(0, 4);
      g.stroke();
      g.beginPath();
      g.moveTo(-5.5, -1.5);
      g.lineTo(5.5, -1.5);
      g.stroke();
      g.beginPath();
      g.moveTo(-2, 4);
      g.lineTo(2, 4);
      g.stroke();
    } else if (kind === "balloon") {
      g.beginPath();
      g.moveTo(-4.4, -4.4);
      g.bezierCurveTo(-4.4, -8.6, 4.4, -8.6, 4.4, -4.4);
      g.bezierCurveTo(4.4, -1.9, 1.5, 0.2, 0, 1.6);
      g.bezierCurveTo(-1.5, 0.2, -4.4, -1.9, -4.4, -4.4);
      g.closePath();
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(0, 1.6);
      g.lineTo(0, 3.4);
      g.stroke();
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(0, 3.4);
      g.lineTo(2, 5.1);
      g.lineTo(0, 6.8);
      g.lineTo(-2, 5.1);
      g.closePath();
      g.stroke();
    } else if (kind === "jets") {
      g.beginPath();
      g.moveTo(0, -5.5);
      g.lineTo(1, -2);
      g.lineTo(5, 1.5);
      g.lineTo(5, 2.5);
      g.lineTo(1, 1.2);
      g.lineTo(0.8, 3.5);
      g.lineTo(2.2, 4.6);
      g.lineTo(2.2, 5.2);
      g.lineTo(0, 4.4);
      g.lineTo(-2.2, 5.2);
      g.lineTo(-2.2, 4.6);
      g.lineTo(-0.8, 3.5);
      g.lineTo(-1, 1.2);
      g.lineTo(-5, 2.5);
      g.lineTo(-5, 1.5);
      g.lineTo(-1, -2);
      g.closePath();
      g.fill();
      g.stroke();
    } else {
      g.beginPath();
      g.moveTo(0, -7.5);
      g.lineTo(1.6, -3);
      g.lineTo(1.6, 3);
      g.lineTo(3.2, 5.5);
      g.lineTo(0, 4.2);
      g.lineTo(-3.2, 5.5);
      g.lineTo(-1.6, 3);
      g.lineTo(-1.6, -3);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = ACTIVE.arc;
      g.beginPath();
      g.moveTo(-1, 4.6);
      g.lineTo(0, 8.5);
      g.lineTo(1, 4.6);
      g.closePath();
      g.fill();
    }
    return g.getImageData(0, 0, 36, 36);
  }

  glyph(kind, state) {
    const c = document.createElement("canvas");
    c.width = c.height = 36;
    const g = c.getContext("2d");
    g.translate(18, 18);
    g.scale(2, 2);
    g.lineWidth = 1.6;
    g.lineJoin = "round";
    const color = {
      none: ACTIVE.muted,
      day: ACTIVE.text,
      dim: ACTIVE.accent,
      flash: ACTIVE.accent,
    }[state];
    g.strokeStyle = color;
    g.fillStyle = state === "none" ? ACTIVE.halo : color;
    if (state === "dim") g.globalAlpha = 0.45;
    g.beginPath();
    switch (kind) {
      case "capital":
        g.rect(-6, -6, 12, 12);
        break;
      case "base":
        g.moveTo(0, -7);
        g.lineTo(7, 6);
        g.lineTo(-7, 6);
        g.closePath();
        break;
      case "us_base":
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? 3.2 : 8,
            a = -Math.PI / 2 + (i * Math.PI) / 5;
          g.lineTo(r * Math.cos(a), r * Math.sin(a));
        }
        g.closePath();
        break;
      case "port":
        g.moveTo(-6, -3);
        g.lineTo(6, -3);
        g.lineTo(0, 7);
        g.closePath();
        break;
      case "site":
        g.moveTo(0, -7);
        g.lineTo(7, 0);
        g.lineTo(0, 7);
        g.lineTo(-7, 0);
        g.closePath();
        break;
      case "strait":
        g.moveTo(-8, 0);
        g.lineTo(8, 0);
        g.moveTo(-4, -4);
        g.lineTo(-8, 0);
        g.lineTo(-4, 4);
        g.moveTo(4, -4);
        g.lineTo(8, 0);
        g.lineTo(4, 4);
        g.stroke();
        return g.getImageData(0, 0, 36, 36);
      case "sea":
        g.moveTo(-5, -5);
        g.lineTo(5, 5);
        g.moveTo(5, -5);
        g.lineTo(-5, 5);
        g.moveTo(0, -7);
        g.lineTo(0, 7);
        g.moveTo(-7, 0);
        g.lineTo(7, 0);
        g.stroke();
        return g.getImageData(0, 0, 36, 36);
      case "city":
      case "region":
        g.arc(0, 0, 4, 0, Math.PI * 2);
        break;
    }
    g.fill();
    g.stroke();
    return g.getImageData(0, 0, 36, 36);
  }

  style() {
    const { land, border, muted, water } = ACTIVE;
    return {
      version: 8,
      glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
      sources: {
        omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
        regions: {
          type: "geojson",
          data: {
            type: "FeatureCollection",
            features: WIDE_REGIONS.map(([name, lng, lat]) => ({
              type: "Feature",
              geometry: { type: "Point", coordinates: [lng, lat] },
              properties: { name },
            })),
          },
        },
      },
      layers: [
        { id: "bg", type: "background", paint: { "background-color": land } },
        {
          id: "water",
          type: "fill",
          source: "omt",
          "source-layer": "water",
          paint: { "fill-color": water },
        },
        {
          id: "waterway",
          type: "line",
          source: "omt",
          "source-layer": "waterway",
          minzoom: 6,
          paint: { "line-color": water, "line-width": 1 },
        },
        {
          id: "borders",
          type: "line",
          source: "omt",
          "source-layer": "boundary",
          filter: ["all", ["==", "admin_level", 2], ["!=", "maritime", 1]],
          paint: { "line-color": border, "line-width": 1 },
        },
        {
          id: "borders-disputed",
          type: "line",
          source: "omt",
          "source-layer": "boundary",
          filter: ["all", ["==", "admin_level", 2], ["==", "disputed", 1]],
          paint: {
            "line-color": border,
            "line-width": 1,
            "line-dasharray": [2, 2],
          },
        },
        {
          id: "countries",
          type: "symbol",
          source: "omt",
          "source-layer": "place",
          minzoom: 4,
          maxzoom: 7,
          filter: [
            "all",
            ["==", "class", "country"],
            ["!=", "name:en", "Palestinian Territories"],
          ],
          layout: {
            "text-field": COUNTRY_LABEL,
            "text-font": ["Noto Sans Bold"],
            "text-size": [
              "interpolate",
              ["linear"],
              ["zoom"],
              3,
              12,
              5,
              16,
              7,
              26,
            ],
            "text-letter-spacing": 0.3,
            "text-transform": "uppercase",
          },
          paint: {
            "text-color": muted,
            "text-opacity": 0.3,
            "text-halo-color": land,
            "text-halo-width": 1.2,
          },
        },
        {
          id: "countries-wide",
          type: "symbol",
          source: "omt",
          "source-layer": "place",
          maxzoom: 4,
          filter: [
            "all",
            ["==", ["get", "class"], "country"],
            ["!=", ["get", "name:en"], "Palestinian Territories"],
          ],
          layout: {
            "text-field": COUNTRY_LABEL,
            "text-font": ["Noto Sans Bold"],
            "text-size": WIDE_TEXT_SIZE,
            "text-letter-spacing": 0.3,
            "text-transform": "uppercase",
          },
          paint: {
            "text-color": muted,
            "text-opacity": 0.3,
            "text-halo-color": land,
            "text-halo-width": 1.2,
          },
        },
        {
          id: "regions",
          type: "symbol",
          source: "regions",
          maxzoom: 4,
          layout: {
            "text-field": ["get", "name"],
            "text-font": ["Noto Sans Bold"],
            "text-size": WIDE_TEXT_SIZE,
            "text-letter-spacing": 0.3,
            "text-transform": "uppercase",
            "text-allow-overlap": true,
            "text-ignore-placement": true,
          },
          paint: {
            "text-color": muted,
            "text-opacity": 0.3,
            "text-halo-color": land,
            "text-halo-width": 1.2,
          },
        },
      ],
    };
  }
}
