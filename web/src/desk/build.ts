import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { situationsConfigPath } from "@/config/situations";

export const BUILD = process.env.DESK_BUILD ?? "dev";

export function changelogVersion(
  path = join(dirname(situationsConfigPath), "changelog.yml"),
) {
  try {
    return createHash("md5")
      .update(readFileSync(path))
      .digest("hex")
      .slice(0, 8);
  } catch {
    return "";
  }
}
