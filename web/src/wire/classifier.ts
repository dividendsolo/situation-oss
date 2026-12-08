import { and, asc, eq, inArray, lte, or, sql } from "drizzle-orm";
import type { Situation } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { headlines, wireLlmUsage } from "@/db/schema";
import { carries, homeFor } from "./home";
import type { QuotedLine } from "./quote";
import {
  isSoundName,
  type SoundEvent,
  type SoundName,
  soundEvent,
} from "./sound";

export const HOLD_MS = 10_000;
export const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
export const DEFAULT_MODEL = "deepseek/deepseek-chat-v3-0324";
export const DEFAULT_DAILY_BUDGET = "2000";
export const MAX_PER_RUN = 25;
export const CLAIM_STALE_MS = 5 * 60 * 1000;
export const LAUNCH_KINDS: SoundName[] = [
  "missile",
  "drone",
  "jets",
  "balloon",
];

export const RULES = `You give a second opinion on one wire headline for a live geopolitical terminal. Decide what it sounds like and whether something is in the air right now.

Sound names: siren, airdefense, gunfire, missile, drone, jets, balloon, explosion, internet, gps, cyber, ew, weather, power, outbreak.

The wire's rules:
- Reported speech (said, says, saying, according to, denies, claims, responds, reacts) is a report, not a live event: it sounds nothing.
- The simple past (launched, fired, struck, hit, killed, intercepted, destroyed) is a report of something that already happened: it sounds nothing, unless a direction keeps it in the air ("launched towards").
- "Reports" framing ("reports say", "initial reports") is a report: it sounds nothing, unless the reports ARE the event arriving ("reports of explosions" stays themed).
- A line that names a news outlet (WSJ, Reuters, NYT, Axios, AP, Bloomberg, CNN, BBC) is a report: it sounds nothing.
- A quoted block («QT @author: ...») is context, not the post's own words: ignore it.
- A causal clause ("due to", "as a result of", "resulting from", "in response to") is normally the aftermath: it sounds nothing. BUT when the causal clause is itself a live launch ("Iran is firing ballistic missiles towards US targets in response to this attack"), the launch IS the event: sound it.
- launch_kind is missile, drone, jets, or balloon when something is in the air right now, else "none".

Reply in JSON only: {"sounds": ["..."], "launch_kind": "...", "reason": "one line"}.`;

export type ClassifierSettings = {
  enabled: boolean;
  apiKey: string | null;
  dailyBudget: number;
  model: string;
};

export function classifierSettings(
  env: Record<string, string | undefined>,
): ClassifierSettings {
  const apiKey = env.OPENROUTER_API_KEY ?? null;
  const budget = Number.parseInt(
    env.WIRE_LLM_DAILY_BUDGET ?? DEFAULT_DAILY_BUDGET,
    10,
  );
  return {
    enabled: env.WIRE_LLM_ENABLED === "true" && Boolean(apiKey),
    apiKey,
    dailyBudget: Number.isNaN(budget) ? 0 : budget,
    model: env.WIRE_LLM_MODEL || DEFAULT_MODEL,
  };
}

export type LlmReading = { sounds: SoundName[]; launchKind: SoundName | null };

export type LlmRow = {
  llmState: string | null;
  llmSounds: string | null;
  llmLaunchKind: string | null;
};

export function llmReading(row: LlmRow): LlmReading | null {
  if (row.llmState !== "done") return null;
  const launchKind = row.llmLaunchKind ?? "";
  return {
    sounds: (row.llmSounds ?? "").split(" ").filter(isSoundName),
    launchKind: isSoundName(launchKind) ? launchKind : null,
  };
}

export const withReading = <T extends LlmRow>(row: T) => ({
  ...row,
  llm: llmReading(row),
});

export type SoundLine = QuotedLine & {
  source: string;
  mediaType?: string | null;
  llm?: LlmReading | null;
};

export function lineEvent(line: SoundLine): SoundEvent {
  const base = soundEvent(line, line.source, {
    suppressed: Boolean(line.mediaType),
  });
  if (base.suppressed || !line.llm) return base;
  return {
    sounds: line.llm.sounds,
    launchKind: line.llm.launchKind,
    sortie: base.sortie,
    suppressed: false,
  };
}

