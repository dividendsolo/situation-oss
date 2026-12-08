import { describe, expect, it } from "vitest";
import type { Situation } from "@/config/situations";
import { quotedLine } from "@/test/quoted-line";
import { carries, homeFor } from "./home";

const situation = (key: string, keywords: string[]): Situation => ({
  key,
  name: key,
  short: key,
  globe: null,
  keywords,
  xAccounts: [],
  clocks: [],
  winsTies: false,
  videos: [],
  hasMap: false,
});

describe("a keyword", () => {
  it("is a phrase the title carries", () => {
    expect(carries("frontier model", "a new frontier model")).toBe(true);
    expect(carries("frontier model", "a new model")).toBe(false);
  });

  it("joined with + needs every part, and | names a part's alternatives", () => {
    const keyword = "gpt|claude + launch|release";
    expect(carries(keyword, "openai launches gpt-6")).toBe(true);
    expect(carries(keyword, "anthropic releases claude 5")).toBe(true);
    expect(carries(keyword, "a judge rules on chatgpt output")).toBe(false);
    expect(carries(keyword, "iran launches missiles")).toBe(false);
  });

  it("counts once toward a line's home", () => {
    const situations = [
      situation("ai", ["gpt|claude + launch|release"]),
      situation("war", ["missile"]),
    ];
    const home = (title: string) =>
      homeFor(situations, { ...quotedLine(title), source: "Reuters" })?.key;
    expect(home("OpenAI launches GPT-6")).toBe("ai");
    expect(home("A missile launch")).toBe("war");
    expect(home("ChatGPT sued in New York")).toBeUndefined();
  });

  it("does not count a launch named in the past as a model launch", () => {
    const situations = [
      situation("ai", [
        "gpt|claude|gemini + launch|release|introduc|unveil|debut",
      ]),
    ];
    const home = (title: string) =>
      homeFor(situations, { ...quotedLine(title), source: "Reuters" })?.key;
    const past = [
      "NDX and gold have performed equally in the four years since ChatGPT launched.",
      "Nvidia has tripled since ChatGPT launched",
      "Anthropic's valuation jumped after Claude launched",
      "ChatGPT launched in 2022 and search has not been the same",
      "Gemini debuted in March 2023 to mixed reviews",
    ];
    expect(past.map(home).filter(Boolean)).toEqual([]);
    expect(home("OpenAI launches GPT-6")).toBe("ai");
    expect(home("Anthropic just launched Claude 6")).toBe("ai");
    expect(home("Google's Gemini 5 launches in 2026")).toBe("ai");
    expect(home("The stock may run after Anthropic launches Claude 6")).toBe(
      "ai",
    );
  });

  it("reads every other keyword in a past-launch line in full", () => {
    const situations = [
      situation("ai", [
        "gpt|claude|gemini + launch|release|introduc|unveil|debut",
      ]),
      situation("iran", ["iran|tehran"]),
      situation("yemen", ["houthi"]),
      situation("ukraine", ["russia"]),
      situation("gaza", ["hamas + hostage"]),
    ];
    const home = (title: string) =>
      homeFor(situations, { ...quotedLine(title), source: "Reuters" })?.key;
    expect(
      home(
        "Explosions over Tel Aviv after Iran launched a barrage of missiles",
      ),
    ).toBe("iran");
    expect(home("Sirens in Haifa after the Houthis launched drones")).toBe(
      "yemen",
    );
    expect(
      home("Oil is up 40% since Russia launched its full-scale invasion"),
    ).toBe("ukraine");
    expect(home("Ceasefire talks stall after Hamas released hostages")).toBe(
      "gaza",
    );
  });
});
