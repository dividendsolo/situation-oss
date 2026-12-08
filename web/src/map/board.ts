import { type LlmReading, lineEvent } from "@/wire/classifier";
import { ownWords, type QuotedLine, storedTitle } from "@/wire/quote";
import {
  isReport,
  LAUNCHING,
  NO_KINETIC,
  PAST,
  type SoundEvent,
  type SoundName,
  STATEMENT,
  STRIKE,
  sentences,
  THREAT,
  themePattern,
} from "@/wire/sound";
import { countryOutline } from "./countries";
import { closedRing } from "./ring";
import {
  crc32,
  escapeRegex,
  type Found,
  matchFrom,
  maxBy,
  RubyRandom,
  rubyRound,
  rubySplit,
  scan,
  slice,
  wordsPattern,
} from "./ruby";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const KINETIC =
  /\b(missiles?|drones?|uavs?|shahed|strikes?|airstrikes?|explosions?|blasts?|blasting|air defen[cs]e|intercepts?|intercepted|attacks?|attacked|shelling|artillery|rockets?|jets?|bombs?|bombing|launch|launched|launching|fired|firing|shot down|shoots? down|struck|warheads?|sirens?|air raids?|alerts?|alarms?)\b/i;
const IMPACT =
  /\b(explosions?|blasts?|blasting|struck|hit|bombed|bombing|shelled|shelling|airstrikes?|strikes?|attacks?|attacked|targeted|intercepted|impacts?|destroyed)\b/i;
const LOOKBACK =
  /\b(funeral|martyrs?|hospital|analysis|investigat\w*|review(?:ing|ed)?|confirms?|confirmed|visits?|visited|reporting from|footage|images? (?:from|of)|aftermath|wedding|Telegram|two nights ago|yesterday|last (?:night|week)|days? ago|previously undisclosed|over the weekend|after weekend|has yet to acknowledge|has not acknowledged|earlier this week|bodycam|dashcam|captures|caught on camera|video shows|footage shows|moment of|reported)\b|\bwatch\s*:/i;
