import { describe, expect, it } from "vitest";
import { CARD_HEIGHT, CARD_WIDTH, type ShareCard } from "./card";
import { renderShareCard } from "./card-image";

const card: ShareCard = {
  situation: "STRAIT OF HORMUZ · THE WIRE",
  source: "X @sentdefender",
  clock: "17:32Z",
  headline:
    "The U.S. Navy says a destroyer in the Strait of Hormuz fired on two fast attack craft approaching a tanker under escort near Bandar Abbas. No damage to the tanker reported.",
  host: "SITUATION.DIVIDENDSOLO.COM",
};

const pngSize = (png: Buffer) => ({
  width: png.readUInt32BE(16),
  height: png.readUInt32BE(20),
});

describe("the share card's image", () => {
  it("draws the card as a 1200 by 630 PNG", async () => {
    const png = await renderShareCard(card);
    expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
    expect(pngSize(png)).toEqual({ width: CARD_WIDTH, height: CARD_HEIGHT });
    expect(png.length).toBeGreaterThan(20_000);
  });

  it("draws a different card for a different line", async () => {
    const other = await renderShareCard({
      ...card,
      source: "The Guardian",
      headline: "Quarterly almanac published",
    });
    const same = await renderShareCard(card);
    expect(other.equals(same)).toBe(false);
  });
});
