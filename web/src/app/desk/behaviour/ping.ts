import {
  modeLabel,
  nextMode,
  playsInMode,
  readMode,
  type SoundMode,
  storeMode,
} from "../sounds";
import { createClipPlayer } from "./clips";
import type { WireItem } from "./cycle";

const PING_THROTTLE_MS = 5_000;
const QUEUE_MAX = 8;
const GAP_MS = 300;
const NUDGE_MS = 5_000;
const REPLAY_MUTED_MS = 5_000;
const REPLAY_MAX_MS = 15_000;
const STORE_KEY = "wirePing";
export const BLINK_MS = 250;

export type Sounds = Record<string, string[]>;

export function classifyItem(item: WireItem, sounds: Sounds) {
  const known = item.sounds.filter((sound) => sounds[sound]);
  if (item.axios && known.length === 0)
    return { sounds: ["honk"], unmatched: false };
  if (known.length > 0) return { sounds: known, unmatched: false };
  return { sounds: [] as string[], unmatched: true };
}

export function classifyBatch(items: WireItem[], sounds: Sounds) {
  const out: string[] = [];
  let unmatched = false;
  for (const item of items) {
    const result = classifyItem(item, sounds);
    out.push(...result.sounds);
    if (result.unmatched) unmatched = true;
  }
  return { sounds: out, unmatched, themed: out.length > 0 };
}

export function batchPingDecision(
  batch: ReturnType<typeof classifyBatch>,
  {
    lastPing,
    lastThemed,
    now,
  }: { lastPing: number; lastThemed: number; now: number },
) {
  if (batch.themed || !batch.unmatched) return { ping: false, mark: false };
  const clearOfThemed = now - lastThemed > PING_THROTTLE_MS;
  return {
    ping: clearOfThemed && now - lastPing > PING_THROTTLE_MS,
    mark: true,
  };
}

const SPEAKER_ON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9 9 0 0 1 0 14"/></svg>';
const SPEAKER_OFF =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/></svg>';
const SPEAKER_KINETIC =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M18 8v8"/><path d="M14 12h8"/><path d="m15.6 9.6 4.8 4.8"/><path d="m20.4 9.6-4.8 4.8"/></svg>';

export const speakerIcon = (mode: SoundMode) =>
  mode === "all"
    ? SPEAKER_ON
    : mode === "kinetic"
      ? SPEAKER_KINETIC
      : SPEAKER_OFF;

const readChoice = () => {
  try {
    return localStorage.getItem(STORE_KEY);
  } catch {
    return null;
  }
};

