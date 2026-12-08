import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const frame = readFileSync(join(__dirname, "map-frame.css"), "utf8");

describe("the map frame's leftover Rails motion", () => {
  it("runs no shimmer on a changelog link no element carries", () => {
    expect(frame).not.toMatch(/changelog-shimmer/);
    expect(frame).not.toMatch(/\.changelog-link\.fresh/);
  });

  it("runs no blink or nudge on a ping toggle no element carries", () => {
    expect(frame).not.toMatch(/ping-blink/);
    expect(frame).not.toMatch(/ping-nudge/);
    expect(frame).not.toMatch(/\.ping-toggle\.pinging/);
    expect(frame).not.toMatch(/\.ping-toggle\.nudge/);
  });

  it("styles no ping toggle, the class no element carries", () => {
    expect(frame).not.toMatch(/ping-toggle/);
  });

  it("keeps no ping dot in the shared dot rule", () => {
    expect(frame).not.toMatch(/ping-dot/);
  });

  it("keeps the dot rule the live and notice dots still use", () => {
    expect(frame).toMatch(/\.live-dot,/);
    expect(frame).toMatch(/\.notice-dot/);
  });

  it("carries no half-strength stale glow", () => {
    expect(frame).not.toMatch(/wire-new-stale/);
  });

  it("keeps the fade the wire rows still run", () => {
    expect(frame).toMatch(/@keyframes wire-new-fade/);
    expect(frame).toMatch(/wire-new-fading/);
  });

  it("keeps the pulse the legend symbols still breathe on", () => {
    expect(frame).toMatch(/@keyframes live-pulse/);
  });
});
