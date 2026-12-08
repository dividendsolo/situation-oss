import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import NoSkipReporter from "./vitest.no-skip.mjs";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    reporters: ["default", new NoSkipReporter()],
    include: ["src/**/*.{test,spec}.{ts,tsx,js,jsx,mjs}"],
    pool: "threads",
    maxWorkers: "100%",
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
