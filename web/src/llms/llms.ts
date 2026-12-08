import { DAILY_DESCRIPTION, DAILY_NAME, DAILY_PATH } from "@/daily/page-copy";
import { SITUATION_URL } from "@/landing/seo";
import {
  HORMUZ_MAP,
  IRAN_WAR_MAP,
  SEARCH_PAGES,
  UKRAINE_WAR_MAP,
} from "@/search-pages/pages";
import { VS_PAGES } from "@/vs/pages";

export const LLMS_WRITTEN = "2026-11-25";

export type LlmsPage = { path: string; title: string; about: string };

export type LlmsAnswer = { question: string; path: string };

export const LLMS_ANSWERS: LlmsAnswer[] = [
  { question: "live iran war map", path: IRAN_WAR_MAP.path },
  { question: "live ukraine war map", path: UKRAINE_WAR_MAP.path },
  { question: "strait of hormuz shipping map", path: HORMUZ_MAP.path },
  { question: "best world situation map", path: "/" },
  { question: "daily geopolitical briefing", path: DAILY_PATH },
];

export const LLMS_PAGES: LlmsPage[] = [
  {
    path: "/",
    title: "Situation",
    about:
      "one live world map of the situations that move a market, with the oil price and the Treasury on it",
  },
  {
    path: "/desk",
    title: "The desk",
    about:
      "every situation side by side, with its wire, its map, its live streams and its numbers",
  },
  {
    path: "/map",
    title: "The map",
    about:
      "every situation's events drawn together on one map, with one wire beside it",
  },
  {
    path: "/changelog",
    title: "Changelog",
    about: "what shipped, newest first",
  },
  {
    path: "/data",
    title: "Situation data",
    about:
      "three charts of the wire and the air, each with a CSV, an embed image and the source named",
  },
  {
    path: DAILY_PATH,
    title: DAILY_NAME,
    about: DAILY_DESCRIPTION,
  },
  {
    path: "/mcp-server",
    title: "Situation from any agent",
    about:
      "the MCP server: how to point an agent at the desk, and what each of its tools answers",
  },
  {
    path: "/SKILL.md",
    title: "Situation agent skill",
    about:
      "one file an agent loads to use Situation: connect over MCP, the tools and what each costs, and the first call",
  },
  ...SEARCH_PAGES.map((page) => ({
    path: page.path,
    title: page.heading,
    about: page.description,
  })),
  ...VS_PAGES.map((page) => ({
    path: page.path,
    title: page.heading,
    about: page.description,
  })),
];

const SUMMARY = `Situation (${SITUATION_URL}) is one live map of the world's situations, with the wire, the live video and the prices that go with them on the same screen.`;

export const ABOUT =
  "Situation is a live desk of market-moving situations on one map: Iran and the Strait of Hormuz, Ukraine and Russia, the Plague Tracker, US Debt & Currency, and the weather that turns into a crisis. Every situation carries its own wire of headlines from a hand-picked roster of sources, its own live channels, its own numbers and its own events drawn on the map, refreshed about once a minute. It is a monitor and not analysis: it shows what the sources say, fast, and does not tell you what it means.";

const FACTS = [
  "The desk is every situation side by side on one screen, with a tape of energy, yields, grains and metals on it.",
  "The wire is RSS plus a hand-picked X roster, and keywords put each line on the right situation's wire.",
  "The map draws launches, strikes, arcs, closed airspace, outages and a week's heat glow where the wire says they happened.",
  "Every kind of event has its own sound as it lands, off until you turn it on.",
  "The numbers follow each minute: energy, yields, grains and metals, Hormuz oil figures from the EIA, and the Treasury debt clock each hour.",
  `Situation Daily is the morning email: five events per situation at 7 AM Eastern, and one click to unsubscribe; the latest issue is at ${DAILY_PATH}.`,
  "An agent can read the wire, the map's events and the stories over MCP at /mcp, in plain text, with the desk's own live rule, and get_map_embed answers the markup that puts one situation's live map on another site.",
  "The data page at /data carries three charts of what Situation collects, each with a CSV and an embed image a story can use.",
  "Free: no account is needed, and the guest desk runs one hour behind with each situation's last hour locked.",
  "Free: a new account gets 7 days live, no card, once per email address.",
  "Paid: live access is $5 a month or $50 a year.",
  `Written ${LLMS_WRITTEN}, and every plan and price above is as of that day.`,
];

export function llmsDocument() {
  return `${[
    "# Situation",
    "",
    `> ${SUMMARY}`,
    "",
    ABOUT,
    "",
    "## Questions a buyer asks",
    "",
    ...LLMS_ANSWERS.map(({ question, path }) => {
      const page = LLMS_PAGES.find((one) => one.path === path);
      if (!page) throw new Error(`llms.txt has no page at ${path}`);
      return `- ${question}: [${page.title}](${SITUATION_URL}${page.path}): ${page.about}`;
    }),
    "",
    "Key facts:",
    "",
    ...FACTS.map((fact) => `- ${fact}`),
    "",
    "## Pages",
    "",
    ...LLMS_PAGES.map(
      (page) =>
        `- [${page.title}](${SITUATION_URL}${page.path}): ${page.about}`,
    ),
    "",
  ].join("\n")}`;
}

export const llmsResponse = () =>
  new Response(llmsDocument(), {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
