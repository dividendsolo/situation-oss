import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CornerStream } from "@/map/corner";
import { CornerView, cornerState, cornerStep } from "./corner-view";

const stream = (over: Partial<CornerStream> = {}): CornerStream => ({
  key: "UCM-eRxEc_TutiPIbOS1YYbw",
  title: "The Enforcer",
  short: "ENFORCER",
  situation: "hormuz",
  situationName: "HORMUZ",
  live: true,
  video: {
    channel_id: "UCM-eRxEc_TutiPIbOS1YYbw",
    video_id: "enc9",
    title: "The Enforcer",
    short: "ENFORCER",
  },
  ...over,
});

describe("the map's corner", () => {
  it("opens with the button and no stream when none came from the desk", () => {
    const html = renderToStaticMarkup(
      <CornerView initial={null} streams={[stream()]} />,
    );
    expect(html).toContain("▶ WATCH LIVE");
    expect(html).not.toContain("<iframe");
  });

  it("plays the stream that came along, with a minimize control", () => {
    const carried = stream();
    const html = renderToStaticMarkup(
      <CornerView initial={carried} streams={[carried]} />,
    );
    expect(html).toContain("/embed/enc9");
    expect(html).toContain("LIVE · ENFORCER");
    expect(html).toContain("Minimize the stream");
    expect(html).not.toContain("▶ WATCH LIVE");
  });

  it("leaves the LIVE mark off a stream that is not live", () => {
    const ships = stream({
      key: "https://www.vesselfinder.com/aismap",
      short: "SHIPS",
      live: false,
      video: {
        embed_url: "https://www.vesselfinder.com/aismap",
        title: "Ship Traffic",
        short: "SHIPS",
      },
    });
    const html = renderToStaticMarkup(
      <CornerView initial={ships} streams={[ships]} />,
    );
    expect(html).toContain("SHIPS");
    expect(html).not.toContain("map-corner-dot");
  });
});

describe("what the corner does", () => {
  it("opens the picker, and plays what you pick", () => {
    const opened = cornerStep(cornerState(null), { kind: "toggle-picker" });
    expect(opened).toEqual({ playing: null, picker: true });
    const picked = cornerStep(opened, { kind: "pick", stream: stream() });
    expect(picked.playing?.short).toBe("ENFORCER");
    expect(picked.picker).toBe(false);
  });

  it("stops the stream it minimizes, and leaves the button", () => {
    const stopped = cornerStep(cornerState(stream()), { kind: "minimize" });
    expect(stopped).toEqual({ playing: null, picker: false });
    const html = renderToStaticMarkup(
      <CornerView initial={stopped.playing} streams={[stream()]} />,
    );
    expect(html).toContain("▶ WATCH LIVE");
    expect(html).not.toContain("<iframe");
  });
});
