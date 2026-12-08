import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GLOBE_STYLES } from "@/globe/styles";
import GlobePage from "./page";

const html = renderToStaticMarkup(<GlobePage />);

describe("/globe", () => {
  it("names itself and shows the globe", () => {
    expect(html).toContain("<h1>The globe</h1>");
    expect(html).toContain("EVERY SITUATION · ONE GLOBE");
    expect(html).toContain('class="globe-canvas"');
    expect(html).toContain("Click one to open its desk.");
  });

  it("shows our three styles, with Dotted the one it opens on", () => {
    for (const style of GLOBE_STYLES) {
      expect(html).toContain(`>${style.label}</button>`);
    }
    expect(html).toContain('aria-pressed="true">Dotted</button>');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(2);
  });

  it("draws no globe on the server: globe.gl arrives in the browser", () => {
    expect(html).not.toContain("<canvas");
    expect(html).not.toContain("globe.gl");
  });
});
