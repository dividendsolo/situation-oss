export const HOLDING_CLASS = "is-holding";

export const holdStarts = (key: string, repeat: boolean) =>
  !repeat && (key === "Enter" || key === " ");

export const pressStarts = (button: number, primary: boolean) =>
  button === 0 && primary;

export const clickFromKeyboard = (event: { detail: number }) =>
  event.detail === 0;

export const holdProperty = (reduced: boolean) =>
  reduced ? "opacity" : "clip-path";

export const holdFinished = (
  propertyName: string,
  holding: boolean,
  reduced: boolean,
) => holding && propertyName === holdProperty(reduced);

export const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
