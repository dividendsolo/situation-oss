import { FREE_WEEK_DAYS } from "@/access/access";
import { loadSituations } from "@/config/situations";
import { DAILY_NAME, DAILY_PATH } from "@/daily/page-copy";
import { SITUATION_URL } from "@/landing/seo";
import { ABOUT } from "@/llms/llms";
import { MCP_PATH, MCP_URL_PATH } from "@/mcp/copy";
import { TOOLS } from "@/mcp/server";
import { PLAN_PRICE, PLANS } from "@/polar/plans";

export const SKILL_PATH = "/SKILL.md";

export const SKILL_NAME = "situation";

export const SKILL_DESCRIPTION =
  "Situation is a live desk of the world's situations: a wire of headlines from a hand-picked roster, a map of the events those lines name, and the numbers that go with them, refreshed about once a minute. Use when the user asks what is happening now in Iran and the Strait of Hormuz, Ukraine and Russia, the Plague Tracker, US Debt and Currency, the weather that turns into a crisis, or AI and Hacking, or asks an agent to read Situation's wire, map events, stories or data. Connect over MCP and call list_situations first. Fetch this file before quoting a tool name, a plan or a price from memory.";

const TOOL_COST: Record<string, string> = {
  list_situations: "Free, and no account is needed.",
  get_wire: "Free. Without live access the last hour is hidden.",
  get_map_events: "Free. Without live access the last hour is hidden.",
  get_map_embed:
    "Free. The embed reads as a guest unless the visitor has live access.",
  get_stories: "Free. It makes no model call.",
  get_data: "Free.",
  subscribe_daily: "Free. It sends one confirm email.",
  get_live:
    "Free to ask the price; the payment happens on Polar's own page, never in the tool.",
};

const MCP_URL = `${SITUATION_URL}${MCP_URL_PATH}`;

const situationLine = (key: string, name: string) => `- \`${key}\`: ${name}.`;

const frontmatter = () =>
  [
    "---",
    `name: ${SKILL_NAME}`,
    "description: >-",
    ...wrap(SKILL_DESCRIPTION, 2).map((line) => `  ${line}`),
    "metadata:",
    `  site: ${SITUATION_URL}`,
    `  mcp: ${MCP_URL}`,
    `  docs: ${SITUATION_URL}${MCP_PATH}`,
    `  llms: ${SITUATION_URL}/llms.txt`,
    "---",
  ].join("\n");

function wrap(text: string, indent: number) {
  const width = 72 - indent;
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > width && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function skillDocument() {
  const situations = loadSituations();
  const prices = PLANS.map((plan) => `| ${plan} | ${PLAN_PRICE[plan]} |`).join(
    "\n",
  );
  return `${[
    frontmatter(),
    "",
    "# Situation: agent skill",
    "",
    `**Start here.** This file is ${SITUATION_URL}${SKILL_PATH}, served as Markdown. Do not guess the MCP address, a tool name or a price from memory: everything below is the live product.`,
    "",
    "## TL;DR",
    "",
    `- **Product:** one live desk of the world's situations, on one map, refreshed about once a minute. It is a monitor and not analysis: it shows what the sources say and does not tell you what it means.`,
    `- **Connect:** an MCP server at ${MCP_URL}, streamable HTTP and stateless, so nothing needs a session.`,
    `- **Read:** ${TOOLS.length} tools answer in plain text. Call \`list_situations\` first.`,
    `- **Free:** with no key the agent reads the desk as a guest, one hour behind, and every answer says so.`,
    `- **Live:** the first sign-in starts a free week of live access, ${FREE_WEEK_DAYS} days, no card, once per email address. After that, live access is one of these:`,
    "",
    "| Plan | Price |",
    "|---|---|",
    prices,
    "",
    "## What Situation is",
    "",
    ABOUT,
    "",
    `It follows ${situations.length} situations:`,
    "",
    ...situations.map((situation) =>
      situationLine(situation.key, situation.name),
    ),
    "",
    "## Connect an agent",
    "",
    `Point an MCP client at \`${MCP_URL}\`. It speaks JSON-RPC 2.0 over streamable HTTP and keeps no session, so a client connects and calls. A key is optional. Without one the agent reads the desk as a guest, one hour behind. A key whose plan is live reads up to now. Send the key as a bearer header:`,
    "",
    "```",
    `POST ${MCP_URL}`,
    "Authorization: Bearer <key>",
    "```",
    "",
    `A person signs in at ${SITUATION_URL}/session/new (a magic link, or an email and password) and makes or revokes keys in the account menu on the desk. A key is stored hashed and shown once. The agent signs nobody in itself: it reads through a key the person makes, or as a guest. The human page for all of this is ${SITUATION_URL}${MCP_PATH}.`,
    "",
    "## The tools and what each costs",
    "",
    ...TOOLS.map(
      (tool) =>
        `- \`${tool.name}\`: ${tool.description} ${TOOL_COST[tool.name]}`,
    ),
    "",
    "## The first thing to do",
    "",
    "Call `list_situations` for the keys, then `get_wire` with the key the user asked about (or `get_wire` with no argument for every situation). Each answer carries its own live rule in one line, so read it before quoting a time. To spend, `get_live` answers the price first and opens the Polar checkout only on a second call with `confirmPaymentSpend: true`; to subscribe a reader, each `subscribe_daily` call sends one confirm email.",
    "",
    "## What Situation does not do",
    "",
    "- It does not tell you what a situation means. It shows what the sources say, each line with its source and its source time.",
    "- It never charges a card through a tool. The payment happens on Polar's own page.",
    "- It does not subscribe anyone by itself. Each `subscribe_daily` call sends one confirm email. No subscription starts and no Daily email goes out until the reader clicks the confirm link.",
    "",
    "## Useful links",
    "",
    `- [The MCP server](${SITUATION_URL}${MCP_PATH}): the address, the key header and the tool list.`,
    `- [llms.txt](${SITUATION_URL}/llms.txt): the same facts as one citable line each.`,
    `- [${DAILY_NAME}](${SITUATION_URL}${DAILY_PATH}): the free morning email.`,
    `- [Live access](${SITUATION_URL}/buy?plan=monthly): the monthly checkout on Polar's own page, for a person to open in a browser. An agent asks with \`get_live\` instead.`,
    "",
  ].join("\n")}`;
}

export const skillResponse = () =>
  new Response(skillDocument(), {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
