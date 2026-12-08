import { clocksHtml } from "@/desk/clock";
import { clickFromKeyboard } from "../account-hold";
import { speakerIcon } from "./ping";
import {
  applySound,
  isYouTubeChannel,
  loadYouTubeApi,
  type SoundPlayer,
} from "./player";
import {
  channelChanged,
  isMapSurface,
  type RosterChannel,
  type RosterDiff,
  readRoster,
  rosterIndex,
  upcomingNotes,
} from "./roster";

export const wentLiveLabel = (title: string) =>
  `▶ ${title.toUpperCase()} JUST WENT LIVE`;

export const panelAudioKey = (id: string) => `situation-audio:${id}`;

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

export const deskColumnAudible = (situation: string) =>
  store.get(panelAudioKey(situation)) === "on";

function wireFilter(panel: HTMLElement, signal: AbortSignal) {
  const button = panel.querySelector<HTMLButtonElement>("[data-filter-button]");
  const menu = panel.querySelector<HTMLElement>("[data-filter-menu]");
  if (!button || !menu) return;
  let active: string | null = null;
  const rows = () =>
    Array.from(panel.querySelectorAll<HTMLLIElement>(".wire li[data-source]"));
  const sources = () => {
    const counts = new Map<string, number>();
    for (const li of rows()) {
      const source = li.dataset.source ?? "";
      counts.set(source, (counts.get(source) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1]);
  };
  const markKeyed = (keyed: boolean) =>
    menu.classList.toggle("is-keyed", keyed);
  const show = (keyed: boolean) => {
    markKeyed(keyed);
    build();
    menu.hidden = false;
  };
  const hide = (keyed: boolean) => {
    markKeyed(keyed);
    menu.hidden = true;
  };
  const item = (
    label: string,
    source: string,
    current: boolean,
    count?: number,
  ) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = `wire-filter-item${current ? " current" : ""}`;
    const text = document.createElement("span");
    text.textContent = label;
    row.append(text);
    if (count !== undefined) {
      const n = document.createElement("span");
      n.className = "wire-filter-count";
      n.textContent = String(count);
      row.append(n);
    }
    row.addEventListener("click", (event) => {
      active = source === "" ? null : source;
      hide(clickFromKeyboard(event));
      apply();
    });
    return row;
  };
  const build = () => {
    menu.replaceChildren(
      item("All sources", "", active === null),
      ...sources().map(([source, count]) =>
        item(source, source, active === source, count),
      ),
    );
  };
  const apply = () => {
    for (const li of rows())
      li.hidden = active !== null && li.dataset.source !== active;
    button.classList.toggle("active", active !== null);
    button.title = active
      ? `Showing only ${active} (click to change)`
      : "Filter this wire by source";
    if (!menu.hidden) build();
  };
  button.addEventListener(
    "click",
    (event: MouseEvent) => {
      const keyed = clickFromKeyboard(event);
      if (menu.hidden) show(keyed);
      else hide(keyed);
    },
    { signal },
  );
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (
        !menu.hidden &&
        !panel.querySelector(".wire-filter")?.contains(event.target as Node)
      )
        hide(false);
    },
    { signal },
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape") return;
      hide(true);
    },
    { signal },
  );
  panel.addEventListener("wire:landed", apply, { signal });
}

function copyLinks(panel: HTMLElement, signal: AbortSignal) {
  panel.addEventListener(
    "click",
    (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>(
        ".wire-copy",
      );
      const row = button?.closest("li");
      const id = row?.dataset.headlineId;
      if (!button || !id) return;
      const path = row?.dataset.sharePath ?? `/s/${id}`;
      void navigator.clipboard
        .writeText(`${window.location.origin}${path}`)
        .then(() => {
          const icon = button.innerHTML;
          button.innerHTML = '<span class="wire-copy-say">COPIED</span>';
          button.classList.add("copied");
          window.setTimeout(() => {
            button.innerHTML = icon;
            button.classList.remove("copied");
          }, 1500);
        });
    },
    { signal },
  );
}

const applyWithoutMotion = (box: HTMLElement | null, apply: () => void) => {
  if (!box) return apply();
  box.style.transition = "none";
  apply();
  box.getBoundingClientRect();
  box.style.transition = "";
};

