const ORDER_KEY = "situation-order";
const OFFSET_KEY = "situation-offset";

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};

export function storedOrder(saved: unknown, keys: string[]) {
  const list = Array.isArray(saved)
    ? saved.filter((k): k is string => keys.includes(k))
    : [];
  return [...list, ...keys.filter((k) => !list.includes(k))];
}

export function startOrder(root: HTMLElement) {
  const grid = root.querySelector<HTMLElement>("[data-desk-grid]");
  if (!grid) return () => {};
  const panels = Array.from(grid.querySelectorAll<HTMLElement>(".panel"));
  const keys = panels.map((panel) => panel.id);
  const rail = root.querySelector<HTMLElement>("[data-desk-rail]");
  const dots = Array.from(
    rail?.querySelectorAll(".desk-rail-dots > span") ?? [],
  );
  const left = rail?.querySelector<HTMLButtonElement>(".desk-shift-left");
  const right = rail?.querySelector<HTMLButtonElement>(".desk-shift-right");
  const desktop = window.matchMedia("(min-width: 1101px)");
  const tablet = window.matchMedia(
    "(min-width: 641px) and (max-width: 1100px)",
  );
  const abort = new AbortController();
  const { signal } = abort;
  let dragged: HTMLElement | null = null;
  let current = 0;

  const order = () => {
    try {
      return storedOrder(JSON.parse(read(ORDER_KEY) ?? "null"), keys);
    } catch {
      return keys;
    }
  };
  const windowSize = () => (desktop.matches ? 3 : tablet.matches ? 2 : 0);
  const maxOffset = () => Math.max(0, panels.length - windowSize());
  let offset = Math.max(
    0,
    Math.min(maxOffset(), Number.parseInt(read(OFFSET_KEY) ?? "0", 10) || 0),
  );

  const range = (): [number, number] => {
    const size = windowSize();
    if (size > 0) return [offset, Math.min(panels.length, offset + size) - 1];
    return [current, current];
  };

  const render = () => {
    const slots = order();
    const size = windowSize();
    for (const panel of panels) {
      const slot = slots.indexOf(panel.id);
      panel.style.order = String(slot);
      panel.hidden = size > 0 && (slot < offset || slot >= offset + size);
    }
    const [first, last] = range();
    if (left) left.disabled = first <= 0;
    if (right) right.disabled = last >= panels.length - 1;
    if (rail) rail.hidden = size > 0 && maxOffset() === 0;
    for (const [i, dot] of dots.entries()) {
      dot.classList.toggle("on", i >= first && i <= last);
    }
  };

  const reducedMotion = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const flip = (moved: HTMLElement[], change: () => void = render) => {
    const before = moved.map((el) => ({
      el,
      rect: el.getBoundingClientRect(),
    }));
    for (const { el } of before) {
      for (const moving of el.getAnimations()) moving.cancel();
    }
    change();
    const reduce = reducedMotion();
    const styles = getComputedStyle(root);
    const easing = styles.getPropertyValue("--ease-out").trim();
    const move = styles.getPropertyValue("--ease-in-out").trim();
    for (const { el, rect } of before) {
      if (el.hidden) continue;
      const after = el.getBoundingClientRect();
      if (reduce) {
        el.animate([{ opacity: 0.4 }, { opacity: 1 }], {
          duration: 200,
          easing,
        });
        continue;
      }
      if (rect.width === 0) {
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, easing });
        continue;
      }
      el.animate(
        [
          {
            transform: `translate(${rect.left - after.left}px, ${rect.top - after.top}px)`,
          },
          { transform: "none" },
        ],
        { duration: 250, easing: move },
      );
    }
  };

  const setOffset = (n: number) => {
    offset = Math.max(0, Math.min(maxOffset(), n));
    write(OFFSET_KEY, String(offset));
    render();
  };

  const showSlot = (slot: number) => {
    const key = order()[slot];
    const panel = panels.find((p) => p.id === key);
    if (!panel) return;
    current = slot;
    grid.scrollTo({
      left: panel.offsetLeft,
      behavior: reducedMotion() ? "auto" : "smooth",
    });
    render();
  };

  const shift = (by: number) => {
    if (windowSize() > 0) flip(panels, () => setOffset(offset + by));
    else showSlot(Math.max(0, Math.min(panels.length - 1, current + by)));
  };

  left?.addEventListener("click", () => shift(-1), { signal });
  right?.addEventListener("click", () => shift(1), { signal });
  desktop.addEventListener("change", () => setOffset(offset), { signal });
  tablet.addEventListener("change", () => setOffset(offset), { signal });
  grid.addEventListener(
    "scroll",
    () => {
      if (windowSize() > 0) return;
      const mid = grid.scrollLeft + grid.clientWidth / 2;
      const nearest = panels.reduce((best, panel) =>
        Math.abs(panel.offsetLeft + panel.clientWidth / 2 - mid) <
        Math.abs(best.offsetLeft + best.clientWidth / 2 - mid)
          ? panel
          : best,
      );
      current = order().indexOf(nearest.id);
      render();
    },
    { passive: true, signal },
  );

  for (const panel of panels) {
    const head = panel.querySelector<HTMLElement>(".panel-head");
    if (!head) continue;
    head.draggable = true;
    head.addEventListener(
      "dragstart",
      (event) => {
        dragged = panel;
        panel.classList.add("dragging");
        grid.classList.add("reordering");
        event.dataTransfer?.setData("text/plain", panel.id);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
      },
      { signal },
    );
    head.addEventListener(
      "dragend",
      () => {
        dragged?.classList.remove("dragging");
        grid.classList.remove("reordering");
        for (const p of panels) p.classList.remove("drop-target");
        dragged = null;
      },
      { signal },
    );
    panel.addEventListener(
      "dragover",
      (event) => {
        if (!dragged || dragged === panel) return;
        event.preventDefault();
        panel.classList.add("drop-target");
      },
      { signal },
    );
    panel.addEventListener(
      "dragleave",
      () => panel.classList.remove("drop-target"),
      { signal },
    );
    panel.addEventListener(
      "drop",
      (event) => {
        if (!dragged || dragged === panel) return;
        event.preventDefault();
        const slots = order();
        const a = slots.indexOf(dragged.id);
        const b = slots.indexOf(panel.id);
        [slots[a], slots[b]] = [slots[b] ?? "", slots[a] ?? ""];
        write(ORDER_KEY, JSON.stringify(slots));
        panel.classList.remove("drop-target");
        flip([dragged, panel]);
      },
      { signal },
    );
  }

  render();
  root.classList.remove("order-pending");
  if (windowSize() === 0) {
    const middle = panels.find((panel) => panel.style.order === "1");
    if (middle) {
      current = 1;
      requestAnimationFrame(() =>
        grid.scrollTo({ left: middle.offsetLeft, behavior: "instant" }),
      );
    }
  }
  return () => abort.abort();
}
