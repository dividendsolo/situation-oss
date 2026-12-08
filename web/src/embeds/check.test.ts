import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BROKEN_STATUS, checkEmbeds } from "./check";
import { exitCode, OK, renderJson, renderLines } from "./report";
import { embedUrl, embedUrls } from "./urls";

const replies = (statuses: Record<string, number>) =>
  (async (input: string | URL | Request) =>
    new Response(null, {
      status: statuses[String(input)] ?? 200,
    })) as typeof fetch;

const broken = (() =>
  Promise.reject(new Error("fetch failed"))) as unknown as typeof fetch;

const config = (body: string) => {
  const path = join(mkdtempSync(join(tmpdir(), "embeds-")), "situations.yml");
  writeFileSync(path, body);
  return path;
};

describe("the embed URLs a config names", () => {
  it("reads a situation's streams and the streamer roster, channels as channel pages", () => {
    const path = config(
      [
        "streamers:",
        '  - channel_id: "UCstreamer000000000000000"',
        '    title: "Lookie Live"',
        "situations:",
        "  - key: hormuz",
        "    videos:",
        '      - channel_id: "UCNye-wNBqNL5ZzHSJj3l8Bg"',
        '        title: "Al Jazeera English LIVE"',
        '      - embed_url: "https://www.vesselfinder.com/aismap?zoom=8"',
        '        title: "Ship Traffic"',
        '      - title: "No URL at all"',
        "",
      ].join("\n"),
    );

    expect(embedUrls(path)).toEqual([
      {
        label: "Al Jazeera English LIVE",
        url: "https://www.youtube.com/channel/UCNye-wNBqNL5ZzHSJj3l8Bg",
      },
      {
        label: "Ship Traffic",
        url: "https://www.vesselfinder.com/aismap?zoom=8",
      },
      {
        label: "Lookie Live",
        url: "https://www.youtube.com/channel/UCstreamer000000000000000",
      },
    ]);
  });

  it("names a URL for every entry of the real config", () => {
    const embeds = embedUrls();
    expect(embeds).toHaveLength(11);
    for (const embed of embeds) {
      expect(new URL(embed.url).protocol).toBe("https:");
      expect(embed.label).not.toBe("");
    }
    expect(embeds.some((embed) => embed.url.includes("vesselfinder.com"))).toBe(
      true,
    );
    expect(
      embeds.some((embed) => embed.url.includes("youtube.com/channel/")),
    ).toBe(true);
  });

  it("gives a stream with no channel and no URL nothing to check", () => {
    expect(embedUrl({ title: "The Map" })).toBeNull();
  });
});

describe("checking the embeds", () => {
  const embeds = [
    { label: "Ship Traffic", url: "https://example.com/ships" },
    { label: "Al Jazeera English LIVE", url: "https://example.com/aljazeera" },
  ];

  it("answers 0 when every embed answers", async () => {
    const report = await checkEmbeds(embeds, { fetcher: replies({}) });
    expect(report).toEqual({ checked: 2, broken: [] });
    expect(exitCode(report)).toBe(OK);
    expect(renderLines(report)).toBe("checked 2 embeds, 0 broken");
  });

  it("answers 1 and prints the URL and its status when one is broken", async () => {
    const report = await checkEmbeds(embeds, {
      fetcher: replies({ "https://example.com/ships": BROKEN_STATUS }),
    });
    expect(report.checked).toBe(2);
    expect(report.broken).toEqual([
      {
        label: "Ship Traffic",
        url: "https://example.com/ships",
        status: BROKEN_STATUS,
        error: null,
      },
    ]);
    expect(exitCode(report)).toBe(1);
    expect(renderLines(report)).toBe(
      [
        `400 https://example.com/ships (Ship Traffic)`,
        "checked 2 embeds, 1 broken",
      ].join("\n"),
    );
  });

  it("counts an embed that never answers as broken", async () => {
    const report = await checkEmbeds(embeds, { fetcher: broken });
    expect(report.broken.map((check) => check.status)).toEqual([null, null]);
    expect(report.broken[0]?.error).toBe("fetch failed");
    expect(exitCode(report)).toBe(1);
  });

  it("prints the broken embeds as JSON for a cron job", async () => {
    const report = await checkEmbeds(embeds, {
      fetcher: replies({ "https://example.com/ships": 404 }),
    });
    expect(JSON.parse(renderJson(report))).toEqual({
      checked: 2,
      broken: [
        {
          label: "Ship Traffic",
          url: "https://example.com/ships",
          status: 404,
          error: null,
        },
      ],
    });
  });
});
