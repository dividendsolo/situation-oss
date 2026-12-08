import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modeLabel, type SoundMode } from "../sounds";
import { CLIP_VOLUME, createClipPlayer } from "./clips";
import { GLOW_MS, glowLedger, glowState } from "./cycle";
import { storedOrder } from "./order";
import {
  batchPingDecision,
  classifyBatch,
  classifyItem,
  startPing,
} from "./ping";
import {
  applySound,
  isYouTubeChannel,
  SOUND_VOLUME,
  type SoundPlayer,
  soundWanted,
} from "./player";
import { startStrip } from "./tape";

function fakePlayer() {
  const calls: string[] = [];
  const player: SoundPlayer = {
    mute: () => calls.push("mute"),
    unMute: () => calls.push("unMute"),
    setVolume: (volume) => calls.push(`setVolume:${volume}`),
  };
  return { player, calls };
}

const sounds = {
  missile: ["/audio/missile-2.mp3"],
  honk: ["/audio/clown-horn.mp3"],
  outbreak: ["/audio/outbreak.mp3"],
};
const item = (
  over: Partial<Parameters<typeof classifyBatch>[0][number]> = {},
) => ({
  text: "t",
  id: 1,
  sounds: [],
  axios: false,
  ...over,
});

describe("the desk clock and glow", () => {
  it("a glow fades over one minute from when the line landed", () => {
    expect(glowState(1000, 1000)).toEqual({ fade: GLOW_MS, delay: -0 });
    expect(glowState(1000, 31_000)).toEqual({ fade: GLOW_MS, delay: -30_000 });
    expect(glowState(1000, 61_000)).toBeNull();
  });
});

describe("what a glow counts from", () => {
  it("a line that landed on an away tab has 40 s left 20 s on, and none 70 s on", () => {
    let clock = 1_000;
    const glows = glowLedger(() => clock);
    glows.note("7");
    clock += 20_000;
    expect(glows.resume()).toEqual(["7"]);
    expect(glows.startOf("7")).toBe(1_000);
    expect(glows.expire(clock + GLOW_MS - 20_000 - 1)).toEqual([]);
    expect(glows.expire(clock + GLOW_MS - 20_000)).toEqual(["7"]);
    glows.note("8");
    clock += 70_000;
    expect(glows.resume()).toEqual([]);
    expect(glows.startOf("8")).toBeUndefined();
  });

  it("a line that lands on a tab in front starts its glow at once", () => {
    let clock = 5_000;
    const glows = glowLedger(() => clock);
    glows.note("7");
    expect(glows.startOf("7")).toBe(5_000);
    expect(glows.resume()).toEqual(["7"]);
    clock = 5_000 + GLOW_MS;
    expect(glows.expire(clock)).toEqual(["7"]);
  });

  it("a line keeps the glow it already has", () => {
    let clock = 0;
    const glows = glowLedger(() => clock);
    glows.note("7");
    clock = 30_000;
    glows.note("7");
    expect(glows.startOf("7")).toBe(0);
    clock = 40_000;
    glows.note("9");
    glows.note("9");
    expect(glows.startOf("9")).toBe(40_000);
  });

  it("a glow that is already over is not handed back to the wire", () => {
    let clock = 0;
    const glows = glowLedger(() => clock);
    glows.note("7");
    clock = GLOW_MS;
    expect(glows.startOf("7")).toBe(0);
    expect(glows.expire(clock)).toEqual(["7"]);
    expect(glows.startOf("7")).toBeUndefined();
  });
});

describe("the ping", () => {
  it("a line with a known sound plays that sound", () => {
    expect(classifyBatch([item({ sounds: ["missile"] })], sounds)).toEqual({
      sounds: ["missile"],
      unmatched: false,
      themed: true,
    });
  });

  it("an Axios line honks", () => {
    expect(classifyBatch([item({ axios: true })], sounds).sounds).toEqual([
      "honk",
    ]);
  });

  it("an Axios line plays its own sound in place of the horn (#757)", () => {
    expect(
      classifyBatch([item({ axios: true, sounds: ["outbreak"] })], sounds),
    ).toEqual({ sounds: ["outbreak"], unmatched: false, themed: true });
    expect(
      classifyItem(item({ axios: true, sounds: ["outbreak"] }), sounds),
    ).toEqual({ sounds: ["outbreak"], unmatched: false });
  });

  it("a batch of plain lines pings once, at most every 5 seconds", () => {
    const batch = classifyBatch([item(), item()], sounds);
    expect(
      batchPingDecision(batch, { lastPing: 0, lastThemed: 0, now: 10_000 }),
    ).toEqual({
      ping: true,
      mark: true,
    });
    expect(
      batchPingDecision(batch, { lastPing: 8_000, lastThemed: 0, now: 10_000 })
        .ping,
    ).toBe(false);
  });
});

