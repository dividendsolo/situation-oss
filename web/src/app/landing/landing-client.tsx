"use client";

import { useEffect } from "react";
import { zoneTime } from "@/landing/clock";
import { CUT_RESULT, ease, STORY_LABELS, storyAt } from "@/landing/story";
import { reachedStory } from "@/landing/story-load";
import { clearBusy, markBusy, type Pane, swapPane } from "@/landing/swap";
import { VIDEO_CUT_TIMEOUT_MS } from "@/net/timeouts";

const STAGE_MAX = 920;
const CLOCK_MS = 15000;

function tickClocks() {
  const now = new Date();
  for (const el of document.querySelectorAll<HTMLElement>(
    ".site-clocks [data-zone]",
  )) {
    el.textContent = zoneTime(now, el.dataset.zone ?? "UTC");
  }
}

function paneOf(element: HTMLElement): Pane {
  const input = element.querySelector<HTMLInputElement>("input[type=email]");
  return {
    get hidden() {
      return element.hidden;
    },
    set hidden(value: boolean) {
      element.hidden = value;
    },
    querySelector: (selector) => element.querySelector(selector),
    emailInput: input,
  };
}

function wireSwap() {
  const link = document.querySelector<HTMLElement>("[data-week-pane=link]");
  const password = document.querySelector<HTMLElement>(
    "[data-week-pane=password]",
  );
  if (!link || !password) return () => {};
  const onClick = (event: Event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-week-show]",
    );
    if (!target) return;
    if (target.dataset.weekShow === "password") {
      swapPane(paneOf(password), paneOf(link));
    } else {
      swapPane(paneOf(link), paneOf(password));
    }
  };
  const onSubmit = (event: Event) => {
    if (!markBusy(event.target as HTMLFormElement)) event.preventDefault();
  };
  const box = link.parentElement;
  const onShow = () => {
    for (const form of box?.querySelectorAll("form") ?? []) clearBusy(form);
  };
  box?.addEventListener("click", onClick);
  box?.addEventListener("submit", onSubmit);
  window.addEventListener("pageshow", onShow);
  return () => {
    box?.removeEventListener("click", onClick);
    box?.removeEventListener("submit", onSubmit);
    window.removeEventListener("pageshow", onShow);
  };
}

function wireStory() {
  const story = document.querySelector<HTMLElement>("[data-scroll-story]");
  if (!story) return () => {};
  const beats = [...story.querySelectorAll<HTMLElement>("[data-story-beat]")];
  const bars = [...story.querySelectorAll<HTMLElement>("[data-story-bar]")];
  const label = story.querySelector<HTMLElement>("[data-story-label]");
  const hint = story.querySelector<HTMLElement>("[data-story-hint]");
  const video = story.querySelector<HTMLVideoElement>("video");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let beat = -1;
  let shown = 0;
  let target = 0;
  let duration = CUT_RESULT + 6.25;
  let ready = false;
  let frame: number | null = null;
  let blobUrl: string | null = null;
  let observer: IntersectionObserver | null = null;
  let clipInView = false;
  let visitorScrolled = false;
  let cutAsked = false;

  const tick = () => {
    frame = null;
    if (!video) return;
    shown = ease(shown, target);
    if (!video.seeking && Math.abs(video.currentTime - shown) > 0.02) {
      video.currentTime = shown;
    }
    if (shown !== target || video.seeking) frame = requestAnimationFrame(tick);
  };

  const update = () => {
    const rect = story.getBoundingClientRect();
    const stage = Math.min(window.innerHeight, STAGE_MAX);
    const total = story.offsetHeight - stage;
    const progress = total > 0 ? -rect.top / total : 0;
    const at = storyAt(progress, duration);
    if (at.beat !== beat) {
      beat = at.beat;
      beats.forEach((el, i) => {
        el.classList.toggle("is-on", i === at.beat);
      });
      const text = STORY_LABELS[at.beat];
      if (label && text) label.textContent = text;
    }
    bars.forEach((el, i) => {
      const fill = i < at.beat ? 1 : i === at.beat ? at.local : 0;
      el.style.transform = `scaleY(${fill})`;
    });
    hint?.classList.toggle("is-gone", progress > 0.02);
    target = at.time;
    if (ready && frame === null) frame = requestAnimationFrame(tick);
  };

  const askForCut = () => {
    if (cutAsked || !video || reduced || !clipInView || !visitorScrolled)
      return;
    cutAsked = true;
    observer?.disconnect();
    void reachedStory(
      video,
      async () => {
        const response = await fetch(video.currentSrc || video.src, {
          signal: AbortSignal.timeout(VIDEO_CUT_TIMEOUT_MS),
        });
        if (!response.ok) {
          throw new Error(`the scroll story answered ${response.status}`);
        }
        return await response.blob();
      },
      (cut) => {
        blobUrl = URL.createObjectURL(cut);
        return blobUrl;
      },
    );
  };

  const onScroll = () => {
    visitorScrolled = true;
    update();
    askForCut();
  };

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", update);

  if (video && !reduced) {
    video.addEventListener("loadedmetadata", () => {
      if (video.duration && Number.isFinite(video.duration)) {
        duration = video.duration;
      }
      ready = true;
      update();
    });
    observer = new IntersectionObserver(
      (entries) => {
        clipInView = entries.some((entry) => entry.isIntersecting);
        askForCut();
      },
      { rootMargin: "400px" },
    );
    observer.observe(video);
  }
  update();

  return () => {
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", update);
    observer?.disconnect();
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    if (frame !== null) cancelAnimationFrame(frame);
  };
}

function wireShareWord(button: HTMLButtonElement, text: string) {
  button.replaceChildren(
    Object.assign(document.createElement("span"), {
      className: "site-copy-say",
      textContent: text,
    }),
  );
}

export function wireShare() {
  const button = document.querySelector<HTMLButtonElement>("[data-share-copy]");
  if (!button) return () => {};
  const resting = button.textContent ?? "";
  let timer: number | null = null;
  const say = (text: string) => {
    wireShareWord(button, text);
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      wireShareWord(button, resting);
      timer = null;
    }, 2500);
  };
  const onClick = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/`);
      say("Link copied");
    } catch {
      say("Copy the address bar");
    }
  };
  button.addEventListener("click", onClick);
  return () => {
    button.removeEventListener("click", onClick);
    if (timer !== null) window.clearTimeout(timer);
  };
}

export function LandingBehaviour() {
  useEffect(() => {
    tickClocks();
    const clocks = setInterval(tickClocks, CLOCK_MS);
    const unswap = wireSwap();
    const unstory = wireStory();
    const unshare = wireShare();
    return () => {
      clearInterval(clocks);
      unswap();
      unstory();
      unshare();
    };
  }, []);
  return null;
}
