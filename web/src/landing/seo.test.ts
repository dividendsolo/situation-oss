import { describe, expect, it } from "vitest";
import { LANDING_TITLE, OG_DESCRIPTION, SITUATION_DESCRIPTION } from "./seo";

describe("the landing page's search copy", () => {
  it("leads the title with the brand, then every market-moving event on one live map", () => {
    expect(LANDING_TITLE).toBe(
      "Situation: Every Market-Moving Event on One Live Map",
    );
  });

  it("names the category, the sources, the cadence and the way in", () => {
    expect(OG_DESCRIPTION).toContain("world map");
    expect(OG_DESCRIPTION).toContain("moves a market");
    expect(SITUATION_DESCRIPTION).toBe(
      "A live world map of every situation that moves a market: X, live news, oil and the Treasury, refreshed every minute. Free to open, no card.",
    );
  });

  it("fits a search result: the title 60 characters or fewer, the description 160 or fewer", () => {
    expect(LANDING_TITLE.length).toBeLessThanOrEqual(60);
    expect(SITUATION_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });
});
