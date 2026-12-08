export type RetryPolicy = {
  attempts: number;
  baseMs: number;
  capMs: number;
};

export type RetryStep = {
  error: unknown;
  attempt: number;
  backoffMs: number;
};

export type RetryOptions = Partial<RetryPolicy> & {
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  retryable?: (error: unknown) => boolean;
  delayFor?: (step: RetryStep) => number;
};

export const POLL_RETRY: RetryPolicy = {
  attempts: 3,
  baseMs: 250,
  capMs: 2000,
};

export const TRANSIENT_STATUSES = [408, 425, 429, 500, 502, 503, 504];

export const isTransientStatus = (status: number) =>
  TRANSIENT_STATUSES.includes(status);

export const sleepMs = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });

export function backoffMs(
  attempt: number,
  { baseMs, capMs }: Pick<RetryPolicy, "baseMs" | "capMs">,
  random: () => number = Math.random,
) {
  const ceiling = Math.min(
    capMs,
    baseMs * 2 ** Math.max(0, Math.floor(attempt)),
  );
  const half = ceiling / 2;
  return Math.round(half + random() * half);
}

export async function withRetry<T>(
  run: (attempt: number) => Promise<T>,
  {
    attempts = POLL_RETRY.attempts,
    baseMs = POLL_RETRY.baseMs,
    capMs = POLL_RETRY.capMs,
    sleep = sleepMs,
    random = Math.random,
    retryable = () => true,
    delayFor,
  }: RetryOptions = {},
): Promise<T> {
  const policy = { attempts, baseMs, capMs };
  const tries = Math.max(1, Math.floor(attempts));
  let last: unknown;
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      return await run(attempt);
    } catch (error) {
      last = error;
      if (attempt + 1 >= tries || !retryable(error)) throw error;
      const step = {
        error,
        attempt,
        backoffMs: backoffMs(attempt, policy, random),
      };
      await sleep(delayFor ? delayFor(step) : step.backoffMs);
    }
  }
  throw last;
}
