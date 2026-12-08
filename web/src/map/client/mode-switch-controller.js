import { Controller } from "@hotwired/stimulus";
import { MAP_OPENED_EVENT } from "./map-controller";

export const TILE_PX = 64;
export const STEP_MS = 20;
export const FLIP_MS = 200;
export const WAVE_MS = 50;
export const REVEAL_CAP_MS = 5000;

export function tileGrid(width, height, size = TILE_PX) {
  const cols = Math.max(1, Math.ceil(width / size));
  const rows = Math.max(1, Math.ceil(height / size));
  const diagonals = cols + rows - 2;
  const step = Math.min(STEP_MS, WAVE_MS / Math.max(1, diagonals));
  const delays = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) delays.push((r + c) * step);
  return { cols, rows, delays, span: diagonals * step };
}

export function switchingTo(submitter) {
  if (!submitter || submitter.getAttribute("aria-pressed") === "true")
    return null;
  return submitter.value === "3d"
    ? "3D"
    : submitter.value === "2d"
      ? "2D"
      : null;
}

export function switchUrl(form, submitter) {
  const url = new URL(
    form.getAttribute("action") || window.location.pathname,
    window.location.href,
  );
  const data = new FormData(form);
  if (submitter?.name) data.set(submitter.name, submitter.value);
  url.search = new URLSearchParams(data).toString();
  return url.toString();
}

export function withoutSwitch(href) {
  const url = new URL(href);
  url.searchParams.delete("switch");
  return url.toString();
}

export function revealWhenOpened(map, reveal) {
  let done = false;
  const stop = () => {
    clearTimeout(cap);
    map?.removeEventListener(MAP_OPENED_EVENT, finish);
  };
  const finish = () => {
    if (done) return;
    done = true;
    stop();
    reveal();
  };
  const cap = setTimeout(finish, REVEAL_CAP_MS);
  if (!map || map.dataset.mapOpened === "true") finish();
  else map.addEventListener(MAP_OPENED_EVENT, finish, { once: true });
  return stop;
}

export default class extends Controller {
  connect() {
    this.onPageShow = (event) => {
      if (!event.persisted) return;
      this.overlay?.remove();
      this.leaving = false;
      this.lock(false);
    };
    window.addEventListener("pageshow", this.onPageShow);
    const cover = this.element.querySelector(".map-switch-static");
    if (!cover) return;
    history.replaceState(
      history.state,
      "",
      withoutSwitch(window.location.href),
    );
    const mode = cover.textContent.trim().replace("SWITCHING TO ", "");
    this.cover(mode, { closed: true });
    cover.remove();
    this.revealWhenOpened();
  }

  leave(event) {
    event.preventDefault();
    const mode = switchingTo(event.submitter);
    if (!mode || this.leaving) return;
    this.leaving = true;
    this.lock(true);
    this.cover(mode, { closed: false });
    const url = switchUrl(event.target, event.submitter);
    const { span } = tileGrid(
      this.overlay.clientWidth,
      this.overlay.clientHeight,
    );
    const wait = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 200
      : span + FLIP_MS;
    setTimeout(() => window.location.assign(url), wait);
  }

  cover(mode, { closed }) {
    const map = this.element.querySelector(".civ-map");
    if (!map) return false;
    this.overlay?.remove();
    const { width, height } = map.getBoundingClientRect();
    const { cols, delays } = tileGrid(width, height);
    const overlay = document.createElement("div");
    overlay.className = `map-switch ${closed ? "closed" : "closing"}`;
    overlay.setAttribute("aria-hidden", "true");
    overlay.style.setProperty("--cols", cols);
    const tiles = document.createDocumentFragment();
    delays.forEach((delay) => {
      const tile = document.createElement("i");
      tile.style.setProperty("--d", `${delay}ms`);
      tiles.append(tile);
    });
    overlay.append(tiles);
    const label = document.createElement("span");
    label.className = "map-switch-label";
    label.textContent = `SWITCHING TO ${mode}`;
    overlay.append(label);
    map.append(overlay);
    this.overlay = overlay;
    return true;
  }

  revealWhenOpened() {
    const map = this.element.closest("[data-controller~='map']");
    this.stopWaiting = revealWhenOpened(map, () => this.reveal());
  }

  reveal() {
    const overlay = this.overlay;
    if (!overlay || overlay.classList.contains("opening")) return;
    overlay.classList.remove("closed", "closing");
    overlay.classList.add("opening");
    const { span } = tileGrid(overlay.clientWidth, overlay.clientHeight);
    setTimeout(() => {
      overlay.remove();
      this.lock(false);
    }, span + FLIP_MS);
  }

  lock(on) {
    this.element.querySelectorAll(".map-modes button").forEach((button) => {
      button.disabled = on;
    });
  }

  disconnect() {
    window.removeEventListener("pageshow", this.onPageShow);
    this.stopWaiting?.();
  }
}
