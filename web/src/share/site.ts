export const SITE_DOMAIN = "situation.dividendsolo.com";

export type DeployEnv = { NODE_ENV?: string; BETTER_AUTH_URL?: string };

export function isProductionDeploy(env: DeployEnv) {
  if (env.NODE_ENV !== "production" || !env.BETTER_AUTH_URL) return false;
  try {
    return new URL(env.BETTER_AUTH_URL).hostname === SITE_DOMAIN;
  } catch {
    return false;
  }
}
