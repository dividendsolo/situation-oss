import { GLOW_MS } from "./cycle";

export type Side = "left" | "right";

export type SignalTiming = { fadeMs: number; delayMs: number };

export type Signal = SignalTiming & { side: Side; endsAt: number };

export type PanelState = { id: string; hidden: boolean; slot: number };

export const SIGNAL_CLASS = "desk-signal";
export const SIGNAL_FADE = "wire-new-fade";

const MS = /^(-?\d+(?:\.\d+)?)ms$/;
const SIDES: Side[] = ["left", "right"];

export function msOf(value: string): number | null {
  const match = MS.exec(value.trim());
  return match ? Number(match[1]) : null;
}

export function glowTiming(row: {
  style: { getPropertyValue(name: string): string };
}): SignalTiming {
  return {
    fadeMs: msOf(row.style.getPropertyValue("--glow-fade")) ?? GLOW_MS,
    delayMs: msOf(row.style.getPropertyValue("--glow-delay")) ?? 0,
  };
}

export const remainingMs = ({ fadeMs, delayMs }: SignalTiming) =>
  Math.max(fadeMs + delayMs, 0);

export function targetTiming(entry: Signal, now: number): SignalTiming {
  const remaining = Math.max(entry.endsAt - now, 0);
  return { fadeMs: entry.fadeMs, delayMs: remaining - entry.fadeMs };
}

export function visibleSlots(
  panels: PanelState[],
  { current, scrolling }: { current: number | null; scrolling: boolean },
): number[] {
  const shown = panels.filter((panel) => !panel.hidden);
  if (shown.length < panels.length || !scrolling)
    return shown.map((panel) => panel.slot);
  return current === null ? [] : [current];
}

export function sideFor(slot: number, visible: number[]): Side | null {
  if (visible.length === 0) return null;
  const first = Math.min(...visible);
  const last = Math.max(...visible);
  if (slot >= first && slot <= last) return null;
  return slot < first ? "left" : "right";
}

export function latestOn(entries: Signal[], side: Side): Signal | undefined {
  return entries
    .filter((entry) => entry.side === side)
    .reduce<Signal | undefined>(
      (best, entry) =>
        best === undefined || entry.endsAt > best.endsAt ? entry : best,
      undefined,
    );
}

