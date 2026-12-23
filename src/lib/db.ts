// The database inside the Durable Object (cloudflare/worker.ts), offered with the
// same few calls the server version gets from better-sqlite3.
import { setupSchema } from "./schema";

interface Storage {
  sql: { exec(query: string, ...values: unknown[]): { toArray(): Record<string, unknown>[] } };
  transactionSync<T>(fn: () => T): T;
}

let storage: Storage;

/** Called once, when the Durable Object starts. */
export function openDb(s: Storage) {
  storage = s;
  storage.sql.exec(`CREATE TABLE IF NOT EXISTS files (
    name TEXT NOT NULL, part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (name, part)
  ) WITHOUT ROWID`);
  setupSchema(db);
}

const rows = (sql: string, values: unknown[]) => storage.sql.exec(sql, ...values).toArray();

export const db = {
  exec: (sql: string) => void rows(sql, []),
  prepare: (sql: string) => ({
    get: (...values: unknown[]): unknown => rows(sql, values)[0],
    all: (...values: unknown[]): unknown[] => rows(sql, values),
    run: (...values: unknown[]) => {
      rows(sql, values);
      return { changes: rows(`SELECT changes() AS n`, [])[0].n as number };
    },
  }),
  transaction: (fn: () => void) => () => storage.transactionSync(fn),
};
