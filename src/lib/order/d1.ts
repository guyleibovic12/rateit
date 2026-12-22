import type Database from "better-sqlite3";

// A small D1-compatible surface over better-sqlite3. The ordering API was
// written against Cloudflare D1 (`prepare().bind().all()/first()/run()` and
// `batch()`), so this keeps those call sites intact on the shared SQLite file.

type Bindable = string | number | bigint | Buffer | null;

class Statement {
  constructor(
    private readonly db: Database.Database,
    private readonly sql: string,
    private readonly args: Bindable[] = []
  ) {}

  bind(...args: Bindable[]): Statement {
    return new Statement(this.db, this.sql, args);
  }

  all<T = unknown>(): { results: T[] } {
    return { results: this.db.prepare(this.sql).all(...this.args) as T[] };
  }

  first<T = unknown>(): T | null {
    return (this.db.prepare(this.sql).get(...this.args) as T | undefined) ?? null;
  }

  run(): { success: true; meta: { changes: number } } {
    const info = this.db.prepare(this.sql).run(...this.args);
    return { success: true, meta: { changes: info.changes } };
  }
}

export interface D1Like {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): { success: true; meta: { changes: number } }[];
}

export function d1(db: Database.Database): D1Like {
  return {
    prepare: (sql: string) => new Statement(db, sql),
    batch: (statements: Statement[]) =>
      db.transaction(() => statements.map((s) => s.run()))(),
  };
}
