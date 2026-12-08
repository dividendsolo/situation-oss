import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

const compose = parse(readFileSync(join(ROOT, "docker-compose.yml"), "utf8"), {
  merge: true,
}) as { services: Record<string, { volumes?: string[] }> };

const mountsConfig = (service: string) =>
  (compose.services[service]?.volumes ?? []).some(
    (volume) =>
      volume.split(":").slice(0, 2).join(":") === "./config:/app/config",
  );

describe("the compose file the public cut ships", () => {
  it("mounts config into web and worker, so a roster edit applies on a restart", () => {
    expect(mountsConfig("web")).toBe(true);
    expect(mountsConfig("worker")).toBe(true);
  });
});
