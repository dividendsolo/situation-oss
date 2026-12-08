import { DESK_REFRESH_TIMEOUT_MS } from "@/net/timeouts";
import { arrivalOf } from "./arrival";
import { createPacing } from "./pacing";
import { type Roster, readRoster, rosterDiff, sameRoster } from "./roster";
import type { SharedLine } from "./shared";
import { cascadeStart } from "./typing";

export const CYCLE_MS = 60_000;
export const GLOW_MS = 60_000;
const TIMER_MS = 250;
const GLOW_CLASSES = ["wire-new", "wire-new-fading"];

export type WireItem = {
  text: string;
  id: number | null;
  sounds: string[];
  axios: boolean;
};

export function remainingSeconds(now: number) {
  const into = ((now % CYCLE_MS) + CYCLE_MS) % CYCLE_MS;
  return 59 - Math.floor(into / 1000);
}

const minuteOf = (now: number) => Math.floor(now / CYCLE_MS);

export function glowState(landedAt: number, now: number) {
  const elapsed = Math.max(now - landedAt, 0);
  if (elapsed >= GLOW_MS) return null;
  return { fade: GLOW_MS, delay: -elapsed };
}

export function glowLedger(now: () => number) {
  const glowing = new Map<string, number>();
  const expireAt = (at: number) => {
    const over = [...glowing]
      .filter(([, landedAt]) => !glowState(landedAt, at))
      .map(([key]) => key);
    for (const key of over) glowing.delete(key);
    return over;
  };
  return {
    note(key: string) {
      const at = now();
      const landedAt = glowing.get(key);
      if (landedAt !== undefined && glowState(landedAt, at)) return;
      glowing.set(key, at);
    },
    resume() {
      expireAt(now());
      return [...glowing.keys()];
    },
    startOf: (key: string) => glowing.get(key),
    expire: expireAt,
  };
}

type Refresh = {
  panels: Record<string, string>;
  rosters?: Record<string, Roster>;
  strip: string;
  build?: string;
  changelog?: string;
  reader?: string;
};

const rowsIn = (root: ParentNode) =>
  Array.from(
    root.querySelectorAll<HTMLLIElement>(".wire > li[data-headline-id]"),
  );

const rowKey = (li: HTMLLIElement) => li.dataset.headlineId ?? "";

export function itemOf(li: HTMLLIElement): WireItem {
  return {
    text: li.querySelector("a")?.innerText ?? "",
    id: Number(li.dataset.headlineId) || null,
    sounds: (li.dataset.sound ?? "").split(" ").filter(Boolean),
    axios: li.classList.contains("wire-axios"),
  };
}

export function refreshUrl(sharedId?: string | null) {
  return sharedId
    ? `/desk/refresh?h=${encodeURIComponent(sharedId)}`
    : "/desk/refresh";
}

