import { describe, expect, it } from "vitest";
import { quotedLine } from "@/test/quoted-line";
import { SOUND_NAMES, soundEvent, themePattern, WORLD_SOUNDS } from "./sound";
import fixture from "./sound.fixture.json";

type Reading = [string, string | null, string];
type Row = [string, Reading, Reading, Reading];

const SOURCES = [null, "@a", "Al Jazeera"];

describe("the ear", () => {
  it("reads every line from the Rails tests the way Rails reads it, apart from the three world sounds #757 adds", () => {
    const misses = (fixture as Row[]).flatMap(([text, ...readings]) =>
      readings.flatMap(([sounds, launchKind, sortie], i) => {
        const event = soundEvent(quotedLine(text), SOURCES[i]);
        const got: Reading = [
          event.sounds
            .filter((sound) => !WORLD_SOUNDS.includes(sound))
            .join(" "),
          event.launchKind,
          event.sortie.join(" "),
        ];
        return JSON.stringify(got) ===
          JSON.stringify([sounds, launchKind, sortie])
          ? []
          : [
              {
                text,
                source: SOURCES[i],
                want: [sounds, launchKind, sortie],
                got,
              },
            ];
      }),
    );
    expect(misses).toEqual([]);
  });

  it("hears a launch, and plays nothing for a report", () => {
    expect(
      soundEvent({ title: "Russian Shahed drones to Dnipro, Ukraine" }).sounds,
    ).toEqual(["drone"]);
    expect(
      soundEvent({ title: "Iran fires missiles at Bahrain - WSJ" }).sounds,
    ).toEqual([]);
    expect(
      soundEvent(
        { title: "Police bodycam captures Russian missile strike on Kyiv" },
        "BBC World",
      ).sounds,
    ).toEqual([]);
  });

  it("hears balloons as their own launch kind", () => {
    const event = soundEvent({
      title: "Ukraine launches balloons towards Moscow",
    });
    expect(event.sounds).toEqual(["balloon"]);
    expect(event.launchKind).toBe("balloon");
  });

  it("hears a single balloon over a place, and the plural the same", () => {
    expect(soundEvent({ title: "Balloons over Moscow" }).sounds).toEqual([
      "balloon",
    ]);
    expect(
      soundEvent({ title: "A balloon is flying over Belgorod" }).sounds,
    ).toEqual(["balloon"]);
    expect(
      soundEvent({ title: "A balloon is flying over Belgorod" }).launchKind,
    ).toBe("balloon");
  });

  it("keeps the finance verb silent, where a figure balloons and no aircraft does", () => {
    const climbs = [
      "US debt balloons over $38 trillion",
      "Debt balloons past $38T, heading towards $40T",
      "The deficit balloons to $2.1 trillion",
      "Costs balloon by 12 percent",
    ];
    const heard = climbs.map((title) => [
      title,
      soundEvent({ title }).sounds,
      soundEvent({ title }).launchKind,
    ]);
    expect(heard).toEqual(climbs.map((title) => [title, [], null]));
  });

  it("hears a weapon sold, dealt or delivered as trade, and still hears a launch beside the trade words", () => {
    const trade = [
      "Russia to sell more high tech missiles to Iran BRICS stick together",
      "JUST IN: \u{1f1f7}\u{1f1fa}\u{1f1ee}\u{1f1f7} Russia in talks to sell advanced missiles to Iran.",
      "Iran and Russia are in talks over a deal to send S-400 advanced air defence systems to Tehran, reports The Telegraph.",
    ];
    expect(
      trade.map((title) => [
        title,
        soundEvent({ title }, "@a").sounds,
        soundEvent({ title }, "@a").launchKind,
      ]),
    ).toEqual(trade.map((title) => [title, [], null]));
    expect(
      soundEvent(
        {
          title: "Iran launches missiles at Israel as the arms deal collapses",
        },
        "@a",
      ),
    ).toMatchObject({ sounds: ["missile"], launchKind: "missile" });
  });

  it("still hears the aircraft when a number sits beside it", () => {
    expect(
      soundEvent({ title: "Balloons over 3 Russian regions" }).launchKind,
    ).toBe("balloon");
  });

  it("still hears the weapon first when a line names one beside a balloon", () => {
    expect(
      soundEvent({ title: "Russia launches drones and balloons at Kyiv" })
        .sounds,
    ).toEqual(["drone"]);
  });

  it("carries the balloon theme for both spellings the wire uses", () => {
    expect(SOUND_NAMES).toContain("balloon");
    expect(themePattern("balloon").test("balloons")).toBe(true);
    expect(themePattern("balloon").test("balloon")).toBe(true);
  });

  it("keeps a report of balloons silent", () => {
    expect(
      soundEvent({ title: "Balloons over Moscow" }, "Reuters").sounds,
    ).toEqual([]);
    expect(
      soundEvent({
        title:
          "Moscow is being attacked by balloons: Ukraine has launched a large-scale campaign to block Russian airspace.",
      }).sounds,
    ).toEqual([]);
  });

  it("is silent for a line with media", () => {
    expect(
      soundEvent({ title: "Iran launches missiles at Israel" }, "@a", {
        suppressed: true,
      }),
    ).toMatchObject({ sounds: [], suppressed: true });
  });
});

