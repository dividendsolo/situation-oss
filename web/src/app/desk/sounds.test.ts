import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  modeLabel,
  nextMode,
  PING_SOUNDS,
  playsInMode,
  readMode,
  type SoundMode,
  storeMode,
} from "./sounds";

const QUIET = [
  "internet",
  "gps",
  "cyber",
  "aihacking",
  "ew",
  "honk",
  "ping",
  "power",
  "outbreak",
];

const KINETIC = [
  "airdefense",
  "gunfire",
  "missile",
  "drone",
  "jets",
  "explosion",
  "siren",
  "weather",
];

describe("the sound mode", () => {
  it("names every sound the maps carry", () => {
    for (const sound of KINETIC) expect(PING_SOUNDS[sound]).toBeDefined();
    for (const sound of QUIET) {
      if (sound === "ping") continue;
      expect(PING_SOUNDS[sound]).toBeDefined();
    }
  });

  it("carries the balloon clip a balloons line plays (#652)", () => {
    expect(PING_SOUNDS.balloon).toEqual(["/audio/balloon.mp3"]);
    expect(playsInMode("balloon", "all")).toBe(true);
    expect(playsInMode("balloon", "kinetic")).toBe(true);
  });

  it("carries the three specialty clips, with the weather warning as a kinetic sound (#757)", () => {
    expect(PING_SOUNDS.weather).toEqual(["/audio/weather.mp3"]);
    expect(PING_SOUNDS.power).toEqual(["/audio/power-out.mp3"]);
    expect(PING_SOUNDS.outbreak).toEqual(["/audio/outbreak.mp3"]);
    expect(playsInMode("weather", "kinetic")).toBe(true);
    expect(playsInMode("power", "kinetic")).toBe(false);
    expect(playsInMode("outbreak", "kinetic")).toBe(false);
  });

  it("carries the AI / Hacking warble beside cyber, as a quiet sound (#856)", () => {
    expect(PING_SOUNDS.aihacking).toEqual(["/audio/ai-hacking.mp3"]);
    expect(PING_SOUNDS.cyber).toEqual(["/audio/cyber.mp3"]);
    expect(playsInMode("aihacking", "all")).toBe(true);
    expect(playsInMode("aihacking", "kinetic")).toBe(false);
  });

  it("plays the C-RAM rip beside the old air defense clip, at random (#887)", () => {
    expect(PING_SOUNDS.airdefense).toEqual([
      "/audio/air-defense.mp3",
      "/audio/air-defense-cram.mp3",
    ]);
  });

  it("carries a file for every clip it names", () => {
    const files = new Set(
      readdirSync(new URL("../../../public/audio", import.meta.url)),
    );
    for (const [sound, clips] of Object.entries(PING_SOUNDS)) {
      for (const clip of clips) {
        expect(files.has(clip.replace("/audio/", "")), `${sound} ${clip}`).toBe(
          true,
        );
      }
    }
  });

  it("cycles all to kinetic to off and back", () => {
    expect(nextMode("all")).toBe("kinetic");
    expect(nextMode("kinetic")).toBe("off");
    expect(nextMode("off")).toBe("all");
  });

  it("plays every sound in all, including the plain ping", () => {
    for (const sound of [...KINETIC, ...QUIET]) {
      expect(playsInMode(sound, "all")).toBe(true);
    }
  });

  it("plays only the kinetic sounds in kinetic only", () => {
    for (const sound of KINETIC) {
      expect(playsInMode(sound, "kinetic")).toBe(true);
    }
    for (const sound of QUIET) {
      expect(playsInMode(sound, "kinetic")).toBe(false);
    }
  });

  it("plays nothing in off", () => {
    for (const sound of [...KINETIC, ...QUIET]) {
      expect(playsInMode(sound, "off")).toBe(false);
    }
  });

  it("reads a stored on from before as all, and any other value as off", () => {
    expect(readMode("on")).toBe("all");
    expect(readMode("off")).toBe("off");
    expect(readMode(null)).toBe("off");
    expect(readMode("")).toBe("off");
    expect(readMode("something")).toBe("off");
  });

  it("reads and writes kinetic only, and keeps on readably", () => {
    expect(readMode("kinetic")).toBe("kinetic");
    expect(storeMode("kinetic")).toBe("kinetic");
    expect(storeMode("all")).toBe("on");
    expect(storeMode("off")).toBe("off");
    const modes: SoundMode[] = ["all", "kinetic", "off"];
    for (const mode of modes) expect(readMode(storeMode(mode))).toBe(mode);
  });

  it("names each state", () => {
    expect(modeLabel("all")).toBe("Sound: all");
    expect(modeLabel("kinetic")).toBe("Sound: kinetic only");
    expect(modeLabel("off")).toBe("Sound: off");
  });
});
