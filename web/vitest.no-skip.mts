import type { Reporter, TestModule, Vitest } from "vitest/node";

export default class NoSkipReporter implements Reporter {
  private filtered = false;

  onInit(vitest: Vitest) {
    this.filtered = Boolean(vitest.config.testNamePattern);
  }

  onTestRunEnd(testModules: ReadonlyArray<TestModule>) {
    if (this.filtered) return;
    const skipped: string[] = [];
    for (const mod of testModules) {
      for (const test of mod.children.allTests()) {
        if (test.result().state === "skipped")
          skipped.push(`${mod.moduleId}: ${test.fullName}`);
      }
    }
    if (skipped.length === 0) return;
    console.error(
      [
        "",
        `FAIL: ${skipped.length} skipped test(s): it.skip, skipIf, todo, fixme and a skip inside a test all count, and a skip is a failure here.`,
        "A run filtered with -t is left alone: the tests it filters out are not skips. Anything else: fix the cause, change the test, or delete it.",
      ].join("\n"),
    );
    for (const s of skipped) console.error(`  - ${s}`);
    process.exitCode = 1;
  }
}
