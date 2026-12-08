import type { DatasetSlug } from "./datasets";

export type Pitch = { subject: string; body: string; quote: string };

export const PITCH_BY = "James, Situation";

type Prose = { subject: string; body: string; quote: string };

const PROSE: Record<DatasetSlug, Prose> = {
  "wire-volume": {
    subject: "Chart: how many lines the world's news wire filed each day",
    body: "Hello, I run Situation, a live desk that reads a hand-picked roster of X accounts and news sources and puts them on one map. I count every line the wire carries, so a day of world news has a number: {chart}. The raw data is yours at {csv}, free to reuse with a credit to Situation, and the chart keeps itself current. If you want the same count cut by source or by situation, say the word.",
    quote:
      "I built Situation because following the news meant five open tabs. The daily line count is the number I check myself: a quiet day and a day with three wars in it look nothing alike.",
  },
  "hormuz-air-traffic": {
    subject: "Chart: aircraft over the Strait of Hormuz, hour by hour",
    body: "Hello, I run Situation, a live desk that follows the Strait of Hormuz. Every minute it asks adsb.lol what is flying within 250 nautical miles of the strait, so there is a running count of the civil traffic above 5,000 ft: {chart}. The hourly numbers are in a CSV at {csv}, free to reuse with a credit to Situation. If you are writing about a particular day, I can pull that day for you.",
    quote:
      "Hormuz is the one place where a few aircraft and a closed channel move the oil price. I watch the count go up and down all day, so it is a public chart now.",
  },
  "roster-members": {
    subject: "Chart: which sources filed the most news lines this week",
    body: "Hello, I run Situation, a live desk that reads a hand-picked roster of X accounts and news sources. Every line the wire carries is counted by the member that filed it, so the week has a ranking: {chart}. The numbers are at {csv}, free to reuse with a credit to Situation. If you write about who breaks the news, I can cut the same count by situation or by week.",
    quote:
      "Reporters ask who had it first. Situation reads the roster line by line, so the count is the honest answer, whoever it favours.",
  },
};

export function pitchFor(
  slug: DatasetSlug,
  chartUrl: string,
  csvUrl: string,
): Pitch {
  const prose = PROSE[slug];
  return {
    subject: prose.subject,
    body: prose.body
      .replaceAll("{chart}", chartUrl)
      .replaceAll("{csv}", csvUrl),
    quote: prose.quote,
  };
}

export function pitchText(pitch: Pitch) {
  return [
    `Subject: ${pitch.subject}`,
    "",
    pitch.body,
    "",
    `"${pitch.quote}"`,
    "",
    PITCH_BY,
    "",
  ].join("\n");
}
