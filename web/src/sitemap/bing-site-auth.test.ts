import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("BingSiteAuth.xml", () => {
  it("names the Bing Webmaster Tools account code", () => {
    const xml = readFileSync(
      new URL("../../public/BingSiteAuth.xml", import.meta.url),
      "utf8",
    );
    expect(xml).toContain("<user>E5268F3B6BC16EBFDF36B71701BC0B11</user>");
  });
});
