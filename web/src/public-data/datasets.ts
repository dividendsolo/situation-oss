export const DATASET_SLUGS = [
  "wire-volume",
  "hormuz-air-traffic",
  "roster-members",
] as const;

export type DatasetSlug = (typeof DATASET_SLUGS)[number];

export type ChartKind = "line" | "bar";

export type DatasetDefinition = {
  slug: DatasetSlug;
  heading: string;
  about: string;
  unit: string;
  keyColumn: string;
  kind: ChartKind;
  sourceName: string;
  sourceUrl: string;
  window: string;
};

export type DataPoint = {
  key: string;
  label: string;
  at: Date;
  value: number;
};

export type Dataset = DatasetDefinition & {
  points: DataPoint[];
  to: Date | null;
};

const ROSTER_NAME = "Situation's own roster";

const ROSTER_SOURCE = {
  sourceName: ROSTER_NAME,
  sourceUrl: "/desk",
};

export const DATASETS: DatasetDefinition[] = [
  {
    slug: "wire-volume",
    heading: "Lines on the wire, per day",
    about:
      "Every line the roster filed, counted by the day it was posted, in UTC. A day with one story and a day with three wars in it do not look alike.",
    unit: "lines",
    keyColumn: "day_utc",
    kind: "line",
    ...ROSTER_SOURCE,
    window: "The last 30 complete days, in UTC",
  },
  {
    slug: "hormuz-air-traffic",
    heading: "Aircraft over the Strait of Hormuz",
    about:
      "Every minute Situation asks adsb.lol how many aircraft are flying within 250 nautical miles of the strait, counts the civil ones above 5,000 ft, and averages them into the hour.",
    unit: "aircraft",
    keyColumn: "hour_utc",
    kind: "line",
    sourceName: "adsb.lol",
    sourceUrl: "https://api.adsb.lol",
    window: "The last 7 days to an hour ago, by the hour",
  },
  {
    slug: "roster-members",
    heading: "The members filing the most lines",
    about:
      "Every line the wire carried in the last 7 days, counted by the member that filed it: X accounts and news sources together, at most 15 names.",
    unit: "lines",
    keyColumn: "member",
    kind: "bar",
    ...ROSTER_SOURCE,
    window: "The last 7 days to an hour ago",
  },
];

export function datasetDefinition(slug: string): DatasetDefinition | null {
  return DATASETS.find((dataset) => dataset.slug === slug) ?? null;
}
