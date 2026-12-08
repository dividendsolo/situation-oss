import { describe, expect, it } from "vitest";
import { reachedStory, type StoryVideo } from "./story-load";

const CUT = "https://situation.test/scroll-story-web.mp4";

type Probe = StoryVideo & { loads: number };

const element = (src = CUT): Probe => ({
  src,
  preload: "none",
  loads: 0,
  load() {
    this.loads += 1;
  },
});

describe("the scroll story's video, once the story is reached", () => {
  it("hands the element the whole cut and tells it to load", async () => {
    const video = element();
    const cut = new Blob(["cut"]);
    await reachedStory(
      video,
      async () => cut,
      (blob) => (blob === cut ? "blob:story" : "blob:wrong"),
    );
    expect(video.preload).toBe("auto");
    expect(video.src).toBe("blob:story");
    expect(video.loads).toBe(1);
  });

  it("leaves a failed fetch to the element's own URL", async () => {
    const video = element();
    await reachedStory(
      video,
      async () => {
        throw new Error("offline");
      },
      () => "blob:never",
    );
    expect(video.preload).toBe("auto");
    expect(video.src).toBe(CUT);
    expect(video.loads).toBe(1);
  });
});
