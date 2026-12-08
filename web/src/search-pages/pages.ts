import { CLOCK_PATH } from "@/clock/seo";
import { mapEmbedPath } from "@/map/embed";

export type Where = "all" | "land" | "sea";

export type LiveLink = { path: string; name: string };

export type Frame = { path: string; title: string };

export type SearchPage = {
  path: string;
  situation: string;
  wire: string;
  where: Where;
  oilAndAir: boolean;
  places: boolean;
  embed: Frame | null;
  link: string;
  name: string;
  title: string;
  description: string;
  heading: string;
  lead: string;
  bar: string;
};

const BEHIND =
  "This page runs one hour behind; with the free week or a plan, the desk shows the same map and wire live, next to the other situations.";

const mapFrame = (situation: string, wire: string): Frame => ({
  path: mapEmbedPath(situation),
  title: `The ${wire} on the map`,
});

export const UKRAINE_WAR_MAP: SearchPage = {
  path: "/ukraine-war-map",
  situation: "ukraine",
  wire: "Ukraine wire",
  where: "all",
  oilAndAir: false,
  places: true,
  embed: mapFrame("ukraine", "Ukraine wire"),
  link: "UKRAINE WAR MAP",
  name: "Ukraine war map",
  title: "Ukraine war map live: missile and drone attacks · Situation",
  description:
    "A live Ukraine war map: the places hit by missile and drone attacks, strikes and shelling in the last 7 days, and the newest lines on the Ukraine wire.",
  heading: "Ukraine war map, live",
  lead: `This Ukraine war map lists the places reported hit by missile and drone attacks, strikes and shelling in the last 7 days, newest first, and how many reports named each, with the newest lines from the Ukraine wire under them. Situation reads a hand-picked roster of X accounts and news sources on the war and puts each report where it happened. ${BEHIND}`,
  bar: "UKRAINE // LIVE WAR MAP // UPDATED EVERY MINUTE",
};

export const IRAN_WAR_MAP: SearchPage = {
  path: "/iran-war-map",
  situation: "hormuz",
  wire: "Iran wire",
  where: "land",
  oilAndAir: false,
  places: true,
  embed: mapFrame("hormuz", "Iran wire"),
  link: "IRAN WAR MAP",
  name: "Iran war map",
  title: "Iran live map: the Iran war map of strikes today · Situation",
  description:
    "A live Iran strike map: places in Iran, Israel and the Gulf hit by missiles, drones and air strikes in the last 7 days, and the newest lines on the Iran wire.",
  heading: "Iran war map: the Iran live map of strikes",
  lead: `This Iran war map is an Iran live map of strikes: the places in Iran, Israel and the Gulf that the wire reported hit by a missile, a drone or an air strike in the last 7 days, newest first, with the newest lines from the Iran wire under them. Situation reads a hand-picked roster of X accounts and news sources on Iran and puts each report where it happened. ${BEHIND}`,
  bar: "IRAN // LIVE STRIKE MAP // UPDATED EVERY MINUTE",
};

export const HORMUZ_MAP: SearchPage = {
  path: "/strait-of-hormuz-map",
  situation: "hormuz",
  wire: "Hormuz wire",
  where: "sea",
  oilAndAir: true,
  places: true,
  embed: mapFrame("hormuz", "Hormuz wire"),
  link: "STRAIT OF HORMUZ MAP",
  name: "Strait of Hormuz map",
  title: "Strait of Hormuz map: aircraft, oil and attacks · Situation",
  description:
    "A live Strait of Hormuz map: the aircraft over the strait each hour, the Brent and WTI oil price, and the attacks at sea reported in the last 7 days.",
  heading: "Strait of Hormuz map, live",
  lead: `This Strait of Hormuz map follows the strait as it happens: how many aircraft fly over it each hour, the Brent and WTI oil price, and the attacks at sea the wire reported in the last 7 days, newest first. Situation reads a hand-picked roster of X accounts and news sources on Iran and the Gulf and puts each report where it happened. ${BEHIND}`,
  bar: "STRAIT OF HORMUZ // LIVE MAP // UPDATED EVERY MINUTE",
};

