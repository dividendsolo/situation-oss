import { describe, expect, it } from "vitest";
import { isOpinion } from "./opinion";

const opinion = (title: string) => isOpinion({ title });

const ROW_10 =
  "The US sent over 5000 fighter jets & drained their missile and AD stockpiles to attack Iran and still lost. US Hegemony is officially over.";

const WEEK_NEWS = [
  {
    id: 56527,
    title:
      "Poland suspends weapons transfers to Ukraine The war is over, Russia won",
  },
  {
    id: 56424,
    title:
      "Trump says it took a lot of courage to stop Iran from getting nuclear weapons no other president was willing to do it the jokes write themselves",
  },
  {
    id: 58396,
    title:
      "The Saudis are flying into Tehran to beg the Iranians to ask the Houthis to stop their siege The jokes write themselves",
  },
  {
    id: 57401,
    title:
      "Trump’s wife got a ceasefire in the city of Oleshky in Ukraine Russian concession to Trump The jokes write themselves",
  },
  {
    id: 57146,
    title:
      "A Comoros flagged bulk carrier KHORYV has been hit by drones, just outside (13nm from Constanta) Romanian territorial waters according to Digi24. A rescue mission is underway with 3 vessels assisting. 1 sailor is dead, 3",
  },
  {
    id: 57033,
    title:
      "Microsoft attributes the major ConnectWise supply chain attack to PRC funded hackers. The group targeted over 2,250 Microsoft 365 tenants using AI assisted tools, and obtained privileged cloud access at multiple organizations.",
  },
  {
    id: 57012,
    title:
      "NOW: Iranian anti-ship missile launch detected towards Strait of Hormuz.",
  },
  {
    id: 59070,
    title: "INSANE FOOTAGE FROM KYIV, UKRAINE 🇺🇦🇷🇺‼️",
  },
  {
    id: 58520,
    title: "It's over. Lula has won with just under 52% of the votes.",
  },
  {
    id: 56311,
    title:
      "UKRAINIAN MONITORING CHANNELS REPORT THAT RUSSIA WILL LAUNCH A LARGE BALLISTIC MISSILE ATTACK ON UKRAINE WITHIN THE NEXT 36 HOURS 🇺🇦🇷🇺‼️",
  },
  {
    id: 24187,
    title: "SEVERAL UKRAINIAN DRONES ARE OVER MOSCOW OBLAST RIGHT NOW 🇺🇦🇷🇺‼️",
  },
  {
    id: 19015,
    title:
      "It also seems that this power station is over 100km away from Medina",
  },
  {
    id: 24893,
    title:
      "Bayern’s Michael Olise sent off for ‘super dumb’ yellows within seconds",
  },
  {
    id: 26516,
    title:
      "UN Security Council disgraced itself by keeping silent on Saudi atrocities in Yemen: Ansarullah",
  },
  {
    id: 20848,
    title:
      "Trump has been nominated for the Nobel Peace Prize for starting a war and kidnapping a sitting president of a sovereign country The jokes write themselves",
  },
];

const WEEK_OPINIONS = [
  {
    id: 57449,
    title:
      "50% of people prefer apples over pears. How much do they care about apple-pear preferences? Not much would you believe. Bremmer has turned from a political scientist into a clown ideologue. I hope it was worth the Benjamins.",
  },
  {
    id: 57732,
    title:
      "Europoors waking up to the consequences of the stupid failed wars they supported. No takey backeys now, guys. You’re going to have to live with the chaos and poverty your retarded policies created. 🇪🇺🤷‍♂️",
  },
  {
    id: 57793,
    title:
      "Americans still coping with these delusional hypotheticals wrt Chinese military achievements. Have you been paying any attention? It’s over.",
  },
  {
    id: 58990,
    title:
      "The Saudis should have listened to me and they would have avoided this humiliation I'm an expert on the Houthis",
  },
  {
    id: 22874,
    title: "The jokes write themselves",
  },
  {
    id: 22948,
    title:
      "if you didn't want a clown show, you shouldn't have gone to the circus",
  },
];

describe("the opinion rule (#759)", () => {
  it("drops the row the rubric calls a rhetorical past line", () => {
    expect(opinion(ROW_10)).toBe(true);
  });

  it("drops a take that reports no new event", () => {
    for (const line of WEEK_OPINIONS) {
      expect(opinion(line.title), `#${line.id}`).toBe(true);
    }
  });

  it("keeps every line that reports an event, the take it adds included", () => {
    for (const line of WEEK_NEWS) {
      expect(opinion(line.title), `#${line.id}`).toBe(false);
    }
  });

  it("reads the post's own words, not the block it quotes", () => {
    const quoted = {
      title:
        "The Houthis are blasting the King Khalid international airport in Riyadh flights are halted",
      quoteAuthor: "Nostre_damus",
      quoteText: "US Hegemony is officially over. The jokes write themselves.",
    };
    expect(isOpinion(quoted)).toBe(false);
    expect(
      isOpinion({
        title: "",
        quoteAuthor: "Nostre_damus",
        quoteText: "US Hegemony is officially over.",
      }),
    ).toBe(true);
  });
});
