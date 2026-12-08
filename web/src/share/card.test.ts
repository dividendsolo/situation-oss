import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cardImagePath, cardText, shareCard } from "./card";
import type { SharedLine } from "./share";

const line = (over: Partial<SharedLine> = {}): SharedLine => ({
  id: "1001",
  title: "Drone strike reported near Bandar Abbas port",
  quoteAuthor: null,
  quoteText: null,
  url: "https://x.com/QA_TEST/status/1",
  source: "@QA_TEST",
  at: new Date("2026-10-11T11:46:00Z"),
  mediaPreviewUrl: null,
  home: "STRAIT OF HORMUZ",
  xPost: true,
  ...over,
});

const before = process.env.BETTER_AUTH_URL;

beforeEach(() => {
  process.env.BETTER_AUTH_URL = "https://situation.dividendsolo.com";
});

afterEach(() => {
  if (before === undefined) delete process.env.BETTER_AUTH_URL;
  else process.env.BETTER_AUTH_URL = before;
});

describe("the share card's reading of a line", () => {
  it("names the wire, the source, the clock, the headline and the address", () => {
    expect(shareCard(line())).toEqual({
      situation: "STRAIT OF HORMUZ · THE WIRE",
      source: "X @QA_TEST",
      clock: "11:46Z",
      headline: "Drone strike reported near Bandar Abbas port",
      host: "SITUATION.DIVIDENDSOLO.COM",
    });
  });

  it("names THE WIRE once for a line no situation claims", () => {
    expect(shareCard(line({ home: "THE WIRE" })).situation).toBe("THE WIRE");
  });

  it("names the situation before THE WIRE for a line a situation claims", () => {
    expect(shareCard(line({ home: "UKRAINE" })).situation).toBe(
      "UKRAINE · THE WIRE",
    );
  });

  it("leaves the X mark off a line that came from a wire", () => {
    expect(
      shareCard(line({ source: "The Guardian", xPost: false })).source,
    ).toBe("The Guardian");
  });

  it("keeps the quote a quote post carries", () => {
    const quote = shareCard(
      line({ quoteAuthor: "kyivindependent", quoteText: "Explosions in Kyiv" }),
    );
    expect(quote.headline).toBe(
      "Drone strike reported near Bandar Abbas port «QT @kyivindependent: Explosions in Kyiv»",
    );
  });

  it("drops what the card's fonts cannot draw", () => {
    expect(cardText("Explosions 🚨 near Kyiv ⟳ → 東京")).toBe(
      "Explosions near Kyiv",
    );
    expect(cardText("Sunday’s strike — live")).toBe("Sunday’s strike — live");
    expect(cardText("  a\n b  ")).toBe("a b");
    expect(cardText("𝕏 post")).toBe("X post");
  });

  it("clamps a headline to what four lines hold", () => {
    const card = shareCard(line({ title: "Fog ".repeat(80) }));
    expect(Array.from(card.headline)).toHaveLength(200);
    expect(card.headline.endsWith("...")).toBe(true);
  });

  it("leaves a headline that fits alone", () => {
    const title = "Fog ".repeat(30).trim();
    expect(shareCard(line({ title })).headline).toBe(title);
  });

  it("addresses the card for a line", () => {
    expect(cardImagePath("1001")).toBe("/s/1001/card.png");
    expect(cardImagePath("01")).toBe("/s/01/card.png");
  });
});