type FakeText = { textContent: string };

class FakeHtmlElement {}

const stripNumber = (text: string) => {
  const writes: string[] = [];
  let held = text;
  const el = new FakeHtmlElement() as FakeText;
  Object.defineProperty(el, "textContent", {
    get: () => held,
    set: (next: string) => {
      writes.push(next);
      held = next;
    },
  });
  return { el, writes };
};

const stripTile = (price: FakeText | null, change: FakeText) => ({
  querySelector: (selector: string): FakeText | null =>
    selector === ".tile-price"
      ? price
      : selector === ".tile-change"
        ? change
        : null,
});

const stripPage = (tiles: ReturnType<typeof stripTile>[], group: string) => ({
  hidden: false,
  dataset: { group },
  classList: { add: () => {}, remove: () => {} },
  addEventListener: () => {},
  animate: () => {},
  querySelectorAll: (selector: string) =>
    selector === ".tile" ? tiles : ([] as ReturnType<typeof stripTile>[]),
});

describe("the strip shows the numbers a page already has", () => {
  const globals = globalThis as unknown as Record<string, unknown>;
  const saved = new Map<string, unknown>();
  const hold = (key: string, value: unknown) => {
    if (!saved.has(key)) saved.set(key, globals[key]);
    globals[key] = value;
  };

  afterEach(() => {
    for (const [key, value] of saved) globals[key] = value;
    saved.clear();
    vi.useRealTimers();
  });

  beforeEach(() => {
    hold("HTMLElement", FakeHtmlElement);
  });

  const open = (pages: ReturnType<typeof stripPage>[]) => {
    const clicks: Array<(event: unknown) => void> = [];
    hold("window", {
      matchMedia: () => ({ matches: false }),
      setInterval: (run: () => void, ms?: number) =>
        globalThis.setInterval(run, ms),
      clearInterval: (id?: number) => globalThis.clearInterval(id),
      setTimeout: (run: () => void, ms?: number) =>
        globalThis.setTimeout(run, ms),
      clearTimeout: (id?: number) => globalThis.clearTimeout(id),
    });
    hold("localStorage", {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    });
    hold("getComputedStyle", () => ({
      getPropertyValue: () => "cubic-bezier(0.23, 1, 0.32, 1)",
    }));
    const holder = {
      querySelectorAll: (selector: string) =>
        selector === ".strip-page" ? pages : [],
      addEventListener: (type: string, run: (event: unknown) => void) => {
        if (type === "click") clicks.push(run);
      },
      removeEventListener: () => {},
    };
    const strip = startStrip(holder as unknown as HTMLElement);
    return {
      strip,
      next: () =>
        clicks.forEach((run) => {
          run({
            target: {
              closest: (selector: string) =>
                selector === ".strip-next" ? {} : null,
            },
          });
        }),
    };
  };

  it("opens on the first page's own numbers", () => {
    vi.useFakeTimers();
    const oil = stripNumber("78.42");
    const change = stripNumber("-0.31");
    const pages = [stripPage([stripTile(oil.el, change.el)], "oil")];
    open(pages);
    vi.advanceTimersByTime(500);
    expect(oil.writes).toEqual([]);
    expect(change.writes).toEqual([]);
    expect(oil.el.textContent).toBe("78.42");
    expect(change.el.textContent).toBe("-0.31");
  });

  it("turns to the next page's own numbers on the 15 s rotation", () => {
    vi.useFakeTimers();
    const oil = stripNumber("78.42");
    const gas = stripNumber("3.10");
    const pages = [
      stripPage([stripTile(oil.el, stripNumber("-0.31").el)], "oil"),
      stripPage([stripTile(gas.el, stripNumber("+0.02").el)], "gas"),
    ];
    open(pages);
    vi.advanceTimersByTime(15_000 + 500);
    expect(pages[0].hidden).toBe(true);
    expect(pages[1].hidden).toBe(false);
    expect(oil.writes).toEqual([]);
    expect(gas.writes).toEqual([]);
    expect(gas.el.textContent).toBe("3.10");
  });

  it("turns to the next page's own numbers on NEXT", () => {
    vi.useFakeTimers();
    const oil = stripNumber("78.42");
    const gas = stripNumber("3.10");
    const pages = [
      stripPage([stripTile(oil.el, stripNumber("-0.31").el)], "oil"),
      stripPage([stripTile(gas.el, stripNumber("+0.02").el)], "gas"),
    ];
    const desk = open(pages);
    vi.advanceTimersByTime(500);
    desk.next();
    vi.advanceTimersByTime(500);
    expect(pages[0].hidden).toBe(true);
    expect(pages[1].hidden).toBe(false);
    expect(oil.writes).toEqual([]);
    expect(gas.writes).toEqual([]);
    expect(gas.el.textContent).toBe("3.10");
    desk.strip.stop();
  });
});

