import { describe, expect, it } from "vitest";
import { loadSituations } from "@/config/situations";
import { renderDaily } from "./daily";
import golden from "./daily.fixture.json";

const situations = loadSituations();
const find = (key: string) => {
  const situation = situations.find((s) => s.key === key);
  if (!situation) throw new Error(key);
  return { ...situation, clocks: situation.clocks.slice(0, 1) };
};

const sections = () => [
  {
    situation: find("hormuz"),
    entries: [
      {
        id: 11,
        source: "@a",
        postedAt: new Date("2026-10-05T09:04:00Z"),
        displayText: "Iran launches missiles at Haifa & <Eilat>",
      },
      {
        id: 12,
        source: "@b",
        postedAt: new Date("2026-10-04T23:30:00Z"),
        displayText: "Sirens in Tel Aviv",
      },
    ],
  },
  {
    situation: {
      ...find("ukraine"),
      clocks: [{ label: "KYIV/MOSCOW", tz: "Europe/Kyiv" }],
    },
    entries: [
      {
        id: 13,
        source: "@c",
        postedAt: new Date("2026-10-05T02:15:00Z"),
        displayText: "Russian drones to Kyiv",
      },
    ],
  },
];

const render = (paid: boolean) =>
  renderDaily({
    reader: { unsubscribeToken: "tok123", paid },
    sections: sections(),
    now: new Date("2026-10-05T11:00:00Z"),
    baseURL: "http://example.com",
  });

describe("the Situation Daily email", () => {
  it("matches the shipped email, byte for byte, with the two plans", () => {
    const mail = render(false);
    expect(mail.subject).toBe(golden.none.subject);
    expect(mail.headers["List-Unsubscribe"]).toBe(golden.none.listUnsubscribe);
    expect(mail.text).toBe(golden.none.text);
    expect(mail.html).toBe(golden.none.html);
    expect(mail.text).toContain("$5 a month.");
    expect(mail.text).toContain("Or $50 a year.");
    expect(mail.text).not.toContain("$99");
  });

  it("leaves the plans out for a reader who has paid", () => {
    const mail = render(true);
    expect(mail.text).toBe(golden.paid.text);
    expect(mail.html).toBe(golden.paid.html);
    expect(mail.text).not.toContain("/buy");
  });
});
