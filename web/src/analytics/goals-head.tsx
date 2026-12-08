import {
  GOAL_COOKIE_SNIPPET,
  goalReporterSnippet,
  SHARE_OPEN_SNIPPET,
} from "./goals";
import { trackedSite } from "./tracker";

export function GoalsHead({
  env = process.env,
  nonce,
}: {
  env?: { NODE_ENV?: string; BETTER_AUTH_URL?: string };
  nonce?: string | null;
}) {
  return (
    <script id="situation-goals" nonce={nonce ?? undefined}>
      {goalReporterSnippet(trackedSite(env)) +
        SHARE_OPEN_SNIPPET +
        GOAL_COOKIE_SNIPPET}
    </script>
  );
}