export function startRailSignal(root: HTMLElement) {
  const grid = root.querySelector<HTMLElement>("[data-desk-grid]");
  const rail = root.querySelector<HTMLElement>("[data-desk-rail]");
  if (!grid || !rail) return () => {};
  const panels = Array.from(grid.querySelectorAll<HTMLElement>(".panel"));
  if (panels.length === 0) return () => {};
  const dots = Array.from(
    rail.querySelectorAll<HTMLElement>(".desk-rail-dots > span"),
  );
  const left = rail.querySelector<HTMLElement>(".desk-shift-left");
  const right = rail.querySelector<HTMLElement>(".desk-shift-right");
  const abort = new AbortController();
  const { signal } = abort;
  const signals = new Map<string, Signal>();
  const painted = new WeakMap<HTMLElement, number>();

  const slotOf = (panel: HTMLElement, index: number) => {
    const slot = Number.parseInt(panel.style.order, 10);
    return Number.isNaN(slot) ? index : slot;
  };

  const scrolling = () => grid.scrollWidth > grid.clientWidth + 1;

  const currentSlot = () => {
    if (!scrolling()) return null;
    const mid = grid.scrollLeft + grid.clientWidth / 2;
    const nearest = panels.reduce((best, panel) =>
      Math.abs(panel.offsetLeft + panel.clientWidth / 2 - mid) <=
      Math.abs(best.offsetLeft + best.clientWidth / 2 - mid)
        ? panel
        : best,
    );
    return slotOf(nearest, panels.indexOf(nearest));
  };

  const visible = () =>
    visibleSlots(
      panels.map((panel, index) => ({
        id: panel.id,
        hidden: panel.hidden,
        slot: slotOf(panel, index),
      })),
      { current: currentSlot(), scrolling: scrolling() },
    );

  const sideOf = (index: number) => {
    const panel = panels[index];
    if (!panel) return null;
    return sideFor(slotOf(panel, index), visible());
  };

  const paintTarget = (
    target: HTMLElement | null,
    entry: Signal | undefined,
    now: number,
  ) => {
    if (!target) return;
    const held = painted.get(target);
    if (!entry) {
      if (held === undefined && !target.classList.contains(SIGNAL_CLASS))
        return;
      painted.delete(target);
      target.classList.remove(SIGNAL_CLASS);
      target.style.removeProperty("--glow-fade");
      target.style.removeProperty("--glow-delay");
      return;
    }
    if (
      held !== undefined &&
      held >= entry.endsAt &&
      target.classList.contains(SIGNAL_CLASS)
    )
      return;
    const timing = targetTiming(entry, now);
    target.style.setProperty("--glow-fade", `${timing.fadeMs}ms`);
    target.style.setProperty("--glow-delay", `${Math.round(timing.delayMs)}ms`);
    painted.set(target, entry.endsAt);
    target.classList.remove(SIGNAL_CLASS);
    target.getBoundingClientRect();
    target.classList.add(SIGNAL_CLASS);
  };

  const paint = () => {
    const now = Date.now();
    const shown = visible();
    const live: Signal[] = [];
    for (const [key, entry] of [...signals]) {
      const index = panels.findIndex((panel) => panel.id === key);
      const side =
        index < 0 ? null : sideFor(slotOf(panels[index], index), shown);
      if (side === null || entry.endsAt <= now) {
        signals.delete(key);
        continue;
      }
      const kept = { ...entry, side };
      signals.set(key, kept);
      live.push(kept);
    }
    panels.forEach((panel, index) => {
      paintTarget(
        dots[slotOf(panel, index)] ?? null,
        signals.get(panel.id),
        now,
      );
    });
    for (const side of SIDES) {
      paintTarget(side === "left" ? left : right, latestOn(live, side), now);
    }
  };

  const note = (holder: HTMLElement) => {
    const index = panels.findIndex((panel) => panel.id === holder.dataset.wire);
    const panel = panels[index];
    if (!panel) return;
    const row = holder.querySelector<HTMLElement>(".wire > li.wire-new");
    const side = sideOf(index);
    if (side === null || !row) {
      signals.delete(panel.id);
      paint();
      return;
    }
    const timing = glowTiming(row);
    signals.set(panel.id, {
      ...timing,
      side,
      endsAt: Date.now() + remainingMs(timing),
    });
    paint();
  };

  const calm = (target: HTMLElement) => {
    const at = painted.get(target);
    if (at === undefined) return;
    const drop = (key: string) => {
      const entry = signals.get(key);
      if (entry && entry.endsAt <= at) signals.delete(key);
    };
    if (target === left || target === right) {
      const side: Side = target === left ? "left" : "right";
      for (const [key, entry] of [...signals]) {
        if (entry.side === side) drop(key);
      }
    } else {
      const slot = dots.indexOf(target);
      const panel = panels.find(
        (candidate, index) => slotOf(candidate, index) === slot,
      );
      if (panel) drop(panel.id);
    }
    paint();
  };

  root.addEventListener(
    "wire:landed",
    (event) => {
      const holder = event.target as HTMLElement | null;
      if (holder?.dataset && holder.dataset.wire !== undefined) note(holder);
    },
    { signal },
  );

  root.addEventListener(
    "animationend",
    (event) => {
      const animation = event as AnimationEvent;
      if (animation.animationName !== SIGNAL_FADE) return;
      const target = animation.target as HTMLElement | null;
      if (target?.classList?.contains(SIGNAL_CLASS)) calm(target);
    },
    { signal },
  );

  const observer = new MutationObserver(() => paint());
  for (const panel of panels) {
    observer.observe(panel, {
      attributes: true,
      attributeFilter: ["hidden", "style"],
    });
  }
  grid.addEventListener(
    "scroll",
    () => {
      if (signals.size > 0) paint();
    },
    { passive: true, signal },
  );

  return () => {
    abort.abort();
    observer.disconnect();
  };
}
