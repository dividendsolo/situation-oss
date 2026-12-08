export const GODSVIEW_PRICING = "https://godsviewai.com/pricing";
export const GODSVIEW_TRUSTMRR = "https://trustmrr.com/startup/godsviewai";
export const GODSVIEW_CHECKED = "2026-11-12";

export type VsFact = {
  claim: string;
  source: string;
  sourceName: string;
  checked: string;
};

export type VsCost = { plan: string; situation: string; competitor: string };

export type VsPage = {
  path: string;
  link: string;
  competitor: string;
  bar: string;
  title: string;
  description: string;
  heading: string;
  lead: string;
  costs: VsCost[];
  costsNote: string;
  theirs: string[];
  ours: string[];
  facts: VsFact[];
  factsHeading: string;
  checkedNote: string[];
  close: string;
};

const GODSVIEW_FACTS: VsFact[] = [
  {
    claim:
      "Free: the live map, the world feed, flight tracking and the city pages, with banner ads and a pause after 30 minutes of live viewing.",
    source: GODSVIEW_PRICING,
    sourceName: "GodsView AI pricing",
    checked: GODSVIEW_CHECKED,
  },
  {
    claim:
      "Plus: $10.99 a month or $99.99 a year, with no ads, no time limit, alerts, military aircraft, live cameras, weather radar and advanced 3D.",
    source: GODSVIEW_PRICING,
    sourceName: "GodsView AI pricing",
    checked: GODSVIEW_CHECKED,
  },
  {
    claim:
      "Pro: $129.99 a month or $1,499.99 a year, with saved boards, GodsView Fusion detections every 3 minutes, an AI agent and analyst exports.",
    source: GODSVIEW_PRICING,
    sourceName: "GodsView AI pricing",
    checked: GODSVIEW_CHECKED,
  },
  {
    claim:
      "Enterprise: private workspaces with an API and an MCP server, free for a 30-day pilot.",
    source: GODSVIEW_PRICING,
    sourceName: "GodsView AI pricing",
    checked: GODSVIEW_CHECKED,
  },
  {
    claim:
      "Payment runs through Stripe, and a plan covers the iPhone and Android apps on the same account.",
    source: GODSVIEW_PRICING,
    sourceName: "GodsView AI pricing",
    checked: GODSVIEW_CHECKED,
  },
  {
    claim:
      "Its reported money: $3,761 MRR, 322 active subscriptions, $10,235 of revenue all time and 142,397 visitors in the last 30 days.",
    source: GODSVIEW_TRUSTMRR,
    sourceName: "TrustMRR",
    checked: GODSVIEW_CHECKED,
  },
  {
    claim:
      "Founded on 2024-08-11 in Canada by Jijo John (@jijojohnz on X), a live globe of flights, ships, satellites and more.",
    source: GODSVIEW_TRUSTMRR,
    sourceName: "TrustMRR",
    checked: GODSVIEW_CHECKED,
  },
];

export const GODSVIEW_AI: VsPage = {
  path: "/vs/godsview-ai",
  link: "SITUATION VS GODSVIEW AI",
  competitor: "GodsView AI",
  bar: "SITUATION // VS GODSVIEW AI // SOURCES CHECKED 2026-11-12",
  title: "Situation vs GodsView AI: the live maps compared · Situation",
  description:
    "GodsView AI is a globe of flights, ships and satellites from $10.99 a month. Situation is one live map of the world's wars and crises, with the wire, from $5.",
  heading: "Situation vs GodsView AI",
  lead: `GodsView AI is a live globe of flights, ships, satellites and cameras, free to start and $10.99 a month with no ads. Situation is one live map of the world's wars and crises, with the wire that reported each event beside it, for $5 a month. If you want to track a flight, GodsView AI is the better tool. If you want to know what is happening, in one look, this is the one you want.`,
  costs: [
    {
      plan: "Free",
      situation: "The desk, one hour behind, no account",
      competitor: "The live map, with ads and a 30-minute limit",
    },
    {
      plan: "Monthly",
      situation: "$5",
      competitor: "$10.99 (Plus)",
    },
    {
      plan: "Yearly",
      situation: "$50",
      competitor: "$99.99 (Plus)",
    },
    {
      plan: "Top plan",
      situation: "The same desk, live, with the map and the wire",
      competitor: "$129.99 a month (Pro), for the analyst tools",
    },
  ],
  costsNote:
    "GodsView AI's prices are theirs: we read them from godsviewai.com/pricing on 2026-11-12, and you should check that page before you decide. Situation's prices are on this site. The free week starts at your first sign-in and needs no card.",
  theirs: [
    "A globe with flights, ships, satellites, earthquakes, wildfires, live cameras, weather radar and GPS jamming on it. Situation draws none of that.",
    "The top plan is an analyst's desk: saved boards, exports, a Fusion feed of detections every 3 minutes, and an AI agent with its own tools.",
    "Phone apps for iPhone and Android, on the same account.",
    "322 subscriptions and 142,397 visitors in the last 30 days (TrustMRR, 2026-11-12). People pay to watch the world, which is a good sign for both of us.",
  ],
  ours: [
    "Easier, which is the point: one screen, every situation side by side, each with its wire, the map, the live streams and the prices.",
    "Cheaper: $5 a month against $10.99, or $50 a year.",
    "It reports. Every line names its source and its age, and each kind of event has its own sound as it lands.",
    "A guest reads the desk one hour behind with no account at all, and an agent reads the wire, the map's events and the stories over MCP.",
  ],
  facts: GODSVIEW_FACTS,
  factsHeading: "GodsView AI, as we read it",
  checkedNote: [
    "Every GodsView AI line above comes from godsviewai.com/pricing or trustmrr.com/startup/godsviewai, read on 2026-11-12.",
    'The domain godsview.ai does not resolve: Cloudflare\'s resolver answers "no reachable authority" for it on 2026-11-12, so godsviewai.com is the site we checked.',
    "TrustMRR reads GodsView's revenue from the company's own Stripe key, and its last sync was 2026-11-05, so those money numbers are a week old.",
    "We read the pages; we did not buy a plan. Judge the tool itself on the job you have.",
  ],
  close:
    "The desk is free to open, one hour behind. Put in an email and it goes live for 7 days, no card. Then $5 a month, or $50 a year.",
};

export const VS_PAGES: VsPage[] = [GODSVIEW_AI];