describe("the column player's sound", () => {
  const state = (over: Partial<Parameters<typeof applySound>[1]> = {}) => ({
    audible: false,
    folded: false,
    media: false,
    ...over,
  });

  it("unmutes and sets the volume when the column is turned to sound", () => {
    const { player, calls } = fakePlayer();
    applySound(player, state({ audible: true }));
    expect(calls).toEqual(["unMute", `setVolume:${SOUND_VOLUME}`]);
  });

  it("mutes a column that is not turned to sound", () => {
    const { player, calls } = fakePlayer();
    applySound(player, state());
    expect(calls).toEqual(["mute"]);
  });

  it("never plays sound from a folded column or under an open story", () => {
    const { player, calls } = fakePlayer();
    applySound(player, state({ audible: true, folded: true }));
    applySound(player, state({ audible: true, media: true }));
    expect(calls).toEqual(["mute", "mute"]);
  });

  it("reads sound as wanted only when the column is audible and unblocked", () => {
    expect(soundWanted(state({ audible: true }))).toBe(true);
    expect(soundWanted(state({ audible: true, folded: true }))).toBe(false);
    expect(soundWanted(state({ audible: true, media: true }))).toBe(false);
    expect(soundWanted(state())).toBe(false);
  });

  it("a column with no player object plays nothing", () => {
    expect(() => applySound(null, state({ audible: true }))).not.toThrow();
  });

  it("knows a YouTube stream from the map, clock and tracker embeds", () => {
    expect(
      isYouTubeChannel(
        "https://www.youtube-nocookie.com/embed/aj7?autoplay=1&enablejsapi=1",
      ),
    ).toBe(true);
    expect(
      isYouTubeChannel(
        "https://www.youtube.com/embed/someVideoId?enablejsapi=1",
      ),
    ).toBe(true);
    expect(isYouTubeChannel("/map/hormuz/embed")).toBe(false);
    expect(isYouTubeChannel("/clock/embed")).toBe(false);
    expect(isYouTubeChannel("https://www.vesselfinder.com/aismap?zoom=8")).toBe(
      false,
    );
    expect(isYouTubeChannel("https://gpsjam.org/?lat=50")).toBe(false);
    expect(
      isYouTubeChannel("https://www.adsbexchange.com/?lat=26.6&lon=56.5"),
    ).toBe(false);
  });
});

describe("the panel order", () => {
  it("keeps a saved order and adds new situations at the end", () => {
    expect(storedOrder(["b", "gone", "a"], ["a", "b", "c"])).toEqual([
      "b",
      "a",
      "c",
    ]);
    expect(storedOrder(null, ["a", "b"])).toEqual(["a", "b"]);
  });
});

type FakeSource = {
  buffer: AudioBuffer | null;
  onended: (() => void) | null;
  started: boolean;
  stopped: boolean;
  connect: (node: unknown) => unknown;
  start: () => void;
  stop: () => void;
};

type FakeGain = {
  gain: { value: number };
  connect: (node: unknown) => unknown;
};

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

const asBuffer = (duration: number) => ({ duration }) as unknown as AudioBuffer;