export function startPing(root: HTMLElement, sounds: Sounds) {
  const bell = root.querySelector<HTMLButtonElement>("[data-desk-bell]");
  const abort = new AbortController();
  const { signal } = abort;
  const choice = readChoice();
  let mode: SoundMode = readMode(choice);
  let lastPing = 0;
  let lastThemed = 0;
  let playing = false;
  let ctx: AudioContext | null = null;
  type Entry = {
    sound: string;
    id: number | null;
    replay?: boolean;
    done?: () => void;
  };
  const queue: Entry[] = [];
  const lastClip: Record<string, string> = {};
  const pinged = new Set<number>();
  const timers: number[] = [];

  const audio = () => {
    ctx ??= new AudioContext();
    return ctx;
  };

  const clipPlayer = createClipPlayer(audio);

  const flash = () => {
    if (!bell) return;
    bell.classList.add("pinging");
    timers.push(
      window.setTimeout(() => bell.classList.remove("pinging"), BLINK_MS),
    );
  };

  const render = () => {
    if (!bell) return;
    bell.title = modeLabel(mode);
    bell.innerHTML = speakerIcon(mode);
    bell.classList.toggle("on", mode !== "off");
    bell.setAttribute("aria-label", modeLabel(mode));
  };

  const cw = (context: AudioContext, at: number, length: number) => {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(750, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.12, at + 0.008);
    gain.gain.setValueAtTime(0.12, at + length - 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(context.destination);
    osc.start(at);
    osc.stop(at + length + 0.02);
  };

  const ping = () => {
    const context = audio();
    const t = context.currentTime;
    const dit = 0.055;
    let at = 0;
    for (const ch of "-- - ...") {
      if (ch === ".") {
        cw(context, t + at, dit);
        at += dit * 2;
      } else if (ch === "-") {
        cw(context, t + at, dit * 3);
        at += dit * 4;
      } else {
        at += dit * 2;
      }
    }
    flash();
    return at + 0.2;
  };

  const heard = (
    sound: string,
    id: number | null,
    duration: number | null = null,
  ) => {
    announce({ situationSound: { sound, id, duration } });
  };

  const announce = (message: unknown) => {
    window.postMessage(message, location.origin);
    for (const frame of document.querySelectorAll("iframe")) {
      frame.contentWindow?.postMessage(message, location.origin);
    }
  };

  const wake = () => {
    const context = audio();
    if (context.state !== "suspended") return;
    void context.resume().catch(() => {});
  };

  const unlock = () => {
    const context = audio();
    if (context.state !== "suspended") return;
    void context
      .resume()
      .then(() => drain())
      .catch(() => {});
  };

  const drain = () => {
    if (playing || queue.length === 0) return;
    if (audio().state === "suspended") {
      wake();
      return;
    }
    const entry = queue.shift() as Entry;
    const { sound, id } = entry;
    if (sound === "ping") heard(sound, id);
    playing = true;
    let advanced = false;
    const advance = () => {
      if (advanced) return;
      advanced = true;
      entry.done?.();
      timers.push(
        window.setTimeout(() => {
          playing = false;
          drain();
        }, GAP_MS),
      );
    };
    if (sound === "ping") {
      timers.push(window.setTimeout(advance, ping() * 1000));
      return;
    }
    const clips = sounds[sound] ?? [];
    const options =
      clips.length > 1 ? clips.filter((c) => c !== lastClip[sound]) : clips;
    const clip = options[Math.floor(Math.random() * options.length)];
    if (!clip) return advance();
    lastClip[sound] = clip;
    flash();
    clipPlayer.play(clip, {
      played: (durationMs) => {
        if (!entry.replay) heard(sound, id, durationMs);
        else if (sound === "jets" && id !== null)
          announce({ situationReplaySortie: { id, duration: durationMs } });
      },
      ended: () => {
        if (entry.replay && sound === "jets" && id !== null)
          announce({ situationReplayBoom: { id } });
        advance();
      },
    });
  };

  const enqueue = (list: (string | Entry)[]) => {
    for (const item of list) {
      if (queue.length >= QUEUE_MAX) break;
      queue.push(typeof item === "string" ? { sound: item, id: null } : item);
    }
    drain();
  };

  const onNew = (event: Event) => {
    const { texts = [], batchId } = (event as CustomEvent).detail as {
      texts: WireItem[];
      batchId?: number;
    };
    if (mode === "off") {
      for (const item of texts) {
        for (const sound of item.sounds) heard(sound, item.id);
      }
      return;
    }
    const batchPinged = batchId !== undefined && pinged.has(batchId);
    const heardTexts = batchPinged ? [] : texts;
    const result = classifyBatch(heardTexts, sounds);
    const list: (string | Entry)[] = heardTexts.flatMap((item) =>
      classifyItem(item, sounds).sounds.map((sound) =>
        item.axios ? sound : { sound, id: item.id },
      ),
    );
    if (list.length > 0) lastThemed = Date.now();
    const clear = Date.now() - lastThemed > PING_THROTTLE_MS;
    if (
      list.length === 0 &&
      result.unmatched &&
      clear &&
      playsInMode("ping", mode) &&
      Date.now() - lastPing > PING_THROTTLE_MS
    ) {
      lastPing = Date.now();
      list.push("ping");
    }
    const play: (string | Entry)[] = [];
    for (const entry of list) {
      const sound = typeof entry === "string" ? entry : entry.sound;
      if (playsInMode(sound, mode)) play.push(entry);
      else heard(sound, typeof entry === "string" ? null : entry.id);
    }
    enqueue(play);
  };

  const onBatch = (event: Event) => {
    if (mode === "off") return;
    const { texts = [], batchId } = (event as CustomEvent).detail as {
      texts: WireItem[];
      batchId: number;
    };
    const decision = batchPingDecision(classifyBatch(texts, sounds), {
      lastPing,
      lastThemed,
      now: Date.now(),
    });
    if (decision.ping && playsInMode("ping", mode)) {
      lastPing = Date.now();
      enqueue(["ping"]);
    }
    if (decision.mark) pinged.add(batchId);
  };

  let nudgeTimer: number | undefined;

  const toggle = () => {
    window.clearTimeout(nudgeTimer);
    bell?.classList.remove("nudge");
    mode = nextMode(mode);
    try {
      localStorage.setItem(STORE_KEY, storeMode(mode));
    } catch {}
    if (mode === "off") queue.length = 0;
    render();
    if (mode !== "off") unlock();
    if (mode === "all") enqueue(["ping"]);
  };

  render();
  if (!choice && bell) {
    nudgeTimer = window.setTimeout(() => bell.classList.add("nudge"), NUDGE_MS);
    timers.push(nudgeTimer);
  }
  let replayToken = 0;
  let replayButton: HTMLButtonElement | null = null;

  const endReplay = (token: number) => {
    if (token !== replayToken) return;
    replayToken += 1;
    if (replayButton) replayButton.disabled = false;
    replayButton = null;
  };

  const replay = (button: HTMLButtonElement) => {
    const li = button.closest("li");
    const id = Number(li?.dataset.headlineId) || null;
    if (id === null) return;
    const list = (button.dataset.replay || li?.dataset.sound || "")
      .split(" ")
      .filter((sound) => sounds[sound]);
    if (replayButton && replayButton !== button) replayButton.disabled = false;
    queue.length = 0;
    clipPlayer.stop();
    playing = false;
    const token = ++replayToken;
    replayButton = button;
    button.disabled = true;
    unlock();
    announce({ situationReplay: { id } });
    timers.push(window.setTimeout(() => endReplay(token), REPLAY_MAX_MS));
    if (list.length === 0) {
      timers.push(window.setTimeout(() => endReplay(token), REPLAY_MUTED_MS));
      return;
    }
    enqueue(
      list.map((sound, i) => ({
        sound,
        id,
        replay: true,
        done: i === list.length - 1 ? () => endReplay(token) : undefined,
      })),
    );
  };

  bell?.addEventListener("click", toggle, { signal });
  root.addEventListener(
    "click",
    (event) => {
      const button = (event.target as Element | null)?.closest?.(
        ".wire-replay",
      );
      if (button) replay(button as HTMLButtonElement);
    },
    { signal },
  );
  window.addEventListener("wire:new", onNew, { signal });
  window.addEventListener("wire:batch", onBatch, { signal });
  for (const gesture of ["pointerdown", "touchend", "click"]) {
    window.addEventListener(gesture, unlock, { signal });
  }
  return () => {
    abort.abort();
    for (const id of timers) window.clearTimeout(id);
    void ctx?.close();
  };
}
