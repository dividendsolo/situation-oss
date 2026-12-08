import {
  isTransientStatus,
  POLL_RETRY,
  type RetryOptions,
  withRetry,
} from "@/net/backoff";

export const USER_AGENT =
  "Mozilla/5.0 (situation.dividendsolo.com personal dashboard)";

export function retryAfterMs(header: string | null, now: Date) {
  const text = (header ?? "").trim();
  if (text === "") return null;
  const seconds = Number(text);
  if (Number.isFinite(seconds)) return Math.max(seconds * 1000, 0);
  const at = new Date(text);
  return Number.isNaN(at.getTime())
    ? null
    : Math.max(at.getTime() - now.getTime(), 0);
}

export class HttpError extends Error {
  readonly status: number;
  readonly retryAfterMs: number | null;

  constructor(status: number, retryAfter: number | null, url: string) {
    super(`HTTP ${status} from ${new URL(url).host}`);
    this.status = status;
    this.retryAfterMs = retryAfter;
  }
}

export type GetJsonOptions = {
  timeoutMs?: number;
  userAgent?: string;
  retry?: RetryOptions | null;
};

const worthAnotherTry = (error: unknown) =>
  error instanceof HttpError ? isTransientStatus(error.status) : true;

export async function getJson<T>(
  url: string,
  fetcher: typeof fetch,
  {
    timeoutMs = 5000,
    userAgent = USER_AGENT,
    retry = null,
  }: GetJsonOptions = {},
): Promise<T> {
  const once = async () => {
    const response = await fetcher(url, {
      headers: { "User-Agent": userAgent },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok)
      throw new HttpError(
        response.status,
        retryAfterMs(response.headers.get("retry-after"), new Date()),
        url,
      );
    return (await response.json()) as T;
  };
  if (!retry) return once();
  return withRetry(once, {
    ...retry,
    retryable: retry.retryable ?? worthAnotherTry,
    delayFor:
      retry.delayFor ??
      (({ error, backoffMs: fallback }) => {
        if (!(error instanceof HttpError) || error.retryAfterMs === null)
          return fallback;
        return Math.min(error.retryAfterMs, retry.capMs ?? POLL_RETRY.capMs);
      }),
  });
}