export function holdSelected(line: SoundLine, situations: Situation[]) {
  const event = lineEvent(line);
  if (event.suppressed) return false;
  if (event.sounds.length > 0) return true;
  const home = homeFor(situations, line);
  if (!home) return false;
  const title = line.title.toLowerCase();
  return home.keywords.some((keyword) => carries(keyword, title));
}

export const holdGate =
  (settings: ClassifierSettings, situations: Situation[]) =>
  (line: SoundLine) =>
    settings.enabled && holdSelected(line, situations);

export type WireLlm = {
  settings: ClassifierSettings;
  hold: (line: SoundLine) => boolean;
  classify: () => Promise<ClassifySummary | { skipped: string }>;
};

export function wireLlm({
  db,
  env,
  situations,
  fetcher = fetch,
  now = () => new Date(),
  warn = console.warn,
}: {
  db: AnyDatabase;
  env: Record<string, string | undefined>;
  situations: Situation[];
  fetcher?: typeof fetch;
  now?: () => Date;
  warn?: (message: string) => void;
}): WireLlm {
  const settings = classifierSettings(env);
  return {
    settings,
    hold: holdGate(settings, situations),
    classify: () =>
      classifyPending({ db, settings, situations, fetcher, now: now(), warn }),
  };
}

export const isHeld = (state: string | null) =>
  state === "pending" || state === "classifying";

export function held(row: LlmRow & { fetchedAt: Date }, now: Date) {
  return (
    isHeld(row.llmState) && row.fetchedAt.getTime() > now.getTime() - HOLD_MS
  );
}

export const dayOf = (now: Date) => now.toISOString().slice(0, 10);

export async function consumeBudget(db: AnyDatabase, now: Date) {
  const [row] = await db
    .insert(wireLlmUsage)
    .values({ day: dayOf(now), calls: 1 })
    .onConflictDoUpdate({
      target: wireLlmUsage.day,
      set: { calls: sql`${wireLlmUsage.calls} + 1` },
    })
    .returning({ calls: wireLlmUsage.calls });
  return row?.calls ?? 1;
}

export type ClassifierAnswer = {
  sounds: SoundName[];
  launchKind: SoundName | null;
  reason: string;
};

export function parseAnswer(
  content: string | null | undefined,
): ClassifierAnswer | null {
  if (!content || content.trim() === "") return null;
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return null;
  const record = raw as Record<string, unknown>;
  const named = [
    ...new Set(Array.isArray(record.sounds) ? record.sounds.map(String) : []),
  ];
  const sounds = named.filter(isSoundName);
  if (sounds.length !== named.length) return null;
  const kind = String(record.launch_kind ?? "");
  const launchKind = LAUNCH_KINDS.find((name) => name === kind) ?? null;
  if (launchKind === null && kind !== "" && kind !== "none") return null;
  return {
    sounds,
    launchKind,
    reason: String(record.reason ?? "").trim(),
  };
}

function promptFor(
  line: { title: string; source: string },
  regex: SoundEvent,
  situation: Situation | null,
) {
  const kind =
    regex.launchKind === null ? "nil" : JSON.stringify(regex.launchKind);
  return [
    `Headline: ${line.title}`,
    `Source: ${line.source}`,
    `Situation: ${situation?.name ?? "none"} (keywords: ${situation ? situation.keywords.join(", ") : "none"})`,
    `The regex classifier decided: sounds=${JSON.stringify(regex.sounds)}, launch_kind=${kind}.`,
    'Give the second opinion. Answer in JSON: {"sounds": ["missile"], "launch_kind": "missile", "reason": "one line"}',
    "",
  ].join("\n");
}

export type ClassifyDeps = {
  db: AnyDatabase;
  settings: ClassifierSettings;
  situations: Situation[];
  fetcher: typeof fetch;
  now: Date;
  warn: (message: string) => void;
};

