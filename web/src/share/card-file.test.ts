import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ShareCard } from "./card";
import { cachedCard, cardFileName } from "./card-file";

const card: ShareCard = {
  situation: "STRAIT OF HORMUZ · THE WIRE",
  source: "X @QA_TEST",
  clock: "11:46Z",
  headline: "Drone strike reported near Bandar Abbas port",
  host: "SITUATION.DIVIDENDSOLO.COM",
};

let dirs: string[] = [];

async function dir() {
  const made = await mkdtemp(join(tmpdir(), "situation-card-"));
  dirs.push(made);
  return made;
}

afterEach(async () => {
  await Promise.all(
    dirs.map((made) => rm(made, { recursive: true, force: true })),
  );
  dirs = [];
});

describe("the share card's file", () => {
  it("draws a line's card once and serves it again from the file", async () => {
    const box = await dir();
    let draws = 0;
    const render = async () => {
      draws += 1;
      return Buffer.from(`png-${draws}`);
    };

    const first = await cachedCard({ id: "1001", card, render, dir: box });
    const second = await cachedCard({ id: "1001", card, render, dir: box });

    expect(first.toString()).toBe("png-1");
    expect(second.equals(first)).toBe(true);
    expect(draws).toBe(1);
  });

  it("draws again when the line reads differently", async () => {
    const box = await dir();
    let draws = 0;
    const render = async () => {
      draws += 1;
      return Buffer.from(`png-${draws}`);
    };

    await cachedCard({ id: "1001", card, render, dir: box });
    await cachedCard({
      id: "1001",
      card: { ...card, headline: "Quarterly almanac published" },
      render,
      dir: box,
    });

    expect(draws).toBe(2);
    expect(await readdir(box)).toHaveLength(2);
  });

  it("names one file per line and reading", () => {
    expect(cardFileName("1001", card)).toMatch(/^1001-[0-9a-f]{16}\.png$/);
    expect(cardFileName("1002", card)).not.toBe(cardFileName("1001", card));
    expect(cardFileName("1001", { ...card, clock: "11:47Z" })).not.toBe(
      cardFileName("1001", card),
    );
  });
});