function player(panel: HTMLElement, signal: AbortSignal, live: boolean) {
  let channels = readRoster(panel.dataset.roster).channels;
  const frame = panel.querySelector<HTMLIFrameElement>(".panel-video iframe");
  const fold = panel.querySelector<HTMLButtonElement>("[data-fold]");
  const channelKey = `situation-channel:${panel.id}`;
  const audioKey = panelAudioKey(panel.id);
  let index = rosterIndex(channels, store.get(channelKey));
  let audible = store.get(audioKey) === "on";
  let media: HTMLElement | null = null;
  let player: SoundPlayer | null = null;
  let notice: HTMLButtonElement | null = null;
  const syncSound = () =>
    applySound(player, {
      audible,
      folded: panel.classList.contains("feed-only"),
      media: media !== null,
    });
  const attachPlayer = () => {
    const channel = channels[index];
    if (player || !frame || !channel || !isYouTubeChannel(channel.url)) return;
    void loadYouTubeApi().then((api) => {
      const current = channels[index];
      if (player || !frame || !current || !isYouTubeChannel(current.url))
        return;
      player = new api.Player(frame, {
        events: {
          onReady: (event) => {
            player = event.target;
            syncSound();
          },
        },
      });
    });
  };
  if (fold) {
    const key = `situation-fold:${panel.id}`;
    const set = (on: boolean) => {
      panel.classList.toggle("feed-only", on);
      fold.classList.toggle("on", on);
      const thing =
        fold.dataset.foldDisplay === undefined ? "video" : "display";
      fold.title = on
        ? `Bring the ${thing} back`
        : `Wire only (fold the ${thing} away)`;
      store.set(key, on ? "on" : "off");
      if (on) player?.mute();
      else syncSound();
    };
    applyWithoutMotion(panel.querySelector<HTMLElement>(".panel-video"), () =>
      set(store.get(key) === "on"),
    );
    fold.addEventListener(
      "click",
      () => set(!panel.classList.contains("feed-only")),
      { signal },
    );
  }
  if (!frame || channels.length === 0) return;
  const name = panel.querySelector<HTMLElement>("[data-channel-name]");
  const dots = panel.querySelector<HTMLElement>("[data-channel-dots]");
  const next = panel.querySelector<HTMLButtonElement>("[data-video-next]");
  const sound = panel.querySelector<HTMLButtonElement>("[data-video-sound]");
  const mapLink = panel.querySelector<HTMLAnchorElement>("[data-map-link]");
  const video = panel.querySelector<HTMLElement>(".panel-video");
  const syncMapLink = () => {
    if (!mapLink) return;
    const base = mapLink.dataset.mapHref ?? "/map";
    const channel = channels[index];
    mapLink.href =
      channel && !isMapSurface(channel.url)
        ? `${base}?v=${encodeURIComponent(channel.key)}`
        : base;
  };

  const renderSound = () => {
    if (!sound) return;
    sound.innerHTML = speakerIcon(audible ? "all" : "off");
    sound.classList.toggle("on", audible);
    sound.title = audible ? "Mute this column" : "Turn this column's sound on";
    sound.setAttribute("aria-label", sound.title);
  };
  const paint = () => {
    const channel = channels[index];
    if (!channel) return;
    store.set(channelKey, channel.key);
    if (name) name.textContent = channel.short.toUpperCase();
    if (dots) {
      dots.replaceChildren(
        ...channels.map((_, i) => {
          const dot = document.createElement("span");
          if (i === index) dot.className = "on";
          return dot;
        }),
      );
    }
    const upNext = channels[(index + 1) % channels.length];
    if (next && upNext) {
      next.title = `Next channel: ${upNext.short.toUpperCase()}`;
      next.setAttribute("aria-label", next.title);
    }
    if (next) next.hidden = channels.length < 2;
    video?.classList.toggle("panel-map", isMapSurface(channel.url));
    syncMapLink();
    attachPlayer();
  };
  const show = () => {
    const channel = channels[index];
    if (!channel) return;
    frame.src = channel.url;
    frame.title = channel.title;
    paint();
  };
  const applyRoster = (next: RosterChannel[]) => {
    const playing = channels[index];
    channels = next;
    index = rosterIndex(channels, playing?.key);
    if (channelChanged(playing, channels[index])) show();
    else paint();
  };
  const clearMedia = () => {
    media?.remove();
    media = null;
    frame.hidden = false;
  };
  const showNotice = (channel: RosterChannel) => {
    notice?.remove();
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "went-live";
    chip.dataset.url = channel.url;
    chip.textContent = wentLiveLabel(channel.title);
    chip.addEventListener("click", () => {
      index = rosterIndex(channels, channel.key);
      clearMedia();
      panel.classList.remove("feed-only");
      show();
      chip.remove();
      notice = null;
    });
    panel.querySelector(".panel-video")?.append(chip);
    notice = chip;
  };
  const announce = (channel: RosterChannel, state: "live" | "offline") =>
    window.dispatchEvent(
      new CustomEvent("situation:livechange", {
        detail: { title: channel.title, state },
      }),
    );
  next?.addEventListener(
    "click",
    () => {
      clearMedia();
      panel.classList.remove("feed-only");
      index = (index + 1) % channels.length;
      show();
    },
    { signal },
  );
  panel
    .querySelector("[data-fullscreen]")
    ?.addEventListener(
      "click",
      () => void (media ?? frame).requestFullscreen?.(),
      { signal },
    );
  sound?.addEventListener(
    "click",
    () => {
      audible = !audible;
      store.set(audioKey, audible ? "on" : "off");
      syncSound();
      if (audible)
        window.dispatchEvent(
          new CustomEvent("situation:audio-on", { detail: panel.id }),
        );
      renderSound();
    },
    { signal },
  );
  window.addEventListener(
    "situation:audio-on",
    (event) => {
      if ((event as CustomEvent).detail === panel.id || !audible) return;
      audible = false;
      store.set(audioKey, "off");
      syncSound();
      renderSound();
    },
    { signal },
  );
  panel.addEventListener(
    "click",
    (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>(
        ".wire-media",
      );
      if (!button) return;
      clearMedia();
      panel.classList.remove("feed-only");
      const { mediaUrl = "", mediaType } = button.dataset;
      const element =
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
      element.className = "panel-media";
      player?.mute();
      frame.hidden = true;
      frame.after(element);
      media = element;
    },
    { signal },
  );
  renderSound();
  panel.addEventListener(
    "situation:roster",
    (event) => {
      const diff = (event as CustomEvent<RosterDiff>).detail;
      applyRoster(diff.channels);
      if (!live) return;
      for (const channel of diff.live) {
        showNotice(channel);
        announce(channel, "live");
      }
      for (const channel of diff.offline) announce(channel, "offline");
      if (diff.streamers.length > 0 || diff.streamersOffline.length > 0) {
        window.dispatchEvent(
          new CustomEvent("situation:streamers", { detail: diff.streamers }),
        );
      }
      for (const note of upcomingNotes(diff.upcoming)) {
        window.dispatchEvent(
          new CustomEvent("situation:upcoming", { detail: note }),
        );
      }
      const chip = notice;
      if (
        chip &&
        !channels.some((channel) => channel.url === chip.dataset.url)
      ) {
        chip.remove();
        notice = null;
      }
    },
    { signal },
  );
  const start = () => {
    if (!frame.getAttribute("src")) show();
  };
  if (document.readyState === "complete") window.setTimeout(start, 0);
  else window.addEventListener("load", start, { once: true, signal });
}

export function startPanels(root: HTMLElement) {
  const abort = new AbortController();
  const { signal } = abort;
  const live = root.dataset.full === "true";
  const panels = Array.from(root.querySelectorAll<HTMLElement>(".panel"));
  for (const panel of panels) {
    wireFilter(panel, signal);
    copyLinks(panel, signal);
    player(panel, signal, live);
  }
  const clocks = Array.from(
    root.querySelectorAll<HTMLElement>("[data-clocks]"),
  );
  const tick = () => {
    const now = new Date();
    for (const el of clocks)
      el.innerHTML = clocksHtml(JSON.parse(el.dataset.clocks ?? "[]"), now);
  };
  tick();
  const timer = window.setInterval(tick, 10_000);
  return () => {
    abort.abort();
    window.clearInterval(timer);
  };
}
