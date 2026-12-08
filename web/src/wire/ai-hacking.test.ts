import { describe, expect, it } from "vitest";
import { loadMapSituation, loadSituations } from "@/config/situations";
import { Board, type BoardLine } from "@/map/board";
import { boardData } from "@/map/serialize";
import { quotedLine } from "@/test/quoted-line";
import { homeFor } from "./home";

const situations = loadSituations();

const home = (title: string, source = "BleepingComputer") =>
  homeFor(situations, { ...quotedLine(title), source });

const NOW = 1_800_000_000;

const line = (id: number, title: string): BoardLine => ({
  id,
  ...quotedLine(title),
  source: "BleepingComputer",
  at: NOW - 300,
  mediaType: null,
});

const KINDS: [string, string][] = [
  [
    "a frontier model launch",
    "OpenAI launches GPT-6, its newest frontier model",
  ],
  [
    "a launch announced just now",
    "Anthropic just launched Claude 6 to every paid plan",
  ],
  [
    "a tool outage",
    "Claude is down: a major outage hits Anthropic's API tonight",
  ],
  ["a CVE", "CVE-2026-1234: a critical vulnerability in a widely used library"],
  [
    "a breach",
    "Hackers breach a Belgian water utility, systems knocked offline",
  ],
  ["a data leak", "A data leak at a French telecom exposes 40 million records"],
  ["ransomware", "Ransomware gang hits a hospital chain in the Netherlands"],
  ["a crypto hack", "A Japanese crypto exchange is drained of $40m"],
  ["a DDoS attack", "A DDoS attack takes a German data centre offline"],
  ["a platform incident", "Incident with Dependabot"],
  ["a model release", "Anthropic releases Claude 5 to every paid plan"],
  ["an unveiled model", "Google DeepMind unveils Gemini 4"],
  ["a model maker's own post", "Introducing GPT-6"],
  ["a stolen-funds hack", "$200m in crypto stolen from a DeFi bridge"],
];

const POLICY = [
  "The EU passes a new AI law, setting rules for model makers",
  "The Senate votes on a bill to license frontier labs",
  "Brussels agrees rules for AI model developers",
  "A judge rules ChatGPT output is not protected speech",
  "EU opens AI Act investigation into Google's Gemini",
  "New York sues OpenAI over ChatGPT and teen safety",
  "California governor signs law regulating Claude and ChatGPT chatbots",
];

const CRYPTO_MARKET = [
  "Bitcoin falls 5% as the crypto market slides",
  "SEC approves new crypto ETFs",
  "Senate passes stablecoin bill, sending it to the president",
];

const ELSEWHERE = [
  "The incident is under review, the IDF said of the interceptor",
  "*FINLAND SHUTS STATE INTERNET SERVICES OVER PHP FLAWS *NETHERLANDS CYBERSECURITY AGENCY TAKES WEBSITE OFFLINE OVER PHP FLAWS *FRANCE TEMPORARILY TAKES PREFECTURE WEBSITES OFFLINE PENDING PHP FIX: MINISTRY",
];

const fromDeitaone = (title: string) => home(title, "@DeItaone");

describe("the AI / Hacking wire", () => {
  it("is one situation with the name and the short label James decided", () => {
    expect(
      situations.find((situation) => situation.key === "ai_hacking"),
    ).toMatchObject({ name: "AI / Hacking", short: "AI" });
  });

  it("shows a launch, an outage, a CVE, a breach, a leak, ransomware and a crypto hack", () => {
    const missed = KINDS.filter(
      ([, title]) => home(title)?.key !== "ai_hacking",
    );
    expect(missed).toEqual([]);
  });

  it("shows no policy or law headline", () => {
    const shown = POLICY.filter(
      (title) => home(title) !== null || fromDeitaone(title) !== null,
    );
    expect(shown).toEqual([]);
  });

  it("shows nothing for a launch it names in the past", () => {
    const past = [
      "NDX and gold have performed equally in the four years since ChatGPT launched.",
      "Nvidia has tripled since ChatGPT launched",
      "Anthropic's valuation jumped after Claude launched",
      "ChatGPT launched in 2022 and search has not been the same",
    ];
    expect(past.map((title) => home(title, "@LukeGromen"))).toEqual(
      past.map(() => null),
    );
  });

  it("shows no crypto market or crypto law headline", () => {
    const shown = CRYPTO_MARKET.filter(
      (title) => home(title) !== null || fromDeitaone(title) !== null,
    );
    expect(shown).toEqual([]);
  });

  it("shows nothing for a war line about an incident, or a country patching a flaw", () => {
    const shown = ELSEWHERE.filter((title) => fromDeitaone(title) !== null);
    expect(shown).toEqual([]);
  });

  it("draws one dot for a hack with a place, and none for a launch", () => {
    const map = loadMapSituation("ai_hacking")?.map;
    if (!map) throw new Error("the AI / Hacking situation has no map");
    const board = new Board(
      map,
      [
        line(
          1,
          "Hackers breach a Belgian water utility, systems knocked offline",
        ),
        line(2, "OpenAI launches GPT-6, its newest frontier model"),
      ],
      NOW,
      Number.POSITIVE_INFINITY,
    );
    const data = boardData(board);
    expect(data.outages.map((outage) => [outage.name, outage.family])).toEqual([
      ["Belgium", "cyber"],
    ]);
    expect(data.arcs).toEqual([]);
    expect(data.launches).toEqual([]);
    expect(data.alerts).toEqual([]);
  });
});
