import type { RosterStreamer, UpcomingNotice } from "./roster";

const BUILD_KEY = "deskBuild";
const SEEN_KEY = "changelogSeen";
const START_KEY = "changelogShimmerStart";
const SHIMMER_TTL_MS = 60 * 60 * 1000;
const NOTICE_TTL_MS = 10_000;
const SETTLED_TTL_MS = 30_000;
const UPCOMING_TTL_MS = 130_000;
export const NOTICE_FADE_MS = 250;

const store = {
  get(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {}
  },
};

export const freshDeploy = (seen: string | null, build: string) =>
  Boolean(build && seen && seen !== build);

export function changelogUnseen(
  version: string,
  seen: string | null,
  start: { v: string; t: number } | null,
  now: number,
) {
  if (!version || seen === version) return { unseen: false, start };
  const began = start && start.v === version ? start : { v: version, t: now };
  const left = SHIMMER_TTL_MS - (now - began.t);
  return left <= 0
    ? { unseen: false, start: began, expired: true }
    : { unseen: true, start: began, left };
}

function buildChip(root: HTMLElement) {
  const build = root.dataset.build ?? "";
  const fresh = freshDeploy(store.get(BUILD_KEY), build);
  if (build) store.set(BUILD_KEY, build);
  const demo =
    new URLSearchParams(window.location.search).get("demo") === "deploy";
  if (!fresh && !demo) return;
  const chip = root.querySelector<HTMLElement>("[data-desk-build]");
  if (chip) chip.hidden = false;
  root.classList.add("deployed");
}

function changelogDot(root: HTMLElement, signal: AbortSignal) {
  const chip = root.querySelector<HTMLElement>("[data-changelog-version]");
  if (!chip) return () => {};
  let timer: number | undefined;
  const render = () => {
    window.clearTimeout(timer);
    const version = chip.dataset.changelogVersion ?? "";
    let start: { v: string; t: number } | null = null;
    try {
      start = JSON.parse(store.get(START_KEY) ?? "null");
    } catch {}
    const state = changelogUnseen(
      version,
      store.get(SEEN_KEY),
      start,
      Date.now(),
    );
    if (state.start) store.set(START_KEY, JSON.stringify(state.start));
    if ("expired" in state && state.expired) store.set(SEEN_KEY, version);
    if ("left" in state && state.left)
      timer = window.setTimeout(render, state.left);
    const demo =
      new URLSearchParams(window.location.search).get("demo") === "changelog";
    chip.classList.toggle("fresh", state.unseen || demo);
  };
  chip.addEventListener(
    "click",
    () => {
      store.set(SEEN_KEY, chip.dataset.changelogVersion ?? "");
      chip.classList.remove("fresh");
    },
    { signal },
  );
  render();
  return (version: string) => {
    if (version && version !== chip.dataset.changelogVersion) {
      chip.dataset.changelogVersion = version;
      render();
    }
  };
}

type Notice = { title: string; state?: string; short?: string; url?: string };

export const readStreamers = (json: string | undefined): RosterStreamer[] => {
  try {
    const list: unknown = JSON.parse(json ?? "[]");
    return Array.isArray(list) ? (list as RosterStreamer[]) : [];
  } catch {
    return [];
  }
};

export const streamerLabel = (name: string) => {
  const upper = name.toUpperCase();
  return /\bLIVE$/.test(upper) ? upper : `${upper} LIVE`;
};

export function noticeClock(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mmss = `${h ? String(m).padStart(2, "0") : m}:${String(s).padStart(2, "0")}`;
  return h ? `${h}:${mmss}` : mmss;
}

export function upcomingNotice(
  title: string,
  startsAt: number | null,
  now: number,
) {
  const left = (startsAt ?? 0) - now;
  return {
    text: `○ ${title.toUpperCase()} LIVE ${left > 0 ? `IN ${noticeClock(left)}` : "ANY MOMENT"}`,
    imminent: left <= 60,
  };
}

