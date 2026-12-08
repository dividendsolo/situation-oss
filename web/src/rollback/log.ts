import { appendFile } from "node:fs/promises";

export type RollbackEntry =
  | { kind: "sign_up"; at: string; email: string }
  | {
      kind: "polar_webhook";
      at: string;
      type: string;
      email: string | null;
      orderId: string | null;
      productId: string | null;
    };

export type RollbackLog = {
  append(entry: RollbackEntry): Promise<void>;
};

export const silentRollbackLog: RollbackLog = {
  append: () => Promise.resolve(),
};

export function fileRollbackLog(path: string): RollbackLog {
  return {
    append: async (entry) => {
      await appendFile(path, `${JSON.stringify(entry)}\n`, "utf8");
    },
  };
}

export function rollbackLogFromEnv(
  env: Record<string, string | undefined>,
): RollbackLog {
  const path = env.ROLLBACK_LOG_PATH;
  return path ? fileRollbackLog(path) : silentRollbackLog;
}

export async function appendQuietly(
  log: RollbackLog,
  entry: RollbackEntry,
): Promise<void> {
  try {
    await log.append(entry);
  } catch (error) {
    console.error(`[rollback] ${(error as Error).message}`);
  }
}
