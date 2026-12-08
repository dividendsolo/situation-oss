import { describe, expect, it } from "vitest";
import { loadMapSituation, loadMapSituations } from "@/config/situations";
import { mapEmbedCode } from "./embed";

const CREDIT =
  '<p><a href="https://situation.dividendsolo.com/?utm_source=embed&utm_medium=referral&utm_campaign=map-embed">Live map by Situation</a></p>';

describe("the map embed code", () => {
  it("hands out the frame, and under it the credit link the host page shows", () => {
    const hormuz = loadMapSituation("hormuz");
    expect(hormuz).not.toBeNull();
    if (!hormuz) return;
    const [frame, credit] = mapEmbedCode(hormuz).split("\n");
    expect(frame).toContain(
      '<iframe src="https://situation.dividendsolo.com/map/hormuz/embed"',
    );
    expect(frame?.endsWith("</iframe>")).toBe(true);
    expect(credit).toBe(CREDIT);
  });

  it("carries the credit line for every situation with a map", () => {
    for (const situation of loadMapSituations()) {
      expect(mapEmbedCode(situation).endsWith(CREDIT), situation.key).toBe(
        true,
      );
    }
  });
});
