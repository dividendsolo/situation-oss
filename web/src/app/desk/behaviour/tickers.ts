import { TICKER_TIMEOUT_MS } from "@/net/timeouts";

export type TickerAnswer = { error: string | null; strip: string | null };

export const TICKER_POST = "/tickers";

export const SAVE_FAILED = "Could not save that. Try again.";

export const addBody = (symbol: string) =>
  new URLSearchParams({ action: "add", symbol });

export const removeBody = (symbol: string) =>
  new URLSearchParams({ action: "remove", symbol });

export function startTickers(
  holder: HTMLElement,
  {
    post = async (body: URLSearchParams): Promise<TickerAnswer> =>
      (
        await fetch(TICKER_POST, {
          method: "POST",
          body,
          headers: { "X-Requested-With": "fetch" },
          signal: AbortSignal.timeout(TICKER_TIMEOUT_MS),
        })
      ).json(),
    onStrip,
  }: {
    post?: (body: URLSearchParams) => Promise<TickerAnswer>;
    onStrip?: () => void;
  } = {},
) {
  let busy = false;

  const open = (note: string | null) => {
    const line = holder.querySelector<HTMLElement>(".ticker-note");
    if (line) line.textContent = note ?? "";
    const plus = holder.querySelector<HTMLElement>(".ticker-plus");
    const form = holder.querySelector<HTMLFormElement>(".ticker-add");
    if (!form) return;
    form.hidden = false;
    if (plus) plus.hidden = true;
    form.querySelector<HTMLInputElement>("input")?.focus?.();
  };

  const send = async (body: URLSearchParams) => {
    if (busy) return;
    busy = true;
    try {
      const answer = await post(body);
      if (typeof answer.strip !== "string") return open(answer.error);
      holder.innerHTML = answer.strip;
      onStrip?.();
      if (answer.error) open(answer.error);
    } catch {
      open(SAVE_FAILED);
    } finally {
      busy = false;
    }
  };

  const onSubmit = (event: Event) => {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    void send(addBody(form.querySelector("input")?.value ?? ""));
  };

  const onClick = (event: Event) => {
    const target = event.target as Element;
    if (target.closest(".ticker-plus")) return open(null);
    const drop = target.closest<HTMLElement>(".tile-remove");
    if (drop) void send(removeBody(drop.dataset.ticker ?? ""));
  };

  holder.addEventListener("submit", onSubmit);
  holder.addEventListener("click", onClick);
  return {
    add: (symbol: string) => send(addBody(symbol)),
    remove: (symbol: string) => send(removeBody(symbol)),
    stop: () => {
      holder.removeEventListener("submit", onSubmit);
      holder.removeEventListener("click", onClick);
    },
  };
}