export const CYBER_ATTACK_MAP: SearchPage = {
  path: "/cyber-attack-map",
  situation: "ai_hacking",
  wire: "AI and hacking wire",
  where: "all",
  oilAndAir: false,
  places: false,
  embed: mapFrame("ai_hacking", "AI and hacking wire"),
  link: "CYBER ATTACK MAP",
  name: "cyber attack map",
  title: "Cyber attack map: breaches and ransomware, live · Situation",
  description:
    "A live cyber attack map: the breaches, ransomware attacks, hacks and outages the wire carried in the last 7 days, with the source of every line.",
  heading: "Cyber attack map, live",
  lead: `This cyber attack map follows the AI and hacking wire: the breaches, ransomware attacks, hacks, exploits and outages the wire carried in the last 7 days, newest first, with the situation's live map above them and the source of every line named. The same wire carries each new AI release and each service outage. Situation reads a hand-picked roster of X accounts and news sources on cyber attacks and AI, and names the source of every line. ${BEHIND}`,
  bar: "CYBER // LIVE ATTACK MAP // UPDATED EVERY MINUTE",
};

export const SEVERE_WEATHER: SearchPage = {
  path: "/severe-weather",
  situation: "weather",
  wire: "severe weather wire",
  where: "all",
  oilAndAir: false,
  places: false,
  embed: null,
  link: "SEVERE WEATHER WIRE",
  name: "severe weather wire",
  title: "Severe weather map: tornado, hurricane, flood · Situation",
  description:
    "A live severe weather wire: the tornadoes, hurricane notices and floods the wire carried in the last 7 days, each with its source and the time it was filed.",
  heading: "Severe weather, live",
  lead: `This severe weather page is the severe weather wire live: the tornadoes, hurricane notices, floods and storms the wire carried in the last 7 days, newest first, each with its source and the time it was filed. Situation reads the National Weather Service, the National Hurricane Center and a hand-picked roster of weather accounts and news sources, and keeps every line on this wire. ${BEHIND}`,
  bar: "SEVERE WEATHER // LIVE WIRE // UPDATED EVERY MINUTE",
};

export const PLAGUE_MAP: SearchPage = {
  path: "/plague-map",
  situation: "plague",
  wire: "plague wire",
  where: "all",
  oilAndAir: false,
  places: true,
  embed: mapFrame("plague", "plague wire"),
  link: "PLAGUE MAP",
  name: "plague map",
  title: "Bubonic plague map: cases and outbreaks, live · Situation",
  description:
    "A live plague map: the places the wire reported plague cases, deaths and quarantines in the last 7 days, and the newest lines on the plague wire.",
  heading: "Plague map: the bubonic plague map of cases, live",
  lead: `This plague map is a bubonic plague map of cases as they are reported: the places where the wire reported a bubonic or pneumonic plague case, a death or a quarantine in the last 7 days, newest first, with the newest lines from the plague wire under them. It follows the outbreak around Irkutsk and Buryatia. Situation reads a hand-picked roster of X accounts and news sources on the outbreak and puts each report where it happened. ${BEHIND}`,
  bar: "PLAGUE // LIVE CASE MAP // UPDATED EVERY MINUTE",
};

export const WAR_MAPS: SearchPage[] = [
  UKRAINE_WAR_MAP,
  IRAN_WAR_MAP,
  HORMUZ_MAP,
];

export const SEARCH_PAGES: SearchPage[] = [
  ...WAR_MAPS,
  CYBER_ATTACK_MAP,
  SEVERE_WEATHER,
  PLAGUE_MAP,
];

export const LIVE_PAGES: LiveLink[] = [
  ...SEARCH_PAGES.map((page) => ({ path: page.path, name: page.name })),
  { path: CLOCK_PATH, name: "US debt clock" },
];
