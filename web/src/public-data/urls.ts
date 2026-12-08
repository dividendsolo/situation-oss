import type { Dataset } from "./datasets";

export const DATA_PATH = "/data";

export const PITCH_UTM =
  "utm_source=email&utm_medium=pitch&utm_campaign=public-data";

export const dataPath = (slug: string) => `${DATA_PATH}/${slug}`;

export const csvPath = (slug: string) => `${dataPath(slug)}/csv`;

export const svgPath = (slug: string) => `${dataPath(slug)}/chart.svg`;

export const pitchChartUrl = (slug: string, origin: string) =>
  `${origin}${dataPath(slug)}?${PITCH_UTM}`;

export const pitchCsvUrl = (slug: string, origin: string) =>
  `${origin}${csvPath(slug)}?${PITCH_UTM}`;

export function altText(dataset: Dataset, origin: string) {
  return `${dataset.heading}. Source: ${dataset.sourceName}. The numbers and a CSV: ${origin}${dataPath(dataset.slug)}`;
}

export function embedCode(dataset: Dataset, origin: string) {
  return `<img src="${origin}${svgPath(dataset.slug)}" alt="${altText(dataset, origin)}" width="760" style="max-width:100%;height:auto" loading="lazy">`;
}
