import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { shareToken } from "@/share/lock";
import { sameMarkup } from "@/test/markup";
import type { DeskLine } from "./lines";
import { panelHtml, stripHtml } from "./render";
import { PanelWire, Strip } from "./views";

const now = new Date("2026-10-12T12:00:00Z");
const line = (over: Partial<DeskLine>): DeskLine => ({
  id: 1,
  url: "https://x.test/?a=1&b=<2>",
  title: `It's <b>"loud"</b> & clear`,
  quoteAuthor: "who",
  quoteText: "quoted 'text'",
  source: "@a",
  postedAt: new Date("2026-10-12T11:30:00Z"),
  editedAt: new Date("2026-10-12T11:45:00Z"),
  fresh: true,
  sounds: ["missile", "explosion"],
  replay: null,
  mediaType: "video",
  mediaUrl: "https://v.test/a.mp4",
  ...over,
});

describe("the server-rendered wire", () => {
  it("draws the same markup as the minute refresh", () => {
    const column = {
      visible: [
        line({}),
        line({
          id: 2,
          source: "Axios",
          title: "Barak Ravid says",
          fresh: false,
          editedAt: null,
          mediaUrl: null,
        }),
        line({
          id: 3,
          url: "javascript:alert(1)",
          source: "BBC World",
          mediaType: "image",
        }),
        line({ id: 5, replay: "drone" }),
        line({ id: 6, replay: "" }),
      ],
      locked: [line({ id: 4, title: "Secret" })],
    };
    for (const live of [true, false]) {
      const context = { live, ask: "buy" as const, now };
      expect(
        sameMarkup(
          renderToStaticMarkup(<PanelWire column={column} context={context} />),
        ),
      ).toBe(sameMarkup(panelHtml(column, context)));
    }
    const markup = panelHtml(column, { live: true, ask: "buy", now });
    expect(markup.match(/class="wire-replay"/g)?.length).toBe(2);
    expect(markup).toContain('data-replay="drone"');
    expect(markup).toContain('data-replay=""');
    const empty = { visible: [], locked: [] };
    const context = { live: true, ask: "none" as const, now };
    expect(
      sameMarkup(
        renderToStaticMarkup(<PanelWire column={empty} context={context} />),
      ),
    ).toBe(sameMarkup(panelHtml(empty, context)));
  });

  it("hands a live reader the token in the row's own share path", () => {
    const column = { visible: [line({})], locked: [] };
    const live = panelHtml(column, { live: true, ask: "none", now });
    const guest = panelHtml(column, {
      live: false,
      ask: "start_free_week",
      now,
    });
    expect(live).toContain(`data-share-path="/s/1?t=${shareToken("1")}"`);
    expect(live).toContain(`data-media-url="/media/1?t=${shareToken("1")}"`);
    expect(guest).toContain('data-share-path="/s/1"');
    expect(guest).not.toContain("wire-media");
  });

  it("leaves the token off a row the guest clock already shows", () => {
    const column = {
      visible: [line({ postedAt: new Date("2026-10-12T10:30:00Z") })],
      locked: [],
    };
    const context = { live: true, ask: "none" as const, now };
    const live = panelHtml(column, context);
    expect(live).toContain('data-share-path="/s/1"');
    expect(live).toContain('data-media-url="/media/1"');
    expect(live).not.toContain("?t=");
    expect(
      sameMarkup(
        renderToStaticMarkup(<PanelWire column={column} context={context} />),
      ),
    ).toBe(sameMarkup(live));
  });

  it("draws the same strip as the minute refresh", () => {
    const groups = [
      {
        group: "Energy & oil",
        items: [{ symbol: "CL=F", label: "WTI", format: "usd" }],
      },
      {
        group: "Metals",
        items: [{ symbol: "HG=F", label: "COPPER", format: "usd" }],
      },
    ];
    const quotes = new Map([
      [
        "yahoo:CL=F",
        { price: 91.07, changePct: -0.85, lastTime: now, fetchedAt: now },
      ],
      [
        "yahoo:HG=F",
        {
          price: 5.03,
          changePct: 0.12,
          lastTime: new Date("2026-10-09T21:00:00Z"),
          fetchedAt: now,
        },
      ],
    ]);
    const down = {
      reason: "RATE LIMITED",
      since: now,
      until: now,
    };
    for (const d of [null, down]) {
      expect(
        sameMarkup(
          renderToStaticMarkup(
            <Strip groups={groups} quotes={quotes} down={d} now={now} />,
          ),
        ),
      ).toBe(sameMarkup(stripHtml(groups, quotes, d, now)));
    }
    const markup = renderToStaticMarkup(
      <Strip groups={groups} quotes={quotes} down={null} now={now} />,
    );
    expect(markup.match(/class="tile-day"/g)?.length).toBe(1);
    expect(markup).toContain(
      '<span class="tile-day" title="Market closed; last trade FRI">FRI</span>',
    );
  });

  it("draws the same MY TICKERS page as the minute refresh", () => {
    const groups = [
      {
        group: "Energy & oil",
        items: [{ symbol: "CL=F", label: "WTI", format: "usd" }],
      },
    ];
    const quotes = new Map([
      [
        "yahoo:CL=F",
        { price: 91.07, changePct: -0.85, lastTime: now, fetchedAt: now },
      ],
      [
        "yahoo:AAPL",
        { price: 231.45, changePct: 1.24, lastTime: now, fetchedAt: now },
      ],
    ]);
    for (const tickers of [["AAPL"], []]) {
      expect(
        sameMarkup(
          renderToStaticMarkup(
            <Strip
              groups={groups}
              quotes={quotes}
              down={null}
              now={now}
              tickers={tickers}
            />,
          ),
        ),
      ).toBe(sameMarkup(stripHtml(groups, quotes, null, now, tickers)));
    }
    const full = Array.from({ length: 10 }, (_unused, i) => `T${i}`);
    expect(
      sameMarkup(
        renderToStaticMarkup(
          <Strip
            groups={groups}
            quotes={quotes}
            down={null}
            now={now}
            tickers={full}
          />,
        ),
      ),
    ).toBe(sameMarkup(stripHtml(groups, quotes, null, now, full)));
  });

  it("draws the paused bar from the reason and the resume time apart", () => {
    const down = {
      reason: "RATE LIMITED",
      since: now,
      until: new Date("2026-10-12T12:30:00Z"),
    };
    const server = renderToStaticMarkup(
      <Strip groups={[]} quotes={new Map()} down={down} now={now} />,
    );
    const refresh = stripHtml([], new Map(), down, now);
    expect(sameMarkup(server)).toBe(sameMarkup(refresh));
    for (const html of [server, refresh]) {
      expect(html).toContain(
        "RATE LIMITED · SINCE 12:00Z. RSS sources still land. Resumes <b>12:30Z</b>.",
      );
      expect(html).not.toContain("UNTIL");
    }
  });
});