const clipContext = (
  durations: Record<string, number>,
  state: AudioContextState = "running",
) => {
  const sources: FakeSource[] = [];
  const gains: FakeGain[] = [];
  const decoded: string[] = [];
  const context = {
    state,
    destination: {},
    decodeAudioData: (bytes: ArrayBuffer) => {
      const url = new TextDecoder().decode(bytes);
      decoded.push(url);
      const duration = durations[url];
      return duration === undefined
        ? Promise.reject(new Error(`no clip at ${url}`))
        : Promise.resolve(asBuffer(duration));
    },
    createBufferSource: () => {
      const source: FakeSource = {
        buffer: null,
        onended: null,
        started: false,
        stopped: false,
        connect: (node: unknown) => node,
        start: () => {
          source.started = true;
        },
        stop: () => {
          source.stopped = true;
        },
      };
      sources.push(source);
      return source;
    },
    createGain: () => {
      const gain: FakeGain = { gain: { value: 0 }, connect: (node) => node };
      gains.push(gain);
      return gain;
    },
  };
  return {
    audio: () => context as unknown as AudioContext,
    sources,
    gains,
    decoded,
  };
};

const clipBytes = (url: string) =>
  Promise.resolve(new TextEncoder().encode(url).buffer as ArrayBuffer);

describe("the clip player", () => {
  const missile = { url: "/audio/missile-2.mp3", duration: 1.25 };

  it("plays a themed clip from a decoded buffer through a gain at CLIP_VOLUME", async () => {
    const fake = clipContext({ [missile.url]: missile.duration });
    const player = createClipPlayer(fake.audio, clipBytes);
    const heard: number[] = [];
    let ended = false;
    player.play(missile.url, {
      played: (durationMs) => heard.push(durationMs),
      ended: () => {
        ended = true;
      },
    });
    await settled();
    expect(fake.sources).toHaveLength(1);
    expect(fake.sources[0].started).toBe(true);
    expect(fake.sources[0].buffer?.duration).toBe(missile.duration);
    expect(fake.gains[0].gain.value).toBe(CLIP_VOLUME);
    expect(heard).toEqual([missile.duration * 1000]);
    expect(ended).toBe(false);
  });

  it("decodes a clip once and plays it from the cache the next time", async () => {
    const fake = clipContext({ [missile.url]: missile.duration });
    const player = createClipPlayer(fake.audio, clipBytes);
    player.play(missile.url, { played: () => {}, ended: () => {} });
    await settled();
    player.play(missile.url, { played: () => {}, ended: () => {} });
    await settled();
    expect(fake.decoded).toEqual([missile.url]);
    expect(fake.sources).toHaveLength(2);
  });

  it("a clip that fails to decode is skipped and the queue carries on", async () => {
    const gone = "/audio/gone.mp3";
    const fake = clipContext({ [missile.url]: missile.duration });
    const player = createClipPlayer(fake.audio, clipBytes);
    const queue = [gone, gone, missile.url];
    const heard: string[] = [];
    const drain = () => {
      const url = queue.shift();
      if (!url) return;
      player.play(url, {
        played: () => heard.push(url),
        ended: drain,
      });
    };
    drain();
    await settled();
    expect(queue).toEqual([]);
    expect(heard).toEqual([missile.url]);
    expect(fake.sources).toHaveLength(1);
  });

  it("plays a clip without an HTMLAudioElement", async () => {
    const construct = vi.fn();
    const audio = globalThis as unknown as { Audio: unknown };
    const saved = audio.Audio;
    audio.Audio = construct;
    try {
      const fake = clipContext({ [missile.url]: missile.duration });
      const player = createClipPlayer(fake.audio, clipBytes);
      player.play(missile.url, { played: () => {}, ended: () => {} });
      await settled();
      expect(construct).not.toHaveBeenCalled();
      expect(fake.sources[0].started).toBe(true);
    } finally {
      audio.Audio = saved;
    }
  });

  it("a stop before the clip has decoded keeps that clip from playing", async () => {
    let release!: (bytes: ArrayBuffer) => void;
    const slow = (url: string) =>
      url === missile.url
        ? new Promise<ArrayBuffer>((resolve) => {
            release = resolve;
          })
        : clipBytes(url);
    const fake = clipContext({ [missile.url]: missile.duration });
    const player = createClipPlayer(fake.audio, slow);
    const heard: number[] = [];
    player.play(missile.url, {
      played: (durationMs) => heard.push(durationMs),
      ended: () => {},
    });
    player.stop();
    release(new TextEncoder().encode(missile.url).buffer as ArrayBuffer);
    await settled();
    expect(fake.sources).toHaveLength(0);
    expect(heard).toEqual([]);
    expect(
      fake.decoded,
      "the second click plays the clip the first one never started",
    ).toEqual([missile.url]);
  });

  it("never starts a clip on a suspended context, and moves the queue on", async () => {
    const fake = clipContext({ [missile.url]: missile.duration }, "suspended");
    const player = createClipPlayer(fake.audio, clipBytes);
    const heard: number[] = [];
    let ended = false;
    player.play(missile.url, {
      played: (durationMs) => heard.push(durationMs),
      ended: () => {
        ended = true;
      },
    });
    await settled();
    expect(fake.sources).toHaveLength(0);
    expect(fake.decoded).toEqual([missile.url]);
    expect(heard).toEqual([]);
    expect(ended).toBe(true);
  });
});

