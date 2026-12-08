import assert from "node:assert/strict";
import { test, vi } from "vitest";

vi.mock("@hotwired/stimulus", () => ({ Controller: class {} }));

import {
  loadMapSituations,
  loadMaps,
  loadSituations,
} from "@/config/situations";
import { clocksHtml, scheme } from "@/desk/clock";
import { unionBounds } from "@/map/merge";
import { distanceKm, flightProgress, pointAt } from "./deck-data";
import MapController, {
  boardOpensTheMap,
  COUNTRY_LABEL,
  COUNTRY_NAME,
  FLYER_KINDS,
  GLYPH_LAYERS,
  HEAT,
  KINDS,
  loiterPaths,
  loiterPoint,
  MAP_OPENED_EVENT,
  OUTBREAK_STAIN_KM,
  OUTBREAK_STAIN_RADIUS,
  OUTBREAK_STAIN_REFERENCE_LAT,
  outbreakStainScale,
  PRIORITY,
  readLock,
  SCHEMES,
  SMALL_LABEL_KINDS,
  STATES,
  soundAction,
  standingHover,
  straightLine,
  TOKEN_BANDS,
  tokensFilter,
  tokenTextSize,
  WIDE_REGIONS,
  writeLock,
} from "./map-controller";

const SHIFTING = ["bg", "land", "border", "muted"];
const FIXED = ["accent", "down", "orange"];
const EVERY = [...SHIFTING, ...FIXED, "text", "arc"];

test("there are exactly the four schemes named for the bands", () => {
  assert.deepEqual(Object.keys(SCHEMES).sort(), [
    "dawn",
    "day",
    "dusk",
    "night",
  ]);
});

test("every scheme carries the full color set", () => {
  for (const name of Object.keys(SCHEMES)) {
    for (const key of EVERY) {
      assert.equal(
        typeof SCHEMES[name][key],
        "string",
        `${name}.${key} is a color`,
      );
      assert.match(
        SCHEMES[name][key],
        /^#[0-9a-f]{6}$/i,
        `${name}.${key} is a hex color`,
      );
    }
  }
});

test("the signal colors are identical across all four schemes", () => {
  for (const key of FIXED) {
    const values = new Set(Object.values(SCHEMES).map((s) => s[key]));
    assert.equal(values.size, 1, `${key} is the same in all four schemes`);
  }
});

test("the fixed accent, down, and orange hold the current night values", () => {
  assert.equal(SCHEMES.night.accent, "#f5b842");
  assert.equal(SCHEMES.night.down, "#f87171");
  assert.equal(SCHEMES.night.orange, "#fb923c");
  assert.equal(SCHEMES.night.bg, "#0b0c0e");
  assert.equal(SCHEMES.night.land, "#15181c");
});

test("night.arc is the amber; dawn and day draw the thing in flight as the text tone", () => {
  assert.equal(SCHEMES.night.arc, SCHEMES.night.accent);
  assert.equal(SCHEMES.night.arc, "#f5b842");
  assert.equal(SCHEMES.dawn.arc, SCHEMES.dawn.text);
  assert.equal(SCHEMES.day.arc, SCHEMES.day.text);
});

test("day is a real map: sand land, sea-blue water, dark text", () => {
  const day = SCHEMES.day;
  const night = SCHEMES.night;
  assert.notEqual(day.land, night.land);
  assert.notEqual(day.bg, night.bg);
  const [r, g] = [
    parseInt(day.land.slice(1, 3), 16),
    parseInt(day.land.slice(3, 5), 16),
  ];
  assert.ok(r > 180 && g > 160, `day land ${day.land} is sand colored`);
  const dark = (hex) =>
    parseInt(hex.slice(1, 3), 16) +
      parseInt(hex.slice(3, 5), 16) +
      parseInt(hex.slice(5, 7), 16) <
    300;
  assert.ok(dark(day.text), `day text ${day.text} is dark`);
  assert.ok(dark(day.muted), `day muted ${day.muted} is dark`);
});

function recolorRig(reduceMotion = false) {
  const ctrl = new MapController();
  const calls = [];
  ctrl.map = {
    getLayer: () => true,
    hasImage: () => false,
    setPaintProperty: (layer, prop, value) => calls.push([layer, prop, value]),
  };
  ctrl.reduceMotion = reduceMotion;
  return { ctrl, calls };
}

const schemeTransitions = (calls) =>
  calls.filter(([, prop]) => prop.endsWith("-transition"));

test("picking a scheme crossfades the map in 250ms, not two seconds (#1210)", () => {
  const { ctrl, calls } = recolorRig();
  ctrl.recolor("night");
  const transitions = schemeTransitions(calls);
  assert.ok(
    transitions.length > 10,
    `recolor eases ${transitions.length} layer paints`,
  );
  for (const [layer, prop, value] of transitions)
    assert.deepEqual(
      value,
      { duration: 250, delay: 0 },
      `${layer} ${prop} eases in 250ms`,
    );
  for (const [layer, prop, value] of [
    ["bg", "background-color", SCHEMES.night.land],
    ["water", "fill-color", SCHEMES.night.water],
    ["borders", "line-color", SCHEMES.night.border],
    ["countries", "text-color", SCHEMES.night.muted],
  ])
    assert.deepEqual(
      calls.find(([l, p]) => l === layer && p === prop),
      [layer, prop, value],
      `${layer} ${prop} still takes the scheme's own color`,
    );
});

test("a reduced-motion reader gets the scheme change in one step", () => {
  const { ctrl, calls } = recolorRig(true);
  ctrl.recolor("night");
  const transitions = schemeTransitions(calls);
  assert.ok(transitions.length > 10, "recolor eases the same layers");
  for (const [layer, prop, value] of transitions)
    assert.deepEqual(
      value,
      { duration: 0, delay: 0 },
      `${layer} ${prop} switches at once`,
    );
});

