type Input = { value: string; focus: () => void };

export type Pane = {
  hidden: boolean;
  querySelector: (selector: string) => { remove: () => void } | null;
  emailInput: Input | null;
};

export function swapPane(on: Pane, off: Pane) {
  const from = off.emailInput;
  const to = on.emailInput;
  if (from && to && from.value) to.value = from.value;
  off.hidden = true;
  on.hidden = false;
  on.querySelector(".site-flash")?.remove();
  off.querySelector(".site-flash")?.remove();
  to?.focus();
}

type Submitter = { disabled: boolean };

export type BusyForm = {
  getAttribute: (name: string) => string | null;
  setAttribute: (name: string, value: string) => void;
  removeAttribute: (name: string) => void;
  querySelectorAll: (selector: string) => Iterable<Submitter>;
};

const SUBMITS = "button[type=submit]";

export function markBusy(form: BusyForm) {
  if (form.getAttribute("aria-busy") === "true") return false;
  form.setAttribute("aria-busy", "true");
  for (const button of form.querySelectorAll(SUBMITS)) button.disabled = true;
  return true;
}

export function clearBusy(form: BusyForm) {
  form.removeAttribute("aria-busy");
  for (const button of form.querySelectorAll(SUBMITS)) button.disabled = false;
}
