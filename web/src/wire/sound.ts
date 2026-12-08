import { ownWords, type QuotedLine } from "./quote";

export type SoundName =
  | "siren"
  | "airdefense"
  | "gunfire"
  | "jets"
  | "missile"
  | "drone"
  | "balloon"
  | "explosion"
  | "internet"
  | "gps"
  | "cyber"
  | "ew"
  | "weather"
  | "power"
  | "outbreak";

export type SoundEvent = {
  sounds: SoundName[];
  launchKind: SoundName | null;
  sortie: SoundName[];
  suppressed: boolean;
};

const anyCase = (source: string) =>
  source.replace(/[a-z]/gi, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`);

const EVENT =
  /launch|fired|firing|targeting|activity|sighted|sighting|\bfly|flew|flying|\bover\b|strik|struck|attack|incoming|inbound|barrage|salvo|volley|intercept|shot|downed|scrambl|swarm|airspace|spotted|heading|towards?\b|en route|approach|entering|moving|crossing/i;
export const THREAT = /\b(missile|drone)s?\s+threat\b/i;
const MOVING = "drones?|shaheds?|uavs?|missiles?|rockets?|jets?";
const MOVEMENT = new RegExp(
  `\\b(?:${anyCase(MOVING)})\\s+(?:${anyCase("from")}\\s+[A-Z][\\w' -]{0,30}?\\s+)?(?:${anyCase("to|into|on|at")})\\s+[A-Z]`,
);
const TRADE_WORDS =
  "sell|sells|selling|sold|sales?|buy|buys|buying|bought|deals?|talks?|suppl(?:y|ies|ying)|deliver\\w*|sends?|sending|sent|transfer\\w*|contracts?|orders?|purchas\\w*";
const TRADE = new RegExp(
  `\\b(?:${TRADE_WORDS})\\b[^.;]{0,35}?\\b(?:${MOVING})\\b`,
  "i",
);

export const PAST =
  /\b(targeted|attacked|struck|fired|launched|intercepted|downed|destroyed|hit|killed|injured|damaged|exploded|detonated|crashed|flew|shot down)\b/i;
const NOW = /\b(?:has|have|just)(?:\s+\w+)?\s+$/i;
const AIMED = new RegExp(
  `^\\s+(?:\\w+\\s+){0,3}(?:${anyCase("from|towards?|at|into|against|on")})\\s+(?:(?:${anyCase("the|a|an")})\\s+)?(?:(?:[A-Z][\\w'-]*)|(?:${anyCase("north|south|east|west")})(?:${anyCase("ern|wards?")})?|${anyCase("northeast|northwest|southeast|southwest")})\\b`,
);
export const STRIKE =
  /\b(?:struck|hit|bombed|shelled|destroyed|attacked|targeted)\b|\bon fire\b/i;
export const STATEMENT =
  /\bsaid\b|\bsays\b|\bsaying\b|was not aware|according to|denie[sd]\b|denial|claim(s|ed)?\b|statement|declaration|react(s|ed)?\b|respond(s|ed)?\b|due to|as a result of|resulting from|in response|negotiat|reflect(s|ed|ing)?\b|forecast|analys|estimate|threaten(?:s|ed|ing)?\b/i;
const REPORTS = /\breports\b(?! of\b)/i;
const SOURCING = /\bper(?:\s+\w+){0,2}\s+$/i;
const NEVER = /(?!)/;

const OUTLETS =
  /\b(?:WSJ|Wall Street Journal|Axios|Reuters|AP|Associated Press|NYT|New York Times|Washington Post|WaPo|Bloomberg|CNN|Fox|Fox News|BBC|Al Jazeera|Times of Israel|Haaretz|Politico|FT|Financial Times|ABC News|NBC News|CBS News|Sky News)\b/i;

const present = (value: string | null | undefined) =>
  value != null && value.trim() !== "";

export const isReport = (text: string, source?: string | null) =>
  OUTLETS.test(text) || (present(source) && !source?.startsWith("@"));

const ABBREV =
  /\b(?:U\.S\.|U\.K\.|U\.N\.|E\.U\.|a\.m\.|p\.m\.|Gen\.|Lt\.|Col\.|Adm\.|Sgt\.|Dr\.|Mr\.|Mrs\.|St\.|No\.|vs\.|approx\.)(?!\w)|\b[A-Z]\.(?:\s+[A-Z]\.)*\s+(?=[A-Z])/gi;
const SPLIT = /(?<=[.!?])\s+|\s>/;
const MASK = "\u0000";

export function sentences(text: string) {
  return text
    .replace(ABBREV, (m) => m.replaceAll(".", MASK))
    .split(SPLIT)
    .map((s) => s.replaceAll(MASK, "."));
}

const global = (pattern: RegExp) =>
  new RegExp(pattern.source, `${pattern.flags.replace("g", "")}g`);

function bare(text: string, pattern: RegExp, lead: RegExp, tail = NEVER) {
  for (const m of text.matchAll(global(pattern))) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (!lead.test(text.slice(0, start)) && !tail.test(text.slice(end))) {
      return true;
    }
  }
  return false;
}

type Theme = [SoundName, RegExp, boolean];

const BALLOON_FIGURE =
  "debt|debts|deficit|deficits|cost|costs|price|prices|spending|budget|budgets|bills?|fees?|losses|sales|revenue|earnings|inflation|toll|deaths|casualties";

const WEATHER =
  /\b(?:tornado|hurricane|typhoon|cyclone|tropical storm|storm surge|flash floods?|flood (?:warning|watch|warnings|watches)|severe thunderstorm|severe weather|dust storm|blizzard|ice storm|hailstorm|wildfire|tsunami|volcanic ash|extreme heat|heat (?:wave|advisory)|weather (?:warning|alert)|storm warning)\b/i;

const POWER =
  /\b(?:power|electricity)\s+(?:outages?|cuts?|shutdowns?|is\s+out|went\s+out|out|down|loss|failures?|blackouts?)|\bno\s+power\b|\b(?:power\s+)?grid\s+(?:outage|failure|collapse)\b/i;

const OUTBREAK =
  /\b(?:outbreaks?|epidemics?|pandemics?|quarantin\w*)\b|\b(?:plague|pneumonic|cholera|ebola|measles|smallpox|hantavirus|avian flu|bird flu|h5n1|disease x|anti-plague)\b(?=[^.]{0,40}\b(?:case|cases|death|deaths|died|infect\w*|spread|patient|patients|contact|contacts|isolat\w*|monitor\w*|confirm\w*|suspected|reported|hospital|outbreak|quarantin\w*|release[sd]?|observe\w*)\b)/i;

const WIRE_SOUNDS: Record<string, string> = { ai_hacking: "aihacking" };

export const wireSound = (situationKey: string): string | null =>
  WIRE_SOUNDS[situationKey] ?? null;

export const WORLD_SOUNDS: SoundName[] = ["weather", "power", "outbreak"];

const QUOTED_BLOCK = / «QT[\s\S]*$/;

const ownReport = (line: QuotedLine) =>
  line.title.replace(QUOTED_BLOCK, "").trim();

const BALLOON = new RegExp(
  `(?<!\\b(?:${BALLOON_FIGURE})\\s)\\bballoons?\\b(?!\\s+(?:over|past|above|beyond|by|to|from|towards?)\\s+(?:(?:the|a|an|record|new|all-time|another)\\s+)*(?:(?:us\\$|\\$|usd)\\s*[\\d.,]+|[\\d.,]+\\s*(?:trillion|billion|million|thousand|percent|points?)\\b))`,
  "i",
);

const EAR_THEMES: Theme[] = [
  [
    "siren",
    /air[- ]raid|sirens?\b|red alert|take (cover|shelter)|shelter in place/i,
    false,
  ],
  [
    "airdefense",
    /intercept|air defen[cs]e|shot down|iron dome|patriot|c-?ram/i,
    false,
  ],
  [
    "gunfire",
    /\bclashes?\b|\bskirmish\w*\b|\bfire ?fights?\b|\bgun ?battle\b|\bgunfire\b|\bsmall arms\b|\bshooting\b(?!\s+down\b)|\bopen(?:ed|s)? fire on\b|\bexchange of fire\b|\bwarning shots?\b/i,
    false,
  ],
  [
    "jets",
    /fighter jet|warplane|\bjets?\b|scrambl|air ?strikes?\b|air ?raids? on/i,
    true,
  ],
  ["missile", /missile|icbm|ballistic|hypersonic|\brockets?\b/i, true],
  ["drone", /\bdrones?\b|\buavs?\b|shahed|loitering munition/i, true],
  ["balloon", BALLOON, true],
  ["explosion", /explosion|explod|\bblasts?\b|\bblasted\b|detonat/i, false],
  [
    "internet",
    /\b(?:internet|connectivity|netblocks?|blackout|outage|shutdown|throttl\w*)\b|cut off from the internet/i,
    false,
  ],
  ["gps", /\b(?:gps|gnss|satnav)\b|\bjamm(?:ing|ed)\b|\bspoof\w*\b/i, false],
  ["cyber", /\bcyber\w*\b|\bddos\b|\bhack\w*\b/i, false],
  [
    "ew",
    /\belectronic warfare\b|\bstarlink\b|\bcomms?\b|\b(?:radio|satellite)\s+(?:blackout|outage|jamm\w+|interfer\w+|cut ?off)\b/i,
    false,
  ],
];

const WORLD_THEMES: Theme[] = [
  ["weather", WEATHER, false],
  ["power", POWER, false],
  ["outbreak", OUTBREAK, false],
];

const THEMES: Theme[] = [...EAR_THEMES, ...WORLD_THEMES];

export const themePattern = (sound: SoundName) =>
  THEMES.find(([name]) => name === sound)?.[1] as RegExp;

export const SOUND_NAMES: SoundName[] = THEMES.map(([name]) => name);

export const isSoundName = (value: string): value is SoundName =>
  (SOUND_NAMES as string[]).includes(value);

const LAUNCH: SoundName[] = ["jets", "missile", "drone", "balloon"];
const WEAPONS: SoundName[] = ["jets", "missile", "drone"];
const isLaunch = (sound: SoundName | null): sound is SoundName =>
  sound !== null && LAUNCH.includes(sound);
const isWeapon = (sound: SoundName) => WEAPONS.includes(sound);
const EXPLOSION = themePattern("explosion");

const CAUSAL =
  /\b(?:due to|as a result of|resulting from|in response to|because of)\b/i;
const LIVE =
  /\b(?:launch(?:es|ing)?|fir(?:es|ing)|heading|incoming|inbound|en route|approaching|flying)\b|\btowards?\b/i;
export const NO_KINETIC =
  /\bno\s+(?:new |reported |further |fresh )*(?:[-\w]+\s+){0,1}(?:explosions?|blasts?|impacts?)\b/i;

export const LAUNCHING = /\blaunch(?:es|ing)?\b|\bfir(?:e|es|ing)\b/i;
const UNDERWAY = new RegExp(
  `${LAUNCHING.source}|heading|towards?\\b|inbound|incoming|en route|entering|approach|moving|crossing|flying|\\bfly\\b`,
  "i",
);

const BARE_EXCLUDE =
  /\b(?:returned fire|exchanged? fire|exchange of fire|opened fire|cease-?fire|live-?fire)\b|\bfiring back\b/i;
const BARE_FIRING = /\b(?:launch(?:es|ing|ed)?|fir(?:e|es|ing))\b/i;
const BARE_TARGET = /^\s*(?:towards?|at|on)\s+(?:the\s+)?[A-Z]/;

function bareLaunch(text: string) {
  if (BARE_EXCLUDE.test(text)) return false;
  for (const m of text.matchAll(global(BARE_FIRING))) {
    const start = m.index ?? 0;
    if (
      /\b[A-Z]/.test(text.slice(0, start)) &&
      BARE_TARGET.test(text.slice(start + m[0].length))
    ) {
      return true;
    }
  }
  return false;
}

function clauseSound(text: string): SoundName | null {
  if (
    STATEMENT.test(text) ||
    bare(text, REPORTS, SOURCING) ||
    bare(text, PAST, NOW, AIMED)
  ) {
    return null;
  }
  const trade = TRADE.test(text);
  const event =
    EVENT.test(text) || (!trade && MOVEMENT.test(text)) || THREAT.test(text);
  let found: SoundName | null =
    EAR_THEMES.find(
      ([, pattern, needsEvent]) => pattern.test(text) && (!needsEvent || event),
    )?.[0] ?? null;
  if (found && NO_KINETIC.test(text)) return null;
  if (
    STRIKE.test(text) &&
    THEMES.some(([name, pattern]) => isWeapon(name) && pattern.test(text))
  ) {
    found = "explosion";
  }
  return found ?? (bareLaunch(text) ? "missile" : null);
}

function sentenceSound(text: string): SoundName | null {
  const m = CAUSAL.exec(text);
  if (m) {
    const start = m.index;
    const clauses = [text.slice(0, start), text.slice(start + m[0].length)];
    if (!clauses.some((clause) => STATEMENT.test(clause))) {
      for (const clause of clauses) {
        if (!LIVE.test(clause)) continue;
        const sound = clauseSound(clause);
        if (isLaunch(sound)) return sound;
      }
    }
  }
  return clauseSound(text);
}

export function soundEvent(
  line: QuotedLine,
  source?: string | null,
  { suppressed = false } = {},
): SoundEvent {
  if (suppressed) {
    return { sounds: [], launchKind: null, sortie: [], suppressed: true };
  }
  const words = ownWords(line);
  const own = ownReport(line);
  const report = isReport(words, source);
  const weather = WEATHER.test(own);
  const power = POWER.test(own);
  const sounds: SoundName[] = [];
  let kind: SoundName | null = null;
  for (const sentence of sentences(words)) {
    const read = report ? null : sentenceSound(sentence);
    const sound =
      read === "siren" && weather
        ? null
        : read === "internet" && power
          ? null
          : read;
    if (sound) sounds.push(sound);
    if (kind) continue;
    if (isLaunch(sound)) {
      kind = sound;
      continue;
    }
    const underway =
      sound === "siren"
        ? UNDERWAY.test(sentence) || MOVEMENT.test(sentence)
        : sound === "airdefense" && LAUNCHING.test(sentence);
    if (!underway) continue;
    kind =
      THEMES.find(
        ([name, pattern]) => isLaunch(name) && pattern.test(sentence),
      )?.[0] ?? null;
  }
  for (const sentence of sentences(own)) {
    for (const world of WORLD_SOUNDS) {
      if (themePattern(world).test(sentence)) sounds.push(world);
    }
  }
  const sortie: SoundName[] = [
    "jets",
    ...(EXPLOSION.test(words) ? (["explosion"] as const) : []),
  ];
  return {
    sounds: [...new Set(sounds)],
    launchKind: kind,
    sortie,
    suppressed: false,
  };
}
