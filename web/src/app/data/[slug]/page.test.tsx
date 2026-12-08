import { describe, expect, it } from "vitest";
import { DATASETS } from "@/public-data/datasets";
import { DATA_PATH } from "@/public-data/urls";
import ChartAnchor from "./page";

const props = (slug: string) => ({ params: Promise.resolve({ slug }) });

const digestOf = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (error) {
    return String((error as { digest?: string }).digest ?? error);
  }
  return "";
};

describe("a chart's own address", () => {
  it("sends a reader to that chart's block on the data page", async () => {
    expect(await digestOf(ChartAnchor(props("wire-volume")))).toContain(
      `${DATA_PATH}#wire-volume;307;`,
    );
  });

  it("has an address for every chart in the registry", async () => {
    for (const dataset of DATASETS) {
      expect(await digestOf(ChartAnchor(props(dataset.slug)))).toContain(
        `${DATA_PATH}#${dataset.slug}`,
      );
    }
  });

  it("is a 404 for a chart nobody wrote", async () => {
    expect(await digestOf(ChartAnchor(props("no-such-chart")))).toContain(
      "404",
    );
  });
});
