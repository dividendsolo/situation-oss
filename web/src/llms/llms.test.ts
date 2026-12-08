import { describe, expect, it } from "vitest";
import { GET } from "@/app/llms.txt/route";
import { isAsset } from "@/http/asset-path";
import { VS_PAGES } from "@/vs/pages";
import { LLMS_ANSWERS, LLMS_PAGES, LLMS_WRITTEN, llmsDocument } from "./llms";

const HOST = "https://situation.dividendsolo.com";
const FACTS = "Key facts:\n\n";

const factLines = (doc: string) => {
  const start = doc.indexOf(FACTS);
  const end = doc.indexOf("\n## Pages", start);
  expect(start, "the document has no Key facts list").toBeGreaterThan(-1);
  expect(end, "the document has no Pages section").toBeGreaterThan(start);
  return doc
    .slice(start + FACTS.length, end)
    .split("\n")
    .filter(Boolean);
};

describe("the llms.txt an answer engine reads", () => {
  it("answers 200 as plain text, with the document itself", async () => {
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(await response.text()).toBe(llmsDocument());
  });

  it("says in one paragraph what the desk is", () => {
    const [title, summary, about] = llmsDocument().split("\n\n");
    expect(title).toBe("# Situation");
    expect(summary.startsWith("> ")).toBe(true);
    expect(summary).toContain(HOST);
    expect(about).toContain(
      "a live desk of market-moving situations on one map",
    );
    expect(about).toContain("It is a monitor and not analysis");
  });

  it("names the free piece and the first paid thing, one line each", () => {
    const facts = factLines(llmsDocument()).map((line) => line.slice(2));
    const free = facts.filter((fact) => fact.startsWith("Free:"));
    expect(free).toHaveLength(2);
    expect(free.join(" ")).toContain("one hour behind");
    expect(free.join(" ")).toContain("7 days live, no card");
    const paid = facts.filter((fact) => fact.startsWith("Paid:"));
    expect(paid).toHaveLength(1);
    expect(paid[0]).toContain("$5 a month");
    expect(paid[0]).toContain("$50 a year");
    expect(paid[0]).not.toContain("$99");
  });

  it("keeps one fact per line, so a line stays citable", () => {
    const doc = llmsDocument();
    expect(doc.endsWith("\n")).toBe(true);
    const lines = factLines(doc);
    expect(lines.length).toBeGreaterThan(6);
    for (const line of lines) {
      expect(line.startsWith("- "), line).toBe(true);
      const fact = line.slice(2);
      expect(fact.endsWith("."), line).toBe(true);
      expect(fact.slice(0, -1), line).not.toContain(". ");
    }
  });

  it("names the day it was written", () => {
    expect(LLMS_WRITTEN).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(llmsDocument()).toContain(LLMS_WRITTEN);
  });

  it("links the pages worth reading, under the site's own host", () => {
    const doc = llmsDocument();
    for (const path of [
      "/",
      "/desk",
      "/map",
      "/changelog",
      "/situation-daily",
      "/SKILL.md",
      ...VS_PAGES.map((page) => page.path),
    ]) {
      expect(LLMS_PAGES.map((page) => page.path)).toContain(path);
      expect(doc).toContain(`](${HOST}${path})`);
    }
  });

  it("uses the desk's own words and no em dash", () => {
    const doc = llmsDocument();
    for (const word of ["feed", "dashboard", "board", "Bloomberg", "—"]) {
      expect(doc, word).not.toContain(word);
    }
  });

  it("points answer engines at the map and the three search pages", () => {
    const doc = llmsDocument();
    for (const path of [
      "/map",
      "/strait-of-hormuz-map",
      "/ukraine-war-map",
      "/iran-war-map",
    ]) {
      expect(doc, path).toContain(`](${HOST}${path})`);
    }
    for (const path of [...LLMS_PAGES, ...LLMS_ANSWERS].map(
      (one) => one.path,
    )) {
      expect(path, path).not.toMatch(/^\/map\//);
    }
    expect(doc).not.toContain(`${HOST}/map/`);
  });

  it("answers at once, as robots.txt does", () => {
    expect(isAsset("/llms.txt")).toBe(true);
  });

  it("points the buyer's five questions at the page that answers each one", () => {
    const doc = llmsDocument();
    expect(LLMS_ANSWERS.map((answer) => answer.question)).toEqual([
      "live iran war map",
      "live ukraine war map",
      "strait of hormuz shipping map",
      "best world situation map",
      "daily geopolitical briefing",
    ]);
    expect(doc).toContain("## Questions a buyer asks");
    for (const answer of LLMS_ANSWERS) {
      const page = LLMS_PAGES.find((one) => one.path === answer.path);
      expect(page, answer.question).toBeDefined();
      expect(doc, answer.question).toContain(
        `- ${answer.question}: [${page?.title}](${HOST}${answer.path}): ${page?.about}`,
      );
    }
    expect(new Set(LLMS_ANSWERS.map((answer) => answer.path)).size).toBe(
      LLMS_ANSWERS.length,
    );
  });
});
