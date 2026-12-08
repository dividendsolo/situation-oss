import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { shareCard } from "./card";
import { ShareCardTags } from "./card-tags";
import type { SharedLine } from "./share";

const base = "https://situation.dividendsolo.com";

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

const tags = (row: SharedLine, token: string | null = null) =>
  renderToStaticMarkup(
    <ShareCardTags
      line={row}
      card={shareCard(row)}
      base={base}
      token={token}
    />,
  );

describe("the share card's tags", () => {
  it("points a line with no media at the line's own card", () => {
    const html = tags(line());
    expect(html).toContain(
      '<meta property="og:image" content="https://situation.dividendsolo.com/s/1001/card.png"/>',
    );
    expect(html).toContain(
      '<meta property="og:image:alt" content="Drone strike reported near Bandar Abbas port"/>',
    );
    expect(html).toContain('<meta property="og:image:width" content="1200"/>');
    expect(html).toContain('<meta property="og:image:height" content="630"/>');
    expect(html).toContain(
      '<meta name="twitter:card" content="summary_large_image"/>',
    );
    expect(html).toContain(
      `<meta property="og:url" content="${base}/s/1001"/>`,
    );
  });

  it("keeps the still a line with media already has", () => {
    const html = tags(
      line({ mediaPreviewUrl: "https://pbs.twimg.com/media/qa.jpg" }),
    );
    expect(html).toContain(
      '<meta property="og:image" content="https://pbs.twimg.com/media/qa.jpg"/>',
    );
    expect(html).not.toContain("/card.png");
    expect(html).not.toContain("og:image:alt");
  });

  it("carries the token into the card's own image, in og and twitter", () => {
    const html = tags(line(), "abc");
    expect(html).toContain(
      '<meta property="og:image" content="https://situation.dividendsolo.com/s/1001/card.png?t=abc"/>',
    );
    expect(html).toContain(
      '<meta name="twitter:image" content="https://situation.dividendsolo.com/s/1001/card.png?t=abc"/>',
    );
  });

  it("points twitter at the still too, so a previewer never falls back", () => {
    const html = tags(
      line({ mediaPreviewUrl: "https://pbs.twimg.com/media/qa.jpg" }),
      "abc",
    );
    expect(html).toContain(
      '<meta name="twitter:image" content="https://pbs.twimg.com/media/qa.jpg"/>',
    );
  });

  it("describes the card's headline as it reads on the line", () => {
    const html = tags(
      line({ quoteAuthor: "kyivindependent", quoteText: "Explosions in Kyiv" }),
    );
    expect(html).toContain(
      'content="Drone strike reported near Bandar Abbas port «QT @kyivindependent: Explosions in Kyiv»"',
    );
  });
});