describe("the three specialty sounds (#757)", () => {
  const LINES: [string, string, string][] = [
    [
      "BREAKING: 🚨 Confirmed TORNADO on the ground in Screven County, Georgia. TAKE COVER IMMEDIATELY..",
      "@911NewsBreaks",
      "weather",
    ],
    [
      "Power outage in Kish Island Hormozgan Province, Iran [Delayed Post via FromIran · 120-second delay]",
      "@hey_itsmyturn",
      "power",
    ],
    [
      "The White House is monitoring the lab plague outbreak in Irkutsk, Russia, Axios reports.",
      "@Conflict_Radar",
      "outbreak",
    ],
  ];

  it("hears a weather warning, a power outage and an outbreak as their own sounds", () => {
    for (const [title, source, sound] of LINES) {
      expect(soundEvent({ title }, source).sounds, title).toEqual([sound]);
    }
  });

  it("takes the weather warning off the air raid siren and the power outage off the internet sound", () => {
    expect(
      soundEvent({
        title:
          "BREAKING: Confirmed TORNADO on the ground in Screven County, Georgia. TAKE COVER IMMEDIATELY..",
      }).sounds,
    ).toEqual(["weather"]);
    expect(
      soundEvent({ title: "Power outage in Kish Island, Iran" }, "@a").sounds,
    ).toEqual(["power"]);
    expect(
      soundEvent({ title: "Internet outage across Iran" }, "@a").sounds,
    ).toEqual(["internet"]);
    expect(
      soundEvent({ title: "GPS jamming over the Persian Gulf" }, "@a").sounds,
    ).toEqual(["gps"]);
  });

  it("leaves the air raid siren on an air raid alert", () => {
    expect(
      soundEvent({
        title: "NEW AIR RAID ALERT IN KYIV, UKRAINE EXPLOSIONS HEARD IN LUTSK",
      }).sounds,
    ).toEqual(["siren"]);
  });

  it("reads a tornado warning the weather situation carries, and a plague line the plague map draws", () => {
    expect(SOUND_NAMES).toContain("weather");
    expect(SOUND_NAMES).toContain("power");
    expect(SOUND_NAMES).toContain("outbreak");
    expect(themePattern("weather").test("Tornado warning")).toBe(true);
    expect(themePattern("power").test("power outage")).toBe(true);
    expect(themePattern("outbreak").test("plague outbreak")).toBe(true);
  });

  it("still keeps its own reading of a line that carries a weapon", () => {
    expect(
      soundEvent({
        title: "Russian drones towards Kyiv as a plague outbreak spreads",
      }).sounds,
    ).toEqual(["drone", "outbreak"]);
  });

  it("leaves a quoted block out of it, so a quoted plague line sounds nothing", () => {
    expect(
      soundEvent(
        {
          title:
            "This sounds familiar, was Bill Gates in attendance? «QT @Polymarket: BREAKING: Director of Russia’s Irkutsk anti-plague institute reportedly attended a China exercise simulating imported plague & “Disease X” just weeks before an employee died from unexpected illness.»",
        },
        "@nostre_damus",
      ).sounds,
    ).toEqual([]);
  });

  it("sounds a bare quote by the words it carries, which are none of its own", () => {
    expect(soundEvent({ title: "" }, "@a").sounds).toEqual([]);
  });
});
