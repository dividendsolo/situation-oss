import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { wireShare } from "./landing-client";

class Word {
  readonly kind = "text";
  readonly nodeType = 3;
  constructor(public textContent: string) {}
}

class Say {
  readonly kind = "say";
  readonly nodeType = 1;
  className = "";
  textContent = "";
}

type Child = Word | Say;

class ShareButton {
  children: Child[] = [new Word("Copy link")];
  private listeners = new Map<string, (event: Event) => unknown>();

  get textContent() {
    return this.children.map((child) => child.textContent).join("");
  }

  set textContent(value: string) {
    this.children = value ? [new Word(value)] : [];
  }

  replaceChildren(...nodes: Child[]) {
    this.children = nodes;
  }

  addEventListener(type: string, listener: (event: Event) => unknown) {
    this.listeners.set(type, listener);
  }

  removeEventListener(type: string) {
    this.listeners.delete(type);
  }

  async press() {
    await this.listeners.get("click")?.(new Event("click"));
  }
}

let button: ShareButton;
let clipboard: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  button = new ShareButton();
  clipboard = vi.fn(async () => {});
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      querySelector: () => button,
      createElement: () => new Say(),
    },
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      setTimeout: (...args: Parameters<typeof setTimeout>) =>
        setTimeout(...args),
      clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
      location: { origin: "https://situation.test" },
    },
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { clipboard: { writeText: clipboard } },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

const answer = () => button.children[0];

describe("the landing page's share button", () => {
  it("answers with a word of its own, so the confirmation can ease in", async () => {
    wireShare();
    await button.press();
    expect(button.children).toHaveLength(1);
    expect(button.children[0]?.kind).toBe("say");
    expect(answer()?.textContent).toBe("Link copied");
  });

  it("brings the label back as a fresh word of its own, so the return eases in too", async () => {
    wireShare();
    await button.press();
    await vi.advanceTimersByTimeAsync(2500);
    expect(button.children).toHaveLength(1);
    expect(button.children[0]?.kind).toBe("say");
    expect(answer()?.textContent).toBe("Copy link");
  });

  it("still points a reader at the address bar when the clipboard refuses", async () => {
    clipboard.mockRejectedValueOnce(new Error("denied"));
    wireShare();
    await button.press();
    expect(button.children[0]?.kind).toBe("say");
    expect(answer()?.textContent).toBe("Copy the address bar");
  });
});
