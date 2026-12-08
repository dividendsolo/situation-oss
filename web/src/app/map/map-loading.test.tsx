import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { accessFor } from "@/access/access";
import { headlines } from "@/db/schema";
import type { Visitor } from "@/desk/visitor";
import { CAMERA_HEIGHT, CAMERA_WIDTH } from "@/map/still";
import { testDatabase } from "@/test/database";
import MapEmbed from "./[key]/embed/page";
import OneMap from "./page";

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "localhost:3472" }),
  cookies: async () => ({ has: () => false }),
}));

vi.mock("@/db/server", () => ({ getDb: () => db }));

vi.mock("@/desk/visitor", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desk/visitor")>()),
  readVisitor: async () => ({ visitor, renewed: [] }),
}));

let db: Awaited<ReturnType<typeof testDatabase>>;
let visitor: Visitor;

beforeAll(async () => {
  db = await testDatabase();
  const at = new Date(Date.now() - 70 * 60 * 1000);
  await db.insert(headlines).values({
    url: "https://verify.example/still-tehran",
    title: "Explosions in Tehran",
    source: "@PressTV",
    postedAt: at,
    fetchedAt: at,
  });
  visitor = {
    person: null,
    access: accessFor(null, new Date("2026-10-28T09:00:00Z")),
    tester: false,
    viewAs: null,
  };
});

const oneMap = async () =>
  renderToStaticMarkup(await OneMap({ searchParams: Promise.resolve({}) }));

const embed = async (key: string) =>
  renderToStaticMarkup(
    await MapEmbed({
      params: Promise.resolve({ key }),
      searchParams: Promise.resolve({}),
    }),
  );

const sheet = readFileSync(join(__dirname, "map.css"), "utf8");

const bodyOf = (css: string, selector: string) => {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) return "";
  const open = css.indexOf("{", at);
  return css.slice(open + 1, css.indexOf("}", open));
};

const declarations = (body: string) =>
  Object.fromEntries(
    body
      .split(";")
      .filter((declaration) => declaration.includes(":"))
      .map((declaration) => {
        const [name, value] = declaration.split(":");
        return [name.trim(), value.trim()];
      }),
  );

const atRule = (css: string, header: string) => {
  const at = css.indexOf(header);
  if (at < 0) return "";
  let depth = 0;
  for (let i = css.indexOf("{", at); i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    else if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(at, i + 1);
    }
  }
  return "";
};

const blocks = (css: string, header: string) => {
  const found: string[] = [];
  let from = 0;
  for (;;) {
    const next = atRule(css.slice(from), header);
    if (!next) return found;
    found.push(next);
    from += css.slice(from).indexOf(next) + next.length;
  }
};

const lastBodyOf = (css: string, selector: string) => {
  const at = css.lastIndexOf(`${selector} {`);
  if (at < 0) return "";
  const open = css.indexOf("{", at);
  return css.slice(open + 1, css.indexOf("}", open));
};

const easeOut = /var\(--ease-out\)/;
const over200ms = (property: string) =>
  new RegExp(`${property} 200ms ${easeOut.source}`);

const cover = declarations(bodyOf(sheet, ".map-load"));
const released = declarations(
  bodyOf(sheet, '[data-map-opened="true"] .map-load'),
);

