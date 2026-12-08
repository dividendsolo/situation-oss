import { afterEach, describe, expect, it, vi } from "vitest";
import { FocusOnLoad } from "./focus-on-load";

vi.mock("react", () => ({
  useEffect: (run: () => (() => void) | undefined) => {
    run();
  },
}));

const body = { tagName: "BODY" };

const focused: string[] = [];

const field = (id: string) => ({
  id,
  focus: () => focused.push(id),
});

const fields: Record<string, ReturnType<typeof field>> = {
  link_email: field("link_email"),
  password_email: field("password_email"),
};

function openPage(activeElement: unknown) {
  focused.length = 0;
  vi.stubGlobal("document", {
    activeElement,
    body,
    getElementById: (id: string) => fields[id] ?? null,
  });
  FocusOnLoad({ id: "link_email" });
}

describe("the sign-in page's focus on load", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lands on the magic-link Email when nothing else holds the focus", () => {
    openPage(body);
    expect(focused).toEqual(["link_email"]);
  });

  it("lands on the magic-link Email when the page has no focus at all", () => {
    openPage(null);
    expect(focused).toEqual(["link_email"]);
  });

  it("keeps the focus of a field the reader is already typing in", () => {
    openPage(fields.password_email);
    expect(focused).toEqual([]);
  });
});
