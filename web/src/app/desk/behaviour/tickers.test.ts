import { describe, expect, it } from "vitest";
import { SAVE_FAILED, startTickers, type TickerAnswer } from "./tickers";

type Listener = (event: Event) => void;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function stubHolder() {
  const listeners = new Map<string, Listener[]>();
  const note = { textContent: null as string | null };
  const plus = { hidden: false };
  const field = { value: "aapl", focus: () => {} };
  const form = {
    hidden: true,
    querySelector: (selector: string) => (selector === "input" ? field : null),
  };
  return {
    innerHTML: "",
    dataset: {} as Record<string, string>,
    note,
    plus,
    form,
    field,
    addEventListener(type: string, fn: Listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    removeEventListener(type: string, fn: Listener) {
      listeners.set(
        type,
        (listeners.get(type) ?? []).filter((held) => held !== fn),
      );
    },
    querySelector(selector: string) {
      if (selector === ".ticker-note") return note;
      if (selector === ".ticker-plus") return plus;
      if (selector === ".ticker-add") return form;
      return null;
    },
    fire(type: string, event: Event) {
      for (const fn of listeners.get(type) ?? []) fn(event);
    },
  };
}

type Holder = ReturnType<typeof stubHolder>;

const asHolder = (holder: Holder) => holder as unknown as HTMLElement;

const target = (closest: (selector: string) => unknown = () => null) =>
  ({ closest }) as unknown as Element;

const strip = (symbols: string[]) =>
  `<div class="desk-strip"><span class="ticker-note" role="status"></span>${symbols
    .map(
      (symbol) =>
        `<div class="tile tile-ticker" data-ticker="${symbol}"></div>`,
    )
    .join("")}</div>`;

const answering = (
  answer: (body: URLSearchParams) => TickerAnswer | Promise<TickerAnswer>,
) => {
  const bodies: URLSearchParams[] = [];
  return {
    bodies,
    post: async (body: URLSearchParams) => {
      bodies.push(body);
      return answer(body);
    },
  };
};

describe("the MY TICKERS editor", () => {
  it("sends what was typed, and swaps the strip that comes back in", async () => {
    const holder = stubHolder();
    let swapped = 0;
    const { bodies, post } = answering(() => ({
      error: null,
      strip: strip(["AAPL"]),
    }));
    startTickers(asHolder(holder), { post, onStrip: () => (swapped += 1) });
    holder.fire("submit", {
      target: holder.form,
      preventDefault: () => {},
    } as unknown as Event);
    await settle();
    expect(bodies[0]?.get("action")).toBe("add");
    expect(bodies[0]?.get("symbol")).toBe("aapl");
    expect(holder.innerHTML).toBe(strip(["AAPL"]));
    expect(swapped).toBe(1);
    expect(holder.note.textContent).toBeNull();
  });

  it("shows the one line a refused symbol comes back with, and reopens the box", async () => {
    const holder = stubHolder();
    const said = "No quote for ZZZZ. Check the symbol.";
    const { post } = answering(() => ({ error: said, strip: strip([]) }));
    const mine = startTickers(asHolder(holder), { post });
    await mine.add("ZZZZ");
    expect(holder.note.textContent).toBe(said);
    expect(holder.form.hidden).toBe(false);
    expect(holder.plus.hidden).toBe(true);
  });

  it("takes a ticker off the tile's ×, and the tile with it", async () => {
    const holder = stubHolder();
    const { bodies, post } = answering(() => ({
      error: null,
      strip: strip([]),
    }));
    startTickers(asHolder(holder), { post });
    holder.fire("click", {
      target: target((selector) =>
        selector === ".tile-remove" ? { dataset: { ticker: "AAPL" } } : null,
      ),
    } as unknown as Event);
    await settle();
    expect(bodies[0]?.get("action")).toBe("remove");
    expect(bodies[0]?.get("symbol")).toBe("AAPL");
    expect(holder.innerHTML).toBe(strip([]));
  });

  it("opens the box on the plus and clears the last line", async () => {
    const holder = stubHolder();
    holder.note.textContent = "No quote for ZZZZ. Check the symbol.";
    const { bodies, post } = answering(() => ({
      error: null,
      strip: strip([]),
    }));
    startTickers(asHolder(holder), { post });
    holder.fire("click", {
      target: target((selector) =>
        selector === ".ticker-plus" ? holder.plus : null,
      ),
    } as unknown as Event);
    await settle();
    expect(bodies).toEqual([]);
    expect(holder.form.hidden).toBe(false);
    expect(holder.plus.hidden).toBe(true);
    expect(holder.note.textContent).toBe("");
  });

  it("says it could not save when the post fails, and leaves the strip as it was", async () => {
    const holder = stubHolder();
    holder.innerHTML = strip(["AAPL"]);
    const mine = startTickers(asHolder(holder), {
      post: async () => {
        throw new Error("offline");
      },
    });
    await mine.add("MSFT");
    expect(holder.note.textContent).toBe(SAVE_FAILED);
    expect(holder.innerHTML).toBe(strip(["AAPL"]));
  });

  it("says to sign in when the session is gone, and draws no half page", async () => {
    const holder = stubHolder();
    const said = "Sign in to keep your own tickers.";
    holder.innerHTML = strip([]);
    const mine = startTickers(asHolder(holder), {
      post: async () => ({ error: said, strip: null }),
    });
    await mine.add("AAPL");
    expect(holder.note.textContent).toBe(said);
    expect(holder.innerHTML).toBe(strip([]));
  });

  it("sends one request when a tile is removed twice at once", async () => {
    const holder = stubHolder();
    const { bodies, post } = answering(async () => {
      await settle();
      return { error: null, strip: strip([]) };
    });
    const mine = startTickers(asHolder(holder), { post });
    await Promise.all([mine.remove("AAPL"), mine.remove("AAPL")]);
    expect(bodies).toHaveLength(1);
  });

  it("stops listening when the desk unmounts it", async () => {
    const holder = stubHolder();
    const { bodies, post } = answering(() => ({
      error: null,
      strip: strip([]),
    }));
    const mine = startTickers(asHolder(holder), { post });
    mine.stop();
    holder.fire("submit", {
      target: holder.form,
      preventDefault: () => {},
    } as unknown as Event);
    await settle();
    expect(bodies).toEqual([]);
  });
});