type FakeOscillator = {
  type: string;
  frequency: { setValueAtTime: () => void };
  connect: (node: unknown) => unknown;
  start: () => void;
  stop: () => void;
};

const audioDouble = (
  durations: Record<string, number>,
  startsSuspended: boolean,
) => {
  const sources: FakeSource[] = [];
  const gains: FakeGain[] = [];
  const oscillators: FakeOscillator[] = [];
  let state: AudioContextState = startsSuspended ? "suspended" : "running";
  let allowed = !startsSuspended;
  let resumes = 0;
  const context = {
    get state() {
      return state;
    },
    currentTime: 0,
    destination: {},
    close: () => Promise.resolve(),
    resume: () => {
      resumes += 1;
      if (allowed) state = "running";
      return Promise.resolve();
    },
    decodeAudioData: (bytes: ArrayBuffer) =>
      Promise.resolve(asBuffer(durations[new TextDecoder().decode(bytes)])),
    createBufferSource: () => {
      const source: FakeSource = {
        buffer: null,
        onended: null,
        started: false,
        stopped: false,
        connect: (node: unknown) => node,
        start: () => {
          source.started = true;
        },
        stop: () => {
          source.stopped = true;
        },
      };
      sources.push(source);
      return source;
    },
    createGain: () => {
      const gain = {
        gain: {
          value: 0,
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        connect: (node: unknown) => node,
      };
      gains.push(gain);
      return gain;
    },
    createOscillator: () => {
      const osc: FakeOscillator = {
        type: "",
        frequency: { setValueAtTime: () => {} },
        connect: (node) => node,
        start: () => {},
        stop: () => {},
      };
      oscillators.push(osc);
      return osc;
    },
  };
  return {
    context: context as unknown as AudioContext,
    sources,
    gains,
    oscillators,
    state: () => state,
    resumes: () => resumes,
    allow: () => {
      allowed = true;
    },
  };
};

type RigListener = (event: unknown) => void;

const deskRig = (audio: () => AudioContext, choice: string | null) => {
  const listeners = new Map<string, RigListener>();
  const messages: unknown[] = [];
  const writes: string[] = [];
  const globals = globalThis as unknown as Record<string, unknown>;
  const saved = new Map<string, unknown>();
  const hold = (key: string, value: unknown) => {
    if (!saved.has(key)) saved.set(key, globals[key]);
    globals[key] = value;
  };
  const bell = {
    title: "",
    innerHTML: "",
    attributes: {} as Record<string, string>,
    classes: {} as Record<string, boolean>,
    classList: {
      add: () => {},
      remove: () => {},
      toggle: (name: string, on?: boolean) => {
        bell.classes[name] = Boolean(on);
      },
    },
    setAttribute: (name: string, value: string) => {
      bell.attributes[name] = value;
    },
    addEventListener: (type: string, fn: RigListener) => {
      listeners.set(`bell:${type}`, fn);
    },
  };
  const root = {
    querySelector: (selector: string) =>
      selector === "[data-desk-bell]" ? bell : null,
    addEventListener: (type: string, fn: RigListener) => {
      listeners.set(`root:${type}`, fn);
    },
  };
  hold("window", {
    addEventListener: (type: string, fn: RigListener) => {
      listeners.set(`window:${type}`, fn);
    },
    postMessage: (message: unknown) => messages.push(message),
    setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
    clearTimeout: (id?: number) => clearTimeout(id),
  });
  hold("document", { querySelectorAll: () => [] });
  hold("location", { origin: "http://localhost" });
  hold("localStorage", {
    getItem: () => choice,
    setItem: (_key: string, value: string) => writes.push(value),
  });
  hold("AudioContext", function AudioContextDouble() {
    return audio();
  });
  hold("fetch", async (url: string) => ({ arrayBuffer: () => clipBytes(url) }));
  return {
    root: root as unknown as HTMLElement,
    messages,
    writes,
    label: () => bell.attributes["aria-label"],
    title: () => bell.title,
    icon: () => bell.innerHTML,
    on: () => bell.classes.on === true,
    fire: (name: string, event: unknown = {}) => listeners.get(name)?.(event),
    restore: () => {
      for (const [key, value] of saved) globals[key] = value;
    },
  };
};

const line = (id: number, sound: string) => ({
  detail: { texts: [{ id, text: "t", sounds: [sound], axios: false }] },
});

const heardClips = (messages: unknown[]) =>
  messages
    .map(
      (message) =>
        message as { situationSound?: { sound: string; id?: number | null } },
    )
    .filter((message) => message.situationSound?.sound !== "ping");

describe("the ping bell and a suspended context", () => {
  const missile = { url: "/audio/missile-2.mp3", duration: 1.25 };
  const sounds = { missile: [missile.url] };

  it("holds a burst while the context is suspended and plays it on the gesture the browser accepts", async () => {
    const ctx = audioDouble({ [missile.url]: missile.duration }, true);
    const rig = deskRig(() => ctx.context, "on");
    const stop = startPing(rig.root, sounds);
    try {
      rig.fire("window:wire:new", line(7, "missile"));
      await settled();
      expect(ctx.state()).toBe("suspended");
      expect(ctx.sources).toHaveLength(0);
      expect(rig.messages).toEqual([]);

      rig.fire("window:pointerdown");
      await settled();
      expect(ctx.resumes()).toBeGreaterThan(0);
      expect(ctx.state()).toBe("suspended");
      expect(rig.messages).toEqual([]);

      ctx.allow();
      rig.fire("window:touchend");
      await settled();
      expect(ctx.state()).toBe("running");
      expect(ctx.sources).toHaveLength(1);
      expect(ctx.sources[0].started).toBe(true);
      expect(rig.messages).toEqual([
        {
          situationSound: {
            sound: "missile",
            id: 7,
            duration: missile.duration * 1000,
          },
        },
      ]);
    } finally {
      stop();
      rig.restore();
    }
  });

  it("resumes the context the moment the bell is armed", async () => {
    const ctx = audioDouble({ [missile.url]: missile.duration }, true);
    const rig = deskRig(() => ctx.context, "off");
    const stop = startPing(rig.root, sounds);
    try {
      expect(ctx.state()).toBe("suspended");
      ctx.allow();
      rig.fire("bell:click");
      await settled();
      expect(ctx.resumes()).toBe(1);
      expect(ctx.state()).toBe("running");
      expect(heardClips(rig.messages)).toEqual([]);
      expect(rig.messages).toEqual([
        { situationSound: { sound: "ping", id: null, duration: null } },
      ]);
      expect(ctx.oscillators.length).toBeGreaterThan(0);
    } finally {
      stop();
      rig.restore();
    }
  });
});

const replayButton = (id: number, replay: string, sound = "") => {
  const li = { dataset: { headlineId: String(id), sound, replay } };
  const button = {
    disabled: false,
    dataset: { replay },
    closest: (selector: string) => (selector === "li" ? li : button),
  };
  return button;
};

const replayMessages = (messages: unknown[]) =>
  messages
    .map((message) => message as { situationReplay?: { id: number } })
    .filter((message) => message.situationReplay);

describe("REPLAY on an event line (#323)", () => {
  const missile = { url: "/audio/missile-2.mp3", duration: 1.25 };
  const sounds = { missile: [missile.url] };

  it("plays the line's sound on the click with the ping off, and announces the replay", async () => {
    const ctx = audioDouble({ [missile.url]: missile.duration }, false);
    const rig = deskRig(() => ctx.context, "off");
    const stop = startPing(rig.root, sounds);
    const button = replayButton(7, "missile");
    try {
      rig.fire("root:click", { target: button });
      await settled();
      expect(rig.messages).toEqual([{ situationReplay: { id: 7 } }]);
      expect(button.disabled).toBe(true);
      expect(ctx.sources).toHaveLength(1);
      expect(ctx.sources[0].started).toBe(true);

      ctx.sources[0].onended?.();
      await settled();
      expect(button.disabled).toBe(false);
    } finally {
      stop();
      rig.restore();
    }
  });

  it("plays the clip with the ping armed, and announces the replay alone", async () => {
    const ctx = audioDouble({ [missile.url]: missile.duration }, false);
    const rig = deskRig(() => ctx.context, "on");
    const stop = startPing(rig.root, sounds);
    const button = replayButton(7, "missile");
    try {
      rig.fire("root:click", { target: button });
      await settled();
      expect(rig.messages).toEqual([{ situationReplay: { id: 7 } }]);
      expect(ctx.sources).toHaveLength(1);
      expect(ctx.sources[0].started).toBe(true);
    } finally {
      stop();
      rig.restore();
    }
  });

  it("does not sound the line twice: the replay announces the map alone", async () => {
    const ctx = audioDouble({ [missile.url]: missile.duration }, false);
    const rig = deskRig(() => ctx.context, "on");
    const stop = startPing(rig.root, sounds);
    try {
      rig.fire("window:wire:new", line(9, "missile"));
      await settled();
      rig.fire("root:click", { target: replayButton(9, "missile") });
      await settled();
      expect(
        heardClips(rig.messages)
          .filter((m) => m.situationSound)
          .map((m) => m.situationSound?.id),
      ).toEqual([9]);
      expect(
        replayMessages(rig.messages).map((m) => m.situationReplay?.id),
      ).toEqual([9]);
      expect(ctx.sources).toHaveLength(2);
    } finally {
      stop();
      rig.restore();
    }
  });

  it("announces the replay of a drawn event with no sound of its own", async () => {
    const ctx = audioDouble({}, false);
    const rig = deskRig(() => ctx.context, "off");
    const stop = startPing(rig.root, sounds);
    const button = replayButton(5, "");
    try {
      rig.fire("root:click", { target: button });
      await settled();
      expect(rig.messages).toEqual([{ situationReplay: { id: 5 } }]);
      expect(ctx.sources).toEqual([]);
      expect(button.disabled).toBe(true);
    } finally {
      stop();
      rig.restore();
    }
  });

  it("a second REPLAY stops the first and starts its own", async () => {
    const ctx = audioDouble({ [missile.url]: missile.duration }, false);
    const rig = deskRig(() => ctx.context, "off");
    const stop = startPing(rig.root, sounds);
    const first = replayButton(7, "missile");
    const second = replayButton(8, "missile");
    try {
      rig.fire("root:click", { target: first });
      await settled();
      expect(ctx.sources).toHaveLength(1);

      rig.fire("root:click", { target: second });
      await settled();
      expect(ctx.sources[0].stopped).toBe(true);
      expect(first.disabled).toBe(false);
      expect(second.disabled).toBe(true);
      expect(ctx.sources).toHaveLength(2);
      expect(ctx.sources[1].started).toBe(true);
    } finally {
      stop();
      rig.restore();
    }
  });

  it("keeps a new line silent with the ping off, after a replay", async () => {
    const ctx = audioDouble({ [missile.url]: missile.duration }, false);
    const rig = deskRig(() => ctx.context, "off");
    const stop = startPing(rig.root, sounds);
    try {
      rig.fire("root:click", { target: replayButton(7, "missile") });
      await settled();
      expect(ctx.sources).toHaveLength(1);

      rig.fire("window:wire:new", line(9, "missile"));
      await settled();
      expect(ctx.sources).toHaveLength(1);
      expect(
        replayMessages(rig.messages).map((m) => m.situationReplay?.id),
      ).toEqual([7]);
      expect(
        heardClips(rig.messages)
          .filter((m) => m.situationSound)
          .map((m) => m.situationSound?.id),
      ).toEqual([9]);
    } finally {
      stop();
      rig.restore();
    }
  });
});

describe("the sound mode on the bell (#578)", () => {
  const missile = { url: "/audio/missile-2.mp3", duration: 1.25 };
  const cyber = { url: "/audio/cyber.mp3", duration: 0.75 };
  const sounds = { missile: [missile.url], cyber: [cyber.url] };

  it("opens in the stored mode: on is all, kinetic is kinetic only, anything else is off", () => {
    const stored: [string | null, string][] = [
      ["on", "Sound: all"],
      ["kinetic", "Sound: kinetic only"],
      ["off", "Sound: off"],
      ["", "Sound: off"],
      [null, "Sound: off"],
    ];
    for (const [choice, expected] of stored) {
      const ctx = audioDouble({}, false);
      const rig = deskRig(() => ctx.context, choice);
      const stop = startPing(rig.root, sounds);
      try {
        expect(rig.label()).toBe(expected);
      } finally {
        stop();
        rig.restore();
      }
    }
  });

  it("cycles all, kinetic only, off on each click and keeps the choice", () => {
    const ctx = audioDouble({}, false);
    const rig = deskRig(() => ctx.context, "on");
    const stop = startPing(rig.root, sounds);
    try {
      expect(rig.label()).toBe("Sound: all");
      rig.fire("bell:click");
      expect(rig.label()).toBe("Sound: kinetic only");
      rig.fire("bell:click");
      expect(rig.label()).toBe("Sound: off");
      rig.fire("bell:click");
      expect(rig.label()).toBe("Sound: all");
      expect(rig.writes).toEqual(["kinetic", "off", "on"]);
    } finally {
      stop();
      rig.restore();
    }
  });

  it("plays the kinetic sounds only, and leaves the rest to the map", async () => {
    const ctx = audioDouble({ [missile.url]: missile.duration }, false);
    const rig = deskRig(() => ctx.context, "kinetic");
    const stop = startPing(rig.root, sounds);
    try {
      rig.fire("window:wire:new", line(7, "missile"));
      await settled();
      expect(ctx.sources).toHaveLength(1);
      expect(ctx.sources[0].started).toBe(true);

      rig.fire("window:wire:new", line(8, "cyber"));
      await settled();
      expect(ctx.sources).toHaveLength(1);
      expect(rig.messages).toEqual([
        {
          situationSound: {
            sound: "missile",
            id: 7,
            duration: missile.duration * 1000,
          },
        },
        { situationSound: { sound: "cyber", id: 8, duration: null } },
      ]);

      rig.fire("window:wire:new", line(9, ""));
      await settled();
      expect(ctx.oscillators).toEqual([]);
      expect(ctx.sources).toHaveLength(1);
    } finally {
      stop();
      rig.restore();
    }
  });

  it("never pings the plain morse tone in kinetic only", async () => {
    const ctx = audioDouble({}, false);
    const rig = deskRig(() => ctx.context, "kinetic");
    const stop = startPing(rig.root, sounds);
    try {
      rig.fire("window:wire:batch", {
        detail: { texts: [item({ id: 3, sounds: [] })], batchId: 1 },
      });
      await settled();
      expect(ctx.oscillators).toEqual([]);
      expect(rig.messages).toEqual([]);
    } finally {
      stop();
      rig.restore();
    }
  });

  it("still sounds every clip in all", async () => {
    const ctx = audioDouble(
      { [cyber.url]: cyber.duration, [missile.url]: missile.duration },
      false,
    );
    const rig = deskRig(() => ctx.context, "on");
    const stop = startPing(rig.root, sounds);
    try {
      rig.fire("window:wire:new", line(8, "cyber"));
      await settled();
      expect(ctx.sources).toHaveLength(1);
      expect(ctx.sources[0].started).toBe(true);
    } finally {
      stop();
      rig.restore();
    }
  });

  it("draws its own icon in each mode, lit for the two that sound", () => {
    const stored: [string, SoundMode][] = [
      ["on", "all"],
      ["kinetic", "kinetic"],
      ["off", "off"],
    ];
    const icons: string[] = [];
    for (const [choice, mode] of stored) {
      const ctx = audioDouble({}, false);
      const rig = deskRig(() => ctx.context, choice);
      const stop = startPing(rig.root, sounds);
      try {
        expect(rig.title()).toBe(modeLabel(mode));
        expect(rig.on()).toBe(mode !== "off");
        icons.push(rig.icon());
      } finally {
        stop();
        rig.restore();
      }
    }
    expect(new Set(icons).size).toBe(3);
    for (const icon of icons) expect(icon).toContain("<svg");
  });
});
