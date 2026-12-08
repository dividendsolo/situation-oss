import { describe, expect, it } from "vitest";
import {
  FEATURE_KEYS,
  missingServerEnv,
  missingWorkerEnv,
  serverEnv,
  workerEnv,
} from "./env";

const server = {
  DATABASE_URL: "postgres://situation:verify-only@postgres:5432/situation",
  BETTER_AUTH_URL: "http://localhost:4000",
  BETTER_AUTH_SECRET: "verify-only",
};

describe("the server boot", () => {
  it("names every key a boot needs", () => {
    expect(missingServerEnv({})).toEqual([
      "DATABASE_URL",
      "BETTER_AUTH_URL",
      "BETTER_AUTH_SECRET",
    ]);
  });

  it("boots with no mail key, since mail is an optional part", () => {
    expect(missingServerEnv(server)).toEqual([]);
  });

  it("takes the Resend key as the production mail transport", () => {
    expect(missingServerEnv({ ...server, RESEND_API_KEY: "re_test" })).toEqual(
      [],
    );
  });

  it("takes the SMTP host when set, so a run can capture mail instead", () => {
    expect(missingServerEnv({ ...server, SMTP_HOST: "mail" })).toEqual([]);
  });

  it("fails with one error that names every missing key", () => {
    expect(() => serverEnv({})).toThrow(
      "missing at boot: DATABASE_URL, BETTER_AUTH_URL, BETTER_AUTH_SECRET",
    );
  });

  it("keeps the keys a boot needs, so no reader has to name them again", () => {
    expect(serverEnv({ ...server, RESEND_API_KEY: "re_test" })).toEqual({
      databaseUrl: server.DATABASE_URL,
      baseURL: server.BETTER_AUTH_URL,
      secret: server.BETTER_AUTH_SECRET,
    });
  });
});

describe("the worker boot", () => {
  it("needs the database and nothing a feature key covers", () => {
    expect(missingWorkerEnv({ DATABASE_URL: server.DATABASE_URL })).toEqual([]);
    expect(workerEnv({ DATABASE_URL: server.DATABASE_URL })).toEqual({
      databaseUrl: server.DATABASE_URL,
    });
  });

  it("fails when the database is missing", () => {
    expect(() => workerEnv({})).toThrow("missing at boot: DATABASE_URL");
  });
});

describe("a feature that is off", () => {
  it("asks for no key at a boot, so no deploy needs a secret line for it", () => {
    const live = { ...server, RESEND_API_KEY: "re_test" };
    for (const key of FEATURE_KEYS) {
      expect(missingServerEnv(live)).not.toContain(key);
      expect(
        missingWorkerEnv({ DATABASE_URL: server.DATABASE_URL }),
      ).not.toContain(key);
    }
  });
});