function notices(root: HTMLElement, signal: AbortSignal) {
  const box = root.querySelector<HTMLElement>("[data-desk-notice]");
  if (!box) return;
  const timers: number[] = [];
  const ticking = new Map<string, number>();
  const stopTick = (title: string) => {
    const id = ticking.get(title);
    if (id !== undefined) window.clearInterval(id);
    ticking.delete(title);
  };
  signal.addEventListener("abort", () => {
    for (const id of timers) window.clearTimeout(id);
    for (const id of ticking.values()) window.clearInterval(id);
  });
  const item = (title: string) => {
    let el = Array.from(box.children).find(
      (child) => (child as HTMLElement).dataset.channel === title,
    ) as HTMLElement | undefined;
    if (el?.classList.contains("fading")) {
      el.remove();
      el = undefined;
    }
    if (!el) {
      el = document.createElement("span");
      el.className = "notice-item";
      el.dataset.channel = title;
      box.prepend(el);
    }
    return el;
  };
  const expire = (el: HTMLElement, ttl: number, done?: () => void) => {
    timers.push(
      window.setTimeout(() => {
        done?.();
        el.classList.add("fading");
        timers.push(
          window.setTimeout(() => {
            el.remove();
            if (box.childElementCount === 0) box.hidden = true;
          }, NOTICE_FADE_MS),
        );
      }, ttl),
    );
  };
  const dot = (className: string, text = "") => {
    const span = document.createElement("span");
    span.className = className;
    span.textContent = text;
    return span;
  };
  const label = (text: string) => {
    const span = document.createElement("span");
    span.className = "desk-dot-label";
    span.textContent = text;
    return span;
  };
  window.addEventListener(
    "situation:livechange",
    (event) => {
      const { title, state } = (event as CustomEvent<Notice>).detail;
      const el = item(title);
      if (el.classList.contains("live-streamer")) return;
      stopTick(title);
      const live = state === "live";
      const mark = live ? dot("notice-dot") : dot("notice-moon", "☾");
      el.replaceChildren(
        mark,
        label(`${title.toUpperCase()} ${live ? "IS LIVE" : "WENT OFFLINE"}`),
      );
      el.classList.toggle("offline", !live);
      box.hidden = false;
      if (live)
        timers.push(
          window.setTimeout(() => mark.classList.add("settled"), NOTICE_TTL_MS),
        );
      expire(el, live ? NOTICE_TTL_MS + SETTLED_TTL_MS : NOTICE_TTL_MS);
    },
    { signal },
  );
  const streamers = (live: RosterStreamer[], fresh: boolean) => {
    const onAir = new Set(live.map((streamer) => streamer.title));
    for (const child of Array.from(box.children) as HTMLElement[]) {
      if (!child.classList.contains("live-streamer")) continue;
      if (onAir.has(child.dataset.channel ?? "")) continue;
      expire(child, 0);
    }
    for (const streamer of live) {
      const el = item(streamer.title);
      if (el.classList.contains("live-streamer")) {
        const link = el.querySelector<HTMLAnchorElement>("a");
        if (link) {
          link.href = streamer.url;
          link.textContent = streamerLabel(streamer.short || streamer.title);
        }
        continue;
      }
      stopTick(streamer.title);
      const mark = dot("notice-dot");
      const link = document.createElement("a");
      link.href = streamer.url;
      link.target = "_blank";
      link.rel = "noopener";
      link.className = "desk-dot-label";
      link.textContent = streamerLabel(streamer.short || streamer.title);
      el.replaceChildren(mark, link);
      el.classList.add("live-streamer");
      box.hidden = false;
      if (fresh)
        timers.push(
          window.setTimeout(() => mark.classList.add("settled"), NOTICE_TTL_MS),
        );
      else mark.classList.add("settled");
    }
  };
  window.addEventListener(
    "situation:streamers",
    (event) => {
      streamers((event as CustomEvent<RosterStreamer[]>).detail ?? [], true);
    },
    { signal },
  );
  streamers(readStreamers(root.dataset.streamers), false);
  window.addEventListener(
    "situation:upcoming",
    (event) => {
      const { title, startsAt } = (event as CustomEvent<UpcomingNotice>).detail;
      const el = item(title);
      if (el.classList.contains("live-streamer")) return;
      el.classList.add("upcoming");
      el.classList.remove("offline");
      const paint = () => {
        const note = upcomingNotice(
          title,
          startsAt,
          Math.floor(Date.now() / 1000),
        );
        el.textContent = note.text;
        el.classList.toggle("imminent", note.imminent);
      };
      stopTick(title);
      paint();
      ticking.set(title, window.setInterval(paint, 1000));
      box.hidden = false;
      expire(el, UPCOMING_TTL_MS, () => stopTick(title));
    },
    { signal },
  );
}

export function startMast(root: HTMLElement) {
  const abort = new AbortController();
  buildChip(root);
  const onVersion = changelogDot(root, abort.signal);
  notices(root, abort.signal);
  return { onVersion, stop: () => abort.abort() };
}
