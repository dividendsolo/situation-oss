import { isAsset } from "@/http/asset-path";

export type Door = {
  slots: number;
  patienceMs: number;
  busyPage: string;
};

export const SLOTS_PER_PROCESS = 4;
export const PATIENCE_MS = 2_000;

const AT_ONCE_PATHS = new Set(["/session/new"]);
const AT_ONCE_PREFIXES = ["/media/"];

export const answersAtOnce = (url: string | undefined) => {
  const path = (url ?? "/").split("?")[0];
  return (
    AT_ONCE_PATHS.has(path) ||
    isAsset(path) ||
    AT_ONCE_PREFIXES.some((prefix) => path.startsWith(prefix))
  );
};