const DAY_NAME =
  /\bon (monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;
const REACH = 80;
const LIST_SEP = /^\s*(?:(?:,\s*)*(?:\band\b|&)(?:\s*,[\s,]*)?|[,/]\s*)/i;
const ALERT =
  /\b(alerts?|alarm|warning|warned|expected|imminent|tonight|threaten(?:s|ed|ing)?|may|could|might|not to|asked|urged|urges|announc(?:es|ed|ing))\b/i;

const AIRSPACE = /\b(airspace|air space|flights?|no-?fly)\b/i;
const SHUT =
  /\b(closed?|closes|closing|closure|shut|no-?fly|grounded|suspend\w*|halt\w*|cancel\w*)\b/i;
const RESTRICTED =
  /\b(restrict\w*|on hold|divert\w*|limit\w*|rerout\w*|partial\w*|some flights|delay\w*)\b/i;
const CLOSED = new RegExp(`(?:${SHUT.source})|(?:${RESTRICTED.source})`, "i");
const REOPENED = /\b(reopen\w*|resum\w*|lifted)\b/i;
const VESSEL_COUNT =
  /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b\s+(?:[\w'-]+\s+){0,2}\b(vessels?|ships?|tankers?|boats?|destroyers?|carriers?|warships?)\b/i;
const MAX_VESSEL = 6;
const NUMBER_WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];

export const CLOSURE = 24 * HOUR;

const CYBER =
  /\b(cyber ?attack|cyberattack|hack(?:ed|ers|ing)?|ddos|ransomware|malware|wiper|breach|data leak|intrusion)\b/i;

export type Family = "internet" | "gps" | "cyber" | "ew" | "power";

export const readsFamily = (family: Family, line: QuotedLine) => {
  const words = FAMILIES.find(([name]) => name === family)?.[1];
  if (!words) return false;
  const title = storedTitle(line);
  return (
    words.subject.test(title) &&
    (words.down.test(title) || words.restored.test(title))
  );
};
const FAMILIES: [
  Family,
  { subject: RegExp; down: RegExp; restored: RegExp },
][] = [
  [
    "internet",
    {
      subject:
        /\b(internet|connectivity|netblocks|online access|mobile data|web access)\b/i,
      down: /\b(blackout|shutdown|shut ?down|cut ?off|outage|offline|throttl\w*|slowed|degraded|restricted)\b/i,
      restored: /\b(restored|back online|returning|lifted)\b/i,
    },
  ],
  [
    "gps",
    {
      subject: /\b(gps|gnss|navigation|satnav)\b/i,
      down: /\b(jamm\w*|spoof\w*|interference|disrupt\w*)\b/i,
      restored: /\b(restored|cleared|normal)\b/i,
    },
  ],
  [
    "cyber",
    {
      subject: CYBER,
      down: CYBER,
      restored: /\b(restored|back online|recovered)\b/i,
    },
  ],
  [
    "ew",
    {
      subject:
        /\b(electronic warfare|\bew\b|starlink|satellite|radar|communications|comms)\b/i,
      down: /\b(jamm\w*|outage|down|shut ?down|cut|disrupt\w*|offline)\b/i,
      restored: /\b(restored|back online|back up)\b/i,
    },
  ],
  [
    "power",
    {
      subject: /\b(power|electricity|grid)\b/i,
      down: /\b(outages?|cut|cuts|shut ?down|shutdowns?|down|blackouts?|brownouts?|loss|failures?|failed)\b/i,
      restored: /\b(restored|back on|returned|resumed|normal)\b/i,
    },
  ],
];

export const FAMILY_NAMES: Family[] = FAMILIES.map(([name]) => name);

const FLASH = 15 * MINUTE;
const DIM = HOUR;
const LINGER = 24 * HOUR;
const HEAT_WINDOW = 7 * DAY;
const HEAT_FLOOR = 0.15;
export const ROWS_SHOWN = 40;

const FIRING =
  /\b(air ?strikes?|launch(?:ing|ed|es)?|fir(?:ing|ed|es)|missiles?|drones?|rockets?|ballistic|strik(?:ing|es?)|attack(?:ing|s|ed)?|shelling|bomb(?:ing|s|ed)?)\b/i;
const LAUNCH_WORD = /\b(?:launch(?:es|ing|ed)?|fires|fired|firing)\b/i;
const BALLOON = themePattern("balloon");
const TOWARDS =
  /\b(?:at|to|toward|towards|on|into|against|in|near|entering|over)\b/i;
const PAST_STRIKE =
  /\b(?:carried out|conducted|mounted|launched)\s+(?:[\w-]+\s+){0,3}(?:air ?strikes?|strikes?|raids?)\b|\b(?:struck|bombed)\b/i;
const AIR_FORCE =
  /\bair ?force\b|\bjets\b|\bwarplanes\b|\bair ?strikes?\b|\bair raids?\b/i;
const FORECAST =
  /\b(wait(?:s|ing)? for|will|about to|poised to|set to|expected to|expects?|expecting|planned|planning|ahead of|in case of|announc(?:es|ed|ing)|to (?:launch|strike|attack|fire|retake))\b/i;
const NEGATION =
  /\b(denie[sd]|deny|denial|not aware|no (?:new |reported |further |fresh )*(?:[\w.-]+ ){0,2}(?:attack|strike|missile|launch)e?s?|prepar(?:ing|es|ed)|warn(?:s|ed|ing)?|threaten(?:s|ed|ing)?|threats|would|could|may|might|plans? to|vows?|ready to|fears? of|if|shot down|shoots? down|shooting down|downed|intercept\w*|WTI|Brent|crude|bbl|per gallon)\b/i;
const HYPOTHETICAL =
  /\b(would|could|might|if|unrealistic|impossible|not|no|never)\b/i;
const FROM_BEFORE = /\bfrom\s+$/i;
const FROM = /\bfrom\s+(?:the\s+)?/i;
const CASUALTIES = /\b(?:kill|injur|wound)(?:s|ed|ing)?\b/i;
const CLUSTER = /\bcluster\b/i;

const CAPITALIZED_RUN = /\b[A-Z][\w'-]*(?:\s+[A-Z][\w'-]*)*\b/;
const COUNTRY_NAMES =
  /^(?:Afghanistan|Albania|Algeria|Angola|Argentina|Armenia|Australia|Austria|Azerbaijan|Bahrain|Bangladesh|Belarus|Belgium|Benin|Bolivia|Bosnia|Botswana|Brazil|Brunei|Bulgaria|Burkina|Burma|Burundi|Cambodia|Cameroon|Canada|Chad|Chile|China|Colombia|Comoros|Congo|Costa Rica|Croatia|Cuba|Cyprus|Czech|Denmark|Djibouti|Dominican|Ecuador|Egypt|El Salvador|Equatorial Guinea|Eritrea|Estonia|Eswatini|Ethiopia|Fiji|Finland|France|Gabon|Gambia|Georgia|Germany|Ghana|Greece|Guatemala|Guinea|Guyana|Haiti|Honduras|Hungary|Iceland|India|Indonesia|Iran|Iraq|Ireland|Israel|Italy|Ivory Coast|Jamaica|Japan|Jordan|Kazakhstan|Kenya|Kuwait|Kyrgyzstan|Laos|Latvia|Lebanon|Lesotho|Liberia|Libya|Lithuania|Luxembourg|Madagascar|Malawi|Malaysia|Maldives|Mali|Malta|Mauritania|Mauritius|Mexico|Moldova|Mongolia|Montenegro|Morocco|Mozambique|Myanmar|Namibia|Nepal|Netherlands|New Zealand|Nicaragua|Niger|Nigeria|North Korea|North Macedonia|Norway|Oman|Pakistan|Palestine|Panama|Papua New Guinea|Paraguay|Peru|Philippines|Poland|Portugal|Qatar|Romania|Russia|Rwanda|Saudi Arabia|Senegal|Serbia|Seychelles|Sierra Leone|Singapore|Slovakia|Slovenia|Somalia|South Africa|South Korea|South Sudan|Spain|Sri Lanka|Sudan|Suriname|Sweden|Switzerland|Syria|Taiwan|Tajikistan|Tanzania|Thailand|Timor-Leste|Togo|Trinidad|Tunisia|Turkey|Turkmenistan|Uganda|Ukraine|UAE|United Arab Emirates|United Kingdom|UK|United States|Uruguay|Uzbekistan|Vanuatu|Vatican|Venezuela|Vietnam|Yemen|Zambia|Zimbabwe)$/i;
const STOP_WORDS =
  /^(?:The|US|U\.S\.|UN|U\.N\.|NATO|ST|St|Sr|Jr|January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|From|In|At|To|On|A|An|And|Or|Of|Their|There|This|That|These|Those|It|Its|After|Before|During|Over|Under|With|Without|For|By|Via|As|Than|Then|Now|Here|Where|What|When|Why|How|All|Each|Every|Both|Few|Many|Several|Some|Any|No|Not|Only|Just|Also|Very)$/i;

const matchAt = (text: string, pattern: RegExp, at: number) => {
  const re = new RegExp(
    pattern.source.replace(/^\^/, ""),
    `${pattern.flags.replace(/[gy]/g, "")}y`,
  );
  re.lastIndex = at;
  const m = re.exec(text);
  return m
    ? {
        index: m.index,
        end: m.index + m[0].length,
        text: m[0],
        groups: Array.from(m),
      }
    : null;
};

const launchFroms = (rest: string) =>
  scan(rest.slice(0, matchFrom(rest, CASUALTIES)?.index ?? rest.length), FROM);

const withinReach = (text: string, from: number) => {
  const end = from + REACH;
  const head = text.slice(from, end);
  if (!/[\w'-]$/.test(head)) return head;
  return head + (/^[\w'-]*/.exec(text.slice(end))?.[0] ?? "");
};

const listCandidates = (tail: string) => {
  const items: string[] = [];
  let at = 0;
  for (;;) {
    at += matchAt(tail, /^\s+/, at)?.text.length ?? 0;
    at += matchAt(tail, /^(?:a|an|the)\s+/i, at)?.text.length ?? 0;
    const run = matchAt(tail, CAPITALIZED_RUN, at);
    if (!run) break;
    items.push(run.text);
    at = run.end;
    const sep = matchAt(tail, LIST_SEP, at);
    if (!sep || tail.slice(sep.end) === "") break;
    at = sep.end;
  }
  return items.length > 0 ? items : null;
};

export function isLookback(title: string) {
  return LOOKBACK.test(title) || (DAY_NAME.test(title) && PAST.test(title));
}

export function isForecast(title: string, at: number) {
  const lead = rubySplit(title.slice(0, at), /(?<=[.!?])\s/).at(-1) ?? "";
  const tail = lead.length >= REACH ? lead.slice(-REACH) : null;
  return (tail !== null && FORECAST.test(tail)) || FORECAST.test(lead);
}

export function vesselCount(title: string) {
  const counts = scan(title, VESSEL_COUNT).map((m) => {
    const raw = (m.groups[1] ?? "").toLowerCase();
    const count = /^\d+$/.test(raw)
      ? Number(raw)
      : NUMBER_WORDS.indexOf(raw) >= 0
        ? NUMBER_WORDS.indexOf(raw)
        : null;
    return count || 1;
  });
  if (counts.length === 0) return 1;
  return Math.min(Math.max(Math.max(...counts), 1), MAX_VESSEL);
}

export function km([x0, y0]: readonly number[], [x1, y1]: readonly number[]) {
  const r = Math.PI / 180;
  const a = x0 as number;
  const b = y0 as number;
  const c = x1 as number;
  const d = y1 as number;
  const h =
    Math.sin(((d - b) * r) / 2) ** 2 +
    Math.cos(b * r) * Math.cos(d * r) * Math.sin(((c - a) * r) / 2) ** 2;
  return Math.max(2 * 6371 * Math.asin(Math.sqrt(h)), 1);
}

export type Point = [number, number];

export type PlaceConfig = {
  name: string;
  aliases?: string[];
  lat: number;
  lng: number;
  kind: string;
  waters?: [Point, Point];
  outline?: Point[];
  country?: string;
  priority?: number;
};

export type ActorConfig = {
  name: string;
  aliases?: string[];
  lat: number;
  lng: number;
  origins?: Record<string, Point>;
  side?: string;
  lead?: boolean;
};

export type ZoneConfig = {
  name: string;
  aliases?: string[];
  polygon: Point[];
  declared_by?: string;
  declared_on?: string;
};

export type BoardMapConfig = {
  lon: [number, number];
  lat: [number, number];
  places?: PlaceConfig[];
  actors?: ActorConfig[];
  open_flights?: boolean;
  alarm?: string[];
  zones?: ZoneConfig[];
};

export type BoardLine = {
  id: number;
  title: string;
  quoteAuthor?: string | null;
  quoteText?: string | null;
  source: string;
  at: number;
  mediaType: string | null;
  llm?: LlmReading | null;
};

export class Place {
  readonly name: string;
  readonly aliases: string[];
  readonly lat: number;
  readonly lng: number;
  readonly kind: string;
  readonly waters: [Point, Point] | null;
  readonly outline: Point[] | null;
  readonly country: string | null;
  readonly priority: number | null;
  readonly pattern: RegExp;

  constructor(config: PlaceConfig) {
    this.name = config.name;
    this.aliases = config.aliases ?? [];
    this.lat = config.lat;
    this.lng = config.lng;
    this.kind = config.kind;
    this.waters = config.waters ?? null;
    this.outline = config.outline ?? null;
    this.country = config.country ?? null;
    this.priority = config.priority ?? null;
    this.pattern = wordsPattern([this.name, ...this.aliases]);
  }

  ownCountry(actor: Actor) {
    return this.country === actor.name || this.name === actor.name;
  }

  hitBy(line: QuotedLine, event: SoundEvent) {
    const title = ownWords(line);
    const lookback = matchFrom(title, LOOKBACK);
    const back =
      lookback ?? (DAY_NAME.test(title) ? matchFrom(title, PAST) : null);
    if (back) {
      const impact = matchFrom(title, IMPACT);
      if (impact === null || back.index < impact.index) return false;
    }
    const wide = event.sounds.includes("explosion") && STRIKE.test(title);
    return sentences(title).some((sentence) => {
      if (ALERT.test(sentence)) return false;
      if (NO_KINETIC.test(sentence)) return false;
      const m = matchFrom(sentence, this.pattern);
      if (!m) return false;
      if (
        FROM_BEFORE.test(sentence.slice(Math.max(m.index - 6, 0), m.index)) &&
        FIRING.test(sentence)
      ) {
        return false;
      }
      if (wide) return IMPACT.test(sentence);
      return IMPACT.test(
        slice(
          sentence,
          Math.max(m.index - REACH, 0),
          m.end - m.index + 2 * REACH,
        ) ?? "",
      );
    });
  }
}

export class Actor {
  readonly name: string;
  readonly aliases: string[];
  readonly lat: number;
  readonly lng: number;
  readonly origins: Record<string, Point>;
  readonly side: string | null;
  readonly lead: boolean;
  readonly pattern: RegExp;
  readonly fromPattern: RegExp;

  constructor(config: ActorConfig) {
    this.name = config.name;
    this.aliases = config.aliases ?? [];
    this.lat = config.lat;
    this.lng = config.lng;
    this.origins = config.origins ?? {};
    this.side = config.side ?? null;
    this.lead = config.lead === true;
    this.pattern = wordsPattern([this.name, ...this.aliases]);
    this.fromPattern = new RegExp(
      `\\bfrom\\s+(?:the\\s+)?(?:${this.pattern.source})`,
      "i",
    );
  }

  from(kind: string): Point {
    const at = this.origins[kind];
    return at ? [at[1], at[0]] : [this.lng, this.lat];
  }
}

export type Headline = BoardLine & {
  event: SoundEvent;
  heard: SoundEvent;
  hits: Place[];
};

export type UnknownName = {
  name: string;
  lines: number;
  example: { id: number; source: string; title: string };
};

function scanNames(
  text: string,
  line: Headline,
  found: Map<string, UnknownName>,
  known: (name: string) => boolean,
) {
  for (const run of scan(text, CAPITALIZED_RUN)) {
    const name = run.text.replace(/'s$/, "");
    if (name.length < 2) continue;
    if (STOP_WORDS.test(name) || COUNTRY_NAMES.test(name)) continue;
    if (known(name)) continue;
    const entry = found.get(name) ?? {
      name,
      lines: 0,
      example: {
        id: line.id,
        source: line.source,
        title: line.title.slice(0, 200),
      },
    };
    entry.lines += 1;
    found.set(name, entry);
  }
}

const BLAST: SoundName = "explosion";
const AIR: SoundName = "jets";
const AIRSTRIKE = /\bair ?strikes?\b|\bair ?raids? on\b/i;
export function hitSound(
  line: QuotedLine,
  event: SoundEvent,
): SoundName | null {
  if (event.suppressed) return null;
  const struck = event.sounds.includes(BLAST) || event.sounds.includes(AIR);
  if (struck && AIRSTRIKE.test(ownWords(line))) return AIR;
  if (event.sounds.includes(BLAST)) return BLAST;
  return null;
}

export type ReadableLine = QuotedLine & {
  source: string;
  mediaType: string | null;
  llm?: LlmReading | null;
};

export const mayHit = (line: ReadableLine) =>
  !line.mediaType &&
  !isReport(ownWords(line), line.source) &&
  KINETIC.test(storedTitle(line));

export const mayClose = (line: QuotedLine) => {
  const title = ownWords(line);
  return CLOSED.test(title) || REOPENED.test(title);
};

export function readLine(
  line: ReadableLine,
  places: Place[],
): { event: SoundEvent; heard: SoundEvent; hits: Place[] } {
  const heard = lineEvent(line);
  const hits = mayHit(line)
    ? places.filter((place) => place.hitBy(line, heard))
    : [];
  const airstrike = AIRSTRIKE.test(ownWords(line));
  if (hits.length === 0) {
    const quiet = heard.sounds.filter(
      (s) => s !== BLAST && !(s === AIR && airstrike),
    );
    return { event: { ...heard, sounds: quiet }, heard, hits };
  }
  const wanted = airstrike ? [AIR, BLAST] : [BLAST];
  const sounds = [
    ...heard.sounds,
    ...wanted.filter((s) => !heard.sounds.includes(s)),
  ];
  return { event: { ...heard, sounds }, heard, hits };
}

const hittableOf = new WeakMap<object, Place[]>();

export function hittablePlaces(map: BoardMapConfig | null | undefined) {
  if (!map) return [];
  let places = hittableOf.get(map);
  if (!places) {
    places = (map.places ?? [])
      .map((p) => new Place(p))
      .filter((p) => p.kind !== "country");
    hittableOf.set(map, places);
  }
  return places;
}

const SPEED_KMH: Record<string, number> = {
  drone: 185,
  missile: 3000,
  cruise: 900,
  jets: 900,
  unknown: 900,
  balloon: 144,
};
const FLIGHT_CAP = 4 * HOUR;
const NUMBERED =
  /\b(\d{1,3}(?:\s*[-–]\s*\d{1,3})?)\s+(?:[\w-]+\s+){0,2}(?:missiles|drones|rockets|jets|warplanes)\b/i;
const SEVERAL =
  /\b(?:several|multiple|numerous|a number of|a wave of|a barrage of|a swarm of)\b/i;
const FLOCK = 7;
const SIREN_LEAD = 5 * MINUTE;
const SIGHTED_LEAD = 15 * MINUTE;
const CLOSE = new RegExp(
  `siren|alert|incoming|inbound|\\bover\\b|${themePattern("airdefense").source}`,
  "i",
);

export class Arc {
  constructor(
    readonly actor: Actor,
    readonly place: Place | null,
    readonly headline: Headline,
    readonly at: number,
    readonly origin: Place | null = null,
    readonly open = false,
    readonly opponent: Actor | null = null,
  ) {}

  get from(): Point {
    return this.origin
      ? [this.origin.lng, this.origin.lat]
      : this.actor.from(this.kind);
  }

  get to(): Point {
    if (this.open) return (this.opponent as Actor).from(this.kind);
    const place = this.place as Place;
    return [place.lng, place.lat];
  }

  get past() {
    return this.headline.event.launchKind === null;
  }

  get kind(): string {
    return (
      this.headline.event.launchKind ??
      (AIR_FORCE.test(storedTitle(this.headline)) ? "jets" : "missile")
    );
  }

  get km() {
    return km(this.from, this.to);
  }

  get cluster() {
    return CLUSTER.test(storedTitle(this.headline));
  }

  get speed() {
    return SPEED_KMH[
      this.kind === "missile" && /\bcruise\b/i.test(storedTitle(this.headline))
        ? "cruise"
        : this.kind
    ] as number;
  }

  get flight() {
    return (this.km / this.speed) * HOUR;
  }

  get reach() {
    return (this.speed * FLIGHT_CAP) / HOUR / this.km;
  }

  get salvo() {
    const title = storedTitle(this.headline);
    return (
      !this.cluster &&
      ((this.kind === "missile" && /\bmissiles\b/i.test(title)) ||
        (this.kind === "jets" &&
          /\bjets\b|warplanes|fighter jets|air ?force/i.test(title)))
    );
  }

  get count() {
    if (this.cluster) return 1;
    const title = storedTitle(this.headline);
    const m = matchFrom(title, NUMBERED);
    if (m) return Math.max(Number((m.groups[1] ?? "").match(/\d+/)?.[0]), 1);
    if (SEVERAL.test(title))
      return 4 + new RubyRandom(this.headline.id).below(4);
    if (this.kind === "jets") return 2;
    return this.salvo ? 3 : 1;
  }

  get tally() {
    const m = matchFrom(storedTitle(this.headline), NUMBERED);
    return m && this.count > FLOCK
      ? (m.groups[1] ?? "").replace(/\s+/g, "")
      : null;
  }

  get lead() {
    const title = storedTitle(this.headline);
    if (CLOSE.test(title)) return SIREN_LEAD;
    return LAUNCHING.test(title) || this.past ? 0 : SIGHTED_LEAD;
  }

  get start() {
    if (this.open) return 0;
    const lead = this.lead;
    if (lead === 0) return 0;
    return Math.max(1 - (this.speed * lead) / 3600 / this.km, 0);
  }

  get remaining() {
    return this.flight * (1 - this.start);
  }

  get departsAt() {
    return this.at - this.start * this.flight;
  }

  get landsAt() {
    if (this.past) return this.at;
    if (this.open) return this.at + FLIGHT_CAP;
    if (this.kind === "jets") return this.at + FLIGHT_CAP;
    return this.at + Math.min(Math.max(this.remaining, FLASH), FLIGHT_CAP);
  }
}

export class UnnamedArc extends Arc {
  get past() {
    return false;
  }

  get lead() {
    return 0;
  }
}

export class UnknownArc extends UnnamedArc {
  get kind() {
    return "unknown";
  }
}

export class BalloonArc extends UnnamedArc {
  get kind() {
    return "balloon";
  }
}

export class BoardEvent {
  constructor(
    readonly place: Place,
    readonly headline: Headline,
    readonly at: number,
    readonly now: number,
    readonly vesselCount: number | null = null,
    readonly index: number | null = null,
  ) {}

  get atSea() {
    return this.place.waters !== null;
  }

  get key() {
    const base = this.atSea
      ? `${this.place.name}#${this.headline.id}`
      : this.place.name;
    return (this.vesselCount ?? 0) > 1 ? `${base}@${this.index}` : base;
  }

  private seed(axis: string) {
    return crc32(`${this.headline.id}:${this.index ?? 0}:${axis}`) / 2 ** 32;
  }

  private spreadWithin(from: number, to: number, axis: string) {
    return from + (to - from) * this.seed(axis);
  }

  private spreadAround(base: number, range: number, axis: string) {
    return base + (this.seed(axis) - 0.5) * 2 * range;
  }

  private coordinate(axis: "lng" | "lat") {
    const i = axis === "lng" ? 0 : 1;
    const waters = this.place.waters;
    if (waters) {
      return this.spreadWithin(waters[0][i], waters[1][i], axis);
    }
    if ((this.vesselCount ?? 0) > 1) {
      return this.spreadAround(this.place[axis], 0.08, axis);
    }
    return this.place[axis];
  }

  get lng() {
    return this.coordinate("lng");
  }

  get lat() {
    return this.coordinate("lat");
  }

  get impactPhase() {
    return this.seed("phase");
  }

  get state() {
    const age = this.now - this.at;
    if (age < FLASH) return "flash";
    if (age < DIM) return "dim";
    return "day";
  }
}

export class Zone {
  readonly pattern: RegExp;
  constructor(readonly config: ZoneConfig) {
    this.pattern = wordsPattern([config.name, ...(config.aliases ?? [])]);
  }
  get name() {
    return this.config.name;
  }
}

type Stamped = { headline: Headline; at: number; now: number };
const isLive = (item: Stamped) => item.now - item.at < FLASH;

export type Spot = { place: Place } & Stamped;
export type Outbreak = {
  places: Place[];
  headline: Headline;
  at: number;
  center: Point;
  polygon: Point[];
  spots: [number, number, number][];
};
export type Closure = {
  place: Place;
  headline: Headline;
  at: number;
  state: string;
};
export type Outage = Closure & { family: Family };
export type ZoneEvent = { zone: Zone } & Stamped;
export type Loiter = { kind: string } & Spot;
export type DefenseRegion = {
  country: Place;
  directions: string[];
  polygon: Point[][];
  center: Point;
  headline: Headline;
  at: number;
};

const DEFENSE = 30 * MINUTE;
const DEFENDING = themePattern("airdefense");

const DIRECTION_WORDS: Record<string, string[]> = {
  northwestern: ["north", "west"],
  northwest: ["north", "west"],
  "north-west": ["north", "west"],
  nw: ["north", "west"],
  northeastern: ["north", "east"],
  northeast: ["north", "east"],
  "north-east": ["north", "east"],
  ne: ["north", "east"],
  southwestern: ["south", "west"],
  southwest: ["south", "west"],
  "south-west": ["south", "west"],
  sw: ["south", "west"],
  southeastern: ["south", "east"],
  southeast: ["south", "east"],
  "south-east": ["south", "east"],
  se: ["south", "east"],
  northern: ["north"],
  north: ["north"],
  southern: ["south"],
  south: ["south"],
  eastern: ["east"],
  east: ["east"],
  western: ["west"],
  west: ["west"],
};

const DIRECTION_KEEP: Record<string, (v: number, mid: number) => boolean> = {
  north: (y, mid) => y >= mid,
  south: (y, mid) => y <= mid,
  east: (x, mid) => x >= mid,
  west: (x, mid) => x <= mid,
};

function clipRing(
  ring: Point[],
  keep: (v: number) => boolean,
  at: number,
  axis: 0 | 1,
): Point[] | null {
  const out: Point[] = [];
  ring.forEach((pt, i) => {
    const prev = ring.at(i - 1) as Point;
    const inside = keep(pt[axis]);
    const was = keep(prev[axis]);
    if (inside !== was) {
      const t = (at - prev[axis]) / (pt[axis] - prev[axis]);
      const other = axis === 0 ? 1 : 0;
      const cut = prev[other] + (pt[other] - prev[other]) * t;
      out.push(axis === 0 ? [at, cut] : [cut, at]);
    }
    if (inside) out.push(pt);
  });
  return closedRing(out);
}

function ringArea(input: Point[]) {
  const ring = closedRing(input) ?? input;
  let sum = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    const [x0, y0] = ring[i] as Point;
    const [x1, y1] = ring[i + 1] as Point;
    sum += x0 * y1 - x1 * y0;
  }
  return sum / 2;
}

function areaCentroid(input: Point[]): Point {
  const ring = closedRing(input) ?? input;
  const a = ringArea(ring);
  if (a === 0) {
    return [0, 1].map(
      (k) => ring.reduce((s, p) => s + (p[k] as number), 0) / ring.length,
    ) as Point;
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    const [x0, y0] = ring[i] as Point;
    const [x1, y1] = ring[i + 1] as Point;
    const f = x0 * y1 - x1 * y0;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  return [cx / (6 * a), cy / (6 * a)];
}

const regionCache = new Map<string, [Point[][], Point | null]>();

function regionPolygon(
  country: string,
  directions: string[],
): [Point[][], Point | null] {
  const outline = countryOutline(country);
  if (!outline) return [[], null];
  const [rings, [minLng, minLat, maxLng, maxLat]] = outline;
  const midLat = (minLat + maxLat) / 2;
  const midLng = (minLng + maxLng) / 2;
  let clipped = [...rings];
  for (const dir of directions) {
    const keep = DIRECTION_KEEP[dir];
    if (!keep) continue;
    if (dir === "north" || dir === "south") {
      clipped = clipped.flatMap((ring) => {
        const c = clipRing(ring, (y) => keep(y, midLat), midLat, 1);
        return c ? [c] : [];
      });
    } else {
      clipped = clipped.flatMap((ring) => {
        const c = clipRing(ring, (x) => keep(x, midLng), midLng, 0);
        return c ? [c] : [];
      });
    }
  }
  if (clipped.length === 0) return [[], null];
  const biggest = maxBy(clipped, (ring) => Math.abs(ringArea(ring))) as Point[];
  return [clipped, areaCentroid(biggest)];
}

const DIRECTION_ALTERNATION = Object.keys(DIRECTION_WORDS)
  .sort((a, b) => b.length - a.length)
  .map(escapeRegex)
  .join("|");

function directionRegion(title: string, countries: Place[]) {
  for (const country of countries) {
    const names = [country.name, ...country.aliases]
      .sort((a, b) => b.length - a.length)
      .map(escapeRegex)
      .join("|");
    const near = new RegExp(
      `\\b(${DIRECTION_ALTERNATION})\\s+(?:${names})\\b`,
      "i",
    ).exec(title);
    if (near)
      return [country, DIRECTION_WORDS[(near[1] ?? "").toLowerCase()]] as const;
    const part = new RegExp(
      `\\bthe\\s+(${DIRECTION_ALTERNATION})(?:\\s+part)?\\s+of\\s+(?:${names})\\b`,
      "i",
    ).exec(title);
    if (part)
      return [country, DIRECTION_WORDS[(part[1] ?? "").toLowerCase()]] as const;
  }
  return null;
}

const OUTBREAK_KM = 60;
const OUTBREAK_WINDOW = 7 * DAY;
const CLOUD_POINTS = 28;
const SPOTS = 70;

export function clusters(places: Place[], distance: number) {
  let groups: Place[][] = [];
  for (const p of places) {
    const near = groups.filter((g) =>
      g.some((q) => km([p.lng, p.lat], [q.lng, q.lat]) <= distance),
    );
    const merged = [...near.flat(), p];
    groups = groups.filter((g) => !near.includes(g));
    groups.push(merged);
  }
  return groups;
}

const placeSeed = (places: Place[]) =>
  crc32(
    places
      .map((p) => p.name)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      .join("|"),
  );

function cloudRadius(places: Place[], center: Point) {
  return Math.max(
    Math.max(...places.map((p) => km(center, [p.lng, p.lat]))) + 20,
    25,
  );
}

function outbreakSpots(
  places: Place[],
  center: Point,
): [number, number, number][] {
  const [lng0, lat0] = center;
  const base = cloudRadius(places, center) * 0.8;
  const rng = new RubyRandom(placeSeed(places));
  const kmLng = 111 * Math.cos((lat0 * Math.PI) / 180);
  const scattered: [number, number, number][] = [];
  for (let i = 0; i < SPOTS; i++) {
    const r =
      i % 7 === 6
        ? base * (1.1 + 0.6 * rng.float())
        : base * Math.sqrt(rng.float());
    const t = 2 * Math.PI * rng.float();
    scattered.push([
      rubyRound(lng0 + (r * Math.sin(t)) / kmLng, 4),
      rubyRound(lat0 + (r * Math.cos(t)) / 111, 4),
      rubyRound(0.15 + 0.5 * rng.float(), 2),
    ]);
  }
  return [
    ...places.map((p): [number, number, number] => [p.lng, p.lat, 1]),
    ...scattered,
  ];
}

function cloud(places: Place[], center: Point): Point[] {
  const [lng0, lat0] = center;
  const base = cloudRadius(places, center);
  const seed = placeSeed(places);
  const [a, b, c] = [
    seed % 360,
    Math.floor(seed / 360) % 360,
    Math.floor(seed / 129_600) % 360,
  ].map((d) => (d * Math.PI) / 180) as [number, number, number];
  const ring: Point[] = [];
  for (let i = 0; i < CLOUD_POINTS; i++) {
    const t = (2 * Math.PI * i) / CLOUD_POINTS;
    const r =
      base *
      (1 +
        0.18 * Math.sin(3 * t + a) +
        0.1 * Math.sin(5 * t + b) +
        0.06 * Math.sin(7 * t + c));
    ring.push([
      rubyRound(
        lng0 + (r * Math.sin(t)) / (111 * Math.cos((lat0 * Math.PI) / 180)),
        4,
      ),
      rubyRound(lat0 + (r * Math.cos(t)) / 111, 4),
    ]);
  }
  return closedRing(ring) ?? ring;
}

const SEA_CAP = 12;
const RETELL = HOUR;

function firstTelling<T>(items: [string, number, T][]) {
  const last = new Map<string, number>();
  return [...items]
    .sort((x, y) => x[1] - y[1])
    .flatMap(([key, at, value]) => {
      const seen = last.get(key);
      if (seen !== undefined && at - seen <= RETELL) return [];
      last.set(key, at);
      return [value];
    });
}

const LOITER_ACTIVITY = /\bactivit\w*\b/i;
const LOITER_OVER = /\b(?:over|above|around)\b/i;
const LOITER_FIRING =
  /\b(?:launch(?:ing|ed|es)?|fir(?:ing|ed|es)|strik(?:ing|es?)|attack(?:ing|s|ed)?|target(?:ing|s|ed)?|shelling|bomb(?:ing|s|ed))\b/i;
const LOITER_KINDS = ["jets", "drone"];
const ALARM = /\b(air raid|alerts?|alarms?|sirens?)\b/i;
const FLIGHT_WORD = /^flights?$/i;
const CARRIERS = /\b(?:airlines?|carriers?)\b/i;
const CANCEL_FLIGHTS =
  /\b(?:cancel\w*|halt\w*|ground\w*|suspend\w*)\s+flights?\b/i;
const FLIGHTS_CANCEL =
  /\bflights?\s+(?:cancel\w*|halt\w*|ground\w*|suspend\w*)\b/i;
const LINKING_VERB = /^\s*(has|have|is|are|was|were)\b/i;
const LIST_HEAD_SPACE = /^\s+/;
const LIST_HEAD_ARTICLE = /^(?:a|an|the)\s+/i;
const STOPS_LIST = /\b(?:where|which|and|or)\b|&|[,.]/;

type Targeted = { place: Place; index: number; end: number };

const covers = (outer: Targeted, inner: Targeted) =>
  outer.index <= inner.index && inner.end <= outer.end;

const REGION_WORD = /\b(?:region|province)$/i;
const REGION_WORD_AFTER = /^\s+(?:region|province)\b/i;

const namedInside = (title: string, site: Found, region: Found) =>
  /^\s*,\s*$/.test(title.slice(site.end, region.index)) &&
  (REGION_WORD.test(region.text) ||
    REGION_WORD_AFTER.test(title.slice(region.end)));

export class Board {
  readonly places: Place[];
  readonly actors: Actor[];
  readonly zones: Zone[];
  readonly lon: [number, number];
  readonly lat: [number, number];
  private readonly openFlights: boolean;
  private readonly alarm: RegExp | null;
  private readonly linkedId: number | null;
  private readonly all: Headline[];
  private readonly memo = new Map<string, unknown>();

  constructor(
    map: BoardMapConfig,
    lines: BoardLine[],
    readonly now: number,
    readonly realNow: number,
    keep: string | null = null,
  ) {
    this.lon = map.lon;
    this.lat = map.lat;
    this.places = (map.places ?? []).map((p) => new Place(p));
    this.actors = (map.actors ?? []).map((a) => new Actor(a));
    this.openFlights = map.open_flights === true;
    this.alarm =
      map.alarm && map.alarm.length > 0
        ? new RegExp(`\\b(?:${map.alarm.map(escapeRegex).join("|")})\\b`, "i")
        : null;
    this.zones = (map.zones ?? []).map((z) => new Zone(z));
    this.linkedId = keep && /^\d+$/.test(keep) ? Number(keep) : null;
    const hittable = this.hittable;
    this.all = lines.map((line) => ({ ...line, ...readLine(line, hittable) }));
  }

  private once<T>(key: string, build: () => T): T {
    if (!this.memo.has(key)) this.memo.set(key, build());
    return this.memo.get(key) as T;
  }

  private window(since: number) {
    return this.all.filter((h) => h.at >= since);
  }

  get countries() {
    return this.places.filter((p) => p.kind === "country");
  }

  get tokens() {
    return this.places.filter(
      (p) => p.kind !== "country" && p.kind !== "waters",
    );
  }

  get hittable() {
    return this.places.filter((p) => p.kind !== "country");
  }

  get outageable() {
    return this.places.filter(
      (p) => p.kind === "country" || p.kind === "waters",
    );
  }

  get log() {
    return this.once("log", () => this.all.filter((h) => h.at <= this.now));
  }

  get warfareLog() {
    return this.once("warfare", () =>
      this.log.filter((h) => this.isWarfare(h)),
    );
  }

  get withheld() {
    return this.once("withheld", () =>
      this.now < this.realNow
        ? this.all.filter((h) => h.at > this.now && this.isWarfare(h))
        : [],
    );
  }

  isWarfare(line: QuotedLine, families: readonly Family[] = FAMILY_NAMES) {
    const t = storedTitle(line);
    if (KINETIC.test(t)) return true;
    if (this.alarm?.test(t)) return true;
    if (AIRSPACE.test(t) && (CLOSED.test(t) || REOPENED.test(t))) return true;
    if (families.some((family) => readsFamily(family, line))) {
      return true;
    }
    return this.zones.some((z) => z.pattern.test(t));
  }

  get defenseRegions(): DefenseRegion[] {
    return this.once("defenseRegions", () => {
      const cutoff = this.now - DEFENSE;
      const seen = new Map<string, DefenseRegion>();
      for (const h of this.warfareLog) {
        if (h.at < cutoff) continue;
        const title = ownWords(h);
        if (isLookback(title)) continue;
        if (!h.event.sounds.includes("airdefense")) continue;
        for (const sentence of sentences(title)) {
          if (!DEFENDING.test(sentence)) continue;
          if (this.hittable.some((p) => p.pattern.test(sentence))) continue;
          const found = directionRegion(sentence, this.countries);
          if (!found) continue;
          const [country, dirs] = found;
          if (!dirs || dirs.length === 0) continue;
          const cacheKey = `${country.name}:${[...dirs].sort().join(",")}`;
          let region = regionCache.get(cacheKey);
          if (!region) {
            region = regionPolygon(country.name, dirs);
            regionCache.set(cacheKey, region);
          }
          const [rings, anchor] = region;
          if (rings.length === 0 || !anchor) continue;
          if (!seen.has(cacheKey)) {
            seen.set(cacheKey, {
              country,
              directions: dirs,
              polygon: rings,
              center: anchor,
              headline: h,
              at: h.at,
            });
          }
        }
      }
      return [...seen.values()];
    });
  }

  get defenses(): Spot[] {
    return this.once("defenses", () => {
      const cutoff = this.now - DEFENSE;
      const seen = new Map<string, Spot>();
      for (const h of this.warfareLog) {
        if (h.at < cutoff) continue;
        const title = ownWords(h);
        if (isLookback(title)) continue;
        if (!h.event.sounds.includes("airdefense")) continue;
        for (const sentence of sentences(title)) {
          if (!DEFENDING.test(sentence)) continue;
          for (const place of this.hittable) {
            if (!place.pattern.test(sentence)) continue;
            if (!seen.has(place.name)) {
              seen.set(place.name, {
                place,
                headline: h,
                at: h.at,
                now: this.now,
              });
            }
          }
        }
      }
      return [...seen.values()];
    });
  }

  get launches(): Spot[] {
    return this.once("launches", () => {
      const cutoff = this.now - LINGER;
      const flown = new Set(
        this.flights.filter((a) => !a.open).map((a) => a.headline.id),
      );
      return this.warfareLog.flatMap((h) => {
        if (h.at < cutoff || flown.has(h.id)) return [];
        const title = ownWords(h);
        if (h.event.launchKind === null || NEGATION.test(title)) return [];
        const f = matchFrom(title, FIRING);
        if (f && isForecast(title, f.index)) return [];
        const sites = this.launchSites(title);
        const rings = sites.length > 0 ? sites : this.overflights(title);
        return rings.map((place) => ({
          place,
          headline: h,
          at: h.at,
          now: this.now,
        }));
      });
    });
  }

  private actorFor(title: string, firing: Found) {
    return (
      this.actors.find((a) => a.pattern.test(title.slice(0, firing.index))) ??
      this.actors.find((a) => a.fromPattern.test(title)) ??
      null
    );
  }

  private launchedAt(
    h: Headline,
    title: string,
    arc: (actor: Actor, place: Place) => Arc,
  ): Arc[] {
    const firing = matchFrom(title, LAUNCH_WORD);
    if (firing === null) return [];
    const actor = this.actorFor(title, firing);
    if (!actor) return [];
    return h.hits
      .filter((place) => !place.ownCountry(actor))
      .map((place) => arc(actor, place));
  }

  private unnamedFlights(h: Headline, title: string): Arc[] {
    const Kind = BALLOON.test(title) ? BalloonArc : UnknownArc;
    return this.launchedAt(
      h,
      title,
      (actor, place) => new Kind(actor, place, h, h.at),
    );
  }

  private overflights(title: string) {
    const firing = matchFrom(title, FIRING);
    if (!firing) return [];
    if (isForecast(title, firing.index)) return [];
    const actor = this.actorFor(title, firing);
    if (!actor) return [];
    const rest = sentences(title.slice(firing.end))[0] ?? "";
    const found = scan(rest, TOWARDS).flatMap((m) => {
      const from = m.end;
      return this.tokens.filter((p) => {
        const mm = matchFrom(rest, p.pattern, from);
        if (mm === null || mm.index > from + REACH || !p.ownCountry(actor))
          return false;
        if (FROM_BEFORE.test(rest.slice(Math.max(mm.index - 6, 0), mm.index)))
          return false;
        return true;
      });
    });
    return [...new Set(found)];
  }

  get alerts(): Spot[] {
    return this.once("alerts", () => {
      const cutoff = this.now - LINGER;
      const seen = new Map<string, Spot>();
      for (const h of this.warfareLog) {
        if (h.at < cutoff) continue;
        if (h.event.suppressed) continue;
        for (const sentence of sentences(ownWords(h))) {
          if (!ALARM.test(sentence)) continue;
          for (const place of this.hittable) {
            if (place.waters || !place.pattern.test(sentence)) continue;
            const key = `${place.name}\u0000${h.id}`;
            if (!seen.has(key))
              seen.set(key, { place, headline: h, at: h.at, now: this.now });
          }
        }
      }
      return [...seen.values()];
    });
  }

  get outbreaks(): Outbreak[] {
    return this.once("outbreaks", () => {
      const cutoff = this.now - OUTBREAK_WINDOW;
      const lit = new Map<string, [Place, Headline, number]>();
      const alarm = this.alarm;
      for (const h of alarm ? this.window(cutoff) : []) {
        if (h.at < cutoff || h.at > this.now) continue;
        for (const sentence of sentences(ownWords(h))) {
          if (!alarm?.test(sentence)) continue;
          for (const place of this.hittable) {
            if (place.waters || !place.pattern.test(sentence)) continue;
            const prior = lit.get(place.name);
            if (prior === undefined || prior[2] < h.at)
              lit.set(place.name, [place, h, h.at]);
          }
        }
      }
      return clusters(
        [...lit.values()].map(([place]) => place),
        OUTBREAK_KM,
      ).map((places) => {
        const [, h, at] = maxBy(
          places.map((p) => lit.get(p.name) as [Place, Headline, number]),
          ([, , t]) => t,
        ) as [Place, Headline, number];
        const center: Point = [
          places.reduce((s, p) => s + p.lng, 0) / places.length,
          places.reduce((s, p) => s + p.lat, 0) / places.length,
        ];
        return {
          places,
          headline: h,
          at,
          center,
          polygon: cloud(places, center),
          spots: outbreakSpots(places, center),
        };
      });
    });
  }

  get zoneEvents(): ZoneEvent[] {
    return this.once("zones", () => {
      const cutoff = this.now - LINGER;
      const seen = new Map<string, ZoneEvent>();
      for (const h of this.window(this.now - LINGER)) {
        if (h.at < cutoff || h.at > this.now) continue;
        for (const zone of this.zones) {
          if (!zone.pattern.test(storedTitle(h))) continue;
          if (!seen.has(zone.name))
            seen.set(zone.name, { zone, headline: h, at: h.at, now: this.now });
        }
      }
      return [...seen.values()];
    });
  }

  private sentenceAt(sentenceList: string[], at: number) {
    let atChar = 0;
    for (const s of sentenceList) {
      const next = atChar + s.length;
      const hit = atChar <= at && at < next;
      atChar = next + 1;
      if (hit) return s;
    }
    return null;
  }

  get closures(): Closure[] {
    return this.once("closures", () => {
      const cutoff = this.now - CLOSURE;
      const seen = new Map<string, Closure | null>();
      for (const h of this.window(this.now - CLOSURE)) {
        if (h.at < cutoff || h.at > this.now) continue;
        if (!mayClose(h)) continue;
        const title = ownWords(h);
        const list = sentences(title);
        for (const m of scan(title, AIRSPACE)) {
          const sentence = this.sentenceAt(list, m.index) ?? title;
          if (
            FLIGHT_WORD.test(m.text) &&
            (CARRIERS.test(sentence) ||
              CANCEL_FLIGHTS.test(sentence) ||
              FLIGHTS_CANCEL.test(sentence))
          ) {
            continue;
          }
          for (const c of this.countries) {
            if (seen.has(c.name) || !c.pattern.test(sentence)) continue;
            seen.set(
              c.name,
              REOPENED.test(sentence)
                ? null
                : {
                    place: c,
                    headline: h,
                    at: h.at,
                    state: SHUT.test(sentence) ? "closed" : "restricted",
                  },
            );
          }
        }
      }
      return [...seen.values()].filter((c): c is Closure => c !== null);
    });
  }

  get outages(): Outage[] {
    return this.once("outages", () => {
      const cutoff = this.now - CLOSURE;
      const seen = new Map<string, Outage | null>();
      for (const h of this.window(this.now - CLOSURE)) {
        if (h.at < cutoff || h.at > this.now) continue;
        const title = storedTitle(h);
        for (const [family, words] of FAMILIES) {
          if (!words.subject.test(title)) continue;
          const own = ownWords(h);
          const allSentences = sentences(own);
          for (const m of scan(title, words.subject)) {
            const window =
              slice(
                title,
                Math.max(m.index - REACH, 0),
                2 * REACH + m.text.length,
              ) ?? "";
            if (!words.down.test(window) && !words.restored.test(window))
              continue;
            const exact = new RegExp(`\\b${escapeRegex(m.text)}\\b`, "i");
            const sentence = allSentences.find((s) => exact.test(s)) ?? own;
            if (HYPOTHETICAL.test(sentence)) continue;
            if (STATEMENT.test(sentence)) continue;
            const dm =
              matchFrom(window, words.down) ??
              matchFrom(window, words.restored);
            const downPos = dm?.index ?? null;
            let matching = this.outageable.flatMap((place) => {
              const pm = matchFrom(window, place.pattern);
              return pm ? [[place, pm] as const] : [];
            });
            if (matching.length === 0) continue;
            if (downPos !== null) {
              matching = matching.filter(([, pm]) => {
                if (pm.index >= downPos) return true;
                const between = window.slice(pm.end, Math.max(downPos, pm.end));
                return !LINKING_VERB.test(between);
              });
              if (matching.length === 0) continue;
            }
            for (const [place] of matching) {
              const key = `${place.name}\u0000${family}`;
              if (seen.has(key)) continue;
              seen.set(
                key,
                words.restored.test(window)
                  ? null
                  : {
                      place,
                      headline: h,
                      at: h.at,
                      family,
                      state: outageState(family, title),
                    },
              );
            }
          }
        }
      }
      return [...seen.values()].filter((o): o is Outage => o !== null);
    });
  }

  get rows() {
    return this.once("rows", () => {
      const keep = new Set(
        [
          ...this.events,
          ...this.arcs,
          ...this.loiters,
          ...this.closures,
          ...this.outages,
          ...this.defenses,
          ...this.defenseRegions,
          ...this.outbreaks,
          ...this.launches.filter(isLive),
          ...this.alerts.filter(isLive),
        ].map((item) => item.headline.id),
      );
      if (this.linkedId !== null) keep.add(this.linkedId);
      return this.log.filter((h, i) => i < ROWS_SHOWN || keep.has(h.id));
    });
  }

  get mappedIds() {
    return this.once(
      "mapped",
      () =>
        new Set<number>(
          [
            ...this.events,
            ...this.retellings,
            ...this.arcs.filter((a) => !a.open),
            ...this.landed.filter((a) => !a.open),
            ...this.loiters.filter(isLive),
            ...this.alerts,
            ...this.launches,
            ...this.defenses,
            ...this.zoneEvents,
          ].map((e) => e.headline.id),
        ),
    );
  }

  get events(): BoardEvent[] {
    return this.once("events", () => {
      const cutoff = this.now - LINGER;
      const seen = new Map<string, BoardEvent>();
      const placeSeen = new Map<string, number>();
      const ordered = [...firstTelling(this.tellings)].sort(
        (a, b) => b.at - a.at,
      );
      for (const e of ordered) {
        if (e.at < cutoff) continue;
        if ((e.vesselCount ?? 0) > 1) {
          if (!seen.has(e.key)) seen.set(e.key, e);
        } else {
          const cap = e.place.waters ? SEA_CAP : 1;
          const count = placeSeen.get(e.place.name) ?? 0;
          if (count >= cap) continue;
          seen.set(e.key, e);
          placeSeen.set(e.place.name, count + 1);
        }
      }
      return [...seen.values()];
    });
  }

  get tellings(): [string, number, BoardEvent][] {
    return this.once("tellings", () => {
      const cutoff = this.now - LINGER;
      return this.log.flatMap((h) => {
        if (h.at < cutoff - RETELL) return [];
        const places = h.hits;
        const hasWaters = places.some((p) => p.kind === "waters");
        return places.flatMap((place) => {
          if (hasWaters && place.kind === "strait") return [];
          const count = vesselCount(storedTitle(h));
          return Array.from(
            { length: count },
            (_, i): [string, number, BoardEvent] => [
              JSON.stringify([h.source, place.name, i]),
              h.at,
              new BoardEvent(place, h, h.at, this.now, count, i),
            ],
          );
        });
      });
    });
  }

  get retellings(): BoardEvent[] {
    return this.once("retellings", () => {
      const drawn = new Set(
        this.events.map((e) => `${e.headline.id}\u0000${e.place.name}`),
      );
      return this.tellings
        .map(([, , e]) => e)
        .filter(
          (e) =>
            e.at >= this.now - LINGER &&
            !drawn.has(`${e.headline.id}\u0000${e.place.name}`),
        );
    });
  }

  get heat(): [number, number, number][] {
    return this.once("heat", () => {
      const cutoff = this.now - HEAT_WINDOW;
      const items = this.log.flatMap((h) => {
        if (h.at < cutoff) return [];
        return h.hits.map((place): [string, number, BoardEvent] => [
          JSON.stringify([h.source, place.name]),
          h.at,
          new BoardEvent(place, h, h.at, this.now),
        ]);
      });
      return firstTelling(items).map((e): [number, number, number] => {
        const age = this.now - e.at;
        return [e.lng, e.lat, 1 - ((1 - HEAT_FLOOR) * age) / HEAT_WINDOW];
      });
    });
  }

  get arcs(): Arc[] {
    return this.once("arcs", () =>
      firstTelling(
        this.flights.map((a): [string, number, Arc] => [
          JSON.stringify([
            a.headline.source,
            a.actor.name,
            a.place?.name ?? a.origin?.name ?? null,
          ]),
          a.at,
          a,
        ]),
      ).filter((a) => a.landsAt > this.now),
    );
  }

  get landed(): Arc[] {
    return this.once("landed", () => {
      const flying = new Set(this.arcs);
      return this.flights.filter((a) => !flying.has(a));
    });
  }

  get sorties() {
    return this.once(
      "sorties",
      () =>
        new Set(
          this.flights
            .filter((a) => a.kind === "jets")
            .map((a) => a.headline.id),
        ),
    );
  }

  get loiters(): Loiter[] {
    return this.once("loiters", () => {
      const cutoff = this.now - LINGER;
      const flown = new Set(this.flights.map((a) => a.headline.id));
      const found = this.log.flatMap((h): [string, number, Loiter][] => {
        if (h.at < cutoff - RETELL) return [];
        if (h.event.suppressed) return [];
        const kind = h.event.launchKind;
        if (kind === null || !LOITER_KINDS.includes(kind)) return [];
        const title = ownWords(h);
        if (flown.has(h.id) || NEGATION.test(title) || isLookback(title))
          return [];
        if (!LOITER_ACTIVITY.test(title)) return [];
        if (LOITER_FIRING.test(title)) return [];
        const spots = scan(title, LOITER_OVER).flatMap((m) => {
          const from = m.end;
          let near = this.places.flatMap((p) => {
            const mm = matchFrom(title, p.pattern, from);
            if (mm === null || mm.index > from + REACH) return [];
            return [p];
          });
          if (near.some((p) => p.kind !== "country"))
            near = near.filter((p) => p.kind !== "country");
          return near;
        });
        return [...new Set(spots)].map((p) => [
          JSON.stringify([h.source, p.name]),
          h.at,
          { place: p, headline: h, at: h.at, kind, now: this.now },
        ]);
      });
      return [...firstTelling(found)].sort((a, b) => b.at - a.at);
    });
  }

  private opponentOf(actor: Actor) {
    if (!actor.side) return this.actors.find((a) => a !== actor) ?? null;
    return (
      this.actors.find((a) => a !== actor && a.side !== actor.side) ??
      this.actors.find((a) => a !== actor) ??
      null
    );
  }

  private origin(rest: string) {
    for (const m of launchFroms(rest)) {
      const token = this.tokens.find((p) => {
        const mm = matchFrom(rest, p.pattern, m.end);
        return mm !== null && mm.index === m.end;
      });
      if (token) return token;
    }
    return null;
  }

  private placesAfter(rest: string, from: number, actor: Actor): Targeted[] {
    return this.places.flatMap((p) => {
      const mm = matchFrom(rest, p.pattern, from);
      if (mm === null || mm.index > from + REACH || p.ownCountry(actor))
        return [];
      if (FROM_BEFORE.test(rest.slice(Math.max(mm.index - 6, 0), mm.index)))
        return [];
      return [{ place: p, index: mm.index, end: mm.end }];
    });
  }

  private nearest(rest: string, from: number, actor: Actor) {
    let best: Targeted | null = null;
    for (const t of this.placesAfter(rest, from, actor)) {
      if (
        best === null ||
        t.index < best.index ||
        (t.index === best.index && t.end - t.index > best.end - best.index)
      ) {
        best = t;
      }
    }
    return best;
  }

  private spread(rest: string, from: number, actor: Actor) {
    let found = this.placesAfter(rest, from, actor);
    if (found.some((t) => t.place.kind !== "country")) {
      found = found.filter((t) => t.place.kind !== "country");
    }
    return found
      .filter(
        (t) =>
          !found.some(
            (o) =>
              o.place !== t.place &&
              covers(o, t) &&
              (o.index !== t.index || o.end !== t.end),
          ),
      )
      .map((t) => t.place);
  }

  get flights(): Arc[] {
    return this.once("flights", () => {
      const cutoff = this.now - LINGER;
      const found = this.warfareLog.flatMap((h): Arc[] => {
        if (h.at < cutoff - RETELL) return [];
        if (h.event.suppressed) return [];
        const title = ownWords(h);
        if (NEGATION.test(title) || isLookback(title)) return [];
        if (h.heard.sounds.includes("explosion") && !AIRSTRIKE.test(title))
          return [];
        const launch = h.event.launchKind !== null;
        if (!launch && !PAST_STRIKE.test(title) && !AIRSTRIKE.test(title)) {
          return this.unnamedFlights(h, title);
        }

        if (THREAT.test(title)) {
          const firing = matchFrom(title, FIRING);
          if (firing && isForecast(title, firing.index)) return [];
          if (ALERT.test(title)) return [];
          if (firing) {
            const actor = this.actorFor(title, firing);
            if (actor) {
              const rest = sentences(title.slice(firing.end))[0] ?? "";
              const targets = scan(rest, TOWARDS).flatMap((m) => {
                const listed = this.listTargets(rest, m.end, actor);
                if (listed) return listed;
                if (launch) return [];
                return this.spread(rest, m.end, actor);
              });
              const origin = this.origin(rest);
              if (targets.length > 0) {
                return [...new Set(targets)].map(
                  (t) => new Arc(actor, t, h, h.at, origin),
                );
              }
            }
          }
          const place = this.threatPlace(title);
          if (!place) return [];
          const actor = this.inferredActor(place);
          if (!actor) return [];
          return [new Arc(actor, place, h, h.at)];
        }

        const firing = matchFrom(title, FIRING);
        if (!firing) return [];
        if (isForecast(title, firing.index)) return [];
        const actor = this.actorFor(title, firing);
        if (!actor) return [];
        const rest = sentences(title.slice(firing.end))[0] ?? "";
        const targets = scan(rest, TOWARDS).flatMap((m) => {
          const from = m.end;
          const listed = this.listTargets(rest, from, actor);
          if (listed) return listed;
          if (!launch) return this.spread(rest, from, actor);
          const near = this.nearest(rest, from, actor);
          if (near === null) return [];
          if (STOPS_LIST.test(rest.slice(from, Math.max(near.index, from))))
            return [];
          return [near.place];
        });
        const origin = this.origin(rest);
        if (targets.length === 0) {
          const froms = this.launchSites(title);
          if (froms.length === 0 || !this.openFlights) return [];
          return froms.map(
            (p) =>
              new Arc(actor, null, h, h.at, p, true, this.opponentOf(actor)),
          );
        }
        return [...new Set(targets)].map(
          (t) => new Arc(actor, t, h, h.at, origin),
        );
      });
      return [...found].sort((a, b) => a.at - b.at);
    });
  }

  private leadOfSide(side: string | undefined) {
    return this.actors.find((a) => a.side === side && a.lead) ?? null;
  }

  private threatPlace(title: string) {
    const matched = this.places.flatMap((p) => {
      const m = matchFrom(title, p.pattern);
      return m ? [[p, m.text.length] as const] : [];
    });
    if (matched.length === 0) return null;
    const notCountry = matched.filter(([p]) => p.kind !== "country");
    return (
      (maxBy(notCountry, ([, len]) => len) ??
        maxBy(matched, ([, len]) => len))?.[0] ?? null
    );
  }

  private inferredActor(place: Place) {
    const country = place.country ?? place.name;
    const sides = [...new Set(this.actors.map((a) => a.side))].filter(
      (s): s is string => s !== null,
    );
    const match = this.actors.find(
      (a) => a.name === country || a.aliases.includes(country),
    );
    if (match?.side) {
      const opposite = this.leadOfSide(sides.find((s) => s !== match.side));
      if (opposite) return opposite;
    }
    for (const a of this.actors) {
      if (!a.side) continue;
      if (
        a.aliases.some((al) => al.toLowerCase().includes(country.toLowerCase()))
      ) {
        const opposite = this.leadOfSide(sides.find((s) => s !== a.side));
        if (opposite) return opposite;
      }
    }
    return this.actors.find((a) => a.lead) ?? this.actors[0] ?? null;
  }

  private launchSites(title: string) {
    const sites = scan(title, FROM).flatMap((m) =>
      this.tokens.flatMap((p) => {
        const mm = matchFrom(title, p.pattern, m.end);
        if (!mm || mm.index > m.end + REACH) return [];
        const t = matchFrom(title, TOWARDS, m.end);
        return t && t.index < mm.index ? [] : [{ place: p, found: mm }];
      }),
    );
    const placed = sites.filter(
      (region) =>
        region.place.kind !== "region" ||
        !sites.some(
          (site) =>
            site.place.kind !== "region" &&
            site.place.country === region.place.country &&
            namedInside(title, site.found, region.found),
        ),
    );
    return [...new Set(placed.map((s) => s.place))];
  }

  private listTargets(
    rest: string,
    from: number,
    actor: Actor,
  ): Place[] | null {
    const tail = rest.slice(from).replace(/^:\s*/, "");
    const items: Targeted[] = [];
    let pos = 0;
    for (;;) {
      pos += (tail.slice(pos).match(LIST_HEAD_SPACE)?.[0] ?? "").length;
      pos += (tail.slice(pos).match(LIST_HEAD_ARTICLE)?.[0] ?? "").length;
      const spot = maxBy(
        this.places.flatMap((p) => {
          const m = matchFrom(tail, p.pattern, pos);
          return m && m.index === pos ? [[p, m.text.length] as const] : [];
        }),
        ([, len]) => len,
      );
      if (!spot) break;
      items.push({ place: spot[0], index: pos, end: pos + spot[1] });
      pos += spot[1];
      const sep = tail.slice(pos).match(LIST_SEP)?.[0];
      if (sep === undefined || tail.slice(pos + sep.length) === "") break;
      pos += sep.length;
    }
    if (items.length === 0) return null;
    let found = items.map((t) => ({
      ...t,
      index: from + t.index,
      end: from + t.end,
    }));
    found = found.filter(
      (t) => !FROM_BEFORE.test(rest.slice(Math.max(t.index - 6, 0), t.index)),
    );
    found = found.filter((t) => !t.place.ownCountry(actor));
    if (found.some((t) => t.place.kind !== "country")) {
      found = found.filter((t) => t.place.kind !== "country");
    }
    found = found.filter(
      (t) =>
        !found.some(
          (o) =>
            o.place !== t.place &&
            covers(o, t) &&
            (o.index !== t.index || o.end !== t.end),
        ),
    );
    return found.map((t) => t.place);
  }

  unknownNames(hours: number): UnknownName[] {
    const cutoff = this.now - hours * HOUR;
    const known = wordsPattern([
      ...this.places.flatMap((place) => [place.name, ...place.aliases]),
      ...this.actors.flatMap((actor) => [actor.name, ...actor.aliases]),
    ]);
    const found = new Map<string, UnknownName>();
    for (const line of this.warfareLog) {
      if (line.at < cutoff) continue;
      const title = ownWords(line);
      if (line.event.suppressed || isLookback(title)) continue;
      if (line.event.sounds.includes(BLAST)) continue;
      if (line.event.launchKind === null && !PAST_STRIKE.test(title)) continue;
      const firing = matchFrom(title, FIRING);
      if (!firing || isForecast(title, firing.index)) continue;
      if (!this.actorFor(title, firing)) continue;
      const rest = sentences(title.slice(firing.end))[0] ?? "";
      for (const target of scan(rest, TOWARDS)) {
        const tail = rest.slice(target.end).replace(/^:\s*/, "");
        const items = listCandidates(tail) ?? [withinReach(tail, 0)];
        for (const item of items) {
          scanNames(item, line, found, (name) => known.test(name));
        }
      }
      for (const from of launchFroms(rest)) {
        scanNames(withinReach(rest, from.end), line, found, (name) =>
          known.test(name),
        );
      }
    }
    return [...found.values()].sort(
      (a, b) => b.lines - a.lines || a.name.localeCompare(b.name),
    );
  }

  placeFor(line: QuotedLine) {
    const title = storedTitle(line);
    return (
      maxBy(
        this.places.flatMap((p) => {
          const m = matchFrom(title, p.pattern);
          return m ? [[p, m.text.length] as const] : [];
        }),
        ([, len]) => len,
      )?.[0] ?? null
    );
  }
}

export function replaySounds(board: Board): Map<number, string> {
  const drawn = new Set<number>([
    ...board.mappedIds,
    ...board.defenseRegions.map((region) => region.headline.id),
    ...board.outbreaks.map((outbreak) => outbreak.headline.id),
    ...board.closures.map((closure) => closure.headline.id),
    ...board.outages.map((outage) => outage.headline.id),
  ]);
  const out = new Map<number, string>();
  for (const h of board.log) {
    const sounds = new Set<string>(h.event.sounds);
    if (board.sorties.has(h.id))
      for (const sound of h.event.sortie) sounds.add(sound);
    if (sounds.size === 0 && !drawn.has(h.id)) continue;
    out.set(h.id, [...sounds].join(" "));
  }
  return out;
}

function outageState(family: Family, title: string) {
  switch (family) {
    case "internet":
      return /\b(blackout|shutdown|shut ?down|cut ?off|outage|offline)\b/i.test(
        title,
      )
        ? "blackout"
        : "throttled";
    case "gps":
      return /\bspoof\w*\b/i.test(title) ? "spoofed" : "jammed";
    case "ew":
      return /\bjamm\w*\b/i.test(title) ? "jammed" : "cut";
    case "power":
      return /\b(outages?|blackouts?|shut ?down|shutdowns?|cut|cuts|down)\b/i.test(
        title,
      )
        ? "outage"
        : "reported";
    default:
      return "reported";
  }
}
