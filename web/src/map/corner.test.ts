import { describe, expect, it } from "vitest";
import type { LiveStatuses } from "@/desk/data";
import { liveEmbedUrl } from "@/desk/format";
import { cornerStream, cornerStreams } from "./corner";

const ENFORCER = "UCM-eRxEc_TutiPIbOS1YYbw";
const AL_JAZEERA = "UCNye-wNBqNL5ZzHSJj3l8Bg";
const DW = "UCknLrEdhRCp1aegoMqRaCZg";
const TRT = "UC7fWeaHhqgM4Ry-RMpM2YYw";
const MARIO = "UCTWBp-39z6tvz4-LQB-Z_QA";

const status = (
  channelId: string,
  videoId: string | null,
  state: "live" | "upcoming" | "offline",
): LiveStatuses =>
  new Map([[channelId, { state, videoId, title: null, startsAt: null }]]);

const many = (...all: LiveStatuses[]): LiveStatuses =>
  new Map(all.flatMap((statuses) => [...statuses]));

const reader = { live: true };
const guest = { live: false };

const keys = (live: LiveStatuses, access = reader) =>
  cornerStreams(access, live).map((stream) => stream.key);

describe("the map's corner streams", () => {
  it("lists every situation's live stream, live ones first", () => {
    const live = many(
      status(AL_JAZEERA, "aj9", "live"),
      status(DW, "dw1", "live"),
    );
    const streams = cornerStreams(reader, live);
    expect(
      streams.filter((stream) => stream.live).map((stream) => stream.short),
    ).toEqual(["AL JAZEERA", "DW NEWS"]);
    expect(
      streams
        .filter((stream) => stream.live)
        .map((stream) => stream.situationName),
    ).toEqual(["HORMUZ", "UKRAINE"]);
    const traffic = streams.filter((stream) => !stream.live);
    expect(traffic.map((stream) => stream.short)).toEqual([
      "SHIPS",
      "AIR",
      "GPS JAM",
    ]);
    expect(streams.indexOf(traffic[0])).toBeGreaterThan(1);
  });

  it("leaves out a stream that is not on air", () => {
    const live = many(
      status(TRT, "trt1", "upcoming"),
      status(DW, null, "offline"),
    );
    expect(keys(live)).not.toContain(TRT);
    expect(keys(live)).not.toContain(DW);
    expect(keys(new Map())).not.toContain(ENFORCER);
  });

  it("plays the stream the URL names, from any situation", () => {
    const aj = cornerStream(
      AL_JAZEERA,
      reader,
      status(AL_JAZEERA, "aj9", "live"),
    );
    expect(aj?.situation).toBe("hormuz");
    expect(aj?.title).toBe("Al Jazeera English");
    expect(aj && liveEmbedUrl(aj.video)).toBe(
      "https://www.youtube-nocookie.com/embed/aj9?autoplay=1&mute=1&cc_load_policy=1&playsinline=1&enablejsapi=1",
    );
    expect(cornerStream(DW, reader, status(DW, "dw1", "live"))?.situation).toBe(
      "ukraine",
    );
    expect(
      cornerStream(ENFORCER, reader, status(ENFORCER, "enc9", "live"))?.video
        .video_id,
    ).toBe("enc9");
  });

  it("answers nothing for a stream that is not live, or not a stream at all", () => {
    expect(cornerStream(AL_JAZEERA, reader, new Map())).toBeNull();
    expect(
      cornerStream(AL_JAZEERA, reader, status(AL_JAZEERA, "aj9", "upcoming")),
    ).toBeNull();
    expect(
      cornerStream(null, reader, status(AL_JAZEERA, "aj9", "live")),
    ).toBeNull();
    expect(
      cornerStream("nowhere", reader, status(AL_JAZEERA, "aj9", "live")),
    ).toBeNull();
  });

  it("never offers the map embed as a stream", () => {
    const live = status(AL_JAZEERA, "aj9", "live");
    expect(keys(live)).not.toContain("/map/hormuz/embed");
    expect(cornerStream("/map/hormuz/embed", reader, live)).toBeNull();
  });

  it("lists a live streamer from the roster, ahead of the traffic", () => {
    const streams = cornerStreams(reader, status(MARIO, "rdadjhvKPuI", "live"));
    const mario = streams.find((stream) => stream.key === MARIO);
    expect(mario?.title).toBe("Mario Nawfal");
    expect(mario?.short).toBe("MARIO");
    expect(mario?.live).toBe(true);
    expect(mario?.situationName).toBe("");
    expect(mario && liveEmbedUrl(mario.video)).toBe(
      "https://www.youtube-nocookie.com/embed/rdadjhvKPuI?autoplay=1&mute=1&cc_load_policy=1&playsinline=1&enablejsapi=1",
    );
    expect(streams.findIndex((stream) => stream.key === MARIO)).toBeLessThan(
      streams.findIndex((stream) => !stream.live),
    );
  });

  it("leaves a streamer who is not on air out, and plays one the URL names", () => {
    expect(keys(status(MARIO, null, "offline"))).not.toContain(MARIO);
    expect(keys(status(MARIO, "next", "upcoming"))).not.toContain(MARIO);
    expect(
      cornerStream(MARIO, reader, status(MARIO, "rdadjhvKPuI", "live"))?.short,
    ).toBe("MARIO");
  });

  it("keeps the rostered streamers from a guest, as the desk does", () => {
    const live = many(
      status(MARIO, "rdadjhvKPuI", "live"),
      status(AL_JAZEERA, "aj9", "live"),
    );
    expect(keys(live, guest)).not.toContain(MARIO);
    expect(keys(live, guest)).toContain(AL_JAZEERA);
    expect(keys(live, reader)).toContain(MARIO);
    expect(cornerStream(MARIO, guest, live)).toBeNull();
    expect(cornerStream(AL_JAZEERA, guest, live)?.short).toBe("AL JAZEERA");
  });
});
