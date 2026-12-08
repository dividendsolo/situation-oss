import type { AnyDatabase } from "@/db/database";
import { hold, markDown, markUp } from "./state";

export class RateLimited extends Error {}

export const API = "https://api.x.com/2";

const TIMEOUT_MS = 5000;
const HOLD_FALLBACK_MS = 15 * 60 * 1000;

const isOutage = (status: number) =>
  status >= 500 || [401, 402, 403, 429].includes(status);

export type XClient = {
  get: <T>(path: string, params?: Record<string, string>) => Promise<T | null>;
};

export function xClient(
  db: AnyDatabase,
  token: string,
  now: () => Date,
  fetcher: typeof fetch = fetch,
  warn: (message: string) => void = console.warn,
): XClient {
  return {
    async get<T>(path: string, params: Record<string, string> = {}) {
      const query = new URLSearchParams(params).toString();
      const url = `${API}${path}${query ? `?${query}` : ""}`;
      let response: Response;
      try {
        response = await fetcher(url, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (error) {
        await markDown(
          db,
          now(),
          `X API unreachable (${(error as Error).name})`,
        );
        throw error;
      }
      if (!response.ok) {
        warn(`x: ${path} returned ${response.status}`);
        if (response.status === 429) {
          const reset =
            Number(response.headers.get("x-rate-limit-reset")) * 1000;
          const until = new Date(
            reset > now().getTime()
              ? reset
              : now().getTime() + HOLD_FALLBACK_MS,
          );
          await hold(db, until);
          await markDown(db, now(), "RATE LIMITED", until);
          throw new RateLimited("X API rate limited");
        }
        if (isOutage(response.status))
          await markDown(db, now(), `X API returned ${response.status}`);
        return null;
      }
      await markUp(db, now());
      return (await response.json()) as T;
    },
  };
}
