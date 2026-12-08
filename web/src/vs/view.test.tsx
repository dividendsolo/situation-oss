import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SitePage } from "@/app/site-page";
import GodsViewAi, {
  metadata as godsviewHead,
} from "@/app/vs/godsview-ai/page";
import { GODSVIEW_AI, VS_PAGES } from "./pages";

const html = renderToStaticMarkup(GodsViewAi());

const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const firstWords = (count: number) =>
  text(html.slice(html.indexOf("<h1")))
    .split(" ")
    .slice(0, count)
    .join(" ");

const costRowClasses = () => {
  const section = html.slice(html.indexOf("What each one costs"));
  const list = section.slice(0, section.indexOf("</ul>"));
  return [...list.matchAll(/<li class="([^"]*)"/g)].map(
    (match) => match[1] ?? "",
  );
};

describe("the comparison page", () => {
  it("names a source and the check date on every competitor fact", () => {
    for (const fact of GODSVIEW_AI.facts) {
      expect(fact.source, fact.claim).toMatch(/^https:\/\//);
      expect(fact.sourceName.length, fact.claim).toBeGreaterThan(0);
      expect(fact.checked, fact.claim).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(html).toContain(`href="${fact.source}"`);
      expect(text(html)).toContain(text(fact.claim));
    }
    const stamped = html.match(
      new RegExp(`checked ${GODSVIEW_AI.facts[0]?.checked}`, "g"),
    );
    expect(stamped?.length ?? 0).toBe(GODSVIEW_AI.facts.length);
  });

  it("opens with the verdict, the two prices and the job each one does", () => {
    const opening = firstWords(50);
    expect(opening).toContain("godsview ai");
    expect(opening).toContain("$5");
    expect(text(html)).toContain("$10.99");
    expect(text(html)).toContain("where godsview ai is the better tool");
    expect(text(html)).toContain("where situation is the better tool");
  });

  it("tells the reader when the prices were read, and to check them", () => {
    expect(text(html)).toContain("check that page before you decide");
    expect(text(html)).toContain("godsviewai.com/pricing");
    expect(text(html)).toContain("2026-11-12");
    expect(text(html)).toContain("godsview.ai does not resolve");
  });

  it("links the desk, the week and the price", () => {
    expect(html).toContain('href="/desk"');
    expect(html).toContain('href="/map"');
    expect(html).toContain('href="/#week"');
    expect(html).toContain('href="/buy?plan=monthly"');
    expect(godsviewHead.alternates?.canonical).toBe(GODSVIEW_AI.path);
  });

  it("puts its own name and the competitor in the head", () => {
    expect(String(godsviewHead.title)).toContain("Situation vs GodsView AI");
    expect(String(godsviewHead.description)).toContain("GodsView AI");
  });

  it("fits a search result: every description 160 characters or fewer", () => {
    for (const page of VS_PAGES) {
      expect(page.description.length, page.path).toBeLessThanOrEqual(160);
    }
  });

  it("lines the two prices up in columns, instead of wrapping one under the label", () => {
    const rows = costRowClasses();
    expect(rows.length).toBe(GODSVIEW_AI.costs.length);
    for (const [index, className] of rows.entries()) {
      const plan = GODSVIEW_AI.costs[index]?.plan ?? "";
      const tokens = className.split(" ");
      expect(tokens, plan).toContain("grid");
      expect(tokens, plan).toContain("grid-cols-1");
      expect(tokens, plan).toContain("sm:grid-cols-[6rem_1fr_1fr]");
      expect(
        tokens.filter((token) => token.startsWith("flex")),
        plan,
      ).toEqual([]);
    }
  });

  it("is linked from the footer of every public page", () => {
    const page = renderToStaticMarkup(
      <SitePage bar="TEST BAR">
        <p>a public page</p>
      </SitePage>,
    );
    const footer = page.split('aria-label="Footer"')[1] ?? "";
    for (const entry of VS_PAGES) {
      expect(footer).toContain(`href="${entry.path}">${entry.link}</a>`);
    }
  });
});