const LUM = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const CONTRAST = (a, b) => {
  const [hi, lo] = [LUM(a), LUM(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("dusk.arc goes a step darker than dusk.text so the ink clears the water", () => {
  assert.equal(SCHEMES.dusk.arc, "#0f0c08");
  assert.notEqual(SCHEMES.dusk.arc, SCHEMES.dusk.text);
  assert.ok(
    LUM(SCHEMES.dusk.arc) < LUM(SCHEMES.dusk.text),
    "dusk arc is darker than dusk text",
  );
  assert.equal(
    SCHEMES.dusk.text,
    "#1e1810",
    "dusk labels keep the dusk text tone",
  );
});

test("the arc ink clears 3:1 against the land and the water in every scheme", () => {
  for (const name of Object.keys(SCHEMES)) {
    const s = SCHEMES[name];
    assert.ok(
      CONTRAST(s.arc, s.land) >= 3,
      `${name} arc ${s.arc} holds 3:1 on land ${s.land} (${CONTRAST(s.arc, s.land).toFixed(2)})`,
    );
    assert.ok(
      CONTRAST(s.arc, s.water) >= 3,
      `${name} arc ${s.arc} holds 3:1 on water ${s.water} (${CONTRAST(s.arc, s.water).toFixed(2)})`,
    );
  }
});

test("text and muted clear 4.5:1 against the land in every scheme", () => {
  for (const name of Object.keys(SCHEMES)) {
    const s = SCHEMES[name];
    assert.ok(
      CONTRAST(s.text, s.land) >= 4.5,
      `${name} text ${s.text} holds 4.5:1 on land ${s.land} (${CONTRAST(s.text, s.land).toFixed(2)})`,
    );
    assert.ok(
      CONTRAST(s.muted, s.land) >= 4.5,
      `${name} muted ${s.muted} holds 4.5:1 on land ${s.land} (${CONTRAST(s.muted, s.land).toFixed(2)})`,
    );
    if (!s.halo.startsWith("#")) return;
    assert.ok(
      CONTRAST(s.text, s.halo) >= 4.5,
      `${name} text ${s.text} holds 4.5:1 on halo ${s.halo}`,
    );
    assert.ok(
      CONTRAST(s.muted, s.halo) >= 4.5,
      `${name} muted ${s.muted} holds 4.5:1 on halo ${s.halo}`,
    );
  }
});

test("dusk is dimmer sand than dawn, and its water darker, labels stay dark", () => {
  assert.ok(
    LUM(SCHEMES.dusk.land) < LUM(SCHEMES.dawn.land),
    "dusk land is dimmer than dawn land",
  );
  assert.ok(
    LUM(SCHEMES.dusk.water) < LUM(SCHEMES.dawn.water),
    "dusk water is darker than dawn water",
  );
  assert.ok(
    LUM(SCHEMES.dusk.text) < LUM(SCHEMES.day.text) + 0.05,
    "dusk text stays dark, not the terminal's light",
  );
  assert.ok(
    LUM(SCHEMES.dusk.water) > LUM(SCHEMES.night.water),
    "dusk water is not yet the terminal black",
  );
});

const zoomStops = (expr) => {
  const pairs = [];
  for (let i = 3; i < expr.length; i += 2) pairs.push([expr[i], expr[i + 1]]);
  return pairs;
};

test("heat's ramp is transparent through the orange to the signal red and a deep red core", () => {
  assert.equal(HEAT.color[0], "interpolate");
  assert.equal(
    HEAT.color[4],
    "rgba(248,113,113,0)",
    "the ramp starts transparent at the red",
  );
  const stops = HEAT.color.slice(5).filter((v) => typeof v === "string");
  assert.ok(
    stops.some((c) => /^rgba\(251,146,60,/.test(c)),
    "the ramp passes through the orange",
  );
  assert.ok(
    stops.some((c) => /^rgba\(248,113,113,/.test(c)),
    "the ramp passes through the signal red",
  );
  assert.equal(
    stops.at(-1),
    "rgba(185,28,28,1)",
    "the ramp peaks at a deep red, so darker is more",
  );
});

test("heat is capped and tuned so a busy week does not paint the whole Gulf", () => {
  assert.equal(HEAT.max, 0.8, "the layer caps at 0.8");
  const intensity = zoomStops(HEAT.intensity);
  assert.deepEqual(
    intensity.map(([z]) => z),
    [4, 8, 12],
  );
  assert.ok(
    intensity[0][1] < intensity[1][1] && intensity[1][1] < intensity[2][1],
    "intensity steps up with zoom",
  );
  const radius = zoomStops(HEAT.radius);
  assert.deepEqual(
    radius.map(([z]) => z),
    [4, 8, 12],
  );
  assert.ok(
    radius[0][1] < radius[1][1] && radius[1][1] < radius[2][1],
    "radius scales with zoom",
  );
});

const evaluate = (expression, feature, strict = false) => {
  if (!Array.isArray(expression)) return expression;
  const [op, ...args] = expression;
  if (op === "get") return feature[args[0]];
  if (op === "literal") return args[0];
  if (op === "all") return args.every((arg) => evaluate(arg, feature, strict));
  if (op === "any") return args.some((arg) => evaluate(arg, feature, strict));
  if (op === "in")
    return evaluate(args[1], feature, strict).includes(
      evaluate(args[0], feature, strict),
    );
  if (op === "length") {
    const value = evaluate(args[0], feature, strict);
    if (typeof value === "string") return [...value].length;
    if (strict)
      throw new Error(
        `length of ${value}: maplibre 6 warns and reads the branch as false`,
      );
    return null;
  }
  if (op === "coalesce") {
    for (const arg of args) {
      const value = evaluate(arg, feature, strict);
      if (value !== null && value !== undefined) return value;
    }
    return null;
  }
  if (op === "==") {
    return (
      evaluate(args[0], feature, strict) === evaluate(args[1], feature, strict)
    );
  }
  if (op === "case") {
    for (let i = 0; i < args.length - 1; i += 2) {
      if (evaluate(args[i], feature, strict))
        return evaluate(args[i + 1], feature, strict);
    }
    return evaluate(args[args.length - 1], feature, strict);
  }
  throw new Error(`unhandled expression ${op}`);
};
const countryName = (feature, strict = false) =>
  evaluate(COUNTRY_NAME, feature, strict);
const countryLabel = (feature, strict = false) =>
  evaluate(COUNTRY_LABEL, feature, strict);

test("the resting and hover country layers share one text-field that reads UAE over the Emirates", () => {
  const style = new MapController().style();
  const countries = style.layers.find((l) => l.id === "countries");
  const focus = new MapController().countryFocusLayer();
  assert.equal(countries.layout["text-field"], COUNTRY_LABEL);
  assert.equal(focus.layout["text-field"], COUNTRY_LABEL);
  assert.equal(countryLabel({ "name:en": "United Arab Emirates" }), "UAE");
  assert.equal(countryLabel({ "name:en": "Iraq" }), "Iraq");
});

test("a one-letter English name falls back to the Latin name and then the local name", () => {
  assert.equal(
    countryName({ "name:en": "T", "name:latin": "Türkiye" }),
    "Türkiye",
  );
  assert.equal(
    countryName({ "name:en": "T", "name:latin": "Turkey" }),
    "Turkey",
  );
  assert.equal(countryName({ "name:en": "T", name: "Türkiye" }), "Türkiye");
  assert.equal(
    countryName({ "name:en": "Turkey", "name:latin": "Türkiye" }),
    "Turkey",
    "a full English name is left alone",
  );
  assert.equal(countryName({ name: "Türkiye" }), "Türkiye");
});

test("a tile with no English name hands maplibre a string, never a null length", () => {
  assert.equal(
    countryName({ name: "Türkiye" }, true),
    "Türkiye",
    "the local name, the same as the one-letter case",
  );
  assert.equal(countryLabel({ name: "Türkiye" }, true), "Türkiye");
  assert.equal(
    countryName({ "name:latin": "Türkiye" }, true),
    "Türkiye",
    "the Latin name when there is no local name",
  );
});

test("the region list is the brief's eleven points with lng and lat in range", () => {
  assert.equal(WIDE_REGIONS.length, 11);
  const names = new Set(WIDE_REGIONS.map(([name]) => name));
  for (const name of [
    "Levant",
    "Gulf States",
    "Caucasus",
    "Horn of Africa",
    "Balkans",
    "Baltics",
    "Central Asia",
    "Benelux",
    "Central Europe",
    "West Africa",
    "Great Lakes",
  ]) {
    assert.ok(names.has(name), `${name} is a region`);
  }
  for (const [name, lng, lat] of WIDE_REGIONS) {
    assert.ok(lng >= -180 && lng <= 180, `${name} lng ${lng} is in range`);
    assert.ok(lat >= -90 && lat <= 90, `${name} lat ${lat} is in range`);
  }
});

test("the style names every country below zoom 4 and hides the labels that collide", () => {
  const style = new MapController().style();
  const countries = style.layers.find((l) => l.id === "countries");
  const wide = style.layers.find((l) => l.id === "countries-wide");
  const regions = style.layers.find((l) => l.id === "regions");
  assert.equal(countries.minzoom, 4, "the full country set starts at zoom 4");
  assert.equal(wide.maxzoom, 4, "the same names carry under zoom 4");
  assert.equal(regions.maxzoom, 4, "the region names stop at zoom 4");
  assert.equal(
    wide.filter.some((arm) => Array.isArray(arm) && arm[0] === "in"),
    false,
    "no keep list: the same countries are drawn at every zoom",
  );
  assert.deepEqual(wide.filter, [
    "all",
    ["==", ["get", "class"], "country"],
    ["!=", ["get", "name:en"], "Palestinian Territories"],
  ]);
  assert.deepEqual(countries.filter, [
    "all",
    ["==", "class", "country"],
    ["!=", "name:en", "Palestinian Territories"],
  ]);
  for (const layer of [countries, wide]) {
    assert.equal(
      layer.layout["text-allow-overlap"],
      undefined,
      `${layer.id} lets a crowded name hide`,
    );
    assert.equal(
      layer.layout["text-ignore-placement"],
      undefined,
      `${layer.id} takes part in placement`,
    );
  }
  assert.equal(regions.source, "regions");
  const source = style.sources.regions;
  assert.equal(source.type, "geojson");
  assert.equal(source.data.features.length, WIDE_REGIONS.length);
  assert.deepEqual(source.data.features[0].geometry.coordinates, [
    WIDE_REGIONS[0][1],
    WIDE_REGIONS[0][2],
  ]);
  assert.deepEqual(source.data.features[0].properties.name, WIDE_REGIONS[0][0]);
});

function fakeElement(tag) {
  const el = {
    tag,
    className: "",
    textContent: "",
    type: "",
    hidden: false,
    children: [],
    listeners: {},
    append(...kids) {
      el.children.push(...kids);
    },
    addEventListener(name, fn) {
      el.listeners[name] = fn;
    },
    remove() {
      el.removed = true;
    },
  };
  return el;
}

globalThis.document = {
  createElement: (tag) => fakeElement(tag),
  addEventListener: () => {},
  removeEventListener: () => {},
};

const MEDIA_BUTTON = {
  dataset: { mediaUrl: "https://example.com/m.png", mediaType: "image" },
};

function rigCorner(hasCorner) {
  const controller = new MapController();
  controller.canvasTarget = { append() {} };
  controller.cornerTarget = { hidden: false };
  controller.hasCornerTarget = hasCorner;
  return controller;
}

test("a wire VID or IMG with a corner stream shows BACK TO LIVE and restores the corner", () => {
  const controller = rigCorner(true);
  controller.showMedia(MEDIA_BUTTON);
  assert.equal(
    controller.cornerTarget.hidden,
    true,
    "the corner stream tucks under the media",
  );
  const box = controller.mediaBox;
  assert.ok(box, "the media box shows");
  const close = box.children.find((c) => c.tag === "button");
  assert.equal(close.className, "went-live");
  assert.equal(close.textContent, "◂ BACK TO LIVE");
  close.listeners.click();
  assert.equal(controller.mediaBox, null, "the media box is gone");
  assert.equal(
    controller.cornerTarget.hidden,
    false,
    "the corner stream is back",
  );
});

test("without a corner stream the plain × close stays", () => {
  const controller = rigCorner(false);
  controller.showMedia(MEDIA_BUTTON);
  const box = controller.mediaBox;
  const close = box.children.find((c) => c.tag === "button");
  assert.equal(close.className, "civ-media-close");
  assert.equal(close.textContent, "×");
  close.listeners.click();
  assert.equal(controller.mediaBox, null);
});

test("a second VID with the corner tucked under keeps BACK TO LIVE", () => {
  const controller = rigCorner(true);
  controller.showMedia(MEDIA_BUTTON);
  controller.showMedia(MEDIA_BUTTON);
  const close = controller.mediaBox.children.find((c) => c.tag === "button");
  assert.equal(
    close.className,
    "went-live",
    "the corner exists, so BACK TO LIVE stays",
  );
  close.listeners.click();
  assert.equal(controller.cornerTarget.hidden, false);
});

test("the top-of-stack group holds every moving and event glyph", () => {
  const glyphs = [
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
    "trails",
    "flyers",
  ];
  for (const id of glyphs) {
    assert.ok(GLYPH_LAYERS.includes(id), `${id} is in the top-of-stack group`);
  }
});

test("no place-name label or token layer sits in the top-of-stack group", () => {
  const labels = [
    "tokens",
    "flash",
    "waters",
    "lines-label",
    "borders-focus",
    "countries-focus",
    "countries-wide",
    "regions",
  ];
  for (const id of labels) {
    assert.ok(!GLYPH_LAYERS.includes(id), `${id} stays under the glyphs`);
  }
});

test("the focus label is the group's lowest entry and the flyers the highest", () => {
  assert.equal(
    GLYPH_LAYERS[0],
    "tokens-focus",
    "the hovered name sits above the other labels, below every glyph",
  );
  assert.equal(
    GLYPH_LAYERS[1],
    "sea",
    "the sea-hit icons sit above the names and below the moving glyphs",
  );
  assert.equal(
    GLYPH_LAYERS[2],
    "aircraft",
    "the aircraft sits above the sea hits",
  );
  assert.equal(
    GLYPH_LAYERS[GLYPH_LAYERS.length - 1],
    "flyers",
    "the flyers stay topmost",
  );
});

function hoverRig({
  spotlit = false,
  reduceMotion = false,
  countries = ["Iran"],
  flagLayers = true,
} = {}) {
  const controller = new MapController();
  const calls = { setFilter: [], paint: [] };
  controller.map = {
    getLayer: (layer) => flagLayers || !layer.startsWith("flag"),
    setFilter: (layer, filter) => calls.setFilter.push([layer, filter]),
    setPaintProperty: (layer, prop, value) =>
      calls.paint.push([layer, prop, value]),
  };
  controller.countriesValue = countries.map((name) => ({ name, aliases: [] }));
  controller.spotlit = spotlit;
  controller.reduceMotion = reduceMotion;
  return { controller, calls };
}

const NAME = (name) => ["==", ["get", "name"], name];

const IN = (name) => ["in", ["get", "name"], ["literal", [name]]];

const LABEL = (labels, codes = []) => [
  "all",
  ["==", ["get", "class"], "country"],
  [
    "any",
    ["in", COUNTRY_NAME, ["literal", labels]],
    ["in", ["get", "iso_a2"], ["literal", codes]],
  ],
];

const focusPairs = [
  ["borders-focus", "line-opacity", 0.9],
  ["flag-outline", "line-opacity", 0.9],
  ["countries-focus", "text-opacity", 1],
  ["flag-focus", "fill-opacity", 0.28],
];

const assertFocus = (calls, name) => {
  assert.deepEqual(calls.setFilter.find(([l]) => l === "flag")[1], NAME(name));
  assert.deepEqual(
    calls.setFilter.find(([l]) => l === "flag-outline")[1],
    IN(name),
  );
  assert.deepEqual(
    calls.setFilter.find(([l]) => l === "borders-focus")[1],
    IN(name),
  );
  assert.deepEqual(
    calls.setFilter.find(([l]) => l === "countries-focus")[1],
    LABEL([name]),
  );
  for (const [layer, prop, value] of focusPairs)
    assert.deepEqual(
      calls.paint.find(([l, p]) => l === layer && p === prop),
      [layer, prop, value],
    );
};

test("hovering a country fills its flag, outlines it and fades its name in", () => {
  const { controller, calls } = hoverRig();
  controller.showCountry("Iran");
  assertFocus(calls, "Iran");
});

test("a country no situation names gets the fill, the outline and the name", () => {
  const { controller, calls } = hoverRig({ countries: ["Iran"] });
  controller.showCountry("Brazil");
  assertFocus(calls, "Brazil");
});

test("a country Natural Earth abbreviates fades its English name in", () => {
  const { controller, calls } = hoverRig({ countries: ["Iran"] });
  controller.showCountry("Bosnia and Herz.", "Bosnia and Herzegovina");
  assert.deepEqual(
    calls.setFilter.find(([l]) => l === "flag")[1],
    NAME("Bosnia and Herz."),
  );
  assert.deepEqual(
    calls.setFilter.find(([l]) => l === "flag-outline")[1],
    IN("Bosnia and Herz."),
  );
  assert.deepEqual(
    calls.setFilter.find(([l]) => l === "countries-focus")[1],
    LABEL(["Bosnia and Herzegovina"]),
  );
});

test("a hover never lights the continent that shares the country's name", () => {
  const { controller, calls } = hoverRig({ countries: ["Iran"] });
  controller.showCountry("Australia", "Australia", "AU");
  const filter = calls.setFilter.find(([l]) => l === "countries-focus")[1];
  const continent = { class: "continent", "name:en": "Australia" };
  const country = { class: "country", "name:en": "Australia", iso_a2: "AU" };
  assert.equal(evaluate(filter, continent), false);
  assert.equal(evaluate(filter, country), true);
});

test("a country the map's tiles name another way fades its name in by its code", () => {
  const { controller, calls } = hoverRig({ countries: ["Iran"] });
  controller.showCountry(
    "United States of America",
    "United States of America",
    "US",
  );
  assert.deepEqual(
    calls.setFilter.find(([l]) => l === "countries-focus")[1],
    LABEL(["United States of America"], ["US"]),
  );
});

test("a hover before the flag layers land still goes bold, with no fill", () => {
  const { controller, calls } = hoverRig({
    countries: ["Kuwait"],
    flagLayers: false,
  });
  controller.showCountry("Kuwait");
  assert.equal(
    calls.setFilter.some(([l]) => l === "flag"),
    false,
  );
  assert.equal(
    calls.setFilter.some(([l]) => l === "flag-outline"),
    false,
  );
  assert.deepEqual(
    calls.paint.find(([l, p]) => l === "borders-focus" && p === "line-opacity"),
    ["borders-focus", "line-opacity", 0.9],
  );
  assert.deepEqual(
    calls.paint.find(
      ([l, p]) => l === "countries-focus" && p === "text-opacity",
    ),
    ["countries-focus", "text-opacity", 1],
  );
  assert.equal(
    calls.paint.some(([l, p]) => l === "flag-focus" && p === "fill-opacity"),
    false,
  );
});

function layerRig() {
  const controller = new MapController();
  const calls = { sources: [], layers: [], moved: [], data: [], fetched: [] };
  controller.stampValue = 12;
  controller.map = {
    addSource: (id, source) => calls.sources.push([id, source]),
    addLayer: (layer, before) => calls.layers.push([layer, before]),
    getLayer: () => null,
    getSource: (id) => ({
      setData: (data) => calls.data.push([id, data]),
    }),
    moveLayer: (id) => calls.moved.push(id),
  };
  return { controller, calls };
}

test("the map loads every country's bands and keeps their outlines apart", async () => {
  const { controller, calls } = layerRig();
  const fetched = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    fetched.push(url);
    return {
      json: async () => ({
        features: [
          {
            properties: { name: "Iran", color: "#239f40" },
            geometry: { type: "MultiPolygon", coordinates: [] },
          },
          {
            properties: {
              name: "Brazil",
              colors: ["#229e45"],
              label: "Brazil",
              code: "BR",
            },
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [0, 0],
                  [0, 2],
                  [3, 2],
                  [3, 0],
                  [0, 0],
                ],
              ],
            },
          },
        ],
      }),
    };
  };
  try {
    controller.addFlagLayers();
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(calls.sources, [
    [
      "flags",
      { type: "geojson", data: { type: "FeatureCollection", features: [] } },
    ],
    [
      "flag-outlines",
      { type: "geojson", data: { type: "FeatureCollection", features: [] } },
    ],
  ]);
  const hit = calls.layers.find(([layer]) => layer.id === "flag-hit")[0];
  assert.equal(
    hit.filter,
    undefined,
    "no country list: every shape in the file answers the hover",
  );
  assert.deepEqual(hit.paint, { "fill-opacity": 0 });
  const fill = calls.layers.find(([layer]) => layer.id === "flag")[0];
  assert.deepEqual(fill.paint["fill-color"], ["get", "color"]);
  const outline = calls.layers.find(
    ([layer]) => layer.id === "flag-outline",
  )[0];
  assert.equal(outline.type, "line");
  assert.equal(outline.source, "flag-outlines");
  assert.deepEqual(outline.filter, NAME(""));
  assert.equal(outline.paint["line-width"], 2.2);
  assert.equal(outline.paint["line-opacity"], 0);
  const [focus, under] = calls.layers.at(-1);
  assert.equal(focus.id, "flag-focus");
  assert.equal(under, "flag", "the focus fill sits under the hovered fill");
  assert.deepEqual(focus.paint["fill-color"], ["get", "color"]);
  assert.deepEqual(fetched, ["/maps/flags.geojson?v=12"]);
  const drawn = Object.fromEntries(calls.data);
  assert.equal(drawn.flags.features.length, 2, "the roster band and Brazil's");
  assert.equal(drawn.flags.features[0].properties.color, "#239f40");
  assert.deepEqual(drawn.flags.features[1].properties, {
    name: "Brazil",
    color: "#229e45",
    label: "Brazil",
    code: "BR",
  });
  assert.equal(drawn["flag-outlines"].features.length, 1);
  assert.deepEqual(drawn["flag-outlines"].features[0].properties.colors, [
    "#229e45",
  ]);
});

test("pointer leaving a country reverts everything", () => {
  const { controller, calls } = hoverRig();
  controller.showCountry("Iran");
  controller.showCountry("");
  assert.deepEqual(
    calls.setFilter.filter(([l]) => l === "flag").at(-1)[1],
    NAME(""),
  );
  assert.deepEqual(
    calls.paint
      .filter(([l, p]) => l === "borders-focus" && p === "line-opacity")
      .at(-1),
    ["borders-focus", "line-opacity", 0],
  );
  assert.deepEqual(
    calls.paint
      .filter(([l, p]) => l === "flag-outline" && p === "line-opacity")
      .at(-1),
    ["flag-outline", "line-opacity", 0],
  );
  assert.deepEqual(
    calls.paint
      .filter(([l, p]) => l === "countries-focus" && p === "text-opacity")
      .at(-1),
    ["countries-focus", "text-opacity", 0],
  );
  assert.deepEqual(
    calls.paint
      .filter(([l, p]) => l === "flag-focus" && p === "fill-opacity")
      .at(-1),
    ["flag-focus", "fill-opacity", 0],
  );
});

test("spotlight(null) clears without throwing", () => {
  const { controller, calls } = hoverRig();
  controller.element = {
    querySelector: () => {
      throw new Error("must not be queried for a null id");
    },
  };
  [
    "arcs",
    "landed",
    "loiters",
    "hits",
    "alerts",
    "launches",
    "defenses",
  ].forEach((k) => void Object.defineProperty(controller, k, { value: [] }));
  assert.doesNotThrow(() => controller.spotlight(null));
  assert.equal(controller.spotlit, false);
  assert.deepEqual(
    calls.paint
      .filter(([l, p]) => l === "tokens-focus" && p === "text-opacity")
      .at(-1),
    ["tokens-focus", "text-opacity", 0],
  );
});

test("a live wire-row spotlight keeps its own country when the pointer leaves", () => {
  const { controller, calls } = hoverRig({ spotlit: true });
  controller.showCountry("Iran");
  controller.showCountry("");
  assert.deepEqual(
    calls.paint
      .filter(([l, p]) => l === "borders-focus" && p === "line-opacity")
      .at(-1),
    ["borders-focus", "line-opacity", 0.9],
  );
});

test("reduced motion switches the focus at once, no fade", () => {
  const { controller, calls } = hoverRig({ reduceMotion: true });
  controller.showCountry("Iran");
  assert.deepEqual(
    calls.paint.find(
      ([l, p]) => l === "borders-focus" && p === "line-opacity-transition",
    ),
    ["borders-focus", "line-opacity-transition", { duration: 0, delay: 0 }],
  );
});

test("hovering a country fades its focus in 150ms, so it keeps up with the cursor", () => {
  const { controller, calls } = hoverRig();
  controller.showCountry("Iran");
  for (const [layer, prop] of focusPairs)
    assert.deepEqual(
      calls.paint.find(([l, p]) => l === layer && p === `${prop}-transition`),
      [layer, `${prop}-transition`, { duration: 150, delay: 0 }],
    );
});

test("hovering a line fades its edge and label in 150ms", () => {
  const { controller, calls } = hoverRig();
  controller.focusStanding("lines", "Blue Line");
  for (const [layer, prop] of [
    ["lines-focus", "line-opacity"],
    ["lines-label", "text-opacity"],
  ])
    assert.deepEqual(
      calls.paint.find(([l, p]) => l === layer && p === `${prop}-transition`),
      [layer, `${prop}-transition`, { duration: 150, delay: 0 }],
    );
});

test("a wire-row pan takes 250ms, so it keeps up with a sweep down the wire", () => {
  const { ctrl, calls } = rig({
    events: { hits: [{ id: 5, lng: 55, lat: 25 }] },
    countries: [{ name: "Iran", aliases: [] }],
  });
  const moved = [];
  ctrl.map.easeTo = (options) => moved.push(options);
  ctrl.homeZoom = () => 6;
  ctrl.wire = 0;
  ctrl.showCountry("Iran");
  ctrl.centerOn(5);
  const camera = moved.at(-1);
  assert.equal(camera.duration, 250, "the camera move takes 250ms");
  const [, , dim] = calls.setPaintProperty.find(
    ([l, p]) => l === "borders-focus" && p === "line-opacity-transition",
  );
  assert.ok(
    dim.duration <= camera.duration,
    "the dim of the layers out of focus ends no later than the camera",
  );
});

const FOCUS_LAYERS = [
  "tokens-focus",
  "countries-focus",
  "borders-focus",
  "flag-focus",
  "flag-outline",
];

function rig({ events = {}, place = null, countries = [] } = {}) {
  const calls = { setFilter: [], setPaintProperty: [] };
  const targets = Object.fromEntries(
    Object.entries(events).map(([name, list]) => [
      `${name}Target`,
      { textContent: JSON.stringify(list) },
    ]),
  );
  const ctrl = new MapController();
  ctrl.map = {
    getLayer: (id) => FOCUS_LAYERS.includes(id),
    setFilter: (layer, filter) => calls.setFilter.push([layer, filter]),
    setPaintProperty: (layer, prop, value) =>
      calls.setPaintProperty.push([layer, prop, value]),
  };
  ctrl.element = {
    querySelector: () => (place ? { dataset: { place } } : null),
  };
  ctrl.countriesValue = countries;
  ctrl.reduceMotion = false;
  ctrl.spotlit = false;
  Object.assign(ctrl, {
    arcsTarget: { textContent: "[]" },
    landedTarget: { textContent: "[]" },
    loitersTarget: { textContent: "[]" },
    hitsTarget: { textContent: "[]" },
    alertsTarget: { textContent: "[]" },
    launchesTarget: { textContent: "[]" },
    defensesTarget: { textContent: "[]" },
    hasAlertsTarget: true,
    hasLaunchesTarget: true,
    hasDefensesTarget: true,
    ...targets,
  });
  return { ctrl, calls };
}

const paintValue = (calls, layer, prop) =>
  calls.setPaintProperty
    .filter(([l, p]) => l === layer && p === prop)
    .map(([, , v]) => v);

test("every kind of event line keeps its animation: the spotlight stays off", () => {
  const cases = {
    arcs: [{ id: 1, target: "Sana'a" }],
    hits: [{ id: 2, name: "Bandar Abbas" }],
    alerts: [{ id: 3, name: "Tel Aviv" }],
    launches: [{ id: 4, name: "Yemen" }],
    defenses: [{ id: 5, name: "Al Dhafra" }],
    landed: [{ id: 6, target: "Dnipro", kind: "missile" }],
    loiters: [{ id: 7, place: "Kermanshah" }],
  };
  for (const [kind, list] of Object.entries(cases)) {
    const { ctrl, calls } = rig({ events: { [kind]: list }, place: "Yemen" });
    ctrl.spotlight(list[0].id);
    assert.equal(ctrl.spotlit, false, `${kind} line keeps the spotlight off`);
    assert.deepEqual(
      paintValue(calls, "flag-focus", "fill-opacity"),
      [0],
      `${kind} line draws no flag fill`,
    );
    assert.deepEqual(
      paintValue(calls, "borders-focus", "line-opacity"),
      [0],
      `${kind} line bolds no border`,
    );
    assert.deepEqual(
      paintValue(calls, "countries-focus", "text-opacity"),
      [0],
      `${kind} line bolds no country label`,
    );
    assert.deepEqual(
      paintValue(calls, "tokens-focus", "text-opacity"),
      [0],
      `${kind} line bolds no token label`,
    );
    assert.equal(calls.setFilter.length, 0, `${kind} line swaps no filters`);
  }
});

test("a line that names only a country, with no event, still brings the country forward", () => {
  const { ctrl, calls } = rig({
    place: "Yemen",
    countries: [{ name: "Yemen", aliases: [] }],
  });
  ctrl.spotlight(11);
  assert.equal(ctrl.spotlit, true);
  assert.deepEqual(paintValue(calls, "flag-focus", "fill-opacity"), [0.28]);
  assert.deepEqual(paintValue(calls, "borders-focus", "line-opacity"), [0.9]);
  assert.deepEqual(paintValue(calls, "countries-focus", "text-opacity"), [1]);
  assert.deepEqual(paintValue(calls, "tokens-focus", "text-opacity"), [1]);
  assert.deepEqual(
    calls.setFilter.filter(([l]) => l === "tokens-focus"),
    [["tokens-focus", ["in", ["get", "name"], ["literal", ["Yemen"]]]]],
  );
  assert.deepEqual(
    calls.setFilter.filter(([l]) => l === "flag-focus"),
    [["flag-focus", ["in", ["get", "name"], ["literal", ["Yemen"]]]]],
  );
});

test("a line that names a token place, with no event, still bolds the label", () => {
  const { ctrl, calls } = rig({ place: "Bandar Abbas", countries: [] });
  ctrl.spotlight(12);
  assert.equal(ctrl.spotlit, true);
  assert.deepEqual(paintValue(calls, "tokens-focus", "text-opacity"), [1]);
  assert.deepEqual(paintValue(calls, "flag-focus", "fill-opacity"), [0.28]);
});

test("moving off the wire clears a live spotlight", () => {
  const { ctrl, calls } = rig({
    place: "Yemen",
    countries: [{ name: "Yemen", aliases: [] }],
  });
  ctrl.spotlight(11);
  ctrl.spotlight(null);
  assert.equal(ctrl.spotlit, false);
  assert.deepEqual(paintValue(calls, "flag-focus", "fill-opacity"), [0.28, 0]);
  assert.deepEqual(paintValue(calls, "tokens-focus", "text-opacity"), [1, 0]);
});

const loiterCtrl = (list) => {
  const ctrl = new MapController();
  ctrl.loitersTarget = { textContent: JSON.stringify(list) };
  return ctrl;
};

test("a drone loiter is three drones wandering the area over the place", () => {
  const ctrl = loiterCtrl([
    { id: 7, place: "Kermanshah", kind: "drone", lng: 47.06, lat: 34.31 },
  ]);
  ctrl.trailData = [];
  const features = ctrl.loiterFeatures();
  assert.equal(features.length, 3);
  assert.ok(
    features.every(
      (f) =>
        f.properties.kind === "drone" &&
        f.properties.id === 7 &&
        f.properties.loiter === true,
    ),
  );
  for (const f of features) {
    const [lng, lat] = f.geometry.coordinates;
    assert.ok(
      Math.abs(lng - 47.06) < 0.6 && Math.abs(lat - 34.31) < 0.6,
      "each drone stays over the area",
    );
  }
  assert.equal(
    ctrl.trailData.length,
    0,
    "a loiter leaves no dashed flight trail",
  );
  assert.equal(
    ctrl.wakeData.length,
    3 * 16,
    "each drone trails 16 fading wake pieces",
  );
  const [near, far] = [ctrl.wakeData[0], ctrl.wakeData[15]];
  assert.ok(
    near.properties.opacity > 0.7 && far.properties.opacity < 0.1,
    "the wake is full at the glyph and gone at the far end",
  );
  assert.ok(
    near.properties.width > far.properties.width,
    "and thins toward the far end",
  );
});

test("the loiter paths are seeded from the row, so every reload draws the same ones", () => {
  const l = {
    id: 7,
    place: "Kermanshah",
    kind: "drone",
    lng: 47.06,
    lat: 34.31,
  };
  assert.deepEqual(loiterPaths(l), loiterPaths({ ...l }));
  assert.notDeepEqual(
    loiterPaths(l),
    loiterPaths({ ...l, id: 8 }),
    "another row wanders differently",
  );
  const [p, q] = loiterPaths(l);
  assert.notEqual(p.tilt, q.tilt, "the drones of one row take different paths");
  assert.ok(
    p.a >= 18 && p.a <= 30,
    "a drone's path spans tens of km, readable at the default zoom",
  );
  assert.deepEqual(
    loiterPoint(l, p, 0),
    [47.06, 34.31],
    "a figure-eight crosses the place itself",
  );
});

test("a jets loiter is a pair on their own paths", () => {
  const ctrl = loiterCtrl([
    { id: 8, place: "Kermanshah", kind: "jets", lng: 47.06, lat: 34.31 },
  ]);
  const features = ctrl.loiterFeatures();
  assert.equal(features.length, 2);
  assert.ok(
    features.every(
      (f) => f.properties.kind === "jets" && f.properties.id === 8,
    ),
  );
  const [a, b] = features.map((f) => f.geometry.coordinates);
  assert.ok(
    Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.01,
    "the pair is not stacked",
  );
});

test("a loiter that leaves the live set draws nothing", () => {
  assert.deepEqual(loiterCtrl([]).loiterFeatures(), []);
});

test("hovering a loiter glyph tags it as circling the place", () => {
  const ctrl = loiterCtrl([
    { id: 7, place: "Kermanshah", kind: "drone", lng: 47.06, lat: 34.31 },
  ]);
  let text = "";
  ctrl.eta = {
    setLngLat: () => ({
      setText: (t) => ({
        addTo: () => {
          text = t;
        },
      }),
    }),
  };
  ctrl.map = {};
  ctrl.tag({ properties: { id: 7, loiter: true } }, { lng: 47.06, lat: 34.31 });
  assert.equal(text, "DRONE ACTIVITY OVER KERMANSHAH");
});

const tokensPass = (filter, props, zoom) => {
  assert.equal(filter[0], "all");
  const [, noSea, noFlash, band] = filter;
  assert.deepEqual(noSea, ["!=", ["get", "kind"], "sea"]);
  assert.deepEqual(noFlash, ["!=", ["get", "state"], "flash"]);
  assert.equal(band[0], "any");
  const run = (e) => {
    if (typeof e !== "object") return e;
    const [op, ...rest] = e;
    if (op === "get") return props[rest[0]];
    if (op === "zoom") return zoom;
    if (op === "!=") return run(rest[0]) !== rest[1];
    if (op === "==") return run(rest[0]) === rest[1];
    if (op === "<=") return run(rest[0]) <= run(rest[1]);
    if (op === "step") {
      let out = rest[1];
      for (let i = 2; i < rest.length; i += 2)
        if (run(rest[0]) >= rest[i]) out = rest[i + 1];
      return out;
    }
    if (op === "all") return rest.every(run);
    if (op === "any") return rest.some(run);
    throw new Error(`unhandled filter op ${op}`);
  };
  return run(filter);
};

test("the tokens filter is one all with the sea and flash exclusions and one band arm", () => {
  const filter = tokensFilter();
  assert.equal(filter[0], "all");
  assert.equal(filter.length, 4);
  const band = filter[3];
  assert.deepEqual(band[0], "any");
  assert.deepEqual(band[1], ["==", ["get", "active"], true]);
  assert.equal(band[2][0], "<=");
  assert.equal(band[2][1][0], "get", "the priority is the band input");
  assert.equal(band[2][2][0], "step", "the threshold is a zoom step");
  assert.equal(band[2][2][2], 1, "priority 1 shows at every zoom");
});

test("the first-guess bands are the brief's numbers", () => {
  assert.deepEqual(TOKEN_BANDS, [5, 6.5]);
});

test("at zoom 3 only the priority 1 kinds pass, and an active city passes with them", () => {
  const filter = tokensFilter();
  assert.equal(
    tokensPass(
      filter,
      { kind: "capital", state: "none", priority: 1, active: false },
      3,
    ),
    true,
  );
  assert.equal(
    tokensPass(
      filter,
      { kind: "strait", state: "none", priority: 1, active: false },
      3,
    ),
    true,
  );
  assert.equal(
    tokensPass(
      filter,
      { kind: "base", state: "none", priority: 1, active: false },
      3,
    ),
    true,
  );
  assert.equal(
    tokensPass(
      filter,
      { kind: "us_base", state: "none", priority: 1, active: false },
      3,
    ),
    true,
  );
  assert.equal(
    tokensPass(
      filter,
      { kind: "port", state: "none", priority: 2, active: false },
      3,
    ),
    false,
  );
  assert.equal(
    tokensPass(
      filter,
      { kind: "site", state: "none", priority: 2, active: false },
      3,
    ),
    false,
  );
  assert.equal(
    tokensPass(
      filter,
      { kind: "city", state: "none", priority: 3, active: false },
      3,
    ),
    false,
  );
  assert.equal(
    tokensPass(
      filter,
      { kind: "city", state: "none", priority: 3, active: true },
      3,
    ),
    true,
  );
});

test("at zoom 5.5 the priority 2 kinds join and the cities still wait", () => {
  const filter = tokensFilter();
  assert.equal(
    tokensPass(
      filter,
      { kind: "port", state: "none", priority: 2, active: false },
      5.5,
    ),
    true,
  );
  assert.equal(
    tokensPass(
      filter,
      { kind: "site", state: "none", priority: 2, active: false },
      5.5,
    ),
    true,
  );
  assert.equal(
    tokensPass(
      filter,
      { kind: "city", state: "none", priority: 3, active: false },
      5.5,
    ),
    false,
  );
});

test("at zoom 7 every kind passes, and the sea and flash exclusions still hold", () => {
  const filter = tokensFilter();
  assert.equal(
    tokensPass(
      filter,
      { kind: "city", state: "none", priority: 3, active: false },
      7,
    ),
    true,
  );
  assert.equal(
    tokensPass(
      filter,
      { kind: "sea", state: "none", priority: 0, active: false },
      7,
    ),
    false,
  );
  assert.equal(
    tokensPass(
      filter,
      { kind: "capital", state: "flash", priority: 0, active: true },
      7,
    ),
    false,
  );
});

test("a region is a kind the map draws, at the city tier", () => {
  assert.ok(KINDS.includes("region"), "the region glyph images are built");
  assert.deepEqual(
    KINDS,
    [...Object.keys(PRIORITY), "sea"],
    "every priority kind has its images, and the sea besides",
  );
  assert.equal(
    typeof PRIORITY.region,
    "number",
    "a region place gets a priority from its kind",
  );
  assert.equal(
    PRIORITY.region,
    PRIORITY.city,
    "a region draws with the cities it used to pose as",
  );
});

test("a region place gets a priority and the region glyph's image name", () => {
  const ctrl = new MapController();
  ctrl.placesValue = [
    { name: "Mordovia", lat: 54.19, lng: 45.18, kind: "region" },
  ];
  ctrl.hitsTarget = { textContent: "[]" };
  ctrl.alertsTarget = { textContent: "[]" };
  ctrl.launchesTarget = { textContent: "[]" };
  ctrl.arcsTarget = { textContent: "[]" };
  ctrl.hasAlertsTarget = true;
  ctrl.hasLaunchesTarget = true;
  const [feature] = ctrl.geojson().features;
  assert.equal(feature.properties.kind, "region");
  assert.equal(feature.properties.priority, PRIORITY.region);
  assert.equal(
    `${feature.properties.kind}-${feature.properties.state}`,
    "region-none",
    "the tokens layer looks up the region glyph",
  );
  assert.ok(KINDS.includes(feature.properties.kind), "so all its states exist");
  assert.ok(STATES.includes(feature.properties.state));
  assert.equal(
    tokensPass(tokensFilter(), feature.properties, 7),
    true,
    "the region token passes the bands where a city does",
  );
});

test("every place the map draws is a kind its glyphs are built for", () => {
  const offTheTokens = ["country", "waters"];
  const unknown = loadMaps().flatMap(({ key, map }) =>
    (map.places ?? [])
      .filter((p) => !offTheTokens.includes(p.kind) && !KINDS.includes(p.kind))
      .map((p) => `${key}/${p.name} is a ${p.kind}`),
  );
  assert.deepEqual(unknown, []);
});

const expressionValue = (e, props, zoom) => {
  if (typeof e !== "object") return e;
  const [op, ...rest] = e;
  if (op === "get") return props[rest[0]];
  if (op === "zoom") return zoom;
  if (op === "literal") return rest[0];
  if (op === "in")
    return expressionValue(rest[1], props, zoom).includes(
      expressionValue(rest[0], props, zoom),
    );
  if (op === "case") {
    for (let i = 0; i < rest.length - 1; i += 2)
      if (expressionValue(rest[i], props, zoom))
        return expressionValue(rest[i + 1], props, zoom);
    return expressionValue(rest[rest.length - 1], props, zoom);
  }
  if (op === "interpolate") {
    const stops = rest.slice(2);
    const z = expressionValue(rest[1], props, zoom);
    let out = stops[1];
    for (let i = 2; i < stops.length; i += 2)
      if (z >= stops[i]) out = stops[i + 1];
    return expressionValue(out, props, zoom);
  }
  throw new Error(`unhandled expression op ${op}`);
};

test("a region label takes the city's size, not a site's", () => {
  const size = tokenTextSize();
  for (const zoom of [4, 5, 7, 8]) {
    const region = expressionValue(size, { kind: "region" }, zoom);
    const city = expressionValue(size, { kind: "city" }, zoom);
    const site = expressionValue(size, { kind: "site" }, zoom);
    assert.equal(region, city, `a region label is the city's size at ${zoom}`);
    assert.ok(region < site, `and smaller than a site's at ${zoom}`);
  }
  assert.deepEqual(SMALL_LABEL_KINDS, ["city", "region"]);
});

test("the tokens geojson marks the places with active events", () => {
  const ctrl = new MapController();
  ctrl.placesValue = [
    { name: "Kyiv", lat: 50.45, lng: 30.52, kind: "city" },
    { name: "Odesa", lat: 46.48, lng: 30.73, kind: "port" },
    { name: "Lviv", lat: 49.84, lng: 24.03, kind: "city" },
    { name: "Kharkiv", lat: 49.99, lng: 36.23, kind: "city" },
    { name: "Poltava", lat: 49.59, lng: 34.55, kind: "city" },
  ];
  ctrl.hitsTarget = {
    textContent: JSON.stringify([{ name: "Odesa", sea: false, state: "day" }]),
  };
  ctrl.alertsTarget = {
    textContent: JSON.stringify([{ name: "Lviv", live: true }]),
  };
  ctrl.launchesTarget = {
    textContent: JSON.stringify([{ name: "Kharkiv", live: true }]),
  };
  ctrl.arcsTarget = {
    textContent: JSON.stringify([
      { target: "Kyiv", from: [34.55, 49.59], to: [30.52, 50.45] },
    ]),
  };
  ctrl.hasAlertsTarget = true;
  ctrl.hasLaunchesTarget = true;
  const active = Object.fromEntries(
    ctrl
      .geojson()
      .features.map((f) => [f.properties.name, f.properties.active]),
  );
  assert.equal(active.Odesa, true, "a hit place stays active");
  assert.equal(active.Lviv, true, "a live alert place stays active");
  assert.equal(active.Kharkiv, true, "a live launch site stays active");
  assert.equal(active.Kyiv, true, "an arc target by name stays active");
  assert.equal(
    active.Poltava,
    true,
    "an arc origin by exact coordinates stays active",
  );
});

test("a place with nothing on it rides the bands, not the active list", () => {
  const ctrl = new MapController();
  ctrl.placesValue = [
    { name: "Bandar Abbas", lat: 27.18, lng: 56.28, kind: "port" },
  ];
  ctrl.hitsTarget = { textContent: "[]" };
  ctrl.alertsTarget = { textContent: "[]" };
  ctrl.launchesTarget = { textContent: "[]" };
  ctrl.arcsTarget = { textContent: "[]" };
  ctrl.hasAlertsTarget = true;
  ctrl.hasLaunchesTarget = true;
  assert.equal(ctrl.geojson().features[0].properties.active, false);
});

test("a place hot this week is active at every zoom (issue #101)", () => {
  const ctrl = new MapController();
  ctrl.placesValue = [
    { name: "Ras Tanura", lat: 26.64, lng: 50.16, kind: "port" },
    { name: "Dammam", lat: 26.43, lng: 50.1, kind: "city" },
  ];
  ctrl.hitsTarget = { textContent: "[]" };
  ctrl.alertsTarget = { textContent: "[]" };
  ctrl.launchesTarget = { textContent: "[]" };
  ctrl.arcsTarget = { textContent: "[]" };
  ctrl.heatTarget = { textContent: JSON.stringify([[50.16, 26.64, 0.8]]) };
  ctrl.hasHeatTarget = true;
  ctrl.hasAlertsTarget = true;
  ctrl.hasLaunchesTarget = true;
  const [hot, cold] = ctrl.geojson().features.map((f) => f.properties.active);
  assert.equal(hot, true);
  assert.equal(cold, false);
});

function pointRig(locked) {
  const controller = new MapController();
  controller.locked = locked;
  controller.reduceMotion = false;
  controller.pointed = null;
  const classes = new Set();
  const li = {
    classes,
    scrolled: 0,
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    scrollIntoView: () => {
      li.scrolled++;
    },
  };
  controller.map = { getCanvas: () => ({ style: {} }) };
  controller.element = {
    querySelector: (sel) => (sel.includes("42") ? li : null),
    querySelectorAll: () => [],
  };
  return { controller, li };
}

test("locked: pointing at a row highlights it but never scrolls the wire", () => {
  const { controller, li } = pointRig(true);
  controller.point(42);
  assert.ok(li.classes.has("pointed"), "the row is still highlighted");
  assert.equal(li.scrolled, 0, "the wire does not scroll");
});

test("unlocked: pointing at a row highlights it and scrolls it into view", () => {
  const { controller, li } = pointRig(false);
  controller.point(42);
  assert.ok(li.classes.has("pointed"), "the row is highlighted");
  assert.equal(li.scrolled, 1, "the wire scrolls to the row");
});

function permissiveMap() {
  return new Proxy(
    {},
    {
      get: (_t, name) => {
        if (name === "getLayer") return () => true;
        if (name === "getSource") return () => ({ setData: () => {} });
        if (name === "getFilter") return () => null;
        return () => {};
      },
    },
  );
}

test("pointing at an event on the map isolates it without moving the map", () => {
  const { controller } = pointRig(false);
  const calls = [];
  controller.focus = (id, opts) => calls.push([id, opts]);
  controller.point(42);
  assert.deepEqual(calls, [[42, { pan: false }]]);
});

test("a wire row's focus slides the map to its event; pan: false does not", () => {
  const controller = new MapController();
  controller.map = permissiveMap();
  controller.element = {
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  const lists = {
    arcs: [],
    landed: [],
    loiters: [],
    zones: [],
    hits: [{ id: 42, lng: 56.4, lat: 26.6 }],
    alerts: [],
    launches: [],
    defenses: [],
    outages: [],
    closures: [],
    zonesValue: [],
  };
  for (const [k, v] of Object.entries(lists))
    Object.defineProperty(controller, k, { value: v, configurable: true });
  const centered = [];
  controller.centerOn = (id) => centered.push(id);
  controller.spotlight = () => {};
  controller.focus(42);
  assert.deepEqual(centered, [42], "the default (wire row) slides the map");
  controller.focus(null);
  controller.focus(42, { pan: false });
  assert.deepEqual(centered, [42], "a map hover does not slide the map");
});

function fakeStorage() {
  const store = new Map();
  return {
    store,
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

test("the lock state round-trips through localStorage", () => {
  const storage = fakeStorage();
  writeLock(true, storage);
  assert.equal(readLock(storage), true);
  writeLock(false, storage);
  assert.equal(readLock(storage), false);
});

function fakeLockButton() {
  const attrs = {};
  return {
    attrs,
    title: "",
    setAttribute: (k, v) => {
      attrs[k] = String(v);
    },
  };
}

test("a frame reload re-reads the lock and the button reflects it", () => {
  const storage = fakeStorage();
  writeLock(true, storage);
  const controller = new MapController();
  controller.locked = readLock(storage);
  assert.equal(controller.locked, true);
  const button = fakeLockButton();
  controller.hasLockTarget = true;
  controller.lockTarget = button;
  controller.syncLock();
  assert.equal(button.attrs["aria-pressed"], "true");
  assert.equal(
    button.title,
    "Unlock the wire: hovering the map scrolls to the event",
  );
});

test("toggleLock flips the state, persists it, and pins the wire to the top", () => {
  const storage = fakeStorage();
  const previous = globalThis.localStorage;
  globalThis.localStorage = storage;
  try {
    const controller = new MapController();
    controller.locked = readLock();
    controller.reduceMotion = false;
    const wire = {
      scrolls: 0,
      scrollTo: () => {
        wire.scrolls++;
      },
    };
    const button = fakeLockButton();
    controller.hasLockTarget = true;
    controller.lockTarget = button;
    controller.element = {
      querySelector: (sel) => (sel === ".civ-wire" ? wire : null),
    };
    controller.toggleLock();
    assert.equal(controller.locked, true);
    assert.equal(readLock(), true, "the lock persists across reloads");
    assert.equal(button.attrs["aria-pressed"], "true");
    assert.equal(wire.scrolls, 1, "locking pins the wire to the top");
    controller.toggleLock();
    assert.equal(controller.locked, false);
    assert.equal(readLock(), false);
    assert.equal(button.attrs["aria-pressed"], "false");
  } finally {
    globalThis.localStorage = previous;
  }
});

test("a stored scheme pin is ignored where the scheme pill is absent", () => {
  const previous = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: () => "night",
    setItem() {},
    removeItem() {},
  };
  try {
    const ctrl = new MapController();
    ctrl.hasSchemesTarget = false;
    assert.equal(ctrl.pinnedScheme(), null);
    ctrl.hasSchemesTarget = true;
    assert.equal(ctrl.pinnedScheme(), "night");
    ctrl.embedValue = true;
    assert.equal(
      ctrl.pinnedScheme(),
      null,
      "the desk's embed always follows the sun",
    );
  } finally {
    globalThis.localStorage = previous;
  }
});

test("standingHover: the line's band wins over the zone, the zone answers alone", () => {
  const line = {
    layer: { id: "lines-hit" },
    properties: { name: "US naval blockade" },
  };
  const zone = {
    layer: { id: "zones" },
    properties: { name: "Iranian restricted zone" },
  };
  assert.deepEqual(standingHover([zone, line]), ["US naval blockade", ""]);
  assert.deepEqual(standingHover([zone]), ["", "Iranian restricted zone"]);
  assert.deepEqual(standingHover([]), ["", ""]);
});

test("the stats panel and the STATS chip are controller targets", () => {
  assert.ok(MapController.targets.includes("statsPanel"));
  assert.ok(MapController.targets.includes("statsChip"));
});

test("toggleStats closes an open stats panel and opens a closed one", () => {
  const attrs = new Set();
  const panel = {
    dataset: {},
    hasAttribute: (a) => attrs.has(a),
    toggleAttribute: (a, on) => (on ? attrs.add(a) : attrs.delete(a)),
  };
  const controller = new MapController();
  controller.hasStatsPanelTarget = true;
  controller.statsPanelTargets = [panel];
  controller.wire = {};
  controller.keyOpen = true;
  controller.toggleStats();
  assert.equal(panel.hasAttribute("hidden"), true, "the × closes the panel");
  controller.toggleStats();
  assert.equal(
    panel.hasAttribute("hidden"),
    false,
    "the STATS chip opens it again",
  );
});

function rigStats({ wire = 360, hidden = false, has = true } = {}) {
  const controller = new MapController();
  controller.wire = wire;
  controller.hasStatsPanelTarget = has;
  controller.keyOpen = !hidden;
  controller.statsPanelTargets = [
    { dataset: {}, hasAttribute: (a) => a === "hidden" && hidden },
  ];
  return controller;
}

test("the fit pads the left by the open stats panel on the desk", () => {
  assert.deepEqual(rigStats().fit(), {
    top: 24,
    bottom: 24,
    left: 336,
    right: 384,
  });
});

test("a closed panel, a phone, or the embed pads the left by the margin alone", () => {
  assert.equal(rigStats({ hidden: true }).fit().left, 24);
  assert.equal(rigStats({ wire: 0 }).fit().left, 24);
  assert.equal(rigStats({ has: false }).fit().left, 24);
});

test("toggleStats leaves the camera where it is", () => {
  const attrs = new Set();
  const panel = {
    dataset: {},
    hasAttribute: (a) => attrs.has(a),
    toggleAttribute: (a, on) => (on ? attrs.add(a) : attrs.delete(a)),
  };
  const controller = new MapController();
  controller.hasStatsPanelTarget = true;
  controller.statsPanelTargets = [panel];
  controller.keyOpen = false;
  controller.wire = {};
  let moved = 0;
  controller.map = {
    fitBounds: () => moved++,
    easeTo: () => moved++,
    flyTo: () => moved++,
    jumpTo: () => moved++,
  };
  controller.home = () => moved++;
  controller.toggleStats();
  controller.toggleStats();
  assert.equal(moved, 0);
});

function tabRig({ panes = ["oil", "legend"] } = {}) {
  const tabs = panes.map((name) => ({
    dataset: { mapTabParam: name },
    setAttribute(k, v) {
      this[k] = v;
    },
  }));
  const bodies = panes.map((name) => ({
    dataset: { pane: name },
    hidden: false,
    toggleAttribute(_k, on) {
      this.hidden = on;
    },
  }));
  const controller = new MapController();
  controller.hasStatsPanelTarget = true;
  controller.statsPanelTargets = [
    {
      dataset: {},
      querySelectorAll: (sel) => (sel === "[role=tab]" ? tabs : bodies),
    },
  ];
  return { controller, tabs, bodies };
}

test("selectTab shows the chosen pane and marks its tab selected", () => {
  const { controller, tabs, bodies } = tabRig();
  controller.selectTab({ params: { tab: "legend" } });
  assert.equal(tabs[0]["aria-selected"], "false");
  assert.equal(tabs[1]["aria-selected"], "true");
  assert.equal(bodies[0].hidden, true);
  assert.equal(bodies[1].hidden, false);
});

test("selectTab back to oil restores it", () => {
  const { controller, tabs, bodies } = tabRig();
  controller.selectTab({ params: { tab: "legend" } });
  controller.selectTab({ params: { tab: "oil" } });
  assert.equal(tabs[0]["aria-selected"], "true");
  assert.equal(bodies[0].hidden, false);
  assert.equal(bodies[1].hidden, true);
});

test("a stats-less panel has one tab and selecting it keeps it selected", () => {
  const { controller, tabs, bodies } = tabRig({ panes: ["legend"] });
  controller.selectTab({ params: { tab: "legend" } });
  assert.equal(tabs[0]["aria-selected"], "true");
  assert.equal(bodies[0].hidden, false);
});

test("addFlagLayers moves the country outlines over the flags and skips missing traffic-box layers", () => {
  const controller = new MapController();
  controller.embedValue = true;

  const known = new Set([
    "outage",
    "outage-edge",
    "outage-waters",
    "outage-waters-edge",
    "outage-glyphs",
    "airspace",
    "airspace-edge",
    "airspace-planes",
    "countries",
    "countries-wide",
    "regions",
  ]);
  const moved = [];
  controller.map = {
    addSource: () => {},
    addLayer: () => {},
    getLayer: (id) => (known.has(id) ? { id } : null),
    moveLayer: (id) => {
      if (!known.has(id))
        throw new Error(
          `The layer '${id}' does not exist in the map's style and cannot be moved.`,
        );
      moved.push(id);
    },
  };

  controller.addFlagLayers();

  assert.equal(
    moved.includes("traffic-box"),
    false,
    "traffic-box was not moved",
  );
  assert.equal(
    moved.includes("traffic-box-edge"),
    false,
    "traffic-box-edge was not moved",
  );
  assert.equal(
    moved.includes("traffic-box-planes"),
    false,
    "traffic-box-planes was not moved",
  );

  assert.ok(moved.includes("outage"), "outage was moved");
  assert.ok(moved.includes("airspace"), "airspace was moved");
  assert.ok(moved.includes("airspace-planes"), "airspace-planes was moved");

  assert.ok(moved.includes("countries"), "countries was moved downstream");
  assert.ok(
    moved.includes("countries-wide"),
    "countries-wide was moved downstream",
  );
  assert.ok(moved.includes("regions"), "regions was moved downstream");
});

test("GLYPH_LAYERS moveLayer skips aircraft when hideAircraft is true", () => {
  const controller = new MapController();
  controller.embedValue = true;

  const known = new Set(GLYPH_LAYERS);
  known.delete("aircraft");
  const moved = [];
  controller.map = {
    getLayer: (id) => (known.has(id) ? { id } : null),
    moveLayer: (id) => {
      if (!known.has(id)) throw new Error(`cannot move '${id}'`);
      moved.push(id);
    },
  };

  GLYPH_LAYERS.forEach((id) => {
    if (controller.map.getLayer(id)) controller.map.moveLayer(id);
  });

  assert.equal(moved.includes("aircraft"), false, "aircraft was not moved");

  assert.ok(moved.includes("flyers"), "flyers was moved");
  assert.ok(moved.includes("tokens-focus"), "tokens-focus was moved");
  assert.ok(moved.includes("sea"), "sea was moved");
});

function rowEvent(mapped, id = 7) {
  const li = { dataset: { headlineId: String(id) }, contains: () => false };
  return {
    target: {
      closest: (sel) =>
        sel.includes("[data-mapped]") ? (mapped ? li : null) : li,
    },
    relatedTarget: null,
  };
}

test("hovering a mapped wire row focuses its line, and leaving it clears", () => {
  const controller = new MapController();
  const calls = [];
  controller.focus = (id) => calls.push(id);
  controller.rowOver(rowEvent(true));
  controller.rowOut(rowEvent(true));
  assert.deepEqual(calls, [7, null]);
});

test("hovering a row with nothing on the map leaves the map alone", () => {
  const controller = new MapController();
  const calls = [];
  controller.focus = (id) => calls.push(id);
  controller.rowOver(rowEvent(false));
  controller.rowOut(rowEvent(false));
  assert.deepEqual(calls, []);
});

function wireRig({ phone = true } = {}) {
  const classes = new Set();
  const desk = {
    classList: {
      contains: (c) => classes.has(c),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
    },
  };
  const attrs = new Set();
  const panel = {
    dataset: {},
    hasAttribute: (a) => attrs.has(a),
    toggleAttribute: (a, on) => (on ? attrs.add(a) : attrs.delete(a)),
  };
  const controller = new MapController();
  controller.element = {
    querySelector: (s) => (s === ".civ-desk" ? desk : null),
  };
  controller.wire = phone ? 0 : 352;
  controller.hasStatsPanelTarget = true;
  controller.statsPanelTargets = [panel];
  controller.keyOpen = false;
  return { controller, classes, attrs };
}

test("the phone's WIRE chip opens the wire and closes the panel; × closes the wire", () => {
  const { controller, classes, attrs } = wireRig();
  controller.toggleWire();
  assert.ok(classes.has("wire-open"));
  assert.ok(attrs.has("hidden"), "one panel at a time on a phone");
  controller.toggleWire(false);
  assert.ok(!classes.has("wire-open"));
});

test("KEY on a phone opens the panel and closes the wire", () => {
  const { controller, classes, attrs } = wireRig();
  controller.toggleWire(true);
  controller.toggleStats();
  assert.ok(!attrs.has("hidden"), "the panel opens");
  assert.ok(!classes.has("wire-open"), "the wire steps aside");
});

test("KEY on the desk leaves the wire where it is", () => {
  const { controller, classes } = wireRig({ phone: false });
  classes.add("wire-open");
  controller.keyOpen = false;
  controller.toggleStats();
  assert.ok(classes.has("wire-open"));
});

function countRig(counts, situation = "") {
  const head = { textContent: "0" };
  const chip = { textContent: "0" };
  const controller = new MapController();
  controller.hasWireCountsTarget = true;
  controller.wireCountsTarget = { textContent: JSON.stringify(counts) };
  controller.hasWireCountTarget = true;
  controller.wireCountTarget = chip;
  controller.situationValue = situation;
  controller.element = {
    querySelector: (s) => (s === ".civ-log-count" ? head : null),
    querySelectorAll: () => [head],
  };
  return { controller, head, chip };
}

test("the WIRE count follows the board payload after a reload, for ALL and one situation", () => {
  const all = countRig({ "": 40, hormuz: 12, ukraine: 9 });
  all.controller.syncWireCount();
  assert.equal(all.chip.textContent, "40");
  assert.equal(all.head.textContent, "40");
  all.controller.wireCountsTarget.textContent = JSON.stringify({
    "": 43,
    hormuz: 12,
    ukraine: 9,
  });
  all.controller.syncWireCount();
  assert.equal(all.chip.textContent, "43");
  assert.equal(all.head.textContent, "43");

  const one = countRig({ "": 40, hormuz: 12, ukraine: 9 }, "hormuz");
  one.controller.syncWireCount();
  assert.equal(one.chip.textContent, "12");
  one.controller.wireCountsTarget.textContent = JSON.stringify({
    "": 43,
    hormuz: 15,
    ukraine: 9,
  });
  one.controller.syncWireCount();
  assert.equal(one.chip.textContent, "15");
  assert.equal(one.head.textContent, "15");
});

test("without a counts payload the WIRE count follows the wire's head", () => {
  const controller = new MapController();
  controller.hasWireCountTarget = true;
  controller.wireCountTarget = { textContent: "3" };
  controller.element = {
    querySelector: (s) =>
      s === ".civ-log-count" ? { textContent: " 12 " } : null,
    querySelectorAll: () => [],
  };
  controller.syncWireCount();
  assert.equal(controller.wireCountTarget.textContent, "12");
});

test("the AIRLINERS ALOFT chip carries the reader's own situation, and goes when that situation has none", () => {
  const traffic = {
    hormuz: {
      count: 86,
      state: "clear",
      box: { floor: 5000, nm: 250, around: "the Strait of Hormuz" },
    },
  };
  const one = trafficRig("hormuz", traffic);
  one.controller.trafficChip();
  assert.equal(one.chip.textContent, "AIRLINERS ALOFT 86");
  assert.ok(!one.attrs.has("hidden"), "the chip is shown");
  assert.match(
    one.chip.dataset.tip,
    /^86 airliners above 5,000 ft within 250 nautical miles of the Strait of Hormuz, the ring on the map/,
  );

  const all = trafficRig("", traffic);
  all.controller.trafficChip();
  assert.ok(all.attrs.has("hidden"), "ALL carries no reading of its own");

  const quiet = trafficRig("ai_hacking", traffic);
  quiet.controller.trafficChip();
  assert.ok(
    quiet.attrs.has("hidden"),
    "a situation no airliner count is read for carries none",
  );
});

function trafficRig(situation, traffic) {
  const attrs = new Set(["hidden"]);
  const classes = new Set();
  const controller = new MapController();
  controller.hasTrafficTarget = true;
  controller.trafficTarget = { textContent: JSON.stringify(traffic) };
  controller.hasTrafficChipTarget = true;
  controller.trafficChipTarget = {
    textContent: "",
    dataset: {},
    setAttribute: (name) => attrs.add(name),
    removeAttribute: (name) => attrs.delete(name),
    classList: {
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
    },
  };
  controller.map = { getSource: () => null, getLayer: () => null };
  controller.situationValue = situation;
  return { controller, chip: controller.trafficChipTarget, attrs, classes };
}

test("the SCHEME chip reads AUTO and the band, or the pinned look alone", () => {
  const label = { textContent: "" };
  const controller = new MapController();
  controller.hasSchemeIndicatorTarget = false;
  controller.element = {
    querySelector: (s) => (s === "[data-scheme-label]" ? label : null),
  };
  controller.pinnedScheme = () => null;
  controller.applyScheme("dusk");
  assert.equal(label.textContent, "AUTO → DUSK");
  controller.pinnedScheme = () => "day";
  controller.applyScheme("day");
  assert.equal(label.textContent, "DAY");
});

test("the map wire and the panel leave room for the new chrome", () => {
  assert.ok(MapController.targets.includes("wireCount"));
});

test("the map announces its opening once, on its element", () => {
  const fired = [];
  const controller = new MapController();
  controller.element = {
    dataset: {},
    dispatchEvent: (event) => fired.push(event.type),
  };

  controller.announceOpened();
  assert.deepEqual(fired, [MAP_OPENED_EVENT]);
  assert.equal(controller.element.dataset.mapOpened, "true");

  controller.announceOpened();
  assert.deepEqual(fired, [MAP_OPENED_EVENT], "one opening, one signal");
});

test("a map whose construction fails still announces the opening", () => {
  const savedWindow = globalThis.window;
  const savedMaplibre = globalThis.maplibregl;
  const fired = [];
  globalThis.window = {
    location: { search: "" },
    matchMedia: () => ({ matches: false }),
  };
  globalThis.maplibregl = {
    Map: class {
      constructor() {
        throw new Error("Failed to initialize WebGL");
      }
    },
  };
  try {
    const controller = new MapController();
    controller.element = {
      dataset: {},
      querySelector: () => null,
      querySelectorAll: () => [],
      dispatchEvent: (event) => fired.push(event.type),
    };
    controller.boundsValue = [
      [55, 25],
      [57, 27],
    ];
    controller.embedValue = false;

    controller.connect();

    assert.deepEqual(fired, [MAP_OPENED_EVENT]);
    assert.equal(
      controller.element.dataset.mapOpened,
      "true",
      "a map that never gets built releases the switch",
    );
    assert.equal(controller.map, undefined, "no map to drive");
  } finally {
    globalThis.window = savedWindow;
    globalThis.maplibregl = savedMaplibre;
  }
});

test("the board on the map element owns the opening move", () => {
  const element = (controllers) => ({
    matches: (selector) => {
      const names = /\[data-controller~='([^']+)'\]/.exec(selector);
      return names ? controllers.includes(names[1]) : false;
    },
  });
  assert.equal(boardOpensTheMap(element(["map", "lab-board"])), true);
  assert.equal(boardOpensTheMap(element(["map", "top"])), false);
});

function breatheRig(hits) {
  const savedRaf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => 0;
  const controller = new MapController();
  controller.reduceMotion = false;
  controller.hitsTarget = { textContent: JSON.stringify(hits) };
  controller.pulseKeys = new Set();
  controller.sorties = {};
  const calls = [];
  controller.map = {
    setFeatureState: (target, state) =>
      calls.push(["set", target.source, target.id, state.opacity]),
    removeFeatureState: (target, key) =>
      calls.push(["remove", target.source, target.id, key]),
    getFeatureState: () => {
      throw new Error("breathe must not probe feature state");
    },
    setPaintProperty: () => {},
    getSource: () => undefined,
    triggerRepaint: () => {},
  };
  return {
    controller,
    calls,
    setHits: (next) => {
      controller.hitsTarget.textContent = JSON.stringify(next);
    },
    done: () => {
      globalThis.requestAnimationFrame = savedRaf;
    },
  };
}

test("an unset place key is never removed from feature state", () => {
  const rig = breatheRig([
    { key: "hormuz", vessel_count: 3, state: "none" },
    { key: "bandar", vessel_count: 2, state: "none" },
  ]);
  try {
    rig.controller.breathe(0);
    assert.deepEqual(rig.calls, [], "nothing was set, so nothing is removed");
  } finally {
    rig.done();
  }
});

test("a place key this controller set has its opacity removed when the pulse ends", () => {
  const rig = breatheRig([{ key: "hormuz", vessel_count: 3, state: "flash" }]);
  try {
    rig.controller.breathe(0);
    assert.equal(rig.calls.length, 1);
    assert.deepEqual(rig.calls[0].slice(0, 3), ["set", "places", "hormuz"]);
    assert.equal(typeof rig.calls[0][3], "number", "the flash sets an opacity");

    rig.setHits([{ key: "hormuz", vessel_count: 3, state: "none" }]);
    rig.calls.length = 0;
    rig.controller.breathe(0);
    assert.deepEqual(rig.calls, [["remove", "places", "hormuz", "opacity"]]);

    rig.controller.breathe(0);
    assert.deepEqual(rig.calls, [["remove", "places", "hormuz", "opacity"]]);
  } finally {
    rig.done();
  }
});

test("a dim place key is set and then removed, and no key is set twice", () => {
  const rig = breatheRig([{ key: "hormuz", vessel_count: 4, state: "dim" }]);
  try {
    rig.controller.breathe(0);
    assert.deepEqual(rig.calls, [["set", "places", "hormuz", 0.25]]);
    rig.setHits([{ key: "hormuz", vessel_count: 4, state: "flash" }]);
    rig.controller.breathe(0);
    assert.equal(rig.calls.length, 2, "a flash on a set key only sets again");
    assert.equal(rig.calls[1][0], "set");
    rig.setHits([{ key: "hormuz", vessel_count: 4, state: "day" }]);
    rig.controller.breathe(0);
    assert.deepEqual(rig.calls[2], ["remove", "places", "hormuz", "opacity"]);
  } finally {
    rig.done();
  }
});

test("a single-vessel hit carries no opacity state at all", () => {
  const rig = breatheRig([{ key: "hormuz", vessel_count: 1, state: "none" }]);
  try {
    rig.controller.breathe(0);
    assert.deepEqual(rig.calls, []);
  } finally {
    rig.done();
  }
});

function flightRig(hits = [], { reduceMotion = false } = {}) {
  const rig = breatheRig(hits);
  const controller = rig.controller;
  controller.reduceMotion = reduceMotion;
  controller.boardClock = () => 0;
  const pushed = [];
  const paint = [];
  let repaints = 0;
  controller.map.getSource = (id) => ({
    setData: (data) => pushed.push([id, data.features.length]),
  });
  controller.map.setPaintProperty = (...args) => paint.push(args);
  controller.map.triggerRepaint = () => {
    repaints += 1;
  };
  return {
    ...rig,
    pushed,
    paint,
    pushes: (id) => pushed.filter(([source]) => source === id).length,
    repaints: () => repaints,
  };
}

const LOITER = {
  id: 7,
  place: "Kermanshah",
  kind: "drone",
  lng: 47.06,
  lat: 34.31,
};

const loiters = (rig, list) => {
  rig.controller.loitersTarget = { textContent: JSON.stringify(list) };
};

test("a still map posts no flight GeoJSON on each frame", () => {
  const rig = flightRig();
  try {
    rig.controller.breathe(0);
    rig.controller.breathe(16);
    assert.deepEqual(
      rig.pushed,
      [],
      "nothing is in flight, so no source is posted",
    );

    loiters(rig, [LOITER]);
    rig.controller.breathe(32);
    assert.equal(rig.pushes("flyers"), 1, "the loiter's drones are posted");
    assert.equal(rig.pushes("wakes"), 1, "and their wake");

    loiters(rig, []);
    rig.controller.breathe(48);
    assert.deepEqual(
      rig.pushed.slice(-2),
      [
        ["flyers", 0],
        ["wakes", 0],
      ],
      "the last collection clears each source once",
    );

    const afterClear = rig.pushed.length;
    rig.controller.breathe(64);
    assert.equal(
      rig.pushed.length,
      afterClear,
      "and the frame after the clear posts nothing",
    );
  } finally {
    rig.done();
  }
});

test("a reduced-motion map steps the flights once a second", () => {
  const rig = flightRig([], { reduceMotion: true });
  try {
    loiters(rig, [LOITER]);
    rig.controller.breathe(0);
    assert.equal(rig.pushes("flyers"), 1, "the flyer is on the map at once");
    assert.deepEqual(rig.paint, [], "reduced motion sets no paint property");
    assert.equal(rig.repaints(), 0, "and asks for no repaint");

    rig.controller.breathe(500);
    assert.equal(
      rig.pushes("flyers"),
      1,
      "half a second later the flyer has not moved",
    );

    rig.controller.breathe(1000);
    assert.equal(rig.pushes("flyers"), 2, "a second on it steps forward");
    assert.equal(rig.pushes("wakes"), 2, "and the wake steps with it");
  } finally {
    rig.done();
  }
});

const cos = (lat) => Math.cos((lat * Math.PI) / 180);

function outbreakRig(spots) {
  const controller = new MapController();
  controller.hasOutbreaksTarget = true;
  controller.outbreaksTarget = {
    textContent: JSON.stringify([
      {
        id: 7,
        title: "cholera",
        places: ["Kabul"],
        polygon: [
          [69, 34],
          [70, 34],
          [70, 35],
        ],
        spots,
      },
    ]),
  };
  return controller;
}

const stainSpots = (controller) =>
  controller
    .outbreaksGeojson()
    .features.filter((f) => f.properties.kind === "spot");

function stainRadiusPx(zoom, lat) {
  const [, , , z0, lower, z1, upper] = OUTBREAK_STAIN_RADIUS;
  const scale = outbreakStainScale(lat);
  const atZ0 = lower[1] * scale;
  const atZ1 = upper[1] * scale;
  const progress = (2 ** (zoom - z0) - 1) / (2 ** (z1 - z0) - 1);
  return atZ0 + progress * (atZ1 - atZ0);
}

test("the stain draws today's radius at the latitude the curve was tuned for", () => {
  assert.equal(OUTBREAK_STAIN_REFERENCE_LAT, 52);
  assert.equal(outbreakStainScale(OUTBREAK_STAIN_REFERENCE_LAT), 1);
  assert.equal(OUTBREAK_STAIN_RADIUS[3], 0);
  assert.deepEqual(OUTBREAK_STAIN_RADIUS[4], ["*", 0.23, ["get", "scale"]]);
  assert.equal(OUTBREAK_STAIN_RADIUS[5], 12);
  assert.deepEqual(OUTBREAK_STAIN_RADIUS[6], ["*", 942, ["get", "scale"]]);
  assert.equal(stainRadiusPx(0, 52), 0.23);
  assert.equal(stainRadiusPx(12, 52), 942);
});

test("today's 0.23 px at zoom 0 is 11 km per spot at 52 N", () => {
  assert.equal(OUTBREAK_STAIN_KM, 11);
  const pxPerKm =
    stainRadiusPx(0, OUTBREAK_STAIN_REFERENCE_LAT) / OUTBREAK_STAIN_KM;
  assert.ok(
    Math.abs(pxPerKm - 0.0208) < 0.0002,
    `${pxPerKm} px/km is the 0.0208 the curve was tuned on`,
  );
});

test("the zoom curve reads as MapLibre's own exponential interpolate", () => {
  const mapLibre = [
    [6, 14.718769230769231],
    [8, 58.87501831501831],
    [10, 235.50001465201464],
  ];
  for (const [zoom, px] of mapLibre) {
    assert.ok(
      Math.abs(stainRadiusPx(zoom, OUTBREAK_STAIN_REFERENCE_LAT) - px) < 1e-9,
      `z${zoom} draws ${px} px`,
    );
  }
});

test("a spot at another latitude scales by cos(52)/cos(lat)", () => {
  for (const lat of [0, 70, -35]) {
    const expected = cos(52) / cos(lat);
    assert.ok(
      Math.abs(outbreakStainScale(lat) - expected) < 1e-12,
      `${lat} scales by ${expected}`,
    );
    for (const zoom of [0, 6, 12]) {
      const ratio = stainRadiusPx(zoom, lat) / stainRadiusPx(zoom, 52);
      assert.ok(
        Math.abs(ratio - expected) < 1e-9,
        `${lat} at z${zoom} draws ${ratio} of the 52 N radius`,
      );
    }
  }
});

test("every outbreak spot carries the scale for its own latitude", () => {
  const spots = stainSpots(
    outbreakRig([
      [10, 52, 1],
      [10, 0, 0.4],
      [10, 70, 0.9],
    ]),
  );
  assert.equal(spots.length, 3);
  const expected = [1, cos(52) / cos(0), cos(52) / cos(70)];
  for (const [i, spot] of spots.entries()) {
    assert.ok(
      Math.abs(spot.properties.scale - expected[i]) < 1e-12,
      `spot ${i} carries ${expected[i]}`,
    );
  }
  assert.deepEqual(
    spots.map((f) => f.properties.weight),
    [1, 0.4, 0.9],
  );
  assert.deepEqual(
    spots.map((f) => f.geometry.coordinates),
    [
      [10, 52],
      [10, 0],
      [10, 70],
    ],
  );
});

test("an outbreak polygon is untouched by the spot scale", () => {
  const features = outbreakRig([[10, 52, 1]]).outbreaksGeojson().features;
  assert.deepEqual(
    features.map((f) => f.properties.kind),
    ["polygon", "spot"],
  );
  assert.equal("scale" in features[0].properties, false);
  assert.equal(features[1].properties.title, "cholera");
  assert.equal(features[1].properties.name, "Kabul");
  assert.equal(features[1].properties.id, 7);
});

test("the zone and defense-region geojson draw the rings as they arrive (#427)", () => {
  const controller = new MapController();
  const zoneRing = [
    [59.6, 22.6],
    [60.6, 25.25],
    [60.64, 25.29],
    [61.6, 23.6],
    [59.6, 22.6],
  ];
  controller.zonesValue = [
    { name: "Iranian restricted zone", polygon: zoneRing },
  ];
  const zones = controller.zoneGeojson();
  assert.deepEqual(
    zones.features[0].geometry.coordinates[0],
    zoneRing,
    "the closed zone ring is drawn once, not closed twice",
  );

  const regionRing = [
    [53.66, 32.43],
    [47.35, 32.43],
    [47.32, 32.45],
    [53.66, 32.43],
  ];
  controller.defenseRegionsTarget = {
    textContent: JSON.stringify([
      {
        id: 9,
        title: "AIR DEFENSE IN NORTHWESTERN IRAN",
        country: "Iran",
        polygon: [regionRing],
        center: [50.5, 32.44],
      },
    ]),
  };
  controller.hasDefenseRegionsTarget = true;
  const regions = controller.defenseRegionsGeojson();
  assert.deepEqual(
    regions.features[0].geometry.coordinates[0],
    regionRing,
    "the closed defense-region ring is drawn once, not closed twice",
  );
});

test("the zone label sits at the mean of its vertices, not the closing point (#427)", () => {
  const controller = new MapController();
  controller.zonesValue = [
    {
      name: "Iranian restricted zone",
      polygon: [
        [0, 0],
        [2, 1],
        [4, 2],
        [6, 1],
        [0, 0],
      ],
    },
  ];
  const zones = controller.zoneGeojson();
  assert.deepEqual(
    zones.features[1].geometry.coordinates,
    [3, 1],
    "the repeated closing point does not drag the label",
  );
});

test("a replay message and a sound message read as the map's actions (#323)", () => {
  assert.deepEqual(soundAction({ situationReplay: { id: 12 } }), {
    replay: 12,
  });
  assert.deepEqual(
    soundAction({ situationSound: { sound: "jets", id: 3, duration: 4000 } }),
    { sortie: 3, duration: 4000 },
  );
  assert.deepEqual(
    soundAction({ situationSound: { sound: "explosion", id: 4 } }),
    { boom: 4 },
  );
  assert.equal(
    soundAction({ situationSound: { sound: "drone", id: 5 } }),
    null,
  );
  assert.equal(soundAction({ situationReplay: { id: null } }), null);
  assert.equal(soundAction(null), null);
});

const replayTargets = (lists) =>
  Object.fromEntries(
    Object.entries({
      arcs: [],
      landed: [],
      hits: [],
      alerts: [],
      launches: [],
      defenses: [],
      defenseRegions: [],
      closures: [],
      outages: [],
      zones: [],
      loiters: [],
      outbreaks: [],
      ...lists,
    }).flatMap(([name, rows]) => [
      [`has${name[0].toUpperCase()}${name.slice(1)}Target`, true],
      [`${name}Target`, { textContent: JSON.stringify(rows) }],
    ]),
  );

function replayRig(lists = {}) {
  const ctrl = new MapController();
  const focused = [];
  const calls = { sortie: [], boom: [] };
  ctrl.map = { getLayer: () => true };
  ctrl.focus = (id) => focused.push(id);
  ctrl.sortie = (id, ms) => calls.sortie.push([id, ms]);
  ctrl.boomFor = (id) => calls.boom.push(id);
  Object.assign(ctrl, replayTargets(lists));
  return { ctrl, focused, calls };
}

test("REPLAY focuses the line, restarts its flight and lets go after the window (#323)", () => {
  vi.useFakeTimers();
  try {
    const departsAt = 1_000_000;
    const landsAt = departsAt + 600;
    const arc = { id: 4, kind: "missile", departsAt, landsAt };
    vi.setSystemTime((departsAt + 300) * 1000);
    const { ctrl, focused } = replayRig({ arcs: [arc] });
    assert.equal(
      ctrl.progress(arc),
      0.5,
      "the line flies on the board's clock before a replay",
    );
    ctrl.replay(4);
    assert.deepEqual(
      focused,
      [4],
      "the map moves to the event as a hover does",
    );
    assert.equal(
      ctrl.progress(arc),
      0,
      "the flight restarts from its own departure",
    );
    vi.setSystemTime((departsAt + 450) * 1000);
    assert.equal(
      ctrl.progress(arc),
      0.25,
      "and it flies on from the replay moment",
    );
    assert.equal(
      ctrl.progress({ id: 99, departsAt, landsAt }),
      0.75,
      "a line with no replay keeps the board's clock",
    );
    vi.advanceTimersByTime(9000);
    assert.deepEqual(focused, [4, null], "the map returns to the normal view");
  } finally {
    vi.useRealTimers();
  }
});

test("REPLAY flies the sortie for jets, then bursts the hit (#323)", () => {
  vi.useFakeTimers();
  try {
    const jets = { id: 6, kind: "jets", at: 1_000 };
    const { ctrl, calls } = replayRig({ arcs: [jets], hits: [{ id: 6 }] });
    ctrl.replay(6);
    assert.deepEqual(calls.sortie, [], "the sortie waits for the jets sound");
    vi.advanceTimersByTime(1500);
    assert.deepEqual(calls.sortie, [[6, undefined]]);
    assert.deepEqual(calls.boom, [], "the burst waits for the jets");
    vi.advanceTimersByTime(15000);
    assert.deepEqual(calls.boom, [6], "the hit bursts after the sortie");
    assert.equal(
      ctrl.replays?.[6],
      undefined,
      "a jets flight keeps its own loom",
    );
  } finally {
    vi.useRealTimers();
  }
});

test("REPLAY does nothing without a map or a line id (#323)", () => {
  const { ctrl, focused, calls } = replayRig({ arcs: [{ id: 4 }] });
  ctrl.map = null;
  ctrl.replay(4);
  assert.deepEqual(focused, []);
  ctrl.map = { getLayer: () => true };
  ctrl.replay(null);
  assert.deepEqual(focused, []);
  assert.deepEqual(calls.sortie, []);
});

test("REPLAY leaves a map that does not draw the line untouched (#323)", () => {
  vi.useFakeTimers();
  try {
    const { ctrl, focused, calls } = replayRig({
      arcs: [{ id: 4, kind: "missile", at: 1_000 }],
      zones: [{ id: 7, name: "restricted" }],
    });
    ctrl.replay(10);
    assert.deepEqual(
      focused,
      [],
      "another column's line does not move this map",
    );
    assert.equal(ctrl.replays, undefined, "no clock restarts");
    assert.equal(ctrl.replayTimer, undefined, "no release is scheduled");
    assert.equal(ctrl.focused, undefined, "the focus stays as it was");
    vi.advanceTimersByTime(20000);
    assert.deepEqual(focused, []);
    assert.deepEqual(calls.sortie, []);
    assert.deepEqual(calls.boom, []);
  } finally {
    vi.useRealTimers();
  }
});

test("REPLAY reads every list the map draws, not just arcs and hits (#323)", () => {
  const { ctrl, focused } = replayRig({
    arcs: [{ id: 4 }],
    zones: [{ id: 7, name: "restricted" }],
  });
  assert.equal(ctrl.draws(4), true, "an arc is on this map");
  assert.equal(ctrl.draws(7), true, "a zone is on this map");
  assert.equal(ctrl.draws(10), false, "another column's line is not");
  assert.equal(ctrl.draws(null), false);
  vi.useFakeTimers();
  try {
    ctrl.replay(7);
    assert.deepEqual(focused, [7], "a zone-only line still replays");
  } finally {
    vi.useRealTimers();
  }
});

test("a row's mouse-out does not cut a running replay short (#323)", () => {
  vi.useFakeTimers();
  try {
    const { ctrl, focused } = replayRig({ arcs: [{ id: 4 }] });
    ctrl.replay(4);
    ctrl.rowOut({
      target: { closest: () => ({ contains: () => false }) },
      relatedTarget: null,
    });
    assert.deepEqual(focused, [4], "the pointer leaving keeps the replay");
    vi.advanceTimersByTime(9000);
    assert.deepEqual(focused, [4, null], "the window still lets go");
  } finally {
    vi.useRealTimers();
  }
});

test("an open launch reaches its target in its own flight time, not at the four-hour window's end (#387)", () => {
  const controller = new MapController();
  controller.boundsValue = [
    [20, 40],
    [60, 60],
  ];
  const from = [36.59, 50.6];
  const to = [32.0, 49.0];
  const speed = 3000;
  const window = 4 * 3600;
  const departsAt = 1_800_000_000;
  const km = distanceKm(from, to);
  const arc = {
    id: 7,
    open: true,
    kind: "missile",
    count: 1,
    from,
    to,
    departsAt,
    landsAt: departsAt + window,
    reach: (speed * 4) / km,
  };
  const tipAt = (now) =>
    controller.openFlight(arc, flightProgress(arc, now * 1000)).flyers[0]
      .geometry.coordinates;
  const flight = (km / speed) * 3600;
  assert.ok(
    Math.abs(flight / 60 - 7.5) < 0.1,
    "the Belgorod launch flies for about 7.5 minutes",
  );
  const target = tipAt(departsAt + flight);
  assert.ok(
    Math.abs(target[0] - to[0]) < 0.05 && Math.abs(target[1] - to[1]) < 0.05,
    "the flyer is at the target when its own flight ends, not 1/32 of the way there",
  );
});

test("a guest's arc is drawn on the board's clock, not the browser's (#387)", () => {
  const controller = new MapController();
  controller.boundsValue = [
    [20, 40],
    [60, 60],
  ];
  controller.behindValue = true;
  const guestNow = Math.floor(Date.now() / 1000) - 3600;
  const arc = {
    id: 3,
    cluster: false,
    kind: "missile",
    count: 1,
    salvo: false,
    from: [36.5, 51.5],
    to: [32.0, 49.0],
    target: "Kyiv",
    site: "Belgorod",
    at: guestNow - 120,
    departsAt: guestNow - 120,
    landsAt: guestNow + 240,
    reach: 32,
    start: 0,
    open: false,
  };
  controller.arcsTarget = { textContent: JSON.stringify([arc]) };
  const drawn = controller.flyersGeojson().features;
  assert.equal(
    drawn.length,
    1,
    "the board lists the arc as flying, so the guest draws its flyer",
  );
  const tip = drawn[0].geometry.coordinates;
  const expected = pointAt(controller.curve(arc.from, arc.to), 1 / 3).tip;
  assert.ok(
    Math.abs(tip[0] - expected[0]) < 0.05 &&
      Math.abs(tip[1] - expected[1]) < 0.05,
    "the guest's flyer sits at the board's fraction of the flight",
  );
  controller.behindValue = false;
  assert.equal(
    controller.flyersGeojson().features.length,
    0,
    "the browser's own clock would have culled the same arc",
  );
});

test("a guest's hover ETA reads the board's clock too (#387)", () => {
  const ctrl = new MapController();
  ctrl.behindValue = true;
  const guestNow = Math.floor(Date.now() / 1000) - 3600;
  const arc = {
    id: 7,
    kind: "missile",
    salvo: false,
    actor: "Russia",
    target: "Kyiv",
    site: null,
    open: false,
    cluster: false,
    from: [36.5, 51.5],
    to: [32.0, 49.0],
    at: guestNow - 600,
    departsAt: guestNow - 600,
    landsAt: guestNow + 1800,
  };
  ctrl.arcsTarget = { textContent: JSON.stringify([arc]) };
  let text = "";
  ctrl.eta = {
    setLngLat: () => ({
      setText: (t) => ({
        addTo: () => {
          text = t;
        },
      }),
    }),
  };
  ctrl.tag({ properties: { id: 7, site: null } }, { lng: 32.0, lat: 49.0 });
  assert.equal(text, "MISSILE · RUSSIA → KYIV · ETA 30 MIN");
});

const UNKNOWN_ARC = {
  id: 651,
  kind: "unknown",
  count: 1,
  salvo: false,
  cluster: false,
  open: false,
  actor: "Ukraine",
  target: "Moscow",
  site: null,
  from: [32, 49],
  to: [37.62, 55.76],
  reach: 1,
  start: 0,
};

test("an unknown weapon flies the curved path under its own icon (#651)", () => {
  const ctrl = new MapController();
  ctrl.boundsValue = [
    [20, 40],
    [60, 60],
  ];
  ctrl.behindValue = false;
  const now = Math.floor(Date.now() / 1000);
  const arc = {
    ...UNKNOWN_ARC,
    at: now - 60,
    departsAt: now - 60,
    landsAt: now + 60,
  };
  ctrl.arcsTarget = { textContent: JSON.stringify([arc]) };
  const drawn = ctrl.flyersGeojson().features;
  assert.equal(drawn.length, 1, "the unknown weapon flies one flyer");
  assert.equal(
    drawn[0].properties.kind,
    "unknown",
    "the flyer layer draws flyer-unknown, not the missile's icon",
  );
  const t = flightProgress(arc, Date.now());
  const tip = drawn[0].geometry.coordinates;
  const curved = pointAt(ctrl.curve(arc.from, arc.to), t).tip;
  const flat = pointAt(straightLine(arc.from, arc.to), t).tip;
  assert.ok(
    Math.abs(tip[0] - curved[0]) < 0.05 && Math.abs(tip[1] - curved[1]) < 0.05,
    "the flyer follows the curved arc",
  );
  assert.ok(
    Math.hypot(tip[0] - flat[0], tip[1] - flat[1]) > 0.2,
    "and not the jets' straight line",
  );
});

test("a landed unknown weapon draws its hover ghost on the curve (#651)", () => {
  const ctrl = new MapController();
  ctrl.map = permissiveMap();
  ctrl.element = {
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  const lists = {
    arcs: [],
    landed: [UNKNOWN_ARC],
    loiters: [],
    zones: [],
    hits: [],
    alerts: [],
    launches: [],
    defenses: [],
    outages: [],
    closures: [],
    zonesValue: [],
  };
  for (const [k, v] of Object.entries(lists))
    Object.defineProperty(ctrl, k, { value: v, configurable: true });
  ctrl.spotlight = () => {};
  ctrl.centerOn = () => {};
  ctrl.focus(UNKNOWN_ARC.id);
  assert.ok(ctrl.ghost, "hovering the landed line starts the ghost");
  const ghost = ctrl.ghostGeojson();
  const flyer = (ctrl.ghostJets || []).find(
    (f) => f.properties.kind === "unknown",
  );
  assert.ok(flyer, "the ghost flies the generic icon");
  const phase = ctrl.ghostPhase;
  const curve = ctrl.curve(UNKNOWN_ARC.from, UNKNOWN_ARC.to);
  const expected = pointAt(curve, phase).tip;
  const tip = flyer.geometry.coordinates;
  assert.ok(
    Math.abs(tip[0] - expected[0]) < 0.05 &&
      Math.abs(tip[1] - expected[1]) < 0.05,
    "the ghost replays the same curved path",
  );
  const path = ghost.features.find((f) => f.properties.part === "piece");
  assert.deepEqual(
    path.geometry.coordinates[0],
    curve[0],
    "the ghost's path starts where the curve does",
  );
});

function canvasStub(cmds) {
  const real = globalThis.document.createElement;
  const draw = {
    translate: () => {},
    scale: () => {},
    beginPath: () => cmds.push("beginPath"),
    closePath: () => cmds.push("closePath"),
    fill: () => cmds.push("fill"),
    stroke: () => cmds.push("stroke"),
    moveTo: (x, y) => cmds.push(`moveTo ${x} ${y}`),
    lineTo: (x, y) => cmds.push(`lineTo ${x} ${y}`),
    bezierCurveTo: (a, b, c, d, e, f) =>
      cmds.push(`bezierCurveTo ${a} ${b} ${c} ${d} ${e} ${f}`),
    arc: (x, y, r) => cmds.push(`arc ${x} ${y} ${r}`),
    rect: (x, y, w, h) => cmds.push(`rect ${x} ${y} ${w} ${h}`),
    fillRect: (x, y, w, h) => cmds.push(`fillRect ${x} ${y} ${w} ${h}`),
    fillText: (text, x, y) => cmds.push(`fillText ${text} ${x} ${y}`),
    strokeText: (text, x, y) => cmds.push(`strokeText ${text} ${x} ${y}`),
    getImageData: () => ({ width: 0, height: 0 }),
  };
  for (const style of [
    "fillStyle",
    "strokeStyle",
    "lineWidth",
    "lineCap",
    "lineJoin",
    "font",
    "textAlign",
  ]) {
    Object.defineProperty(draw, style, {
      set: (value) => cmds.push(`${style} ${value}`),
    });
  }
  globalThis.document.createElement = () => ({
    width: 0,
    height: 0,
    getContext: () => draw,
  });
  return () => {
    globalThis.document.createElement = real;
  };
}

function glyphCommands(controller, kind) {
  const cmds = [];
  const restore = canvasStub(cmds);
  try {
    controller.flyer(kind);
  } finally {
    restore();
  }
  return cmds;
}

test("the unknown weapon draws its own generic glyph, not a known one (#651)", () => {
  const ctrl = new MapController();
  const unknown = glyphCommands(ctrl, "unknown");
  assert.ok(unknown.length > 0, "the generic glyph draws a shape");
  for (const kind of ["missile", "jets", "drone"]) {
    assert.notDeepEqual(
      unknown,
      glyphCommands(ctrl, kind),
      `the generic glyph is not the ${kind}`,
    );
  }
});

const BALLOON_ARC = {
  ...UNKNOWN_ARC,
  id: 652,
  kind: "balloon",
  landsAt: 0,
};

test("a balloon flies the curved path under its own icon (#652)", () => {
  const ctrl = new MapController();
  ctrl.boundsValue = [
    [20, 40],
    [60, 60],
  ];
  ctrl.behindValue = false;
  const now = Math.floor(Date.now() / 1000);
  const arc = {
    ...BALLOON_ARC,
    at: now - 60,
    departsAt: now - 60,
    landsAt: now + 60,
  };
  ctrl.arcsTarget = { textContent: JSON.stringify([arc]) };
  const drawn = ctrl.flyersGeojson().features;
  assert.equal(drawn.length, 1, "the balloon flies one flyer");
  assert.equal(
    drawn[0].properties.kind,
    "balloon",
    "the flyer layer draws flyer-balloon, not the unknown weapon's dart",
  );
  const t = flightProgress(arc, Date.now());
  const tip = drawn[0].geometry.coordinates;
  const curved = pointAt(ctrl.curve(arc.from, arc.to), t).tip;
  const flat = pointAt(straightLine(arc.from, arc.to), t).tip;
  assert.ok(
    Math.abs(tip[0] - curved[0]) < 0.05 && Math.abs(tip[1] - curved[1]) < 0.05,
    "the flyer follows the curved arc",
  );
  assert.ok(
    Math.hypot(tip[0] - flat[0], tip[1] - flat[1]) > 0.2,
    "and not the jets' straight line",
  );
});

test("a landed balloon draws its hover ghost on the curve (#652)", () => {
  const ctrl = new MapController();
  ctrl.map = permissiveMap();
  ctrl.element = {
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  const lists = {
    arcs: [],
    landed: [BALLOON_ARC],
    loiters: [],
    zones: [],
    hits: [],
    alerts: [],
    launches: [],
    defenses: [],
    outages: [],
    closures: [],
    zonesValue: [],
  };
  for (const [k, v] of Object.entries(lists))
    Object.defineProperty(ctrl, k, { value: v, configurable: true });
  ctrl.spotlight = () => {};
  ctrl.centerOn = () => {};
  ctrl.focus(BALLOON_ARC.id);
  assert.ok(ctrl.ghost, "hovering the landed line starts the ghost");
  const ghost = ctrl.ghostGeojson();
  const flyer = (ctrl.ghostJets || []).find(
    (f) => f.properties.kind === "balloon",
  );
  assert.ok(flyer, "the ghost flies the balloon icon");
  const phase = ctrl.ghostPhase;
  const curve = ctrl.curve(BALLOON_ARC.from, BALLOON_ARC.to);
  const expected = pointAt(curve, phase).tip;
  const tip = flyer.geometry.coordinates;
  assert.ok(
    Math.abs(tip[0] - expected[0]) < 0.05 &&
      Math.abs(tip[1] - expected[1]) < 0.05,
    "the ghost replays the same curved path",
  );
  const path = ghost.features.find((f) => f.properties.part === "piece");
  assert.deepEqual(
    path.geometry.coordinates[0],
    curve[0],
    "the ghost's path starts where the curve does",
  );
});

const ZOOM_4_FLYER_PX = 20.25;
const ZOOM_6_FLYER_PX = 24.75;

const asPx = (units) => (units * 2 * ZOOM_4_FLYER_PX) / 36;

const asPx6 = (units) => (units * 2 * ZOOM_6_FLYER_PX) / 36;

const glyphArc = (cmds) =>
  cmds
    .filter((c) => c.startsWith("arc "))
    .map((c) => {
      const [, x, y, r] = c.split(" ");
      return { x: Number(x), y: Number(y), r: Number(r) };
    });

const glyphPoints = (cmds) =>
  cmds
    .filter((c) => c.startsWith("lineTo "))
    .map((c) => {
      const [, x, y] = c.split(" ");
      return [Number(x), Number(y)];
    });

const TEARDROP = [
  "bezierCurveTo -4.4 -8.6 4.4 -8.6 4.4 -4.4",
  "bezierCurveTo 4.4 -1.9 1.5 0.2 0 1.6",
  "bezierCurveTo -1.5 0.2 -4.4 -1.9 -4.4 -4.4",
];

test("the balloon draws option 3: the teardrop envelope over the radar reflector (#716)", () => {
  const ctrl = new MapController();
  ctrl.map = permissiveMap();
  ctrl.recolor("night");
  assert.deepEqual(glyphCommands(ctrl, "balloon"), [
    `fillStyle ${SCHEMES.night.text}`,
    `strokeStyle ${SCHEMES.night.arc}`,
    "lineWidth 0.7",
    "lineCap round",
    "lineJoin round",
    "beginPath",
    "moveTo -4.4 -4.4",
    ...TEARDROP,
    "closePath",
    "fill",
    "stroke",
    "beginPath",
    "moveTo 0 1.6",
    "lineTo 0 3.4",
    "stroke",
    "lineWidth 0.9",
    "beginPath",
    "moveTo 0 3.4",
    "lineTo 2 5.1",
    "lineTo 0 6.8",
    "lineTo -2 5.1",
    "closePath",
    "stroke",
  ]);
});

const cubicAt = (p0, p1, p2, p3, t) => {
  const u = 1 - t;
  return (
    u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3
  );
};

const inkPoints = (cmds, steps = 8) => {
  const points = [];
  let at = [0, 0];
  for (const cmd of cmds) {
    const n = cmd.split(" ").slice(1).map(Number);
    if (cmd.startsWith("moveTo ") || cmd.startsWith("lineTo ")) {
      at = [n[0], n[1]];
      points.push(at);
    } else if (cmd.startsWith("bezierCurveTo ")) {
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        points.push([
          cubicAt(at[0], n[0], n[2], n[4], t),
          cubicAt(at[1], n[1], n[3], n[5], t),
        ]);
      }
      at = [n[4], n[5]];
    }
  }
  return points;
};

test("the balloon's teardrop is its widest shape at zoom 4 and 6 (#716)", () => {
  const ctrl = new MapController();
  const balloon = glyphCommands(ctrl, "balloon");
  const ink = inkPoints(balloon);
  const halfWidth = Math.max(...ink.map(([x]) => Math.abs(x)));
  const reflector = balloon.slice(balloon.indexOf("lineWidth 0.9"));
  const reflectorHalf = Math.max(
    ...glyphPoints(reflector).map(([x]) => Math.abs(x)),
  );
  const dartHalf = Math.max(
    ...glyphPoints(glyphCommands(ctrl, "unknown")).map(([x]) => Math.abs(x)),
  );
  assert.equal(
    glyphArc(balloon).length,
    0,
    "the round envelope of #652 is gone",
  );
  assert.ok(
    reflectorHalf > 0 && reflectorHalf < halfWidth,
    `the teardrop (half ${halfWidth}) is the glyph's widest shape, over the reflector's half ${reflectorHalf}`,
  );
  assert.ok(
    halfWidth > dartHalf,
    `the teardrop (half ${halfWidth}) is wider than the unknown weapon's dart (half ${dartHalf})`,
  );
  assert.ok(
    asPx(halfWidth * 2) >= 9 && asPx6(halfWidth * 2) >= 11,
    `the teardrop is ${asPx(halfWidth * 2).toFixed(1)} css px wide at zoom 4 and ${asPx6(halfWidth * 2).toFixed(1)} at zoom 6`,
  );
  assert.ok(
    reflector.includes("stroke") && !reflector.includes("fill"),
    "the reflector is drawn open, not as a filled shape",
  );
  const ys = ink.map(([, y]) => y);
  assert.ok(
    Math.min(...ys) >= -8.5 && Math.max(...ys) <= 8.5,
    `the glyph fits the 36 px canvas (${Math.min(...ys).toFixed(2)} to ${Math.max(...ys).toFixed(2)} of 9)`,
  );
});

test("the balloon draws its teardrop in every scheme's own colors (#716)", () => {
  const ctrl = new MapController();
  ctrl.map = permissiveMap();
  const drawn = [];
  const restore = canvasStub(drawn);
  try {
    for (const name of Object.keys(SCHEMES)) {
      ctrl.recolor(name);
      const balloon = glyphCommands(ctrl, "balloon");
      assert.deepEqual(
        balloon.slice(0, 2),
        [`fillStyle ${SCHEMES[name].text}`, `strokeStyle ${SCHEMES[name].arc}`],
        `on ${name} the envelope is the scheme's text color and the outline its arc`,
      );
      assert.ok(
        TEARDROP.every((cmd) => balloon.includes(cmd)),
        `on ${name} the balloon still draws the teardrop`,
      );
    }
  } finally {
    ctrl.recolor("night");
    restore();
  }
});

test("every kind the board flies has a flyer icon, the unknown one too (#651)", () => {
  assert.deepEqual([...FLYER_KINDS].sort(), [
    "balloon",
    "drone",
    "jets",
    "missile",
    "unknown",
  ]);
});

const OUTAGE_BOX_PX = 135;
const OUTAGE_UNITS = 20;
const OUTAGE_SPREAD_PX = OUTAGE_BOX_PX * 1.05;
const OUTAGE_ZOOM_4_ICON_SIZE = 0.9;
const COUNTRY_LABEL_HALF_PX = 9;
const AIRSPACE_MARK_HALF_PX = 9;
const ON_POINT_HALF_PX = Math.max(COUNTRY_LABEL_HALF_PX, AIRSPACE_MARK_HALF_PX);

const OUTAGE_IRAN_CYBER = {
  name: "Iran",
  lng: 53,
  lat: 32,
  family: "cyber",
  state: "outage",
  id: 7,
  title: "Iran's banking network goes offline",
};

const OUTAGE_IRAN_POWER = {
  name: "Iran",
  lng: 53,
  lat: 32,
  family: "power",
  state: "outage",
  id: 8,
  title: "Iran's grid fails",
};

function outageCommands(family) {
  const cmds = [];
  const restore = canvasStub(cmds);
  try {
    new MapController().outageGlyph(family);
  } finally {
    restore();
  }
  return cmds;
}

function inkBox(cmds) {
  const xs = [];
  const ys = [];
  const corners = (x, y) => {
    xs.push(x);
    ys.push(y);
  };
  for (const cmd of cmds) {
    const [kind, ...n] = cmd.split(" ");
    const at = n.map(Number);
    if (kind === "moveTo" || kind === "lineTo") corners(at[0], at[1]);
    else if (kind === "fillRect" || kind === "rect") {
      corners(at[0], at[1]);
      corners(at[0] + at[2], at[1] + at[3]);
    } else if (kind === "arc") {
      corners(at[0] - at[2], at[1] - at[2]);
      corners(at[0] + at[2], at[1] + at[2]);
    }
  }
  if (xs.length === 0) return null;
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

const strokedBox = (box, cmds) => {
  const width = Number(
    (cmds.find((cmd) => cmd.startsWith("lineWidth ")) ?? "lineWidth 0").split(
      " ",
    )[1],
  );
  return [
    box[0] - width / 2,
    box[1] - width / 2,
    box[2] + width / 2,
    box[3] + width / 2,
  ];
};

const outageMarkBox = (family) => {
  const cmds = outageCommands(family);
  const box = inkBox(cmds);
  return box && strokedBox(box, cmds);
};

function strokesOf(cmds) {
  const strokes = [];
  for (const cmd of cmds) {
    const [kind, x, y] = cmd.split(" ");
    if (kind === "moveTo") strokes.push([[Number(x), Number(y)]]);
    else if (kind === "lineTo") strokes.at(-1).push([Number(x), Number(y)]);
  }
  return strokes;
}

test("the cyber outage glyph reads </>, not its mirror image", () => {
  const [left, right, slash] = strokesOf(outageCommands("cyber"));
  assert.ok(
    left[1][0] < left[0][0] && left[1][0] < left[2][0],
    "the left bracket's middle point sits further left than its ends",
  );
  assert.ok(
    right[1][0] > right[0][0] && right[1][0] > right[2][0],
    "the right bracket's middle point sits further right than its ends",
  );
  const [top, bottom] = [...slash].sort((a, b) => a[1] - b[1]);
  assert.ok(
    top[0] > bottom[0],
    "the slash's top point sits to the right of its bottom point",
  );
});

test("the cyber outage glyph draws a mark, not two lines of digits", () => {
  const text = outageCommands("cyber").filter(
    (cmd) => cmd.startsWith("fillText") || cmd.startsWith("strokeText"),
  );
  assert.deepEqual(
    text,
    [],
    "the glyph draws no text, so no line of digits sits on the country",
  );
});

test("the cyber outage glyph takes the gps glyph's own box", () => {
  const gps = outageMarkBox("gps");
  const mark = outageMarkBox("cyber");
  assert.ok(mark, "the mark draws ink of its own, not only text");
  assert.ok(
    mark[0] >= gps[0] &&
      mark[1] >= gps[1] &&
      mark[2] <= gps[2] &&
      mark[3] <= gps[3],
    `the cyber mark (${mark.join(", ")}) fits inside the gps glyph (${gps.join(", ")})`,
  );
  assert.ok(
    mark[2] - mark[0] >= (gps[2] - gps[0]) * 0.9,
    `the mark is ${(mark[2] - mark[0]).toFixed(1)} units wide, the gps glyph's own size`,
  );
});

test("the outage glyph is lifted clear of the country label and the airspace marker", () => {
  const ctrl = new MapController();
  ctrl.outagesTarget = { textContent: JSON.stringify([OUTAGE_IRAN_CYBER]) };
  const [feature] = ctrl.outagesGeojson().features;
  const [sideways, lift] = feature.properties.offset;
  assert.equal(
    sideways,
    0,
    "one outage on a country sits on the place point sideways",
  );

  const unitsToCss = OUTAGE_BOX_PX / OUTAGE_UNITS;
  const mark = outageMarkBox("cyber");
  assert.ok(mark, "the mark draws ink of its own, not only text");
  const halfHeight = ((mark[3] - mark[1]) / 2) * unitsToCss;
  const atZoom4 = (value) => value * OUTAGE_ZOOM_4_ICON_SIZE;
  assert.ok(
    atZoom4(-lift) - atZoom4(halfHeight) >= ON_POINT_HALF_PX,
    `the glyph rises ${atZoom4(-lift).toFixed(1)} px and its ink reaches ${atZoom4(halfHeight).toFixed(1)} px at zoom 4, clear of the country label (14 px text at 4.5) and the airspace marker (20 px plane) on the same point`,
  );
});

test("two outages on one country keep their sideways spread and share the lift", () => {
  const ctrl = new MapController();
  ctrl.outagesTarget = {
    textContent: JSON.stringify([OUTAGE_IRAN_CYBER, OUTAGE_IRAN_POWER]),
  };
  const [first, second] = ctrl
    .outagesGeojson()
    .features.map((feature) => feature.properties.offset);
  assert.equal(first[1], second[1], "both glyphs are lifted by one amount");
  assert.equal(first[0], -second[0], "and spread a full glyph either side");
  assert.ok(
    Math.abs(first[0]) >= OUTAGE_SPREAD_PX / 2 - 0.001,
    `the spread is still a glyph wide (${Math.abs(first[0]).toFixed(2)} px)`,
  );
});

const TRUCK = {
  key: "1041#Bryansk",
  id: 1041,
  from: [36.26, 52.36],
  to: [34.36, 53.24],
  at: 1_793_120_647,
};

const truckRig = () => {
  const ctrl = new MapController();
  ctrl.movesTarget = { textContent: JSON.stringify([TRUCK]) };
  return ctrl;
};

const atTruck = (seconds) => (TRUCK.at + seconds) * 1000;

const withoutNames = (geojson) => ({
  ...geojson,
  features: geojson.features.filter((f) => f.properties.kind !== "target"),
});

test("a truck drives from the border to the place the line names and ends as its pin (#760)", () => {
  const ctrl = truckRig();
  const [start] = withoutNames(ctrl.movesGeojson(atTruck(0))).features;
  assert.equal(start.properties.kind, "truck");
  assert.equal(start.properties.key, TRUCK.key);
  assert.equal(start.properties.id, 1041);
  assert.deepEqual(start.geometry.coordinates, TRUCK.from);

  const [middle] = withoutNames(ctrl.movesGeojson(atTruck(6))).features;
  assert.equal(middle.properties.kind, "truck");
  assert.ok(
    middle.geometry.coordinates[0] < TRUCK.from[0] &&
      middle.geometry.coordinates[0] > TRUCK.to[0],
    "halfway the truck sits between where it came in and the place",
  );
  assert.ok(
    middle.geometry.coordinates[1] > TRUCK.from[1] &&
      middle.geometry.coordinates[1] < TRUCK.to[1],
  );

  const [ended] = withoutNames(ctrl.movesGeojson(atTruck(13))).features;
  assert.equal(ended.properties.kind, "pin");
  assert.deepEqual(ended.geometry.coordinates, TRUCK.to);
  assert.equal("bearing" in ended.properties, false);
  assert.deepEqual(withoutNames(ctrl.movesGeojson(atTruck(30))).features, [
    ended,
  ]);
});

test("the target's name stays on the map while the truck drives and after it settles (#760)", () => {
  const ctrl = truckRig();
  for (const seconds of [0, 6, 30]) {
    const names = ctrl
      .movesGeojson(atTruck(seconds))
      .features.filter((f) => f.properties.kind === "target");
    assert.equal(names.length, 1, `one name at ${seconds} s`);
    assert.equal(names[0].properties.name, "Bryansk");
    assert.deepEqual(names[0].geometry.coordinates, TRUCK.to);
  }
  assert.ok(
    GLYPH_LAYERS.indexOf("move-pins-label") > GLYPH_LAYERS.indexOf("move-pins"),
    "the name draws over its pin",
  );
});

test("REPLAY drives the truck again, and less motion shows the pin at once (#760)", () => {
  const ctrl = truckRig();
  const rest = withoutNames(ctrl.movesGeojson(atTruck(60))).features[0];
  assert.equal(rest.properties.kind, "pin");

  ctrl.replays = { [TRUCK.key]: atTruck(60) };
  const [again] = withoutNames(ctrl.movesGeojson(atTruck(60))).features;
  assert.equal(again.properties.kind, "truck");
  assert.deepEqual(again.geometry.coordinates, TRUCK.from);

  const still = truckRig();
  still.reduceMotion = true;
  const [jumped] = withoutNames(still.movesGeojson(atTruck(1))).features;
  assert.equal(jumped.properties.kind, "pin");
  assert.deepEqual(jumped.geometry.coordinates, TRUCK.to);
});

test("a map with the moves off draws no truck at all (#760)", () => {
  const ctrl = new MapController();
  ctrl.movesTarget = { textContent: "[]" };
  assert.deepEqual(withoutNames(ctrl.movesGeojson(atTruck(6))).features, []);
});

const recordingMap = () => {
  const written = {};
  const source = (name) => ({
    setData(data) {
      written[name] = data;
    },
  });
  return {
    written,
    getLayer: () => true,
    getSource: (name) => source(name),
    setFilter() {},
    setPaintProperty() {},
    setLayoutProperty() {},
    triggerRepaint() {},
  };
};

test("the trucks and their pins draw above the strike icons a place already carries (#760)", () => {
  const sea = GLYPH_LAYERS.indexOf("sea");
  for (const id of ["move-pins", "moves"]) {
    assert.ok(
      GLYPH_LAYERS.indexOf(id) > sea,
      `${id} sits above the strike icons at Bryansk, Kursk and Voronezh`,
    );
  }
  assert.ok(
    GLYPH_LAYERS.indexOf("moves") > GLYPH_LAYERS.indexOf("move-pins"),
    "a driving truck passes over a settled pin",
  );
});

test("a board refresh that empties the moves clears the trucks and pins (#760)", () => {
  const ctrl = truckRig();
  ctrl.map = recordingMap();
  ctrl.smoke = {};
  ctrl.hit();
  assert.equal(
    withoutNames(ctrl.map.written.moves ?? { features: [] }).features.length,
    1,
  );

  ctrl.movesTarget = { textContent: "[]" };
  ctrl.hit();
  assert.deepEqual(ctrl.map.written.moves.features, []);
});

test("the ALL view's home is the frame's own 4.5, and a situation keeps its own", () => {
  const { ctrl } = rig();
  ctrl.wire = 352;
  const flew = [];
  ctrl.map.flyTo = (options) => flew.push(options);
  ctrl.framesValue = [
    { key: "", label: "ALL", center: [42, 34.5], zoom: 4.5 },
    { key: "hormuz", label: "HORMUZ", center: [48, 27.2], zoom: 3.35 },
  ];
  ctrl.situationValue = "";
  assert.equal(ctrl.homeZoom(), 4.5, "a wire-row hover comes back to 4.5");
  ctrl.home();
  assert.deepEqual(
    flew.at(-1),
    {
      center: [42, 34.5],
      zoom: 4.5,
      offset: [-176, 0],
      duration: 700,
      essential: true,
    },
    "the home control lands on the ALL frame's camera, left of the wire",
  );
  ctrl.situationValue = "hormuz";
  assert.equal(ctrl.homeZoom(), 3.35, "a situation's own zoom is kept");
  ctrl.home();
  assert.deepEqual(flew.at(-1), {
    center: [48, 27.2],
    zoom: 3.35,
    offset: [-176, 0],
    duration: 700,
    essential: true,
  });
});

function openingRig({ phone = false } = {}) {
  const made = [];
  const calls = [];
  const fake = () =>
    new Proxy(() => {}, {
      get: (_target, name) => {
        if (name === "then") return undefined;
        if (name === Symbol.toPrimitive) return () => 0;
        return fake();
      },
      apply: () => fake(),
    });
  const map = new Proxy(
    {},
    {
      get: (_target, name) => {
        if (name === "then") return undefined;
        return new Proxy(() => {}, {
          get: (_inner, key) => (key === "then" ? undefined : fake()),
          apply: (_inner, _self, args) => {
            calls.push([name, ...args]);
            return fake();
          },
        });
      },
    },
  );
  globalThis.window = {
    location: { search: "" },
    matchMedia: () => ({ matches: phone }),
    addEventListener: () => {},
  };
  globalThis.maplibregl = {
    Map: new Proxy(class {}, {
      construct: (_target, [options]) => {
        made.push(options);
        return map;
      },
    }),
  };
  const controller = new MapController();
  controller.element = new Proxy(
    { dataset: {}, matches: () => false },
    {
      get: (target, name) =>
        name in target ? target[name] : name === "then" ? undefined : fake(),
    },
  );
  controller.boundsValue = [
    [22, 12],
    [62, 60.5],
  ];
  controller.embedValue = false;
  controller.framesValue = [
    { key: "", label: "ALL", center: [42, 36.25], zoom: 4.5 },
  ];
  controller.situationValue = "";
  return { controller, made, calls };
}

function camera({ made, calls }) {
  const [options] = made;
  const moves = calls.filter(([name]) =>
    ["jumpTo", "easeTo", "flyTo", "fitBounds"].includes(name),
  );
  return { options, moves };
}

test("the ALL view opens centred in the part of the map the wire leaves", () => {
  const savedWindow = globalThis.window;
  const savedMaplibre = globalThis.maplibregl;
  try {
    const rig = openingRig();
    rig.controller.connect();
    const { options, moves } = camera(rig);
    const centred = moves.find(([, o]) => o?.center && o.zoom === 4.5);
    assert.ok(centred, "the first view lands on the ALL frame's camera");
    const [, landing] = centred;
    assert.deepEqual(landing.center, [42, 36.25]);
    assert.deepEqual(
      landing.offset,
      [(24 - (24 + 352)) / 2, 0],
      "the frame's centre sits in the middle of the map left of the wire",
    );
    assert.equal(landing.duration, 0, "the first view does not animate");
    assert.equal(options.center, undefined, "the frame is set once, not twice");
  } finally {
    globalThis.window = savedWindow;
    globalThis.maplibregl = savedMaplibre;
  }
});

test("on a phone the ALL view opens on the frame's own centre", () => {
  const savedWindow = globalThis.window;
  const savedMaplibre = globalThis.maplibregl;
  try {
    const rig = openingRig({ phone: true });
    rig.controller.connect();
    const [, landing] = camera(rig).moves.find(([, o]) => o?.zoom === 4.5);
    assert.deepEqual(landing.offset, [0, 0]);
  } finally {
    globalThis.window = savedWindow;
    globalThis.maplibregl = savedMaplibre;
  }
});

test("Enter on the map puts the camera home at once, and the HOME click keeps its 700ms flight", () => {
  const savedWindow = globalThis.window;
  const savedMaplibre = globalThis.maplibregl;
  try {
    const rig = openingRig();
    rig.controller.connect();
    const lastFlight = () => camera(rig).moves.at(-1)[1].duration;
    const enter = { key: "Enter", target: { closest: () => null } };
    rig.controller.onKey(enter);
    assert.equal(lastFlight(), 0, "the keyboard path does not fly");
    rig.controller.home();
    assert.equal(lastFlight(), 700, "the HOME click keeps 700ms");
  } finally {
    globalThis.window = savedWindow;
    globalThis.maplibregl = savedMaplibre;
  }
});

const deskClock = (key) =>
  loadSituations().find((situation) => situation.key === key).clocks[0];

const deskGlyph = (key, at) =>
  /data-scheme-glyph="([a-z]+)"/.exec(clocksHtml([deskClock(key)], at))[1];

const deskPlace = (key) => {
  const clock = deskClock(key);
  return [clock.lat, clock.lng];
};

const SUNS = {
  hormuz: deskPlace("hormuz"),
  ukraine: deskPlace("ukraine"),
};

const WHOLE_BOUNDS = unionBounds(
  loadMapSituations().map((situation) => situation.map),
);

const ALL_PLACE = [36.25, 42];

function mapOnAll() {
  const rig = openingRig();
  rig.controller.boundsValue = WHOLE_BOUNDS;
  rig.controller.framesValue = [
    { key: "", label: "ALL", center: [42, 36.25], zoom: 4.5 },
    { key: "hormuz", label: "HORMUZ", center: [56, 26], zoom: 5 },
    { key: "ukraine", label: "UKRAINE", center: [31, 49], zoom: 5 },
  ];
  rig.controller.sunValue = { ...SUNS, "": ALL_PLACE };
  rig.controller.connect();
  return rig;
}

function cycleTo(controller, key) {
  const real = globalThis.document.createElement;
  const pen = new Proxy({}, { get: () => () => {}, set: () => true });
  globalThis.document.createElement = () => ({ getContext: () => pen });
  try {
    while (controller.situation !== key) controller.cycleSituation();
  } finally {
    globalThis.document.createElement = real;
  }
}

test("the map and the desk clock read the same scheme for a situation at 2026-11-25 15:55 UTC", () => {
  const savedWindow = globalThis.window;
  const savedMaplibre = globalThis.maplibregl;
  vi.useFakeTimers({ toFake: ["Date"] });
  const at = new Date("2026-11-25T15:55:00Z");
  vi.setSystemTime(at);
  try {
    for (const key of ["hormuz", "ukraine"]) {
      const { controller } = mapOnAll();
      cycleTo(controller, key);
      assert.equal(
        controller.schemeName,
        deskGlyph(key, at),
        `${key} reads the desk clock's own glyph`,
      );
      assert.equal(controller.schemeName, "night");
    }
  } finally {
    vi.useRealTimers();
    globalThis.window = savedWindow;
    globalThis.maplibregl = savedMaplibre;
  }
});

test("a situation in civil dusk reads dusk on the map and on the desk clock", () => {
  const savedWindow = globalThis.window;
  const savedMaplibre = globalThis.maplibregl;
  vi.useFakeTimers({ toFake: ["Date"] });
  const at = new Date("2026-11-25T13:40:00Z");
  vi.setSystemTime(at);
  try {
    const { controller } = mapOnAll();
    cycleTo(controller, "hormuz");
    assert.equal(deskGlyph("hormuz", at), "dusk");
    assert.equal(controller.schemeName, "dusk");
  } finally {
    vi.useRealTimers();
    globalThis.window = savedWindow;
    globalThis.maplibregl = savedMaplibre;
  }
});

test("the ALL view reads the sun where its opening camera sits", () => {
  const savedWindow = globalThis.window;
  const savedMaplibre = globalThis.maplibregl;
  vi.useFakeTimers({ toFake: ["Date"] });
  const at = new Date("2026-11-25T15:55:00Z");
  vi.setSystemTime(at);
  try {
    const { controller } = mapOnAll();
    assert.equal(controller.schemeName, scheme(at, 36.25, 42));
    assert.notEqual(controller.schemeName, scheme(at, 10, 5));
    assert.equal(controller.schemeName, "night");
  } finally {
    vi.useRealTimers();
    globalThis.window = savedWindow;
    globalThis.maplibregl = savedMaplibre;
  }
});

test("SITUATIONS on /map re-measures the sun at the new situation's place, and back on ALL", () => {
  const savedWindow = globalThis.window;
  const savedMaplibre = globalThis.maplibregl;
  vi.useFakeTimers({ toFake: ["Date"] });
  const at = new Date("2026-11-25T14:20:00Z");
  vi.setSystemTime(at);
  try {
    const { controller } = mapOnAll();
    assert.equal(controller.schemeName, "dusk");
    cycleTo(controller, "hormuz");
    assert.equal(deskGlyph("hormuz", at), "night");
    assert.equal(controller.schemeName, "night");
    assert.equal(controller.element.dataset.scheme, "night");
    cycleTo(controller, "");
    assert.equal(controller.schemeName, "dusk");
  } finally {
    vi.useRealTimers();
    globalThis.window = savedWindow;
    globalThis.maplibregl = savedMaplibre;
  }
});
