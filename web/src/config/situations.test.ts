import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadSituations, situationsConfigPath } from "./situations";

const titles = readFileSync(situationsConfigPath, "utf8")
  .split("\n")
  .flatMap((line) => {
    const found = line.match(/^\s*title:\s*"?(.+?)"?\s*$/);
    return found ? [found[1]] : [];
  });

const channelTitles = loadSituations().flatMap((situation) =>
  situation.videos.map((video) => video.title),
);

describe("the titles in situations.yml", () => {
  it("never carry LIVE: the desk says live, the name does not", () => {
    expect(titles.filter((title) => /\bLIVE\b/.test(title))).toEqual([]);
  });

  it("never carry the word live in any case on a channel the desk names", () => {
    expect(channelTitles.filter((title) => /\blive\b/i.test(title))).toEqual(
      [],
    );
  });
});

describe("the places in situations.yml", () => {
  const situations = loadSituations();

  it("give every situation a hotspot on the globe", () => {
    expect(situations.length).toBeGreaterThan(1);
    expect(
      situations.filter((situation) => !situation.globe).map((one) => one.key),
    ).toEqual([]);
  });

  it("are places on earth", () => {
    for (const { key, globe } of situations) {
      if (!globe) continue;
      expect(Math.abs(globe.lat), key).toBeLessThanOrEqual(85);
      expect(Math.abs(globe.lng), key).toBeLessThanOrEqual(180);
    }
  });
});

describe("the situations config file", () => {
  const written = (dir: string, body: string) => {
    const path = join(dir, "situations.yml");
    writeFileSync(path, body);
    return path;
  };

  const configOf = (name: string) =>
    `situations:\n  - key: hormuz\n    name: ${name}\n    keywords: [strait]\n`;

  it("is parsed again when the file it was read from changes", () => {
    const dir = mkdtempSync(join(tmpdir(), "situation-config-"));
    const path = written(dir, configOf("First"));

    expect(loadSituations(path).map((one) => one.name)).toEqual(["First"]);

    written(dir, configOf("Second"));

    expect(loadSituations(path).map((one) => one.name)).toEqual(["Second"]);
  });
});
