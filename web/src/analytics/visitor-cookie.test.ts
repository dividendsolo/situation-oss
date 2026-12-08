import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => ({
  useEffect: (run: () => (() => void) | undefined) => {
    run();
  },
}));

const { VisitorCookie } = await import("./visitor-cookie");
const { visitorCookie } = await import("./visitor");

const SITE = "situation.dividendsolo.com";
const ID = "9f2c".repeat(16);
const asked: string[] = [];

const page = (cookie: string, answered: () => Promise<Response>) => {
  vi.stubGlobal("document", { cookie });
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    return await answered();
  });
};

const answered =
  (body: unknown, status = 200) =>
  async () =>
    new Response(JSON.stringify(body), { status });

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

const open = async (site: string | null, answered: () => Promise<Response>) => {
  page("", answered);
  VisitorCookie({ site });
  await settled();
};

afterEach(() => {
  asked.length = 0;
  vi.unstubAllGlobals();
});

describe("the visitor cookie on a page", () => {
  it("asks the counter for the id and leaves it for the checkout", async () => {
    await open(SITE, answered({ ok: true, visitor: ID }));
    expect(asked).toEqual([`/a/visitor?site=${SITE}`]);
    expect((document as unknown as { cookie: string }).cookie).toBe(
      visitorCookie(ID),
    );
  });

  it("asks nothing when the browser already carries the id", async () => {
    page(visitorCookie(ID), answered({ ok: true, visitor: ID }));
    VisitorCookie({ site: SITE });
    await settled();
    expect(asked).toEqual([]);
  });

  it("asks nothing off the production deploy", async () => {
    await open(null, answered({ ok: true, visitor: ID }));
    expect(asked).toEqual([]);
    expect((document as unknown as { cookie: string }).cookie).toBe("");
  });

  it("leaves nothing when the counter does not count this visitor", async () => {
    await open(SITE, answered({ ok: true, visitor: null }));
    expect((document as unknown as { cookie: string }).cookie).toBe("");
  });

  it("leaves nothing when the counter fails, and never throws", async () => {
    await open(SITE, async () => {
      throw new Error("network");
    });
    expect((document as unknown as { cookie: string }).cookie).toBe("");
  });
});
