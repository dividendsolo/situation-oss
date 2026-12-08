export type Env = Record<string, string | undefined>;

export const MAIL_KEYS = ["RESEND_API_KEY", "SMTP_HOST"] as const;

export const FEATURE_KEYS = [
  "X_BEARER_TOKEN",
  "X_CONSUMER_KEY",
  "X_CONSUMER_SECRET",
  "X_ACCESS_TOKEN",
  "X_ACCESS_SECRET",
  "EIA_API_KEY",
  "YOUTUBE_API_KEY",
  "AI_GATEWAY_API_KEY",
  "OPENROUTER_API_KEY",
  "WIRE_LLM_ENABLED",
  "WIRE_LLM_DAILY_BUDGET",
  "WIRE_LLM_MODEL",
  "POLAR_ACCESS_TOKEN",
  "POLAR_SANDBOX_TOKEN",
  "POLAR_PRODUCT_ID",
  "POLAR_PRODUCT_ID_MONTHLY",
  "POLAR_PRODUCT_ID_YEARLY",
  "POLAR_WEBHOOK_SECRET",
  "POLAR_SANDBOX",
  "PAYMENTS_TOKEN",
  "LAB_EMAILS",
  "SMTP_PORT",
  "ROLLBACK_LOG_PATH",
  "PLACES_PATH",
] as const;

export const SERVER_KEYS = [
  "DATABASE_URL",
  "BETTER_AUTH_URL",
  "BETTER_AUTH_SECRET",
] as const;

const WORKER_KEYS = ["DATABASE_URL"] as const;

export type ServerEnv = {
  databaseUrl: string;
  baseURL: string;
  secret: string;
};

export type WorkerEnv = { databaseUrl: string };

export function missingServerEnv(env: Env): string[] {
  return SERVER_KEYS.filter((name) => !env[name]);
}

export function missingWorkerEnv(env: Env): string[] {
  return WORKER_KEYS.filter((name) => !env[name]);
}

const bootError = (missing: string[]) =>
  new Error(`missing at boot: ${missing.join(", ")}`);

export function serverEnv(env: Env = process.env): ServerEnv {
  const missing = missingServerEnv(env);
  if (missing.length) throw bootError(missing);
  return {
    databaseUrl: env.DATABASE_URL ?? "",
    baseURL: env.BETTER_AUTH_URL ?? "",
    secret: env.BETTER_AUTH_SECRET ?? "",
  };
}

export function workerEnv(env: Env = process.env): WorkerEnv {
  const missing = missingWorkerEnv(env);
  if (missing.length) throw bootError(missing);
  return { databaseUrl: env.DATABASE_URL ?? "" };
}
