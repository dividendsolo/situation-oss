import { renderToStaticMarkup } from "react-dom/server";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { headlines, trafficCounts } from "@/db/schema";
import { DATASETS } from "@/public-data/datasets";
import {
  csvPath,
  DATA_PATH,
  dataPath,
  PITCH_UTM,
  svgPath,
} from "@/public-data/urls";
import { testDatabase } from "@/test/database";
import Data, { metadata } from "./page";

vi.mock("@/db/server", () => ({ getDb: () => db }));

let db: Awaited<ReturnType<typeof testDatabase>>;
let counter = 0;

const ORIGIN = "https://situation.dividendsolo.com";
const AT = new Date("2026-11-01T12:34:00Z");

beforeAll(async () => {
  db = await testDatabase();
});

beforeEach(async () => {
  await db.delete(headlines);
  await db.delete(trafficCounts);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AT);
});

afterEach(() => {
  vi.useRealTimers();
});

const line = () => {
  counter += 1;
  return {
    url: `https://example.com/line-${counter}`,
    title: "Explosions reported near the strait",
    source: "@PressTV",
    postedAt: new Date("2026-10-31T10:00:00Z"),
    fetchedAt: new Date("2026-10-31T10:00:00Z"),
  };
};

const page = async () => renderToStaticMarkup(await Data());

const withReadings = async () => {
  await db.insert(headlines).values([line(), line()]);
  await db.insert(trafficCounts).values({
    situationKey: "hormuz",
    minute: new Date("2026-11-01T10:02:00Z"),
    count: 7,
  });
  return page();
};

describe("the data page", () => {
  it("gives every chart in the registry a block, with its own heading", async () => {
    const html = await withReadings();
    for (const dataset of DATASETS) {
      expect(html, dataset.slug).toContain(`<h2>${dataset.heading}</h2>`);
      expect(html, dataset.slug).toContain(`id="${dataset.slug}"`);
    }
    expect(html.match(/<figure class="data-figure">/g)).toHaveLength(
      DATASETS.length,
    );
  });

  it("hands out the CSV, the chart image and the embed code for every chart", async () => {
    const html = await withReadings();
    for (const dataset of DATASETS) {
      expect(html, dataset.slug).toContain(`href="${csvPath(dataset.slug)}"`);
      expect(html, dataset.slug).toContain(`href="${svgPath(dataset.slug)}"`);
      expect(html, dataset.slug).toContain(`src="${svgPath(dataset.slug)}"`);
      expect(html, dataset.slug).toContain(`${ORIGIN}${svgPath(dataset.slug)}`);
      expect(html, dataset.slug).toContain(
        `${ORIGIN}${dataPath(dataset.slug)}`,
      );
    }
    expect(html.match(/class="data-chart-image"/g)).toHaveLength(
      DATASETS.length,
    );
    expect(html.match(/Copy the embed code/g)).toHaveLength(DATASETS.length);
  });

  it("names the window, the source and the date each reading runs to", async () => {
    const html = await withReadings();
    expect(html).toContain("The last 30 complete days");
    expect(html).toContain("own roster");
    expect(html).toContain("2026-10-31");
    expect(html).toContain("2026-11-01 10:00 UTC");
    expect(html).not.toContain("2026-11-01 11:00 UTC");
    expect(html).toContain("Readings to");
  });

  it("says so, with no chart drawn, on a database with nothing in it yet", async () => {
    const html = await page();
    expect(html.match(/No readings yet\./g)).toHaveLength(DATASETS.length);
    expect(html).not.toContain("data-figure");
    expect(html).not.toContain("data-chart-image");
  });

  it("carries a pitch kit for every chart, and says nothing sends it", async () => {
    const html = await withReadings();
    expect(html.match(/Send this chart to a journalist/g)).toHaveLength(
      DATASETS.length,
    );
    expect(html.match(/Subject:/g)).toHaveLength(DATASETS.length);
    expect(html.match(/Copy the email/g)).toHaveLength(DATASETS.length);
    expect(html).toContain("James");
    expect(html).toContain("Nothing here sends anything");
    expect(html).toContain(`${ORIGIN}${csvPath("wire-volume")}`);
    const tagged = (url: string) =>
      `${url}?${PITCH_UTM.replaceAll("&", "&amp;")}`;
    expect(html).toContain(tagged(`${ORIGIN}${csvPath("wire-volume")}`));
    expect(html).toContain(tagged(`${ORIGIN}${dataPath("wire-volume")}`));
  });

  it("names itself to a search engine as its own page", () => {
    expect(metadata.title).toContain("Situation");
    expect(String(metadata.description).length).toBeLessThanOrEqual(160);
    expect(metadata.alternates?.canonical).toBe(DATA_PATH);
    expect(metadata.openGraph?.title).toBe(metadata.title);
  });

  it("tells a reader the charts are free to reuse with credit", async () => {
    const html = await page();
    expect(html).toContain("free to reuse");
    expect(html).not.toContain("dashboard");
    expect(html).not.toContain("feed");
  });

  it("carries the byline linking to the author page", async () => {
    expect(await page()).toMatch(/By <a[^>]*href="\/about"[^>]*>James<\/a>/);
  });
});
