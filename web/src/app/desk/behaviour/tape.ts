const PAGE_MS = 15_000;
const PIN_KEY = "strip-pin";

const readPin = () => {
  try {
    return localStorage.getItem(PIN_KEY);
  } catch {
    return null;
  }
};

export function startStrip(holder: HTMLElement) {
  let rotate: number | undefined;
  let index = 0;
  let pin = readPin();
  let pages: HTMLElement[] = [];

  const pins = () =>
    Array.from(holder.querySelectorAll<HTMLButtonElement>(".strip-pin"));

  const markPins = () => {
    for (const button of pins()) {
      const on = button.dataset.group === pin;
      button.classList.toggle("pinned", on);
      button.setAttribute("aria-pressed", String(on));
      button.title = on
        ? `Unpin ${button.dataset.group} and let the strip rotate`
        : `Pin ${button.dataset.group} so the strip stays on it`;
      const word = button.querySelector(".strip-pin-word");
      if (word) word.textContent = on ? "UNPIN" : "PIN";
    }
  };

  const showPage = (next: number, fade = false) => {
    const changed = next !== index;
    index = next;
    pages.forEach((page, i) => {
      page.hidden = i !== index;
    });
    if (!fade || !changed) return;
    const easing = getComputedStyle(holder)
      .getPropertyValue("--ease-out")
      .trim();
    pages[index]?.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 200,
      easing,
    });
  };

  const advance = () => showPage((index + 1) % pages.length, true);

  const start = () => {
    window.clearInterval(rotate);
    rotate = window.setInterval(advance, PAGE_MS);
  };

  const setPin = (group: string | null) => {
    pin = group;
    try {
      if (group) localStorage.setItem(PIN_KEY, group);
      else localStorage.removeItem(PIN_KEY);
    } catch {}
    markPins();
  };

  const onClick = (event: Event) => {
    const target = event.target as Element;
    const pinButton = target.closest<HTMLButtonElement>(".strip-pin");
    if (pinButton) {
      const group = pinButton.dataset.group ?? null;
      const was = pin === group;
      setPin(was ? null : group);
      if (was) start();
      else window.clearInterval(rotate);
      return;
    }
    if (target.closest(".strip-next")) {
      const next = (index + 1) % pages.length;
      showPage(next, true);
      if (pin) setPin(pages[next]?.dataset.group ?? null);
      else start();
    }
  };

  const mount = (keepIndex: boolean) => {
    pages = Array.from(holder.querySelectorAll<HTMLElement>(".strip-page"));
    const pinned = pages.findIndex((page) => page.dataset.group === pin);
    const at =
      pinned >= 0 ? pinned : keepIndex ? Math.min(index, pages.length - 1) : 0;
    showPage(at);
    markPins();
  };

  holder.addEventListener("click", onClick);
  mount(false);
  if (!pin || pages.every((page) => page.dataset.group !== pin)) start();
  return {
    remount: () => mount(true),
    stop: () => {
      holder.removeEventListener("click", onClick);
      window.clearInterval(rotate);
    },
  };
}
