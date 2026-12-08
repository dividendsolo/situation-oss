import { describe, expect, it } from "vitest";
import { metadata as clockEmbed } from "./clock/embed/page";
import { generateMetadata as mapEmbed } from "./map/[key]/embed/page";
import { metadata as signIn } from "./session/new/page";

const noIndexFollow = { index: false, follow: true };

const mapEmbedFor = (key: string) =>
  mapEmbed({
    params: Promise.resolve({ key }),
    searchParams: Promise.resolve({}),
  });

describe("pages kept out of the search index", () => {
  it("asks not to index a map embed, and to follow its links", async () => {
    expect((await mapEmbedFor("ai_hacking")).robots).toEqual(noIndexFollow);
  });

  it("asks not to index an unknown map embed either", async () => {
    expect((await mapEmbedFor("no_such_map")).robots).toEqual(noIndexFollow);
  });

  it("asks not to index the clock embed", () => {
    expect(clockEmbed.robots).toEqual(noIndexFollow);
  });

  it("asks not to index the sign-in page", () => {
    expect(signIn.robots).toEqual(noIndexFollow);
  });
});
