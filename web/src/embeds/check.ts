import type { Embed } from "./urls";

export const BROWSER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

export const TIMEOUT_MS = 20_000;

export const BROKEN_STATUS = 400;

export type EmbedCheck = Embed & {
  status: number | null;
  error: string | null;
};

export type EmbedReport = { checked: number; broken: EmbedCheck[] };

export type CheckOptions = { fetcher?: typeof fetch; timeoutMs?: number };

export const isBroken = (check: EmbedCheck) =>
  check.status === null || check.status >= BROKEN_STATUS;

async function checkEmbed(
  embed: Embed,
  fetcher: typeof fetch,
  timeoutMs: number,
): Promise<EmbedCheck> {
  try {
    const response = await fetcher(embed.url, {
      headers: { "User-Agent": BROWSER_AGENT },
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    await response.body?.cancel();
    return { ...embed, status: response.status, error: null };
  } catch (error) {
    return {
      ...embed,
      status: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function checkEmbeds(
  embeds: Embed[],
  { fetcher = fetch, timeoutMs = TIMEOUT_MS }: CheckOptions = {},
): Promise<EmbedReport> {
  const checks: EmbedCheck[] = [];
  for (const embed of embeds) {
    checks.push(await checkEmbed(embed, fetcher, timeoutMs));
  }
  return {
    checked: checks.length,
    broken: checks.filter((check) => isBroken(check)),
  };
}
