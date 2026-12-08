import assert from "node:assert/strict";
import { test, vi } from "vitest";

vi.mock("@hotwired/stimulus", () => ({ Controller: class {} }));

import { applySchemeIndicator, SCHEME_INDICATORS } from "./scheme-indicator";

test("every scheme carries an indicator glyph and a label naming it", () => {
  for (const name of ["day", "dawn", "dusk", "night"]) {
    const indicator = SCHEME_INDICATORS[name];
    assert.equal(typeof indicator, "object", `${name} has an indicator`);
    assert.equal(typeof indicator.label, "string", `${name} label is a string`);
    assert.match(
      indicator.label,
      /^[A-Z][a-z]+$/,
      `${name} label is a plain name`,
    );
  }
  assert.deepEqual(Object.keys(SCHEME_INDICATORS).sort(), [
    "dawn",
    "day",
    "dusk",
    "night",
  ]);
});

test("for each scheme value the indicator renders the matching glyph and label", () => {
  for (const name of ["day", "dawn", "dusk", "night"]) {
    const root = fakeRoot();
    applySchemeIndicator(root, name);
    const visible = root.glyphs.filter((g) => !g.hasAttribute("hidden"));
    assert.equal(visible.length, 1, `${name} shows exactly one glyph`);
    assert.equal(
      visible[0].dataset.schemeGlyph,
      name,
      `${name} shows its own glyph`,
    );
    assert.equal(
      root["aria-label"],
      SCHEME_INDICATORS[name].label,
      `${name} label`,
    );
    assert.equal(root.title, SCHEME_INDICATORS[name].label, `${name} title`);
  }
});

test("an unknown scheme leaves the indicator untouched", () => {
  const root = fakeRoot();
  applySchemeIndicator(root, "storm");
  const visible = root.glyphs.filter((g) => !g.hasAttribute("hidden"));
  assert.equal(visible.length, 1, "storm leaves one glyph visible");
  assert.equal(
    visible[0].dataset.schemeGlyph,
    "night",
    "and it is the partial's night default",
  );
  assert.equal(root["aria-label"], undefined);
});

function fakeGlyph(name, startsHidden) {
  const attrs = new Set();
  if (startsHidden) attrs.add("hidden");
  let hidden = false;
  return {
    dataset: { schemeGlyph: name },
    set hidden(v) {
      hidden = v;
    },
    get hidden() {
      return hidden;
    },
    hasAttribute(n) {
      return attrs.has(n);
    },
    toggleAttribute(n, force) {
      if (force) attrs.add(n);
      else attrs.delete(n);
    },
  };
}

function fakeRoot() {
  const glyphs = ["day", "dawn", "dusk", "night"].map((name) =>
    fakeGlyph(name, name !== "night"),
  );
  return {
    glyphs,
    querySelectorAll() {
      return this.glyphs;
    },
    setAttribute(key, value) {
      this[key] = value;
    },
  };
}
