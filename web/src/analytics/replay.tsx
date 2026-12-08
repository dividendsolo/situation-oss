import type { DeployEnv } from "@/share/site";
import { REPLAY_PATH } from "./first-party";
import { trackedSite } from "./tracker";

export function ReplayHead({ env = process.env }: { env?: DeployEnv }) {
  const site = trackedSite(env);
  if (!site) return null;
  return <script defer src={REPLAY_PATH} data-site={site} />;
}