export function startCycle(
  root: HTMLElement,
  {
    shared,
    fetchRefresh = async (): Promise<Refresh> =>
      (
        await fetch(refreshUrl(shared?.id), {
          cache: "no-store",
          signal: AbortSignal.timeout(DESK_REFRESH_TIMEOUT_MS),
        })
      ).json(),
    onStrip,
    onChangelog,
  }: {
    fetchRefresh?: () => Promise<Refresh>;
    onStrip?: (holder: HTMLElement) => void;
    onChangelog?: (version: string) => void;
    shared?: Pick<SharedLine, "landing"> & { id?: string | null };
  } = {},
) {
  let minute = minuteOf(Date.now());
  let newBuild = false;
  const glows = glowLedger(() => Date.now());
  const announcing = createPacing();
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  const countdown = root.querySelector<HTMLElement>("[data-desk-countdown]");
  let batchSeq = 0;
  let busy = false;

  const announce = (items: WireItem[], batchId?: number) =>
    window.dispatchEvent(
      new CustomEvent("wire:new", { detail: { texts: items, batchId } }),
    );
  const announceBatch = (items: WireItem[], batchId: number) =>
    window.dispatchEvent(
      new CustomEvent("wire:batch", { detail: { texts: items, batchId } }),
    );

  const applyGlow = (li: HTMLLIElement, now: number) => {
    const at = glows.startOf(rowKey(li));
    if (at === undefined) return;
    const state = glowState(at, now);
    if (!state) return;
    li.style.setProperty("--glow-fade", `${state.fade}ms`);
    li.style.setProperty("--glow-delay", `${Math.round(state.delay)}ms`);
    li.classList.add(...GLOW_CLASSES);
  };

  const restartGlows = (now: number) => {
    for (const li of rowsIn(root)) {
      if (glows.startOf(rowKey(li)) === undefined) continue;
      li.classList.remove(...GLOW_CLASSES);
      li.getBoundingClientRect();
      applyGlow(li, now);
    }
  };

  const expireGlows = (now: number) => {
    const expired = glows.expire(now);
    if (expired.length === 0) return;
    for (const li of rowsIn(root)) {
      if (!expired.includes(rowKey(li))) continue;
      li.classList.remove(...GLOW_CLASSES);
      li.style.removeProperty("--glow-fade");
      li.style.removeProperty("--glow-delay");
    }
  };

  const land = (holder: HTMLElement, html: string) => {
    const first = holder.dataset.loaded === undefined;
    const known = new Set(rowsIn(holder).map(rowKey));
    holder.innerHTML = html;
    holder.dataset.loaded = "";
    const now = Date.now();
    const rows = rowsIn(holder);
    const arrival = arrivalOf({
      known,
      incoming: rows.map((li) => ({
        key: rowKey(li),
        fresh: li.hasAttribute("data-fresh"),
      })),
      first,
      reduceMotion,
    });
    for (const key of arrival.glow) glows.note(key);
    for (const li of rows) applyGlow(li, now);
    shared?.landing(first);
    holder.dispatchEvent(new CustomEvent("wire:landed", { bubbles: true }));
    const rowOf = new Map(rows.map((li) => [rowKey(li), li]));
    const rowsOf = (keys: string[]) =>
      keys.flatMap((key) => rowOf.get(key) ?? []);
    if (arrival.atOnce.length > 0) announce(rowsOf(arrival.atOnce).map(itemOf));
    if (arrival.cascade.length === 0) return;
    const batchId = ++batchSeq;
    const batch: WireItem[] = [];
    for (const li of rowsOf(arrival.cascade)) {
      const item = itemOf(li);
      const start = cascadeStart(batch.length);
      batch.push(item);
      announcing.later(start, () => announce([item], batchId));
    }
    if (batch.length > 0) announceBatch(batch, batchId);
  };

  const refresh = async () => {
    if (busy) return;
    if (newBuild) {
      window.location.reload();
      return;
    }
    busy = true;
    try {
      const data = await fetchRefresh();
      if (
        root.dataset.readerState &&
        data.reader &&
        data.reader !== root.dataset.readerState
      ) {
        window.location.reload();
        return;
      }
      if (
        data.build &&
        root.dataset.build &&
        data.build !== root.dataset.build
      ) {
        newBuild = true;
      }
      if (data.changelog) onChangelog?.(data.changelog);
      const strip = root.querySelector<HTMLElement>("[data-desk-strip]");
      if (strip) {
        strip.innerHTML = data.strip;
        onStrip?.(strip);
      }
      const swapped = Array.from(
        root.querySelectorAll<HTMLElement>("[data-wire]"),
      );
      for (const holder of swapped) {
        const html = data.panels[holder.dataset.wire ?? ""];
        if (html !== undefined) land(holder, html);
      }
      for (const panel of root.querySelectorAll<HTMLElement>(
        ".panel[data-roster]",
      )) {
        const roster = data.rosters?.[panel.id];
        if (!roster) continue;
        const held = readRoster(panel.dataset.roster);
        if (sameRoster(held, roster)) continue;
        panel.dataset.roster = JSON.stringify(roster);
        panel.dispatchEvent(
          new CustomEvent("situation:roster", {
            detail: rosterDiff(held, roster),
          }),
        );
      }
    } catch {
    } finally {
      busy = false;
    }
  };

  const paintCountdown = (now: number) => {
    if (!countdown) return;
    const label = String(remainingSeconds(now));
    if (countdown.textContent !== label) countdown.textContent = label;
    countdown.classList.toggle("soon", Number(label) <= 10);
  };

  const onTimer = () => {
    const now = Date.now();
    expireGlows(now);
    const current = minuteOf(now);
    if (current !== minute) {
      minute = current;
      void refresh();
    }
    paintCountdown(now);
  };

  const onVisibility = () => {
    if (document.hidden) return;
    const now = Date.now();
    if (glows.resume().length > 0) restartGlows(now);
    minute = minuteOf(now);
    void refresh();
  };

  paintCountdown(Date.now());
  const timer = window.setInterval(onTimer, TIMER_MS);
  const holders = Array.from(root.querySelectorAll<HTMLElement>("[data-wire]"));
  const served =
    holders.length > 0 &&
    holders.every(
      (h) => h.dataset.loaded !== undefined || h.dataset.served !== undefined,
    );
  const settle = () => window.setTimeout(() => void refresh(), 0);
  if (served) {
    for (const holder of holders) {
      holder.dispatchEvent(new CustomEvent("wire:landed", { bubbles: true }));
    }
    shared?.landing(true);
    if (holders.some((h) => h.dataset.loaded === undefined)) {
      if (document.readyState === "complete") settle();
      else window.addEventListener("load", settle, { once: true });
    }
  } else {
    void refresh();
  }
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    window.clearInterval(timer);
    announcing.stop();
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
