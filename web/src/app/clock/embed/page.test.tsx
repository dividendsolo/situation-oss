import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { testDatabase } from "@/test/database";
import ClockEmbed from "./page";

vi.mock("@/db/server", () => ({ getDb: () => db }));

vi.mock("@/analytics/embed-view-goal", () => ({
  EmbedViewGoal: ({ embed }: { embed: string }) => (
    <i data-embed-view={embed} />
  ),
}));

let db: Awaited<ReturnType<typeof testDatabase>>;

beforeAll(async () => {
  db = await testDatabase();
});

describe("/clock/embed", () => {
  it("queues the embed_view goal with the clock's key", async () => {
    const html = renderToStaticMarkup(await ClockEmbed());

    expect(html).toContain('data-embed-view="clock"');
  });
});
