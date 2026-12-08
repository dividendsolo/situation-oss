import { authorId } from "@/about/author";
import type { Crumb } from "@/app/breadcrumbs";
import type { Situation } from "@/config/situations";
import { SITE_ID, SITE_ORG_ID } from "@/landing/seo";
import { SEARCH_PAGES } from "@/search-pages/pages";
import { publicPageMetadata } from "@/seo/page-metadata";

export const DAILY_PATH = "/situation-daily";

export const DAILY_NAME = "Situation Daily";

export const DAILY_TITLE =
  "Situation Daily: a daily geopolitical briefing · Situation";

export const DAILY_DESCRIPTION =
  "Situation Daily is a free geopolitical briefing by email at 7 AM Eastern: up to five events of the last 24 hours in each situation, and the latest issue here.";

export const DAILY_BAR = "SITUATION DAILY · 7 AM EASTERN";

export const DAILY_LINK = "SITUATION DAILY";

export const DAILY_FIRST =
  "Situation Daily is a daily geopolitical briefing by email, sent at 7 AM Eastern to every Situation account.";

const TITLE_LIMIT = 60;

const DESCRIPTION_LIMIT = 159;

const listed = (names: string[]) =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

const within = (places: string, room: number) => {
  const names = places.split(", ");
  let kept = 1;
  while (
    kept < names.length &&
    listed(names.slice(0, kept + 1)).length <= room
  ) {
    kept += 1;
  }
  return listed(names.slice(0, kept));
};

export const dailyDayPath = (day: string) => `${DAILY_PATH}/${day}`;

const DESK_PATH = "/desk";

const livePage = (situation: string) =>
  SEARCH_PAGES.find((page) => page.situation === situation)?.path;

export const dailyMapPath = (situation: string) =>
  livePage(situation) ?? `${DESK_PATH}#${situation}`;

export const dailyLinePath = (situation: string, id: number) =>
  `${livePage(situation) ?? DESK_PATH}?h=${id}`;

export const dailyDayLong = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

export const dailyDayCrumbs = (day: string): Crumb[] => [
  { name: DAILY_NAME, path: DAILY_PATH },
  { name: dailyDayLong(day), path: dailyDayPath(day) },
];

const dayPrefix = (day: string) => `${DAILY_NAME}, ${dailyDayLong(day)}: `;

export const dailyDayHeading = (day: string, places: string) =>
  `${dayPrefix(day)}${places}`;

export const dailyDayTitle = (day: string, places: string) => {
  const prefix = dayPrefix(day);
  return `${prefix}${within(places, TITLE_LIMIT - prefix.length)}`;
};

export const dailyDayDescription = (
  day: string,
  events: number,
  places: string,
) => {
  const lead = `The ${DAILY_NAME} briefing of ${dailyDayLong(day)}: ${events} ${
    events === 1 ? "event" : "events"
  } in `;
  const tail = ", each linked to its live page.";
  return `${lead}${within(places, DESCRIPTION_LIMIT - lead.length - tail.length)}${tail}`;
};

export const dailyDayMetadata = (
  day: string,
  shown: { places: string; events: number },
) =>
  publicPageMetadata({
    path: dailyDayPath(day),
    title: dailyDayTitle(day, shown.places),
    description: dailyDayDescription(day, shown.events, shown.places),
  });

export const dailyDayJsonLd = ({
  site,
  url,
  heading,
  description,
  sentAt,
}: {
  site: string;
  url: string;
  heading: string;
  description: string;
  sentAt: Date;
}) => ({
  "@context": "https://schema.org",
  "@type": "NewsArticle",
  headline: heading,
  description,
  url,
  datePublished: sentAt.toISOString(),
  dateModified: sentAt.toISOString(),
  author: { "@id": authorId(site) },
  publisher: { "@id": SITE_ORG_ID },
  isPartOf: { "@id": SITE_ID },
});

export const dailySecond = (situations: Situation[]) =>
  `It holds up to five events of the 24 hours before it in each situation on the desk: ${listed(situations.map((situation) => situation.name))}, each one linked to its line on the map.`;

export const DAILY_HOW =
  "An event is a line on the wire that makes a sound on the map. A missile ranks above jets, jets above a drone, then the newest first, and the same story counts once.";

export const DAILY_COST =
  "It is free with any account, and one click in every issue turns it off. A free reader's copy runs one hour behind, as the free desk does; a paid plan's copy does not.";
