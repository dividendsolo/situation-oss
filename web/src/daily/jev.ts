export type SameStory = (a: string, b: string) => Promise<boolean | null>;

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export type JevDeps = {
  fetcher?: Fetcher;
  sleep?: (ms: number) => Promise<unknown>;
  clock?: () => number;
};

export type JevQuestion = {
  label: string;
  instructions: string;
  state: (a: string, b: string) => string;
};

export const SAME_STORY_QUESTION: JevQuestion = {
  label: "same story",
  instructions: "Do these two headlines report the same event?",
  state: (a, b) => `Headline A: ${a}\nHeadline B: ${b}`,
};

export const ADDS_INFORMATION_QUESTION: JevQuestion = {
  label: "adds information",
  instructions: "Does the first text add information the second does not have?",
  state: (comment, quoted) => `Comment A: ${comment}\nQuoted post B: ${quoted}`,
};

const ENDPOINT = "https://ai-gateway.vercel.sh/typesafe/v1/systemone";
const MODEL = "jev-1.13.0";
const TIMEOUT_MS = 5000;
const PER_MINUTE = 15;
const THRESHOLD = 0.5;

export function jevAsker(
  apiKey: string | undefined,
  question: JevQuestion,
  {
    fetcher = (url, init) => fetch(url, init),
    sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)),
    clock = () => Date.now(),
  }: JevDeps = {},
): SameStory {
  let calls: number[] = [];
  const throttle = async () => {
    calls = calls.filter((t) => clock() - t <= 60_000);
    if (calls.length >= PER_MINUTE) {
      const wait = (calls[0] ?? 0) + 60_000 - clock();
      if (wait > 0) await sleep(wait);
      calls = calls.filter((t) => clock() - t <= 60_000);
    }
    calls.push(clock());
  };
  return async (a, b) => {
    if (!apiKey) return null;
    await throttle();
    try {
      const response = await fetcher(ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: MODEL,
          state: question.state(a, b),
          questions: {
            relevant: {
              type: "noul",
              instructions: question.instructions,
            },
          },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as {
        answers?: { relevant?: { noul?: number } };
      };
      const probability = data.answers?.relevant?.noul;
      return typeof probability === "number" ? probability >= THRESHOLD : null;
    } catch (error) {
      console.warn(
        `[jev] ${question.label} failed: ${(error as Error).message}`,
      );
      return null;
    }
  };
}

export const jevClient = (apiKey: string | undefined, deps: JevDeps = {}) =>
  jevAsker(apiKey, SAME_STORY_QUESTION, deps);

export const jevAddsInformation = (
  apiKey: string | undefined,
  deps: JevDeps = {},
) => jevAsker(apiKey, ADDS_INFORMATION_QUESTION, deps);
