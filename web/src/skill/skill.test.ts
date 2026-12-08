import { describe, expect, it } from "vitest";
import { GET } from "@/app/SKILL.md/route";
import { loadSituations } from "@/config/situations";
import { isAsset } from "@/http/asset-path";
import { SITUATION_URL } from "@/landing/seo";
import { llmsDocument } from "@/llms/llms";
import { TOOLS } from "@/mcp/server";
import { PLAN_PRICE, PLANS } from "@/polar/plans";
import { SKILL_NAME, SKILL_PATH, skillDocument } from "./skill";

const frontmatter = (doc: string) => {
  const lines = doc.split("\n");
  expect(lines[0], "the document has no frontmatter").toBe("---");
  const end = lines.indexOf("---", 1);
  expect(end, "the frontmatter is never closed").toBeGreaterThan(1);
  return lines.slice(1, end);
};

const describes = (lines: string[]) =>
  lines
    .slice(lines.indexOf("description: >-") + 1)
    .filter((line) => line.startsWith("  "))
    .map((line) => line.trim())
    .join(" ");

describe("the SKILL.md an agent loads", () => {
  it("answers 200 as Markdown, with the document itself", async () => {
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "text/markdown; charset=utf-8",
    );
    expect(await response.text()).toBe(skillDocument());
  });

  it("opens with frontmatter carrying a name and when to use it", () => {
    const lines = frontmatter(skillDocument());
    expect(lines).toContain(`name: ${SKILL_NAME}`);
    const description = describes(lines);
    expect(description).toContain("Use when");
    expect(description).toContain("Fetch this file before quoting");
  });

  it("names every tool the live server lists, and what each one costs", () => {
    const doc = skillDocument();
    expect(doc).toContain(`${TOOLS.length} tools`);
    for (const tool of TOOLS) {
      expect(doc, tool.name).toContain(`\`${tool.name}\`: ${tool.description}`);
      expect(doc, tool.name).toContain(tool.description.slice(0, -1));
    }
    for (const cost of ["Free.", "$5 a month", "Polar"])
      expect(doc, cost).toContain(cost);
  });

  it("carries the live price of every plan, from the one price table", () => {
    const doc = skillDocument();
    for (const plan of PLANS) {
      expect(doc).toContain(`| ${plan} | ${PLAN_PRICE[plan]} |`);
    }
    expect(doc).not.toContain("lifetime");
    expect(doc).not.toContain("$99");
  });

  it("names every situation the desk follows", () => {
    const doc = skillDocument();
    for (const situation of loadSituations()) {
      expect(doc, situation.key).toContain(`\`${situation.key}\`: `);
    }
  });

  it("says the first thing to do, in the tools' own names", () => {
    const doc = skillDocument();
    expect(doc).toContain("## The first thing to do");
    expect(doc).toContain("Call `list_situations`");
    expect(doc).toContain("`get_wire`");
  });

  it("uses the desk's own words and no em dash", () => {
    const doc = skillDocument();
    for (const word of ["feed", "dashboard", "board", "Bloomberg", "—"]) {
      expect(doc, word).not.toContain(word);
    }
  });

  it("gives every tool a cost line of its own", () => {
    const toolLines = skillDocument()
      .split("\n")
      .filter((line) =>
        TOOLS.some((tool) => line.startsWith(`- \`${tool.name}\`: `)),
      );
    expect(toolLines).toHaveLength(TOOLS.length);
    for (const line of toolLines) {
      expect(line).not.toContain("undefined");
      expect(line).toMatch(/\. Free[^.]*\..*$/);
    }
  });

  it("claims nothing about mail that a second subscribe_daily call breaks", () => {
    const doc = skillDocument();
    expect(doc).not.toContain("does not send mail twice");
    expect(doc).toContain(
      "No subscription starts and no Daily email goes out until the reader clicks the confirm link.",
    );
  });

  it("says the Live access link is a checkout a person opens, and agents use get_live", () => {
    const doc = skillDocument();
    expect(doc).not.toContain("the plans, opened on Polar's own page");
    expect(doc).toContain(
      `- [Live access](${SITUATION_URL}/buy?plan=monthly): the monthly checkout on Polar's own page, for a person to open in a browser. An agent asks with \`get_live\` instead.`,
    );
  });

  it("answers at once, as robots.txt and llms.txt do", () => {
    expect(isAsset(SKILL_PATH)).toBe(true);
  });

  it("is linked from llms.txt", () => {
    expect(llmsDocument()).toContain(`](${SITUATION_URL}${SKILL_PATH})`);
  });
});
