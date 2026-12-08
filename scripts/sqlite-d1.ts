import { DatabaseSync } from "node:sqlite";
import type { Db, DbStatement } from "../worker/api";

/* D1 stood in by node:sqlite for the server checks (scripts/ringfall-server.ts, scripts/keep-versus.ts) and the shots. */

/** D1's statement over node:sqlite: bind, then run / first / all. */
export class Statement implements DbStatement {
  constructor(
    private db: DatabaseSync,
    private sql: string,
    private values: unknown[] = [],
  ) {}
  bind(...values: unknown[]) {
    return new Statement(this.db, this.sql, values);
  }
  private params() {
    return this.values as (string | number | null)[];
  }
  async run() {
    const r = this.db.prepare(this.sql).run(...this.params());
    return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
  async first<T = Record<string, unknown>>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...this.params()) as T | undefined) ?? null;
  }
  async all<T = Record<string, unknown>>() {
    return { success: true, results: this.db.prepare(this.sql).all(...this.params()) as T[] };
  }
  /** The statement run synchronously, inside a batch's transaction; its result as D1's batch gives it. */
  runNow() {
    const r = this.db.prepare(this.sql).run(...this.params());
    return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
}

/** D1's database over node:sqlite; `batch()` runs its statements in one transaction, as D1 does. */
export class SqliteD1 implements Db {
  constructor(readonly db: DatabaseSync) {}
  prepare(sql: string) {
    return new Statement(this.db, sql);
  }
  async batch(statements: DbStatement[]) {
    this.db.exec("BEGIN");
    let results;
    try {
      results = statements.map((s) => (s as Statement).runNow());
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
    return results;
  }
}
