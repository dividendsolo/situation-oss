import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SitePage } from "@/app/site-page";
import { MCP_PATH, MCP_REGISTRY_URL } from "@/mcp/copy";
import McpServerPage from "./page";

const html = renderToStaticMarkup(McpServerPage());

describe("the MCP server page", () => {
  it("links Situation's entry in the official MCP registry and on Glama, and no listing that does not exist", () => {
    expect(MCP_REGISTRY_URL).toBe(
      "https://registry.modelcontextprotocol.io/?q=com.dividendsolo.situation%2Fsituation",
    );
    expect(html).toContain(`href="${MCP_REGISTRY_URL}"`);
    expect(html).toContain("com.dividendsolo.situation/situation");
    expect(html).toContain(
      'href="https://glama.ai/mcp/connectors/com.dividendsolo.situation/situation"',
    );
    expect(html).toContain(
      "glama.ai/mcp/connectors/com.dividendsolo.situation/situation",
    );
    expect(html).not.toContain("smithery.ai");
  });

  it("is linked from the footer of every public page", () => {
    const page = renderToStaticMarkup(
      <SitePage bar="TEST BAR">
        <p>a public page</p>
      </SitePage>,
    );
    const footer = page.split('aria-label="Footer"')[1] ?? "";
    expect(footer).toContain(`href="${MCP_PATH}">MCP SERVER</a>`);
  });
});
