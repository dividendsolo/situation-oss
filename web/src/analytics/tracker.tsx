import { type DeployEnv, isProductionDeploy, SITE_DOMAIN } from "@/share/site";
import { TRACKER_PATH } from "./first-party";

export const TRACKER_SITE = SITE_DOMAIN;

export function trackedSite(env: DeployEnv = process.env) {
  return isProductionDeploy(env) ? TRACKER_SITE : null;
}

export function TrackerHead({ env = process.env }: { env?: DeployEnv }) {
  const site = trackedSite(env);
  if (!site) return null;
  return <script defer src={TRACKER_PATH} data-site={site} />;
}
