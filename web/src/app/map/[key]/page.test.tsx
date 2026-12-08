import { describe, expect, it } from "vitest";
import MapPage from "./page";

const props = (key: string, search: Record<string, string> = {}) => ({
  params: Promise.resolve({ key }),
  searchParams: Promise.resolve(search),
});

const digestOf = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (error) {
    return String((error as { digest?: string }).digest ?? error);
  }
  throw new Error("the page did not send the visitor on");
};

describe("/map/[key]", () => {
  it("sends the old per-situation map links to the one map for good", async () => {
    expect(await digestOf(MapPage(props("hormuz")))).toContain("/map;308;");
  });

  it("keeps the query when it sends the link on", async () => {
    expect(await digestOf(MapPage(props("ukraine", { h: "123" })))).toContain(
      "/map?h=123;308;",
    );
  });

  it("answers 404 for a key with no map, as the old map page did", async () => {
    expect(await digestOf(MapPage(props("us_debt")))).toContain("404");
    expect(await digestOf(MapPage(props("nowhere")))).toContain("404");
  });
});