async function secondOpinion(
  deps: ClassifyDeps,
  line: { title: string; source: string },
  regex: SoundEvent,
  situation: Situation | null,
): Promise<ClassifierAnswer | null> {
  const body = {
    model: deps.settings.model,
    temperature: 0,
    messages: [
      { role: "system", content: RULES },
      { role: "user", content: promptFor(line, regex, situation) },
    ],
    response_format: { type: "json_object" },
  };
  try {
    const response = await deps.fetcher(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${deps.settings.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(HOLD_MS),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return parseAnswer(payload?.choices?.[0]?.message?.content);
  } catch (error) {
    deps.warn(`wire-llm: ${String(error)}`);
    return null;
  }
}

type ClassifyOutcome = "done" | "failed" | "skipped";

async function classifyRow(
  deps: ClassifyDeps,
  row: typeof headlines.$inferSelect,
): Promise<ClassifyOutcome> {
  const setState = async (llmState: string, answer?: ClassifierAnswer) => {
    await deps.db
      .update(headlines)
      .set({
        llmState,
        llmClaimedAt: null,
        ...(answer
          ? {
              llmSounds: answer.sounds.join(" "),
              llmLaunchKind: answer.launchKind,
              llmReason: answer.reason,
            }
          : {}),
      })
      .where(eq(headlines.id, row.id));
  };
  const line = {
    title: row.title,
    quoteAuthor: row.quoteAuthor,
    quoteText: row.quoteText,
    source: row.source,
    mediaType: row.mediaType,
  };
  const regex = soundEvent(line, row.source, {
    suppressed: Boolean(row.mediaType),
  });
  const count = await consumeBudget(deps.db, deps.now);
  if (count > deps.settings.dailyBudget) {
    deps.warn(
      `wire-llm: daily budget ${deps.settings.dailyBudget} reached, stage 2 skipped for line ${row.id}`,
    );
    await setState("skipped");
    return "skipped";
  }
  const answer = await secondOpinion(
    deps,
    line,
    regex,
    homeFor(deps.situations, line),
  );
  if (!answer) {
    await setState("failed");
    return "failed";
  }
  await setState("done", answer);
  return "done";
}

export type ClassifySummary = {
  classified: number;
  failed: number;
  skipped: number;
};

async function claimPending(db: AnyDatabase, now: Date, batch: number) {
  const staleBefore = new Date(now.getTime() - CLAIM_STALE_MS);
  const claimable = or(
    eq(headlines.llmState, "pending"),
    and(
      eq(headlines.llmState, "classifying"),
      lte(headlines.llmClaimedAt, staleBefore),
    ),
  );
  const claimed = await db
    .update(headlines)
    .set({ llmState: "classifying", llmClaimedAt: now })
    .where(
      and(
        claimable,
        inArray(
          headlines.id,
          db
            .select({ id: headlines.id })
            .from(headlines)
            .where(claimable)
            .orderBy(asc(headlines.fetchedAt), asc(headlines.id))
            .limit(batch),
        ),
      ),
    )
    .returning();
  return claimed.sort(
    (a, b) => a.fetchedAt.getTime() - b.fetchedAt.getTime() || a.id - b.id,
  );
}

export async function classifyPending({
  db,
  settings,
  situations,
  fetcher,
  now,
  warn = console.warn,
  batch = MAX_PER_RUN,
}: {
  db: AnyDatabase;
  settings: ClassifierSettings;
  situations: Situation[];
  fetcher: typeof fetch;
  now: Date;
  warn?: (message: string) => void;
  batch?: number;
}): Promise<ClassifySummary | { skipped: string }> {
  if (!settings.enabled) return { skipped: "wire LLM is off" };
  const claimed = await claimPending(db, now, batch);
  const summary: ClassifySummary = { classified: 0, failed: 0, skipped: 0 };
  const deps: ClassifyDeps = { db, settings, situations, fetcher, now, warn };
  for (const row of claimed) {
    const outcome = await classifyRow(deps, row);
    if (outcome === "done") summary.classified++;
    else if (outcome === "failed") summary.failed++;
    else summary.skipped++;
  }
  return summary;
}
