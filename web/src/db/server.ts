import { connect } from "./client";

let db: ReturnType<typeof connect> | undefined;

export function getDb() {
  db ??= connect();
  return db;
}
