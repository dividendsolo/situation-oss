import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";

vi.mock("@hotwired/stimulus", () => ({ Controller: class {} }));

import ShareController from "./share-controller";

const ICON = "<svg></svg>";
const SPAN = '<span class="wire-copy-say">COPIED</span>';

function copyRig({ copied = [] } = {}) {
  const written = [];
  const classes = new Set();
  const button = {
    get innerHTML() {
      return written.length > 0 ? written[written.length - 1] : ICON;
    },
    set innerHTML(value) {
      written.push(value);
    },
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
    closest: (selector) =>
      selector === "li" ? { dataset: { headlineId: "59512" } } : null,
  };
  vi.stubGlobal("window", {
    location: { origin: "https://situation.dividendsolo.com" },
  });
  vi.stubGlobal("navigator", {
    clipboard: {
      writeText: async (text) => {
        copied.push(text);
      },
    },
  });
  return { written, classes, copied, button };
}

const press = async (rig) => {
  new ShareController().copy(rig.button);
  await Promise.resolve();
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("the map copies a row's share link", async () => {
  const rig = copyRig();
  await press(rig);
  assert.deepEqual(rig.copied, ["https://situation.dividendsolo.com/s/59512"]);
});

test("the map shows COPIED as its own element, so the confirmation can ease in", async () => {
  vi.useFakeTimers();
  const rig = copyRig();
  await press(rig);
  vi.advanceTimersByTime(1500);
  assert.deepEqual(rig.written, [SPAN, ICON]);
});

test("the map puts the icon back and lets go of the amber word", async () => {
  vi.useFakeTimers();
  const rig = copyRig();
  await press(rig);
  vi.advanceTimersByTime(1500);
  assert.equal(rig.button.innerHTML, ICON);
  assert.equal(rig.classes.has("copied"), false);
});