describe("the map area while the map draws", () => {
  it("carries a loading cover, so the grey rectangle says the map is on its way", async () => {
    const html = await oneMap();
    expect(html).toContain('class="map-load"');
    expect(html).toContain("LOADING THE MAP");
    expect(html).toContain('class="map-load-scan"');
  });

  it("draws the map itself, so the area is a place and not a bare grid", async () => {
    const html = await oneMap();
    expect(html).toContain('class="map-load-still"');
    expect(html).toContain('class="map-still-land"');
  });

  it("draws the still on the camera the map opens on, not on every map's bounds", async () => {
    const html = await oneMap();
    expect(html).toContain(
      `data-frame="camera" viewBox="0 0 ${CAMERA_WIDTH} ${CAMERA_HEIGHT}"`,
    );
  });

  it("draws each country once, so no two outlines share a key", async () => {
    const html = await oneMap();
    const paths = [...html.matchAll(/class="map-still-land" d="([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(paths.length).toBeGreaterThan(10);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("marks every hit on the wire on the still, where it happened", async () => {
    const html = await oneMap();
    expect(html).toMatch(/class="map-still-dot" cx="[\d.]+" cy="[\d.]+"/);
  });

  it("draws the cover inside the map area, not over the page", async () => {
    const html = await oneMap();
    const area = html.indexOf('class="civ-map"');
    expect(area).toBeGreaterThan(-1);
    expect(html.indexOf('class="map-load"')).toBeGreaterThan(area);
    expect(html.indexOf('class="map-load-still"')).toBeGreaterThan(area);
  });

  it("announces itself to a screen reader as a status", async () => {
    const html = await oneMap();
    expect(html).toMatch(/<div class="map-load" role="status"/);
  });

  it("covers the desk player's map too, where the grey is just as long", async () => {
    const html = await embed("hormuz");
    expect(html).toContain('class="map-load"');
    expect(html).toContain("LOADING THE MAP");
    expect(html).toContain('class="map-load-still"');
  });

  it("lifts on the map's own opened signal, so one frame on the map is all it takes", () => {
    expect(released.display).toBe("none");
    expect(released.opacity).toBe("0");
    expect(released.transform).toBeUndefined();
  });

  it("crossfades out under the map for 200ms on the strong ease-out", () => {
    expect(cover.transition).toMatch(over200ms("opacity"));
    expect(cover.transition).toMatch(/display 200ms allow-discrete/);
    expect(cover.transition).not.toMatch(/transition:\s*all/);
  });

  it("fills the map area, under the switch cover and the map's own chips", () => {
    expect(cover.position).toBe("absolute");
    expect(cover.inset).toBe("0");
    expect(cover["pointer-events"]).toBe("none");
    expect(declarations(bodyOf(sheet, ".map-load-still")).position).toBe(
      "absolute",
    );
    const z = (selector: string) =>
      Number(declarations(bodyOf(sheet, selector))["z-index"]);
    expect(z(".map-load")).toBeLessThan(z(".map-switch"));
    expect(z(".map-load")).toBeLessThan(z(".map-chrome"));
  });

  it("paints the sea under the land and the hits in the desk's amber", () => {
    expect(cover["background-image"]).toBeUndefined();
    expect(cover["background-color"]).toBe("var(--color-ground)");
    expect(declarations(bodyOf(sheet, ".map-still-land")).fill).toBe(
      "var(--color-raised)",
    );
    expect(declarations(bodyOf(sheet, ".map-still-dot")).fill).toBe(
      "var(--color-amber)",
    );
  });

  it("centres the camera still where the map puts its centre, left of the wire on a desk", () => {
    const still = declarations(bodyOf(sheet, ".map-load-still"));
    expect(still["--still-wire"]).toBe("352px");
    const camera = declarations(
      bodyOf(sheet, '.map-load-still[data-frame="camera"]'),
    );
    expect(camera.width).toBe(`${CAMERA_WIDTH}px`);
    expect(camera.height).toBe(`${CAMERA_HEIGHT}px`);
    expect(camera.left).toBe("calc(50% - var(--still-wire) / 2)");
    expect(camera.top).toBe("50%");
    expect(camera.transform).toBe("translate(-50%, -50%)");
    expect(
      declarations(bodyOf(sheet, ".civ-embed .map-load-still"))["--still-wire"],
    ).toBe("0px");
    const fit = declarations(
      bodyOf(sheet, '.map-load-still[data-frame="fit"]'),
    );
    expect(fit.width).toBe("calc(100% - 48px - var(--still-wire))");
    expect(fit.height).toBe("calc(100% - 48px)");
  });

  it("keeps the words for a reader, as a chip in the corner and not the whole screen", () => {
    const label = declarations(bodyOf(sheet, ".map-load-label"));
    expect(label.position).toBe("absolute");
    expect(label.top).toBe("62px");
    expect(label.left).toBe("12px");
    expect(label.border).toContain("var(--color-amber-line)");
    expect(cover["place-content"]).toBeUndefined();
    expect(cover.display).toBeUndefined();
    const inFrame = declarations(bodyOf(sheet, ".civ-embed .map-load-label"));
    expect(inFrame.top).toBe("auto");
    expect(inFrame.bottom).toBe("12px");
  });

  it("sweeps the scan in 1.6s, so one pass finishes inside the wait it covers", () => {
    const scan = declarations(lastBodyOf(sheet, ".map-load-scan"));
    expect(scan.animation).toBe("map-load-scan 1.6s linear infinite");
    expect(scan.height).toBe("30%");
    const keyframes = atRule(sheet, "@keyframes map-load-scan");
    expect(keyframes).toContain("transform: translateY(-100%)");
    expect(keyframes).toContain("transform: translateY(433%)");
  });

  it("keeps the fade and drops the scan when motion is reduced", () => {
    const reduced = blocks(
      sheet,
      "@media (prefers-reduced-motion: reduce)",
    ).filter((block) => block.includes(".map-load"));
    expect(reduced).toHaveLength(1);
    expect(declarations(bodyOf(reduced[0], ".map-load-scan")).display).toBe(
      "none",
    );
    expect(released.opacity).toBe("0");
  });
});
