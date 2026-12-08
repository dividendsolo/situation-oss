import { describe, expect, it } from "vitest";
import { ownFrame } from "./framing";

const asks = (headers: Record<string, string>) => ({
  get: (name: string) => headers[name] ?? null,
});

describe("the map frames this site's own pages put up", () => {
  it("is a same-origin iframe", () => {
    expect(
      ownFrame(
        asks({
          "sec-fetch-dest": "iframe",
          "sec-fetch-site": "same-origin",
          referer: "https://situation.dividendsolo.com/desk",
        }),
      ),
    ).toBe(true);
  });

  it("is not another site's frame, not a page on its own, and not a nameless client", () => {
    expect(
      ownFrame(
        asks({
          "sec-fetch-dest": "iframe",
          "sec-fetch-site": "cross-site",
          referer: "https://example.com/story",
        }),
      ),
    ).toBe(false);
    expect(
      ownFrame(
        asks({ "sec-fetch-dest": "document", "sec-fetch-site": "same-origin" }),
      ),
    ).toBe(false);
    expect(ownFrame(asks({ host: "localhost:3472" }))).toBe(false);
  });
});
