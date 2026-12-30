import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentTask, WatchdogEventRecord } from "@infinite/shared";

interface SqliteStatement {
  run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Array<Record<string, unknown>>;
}

interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

interface NodeSqliteModule {
  DatabaseSync: new (location: string) => SqliteDatabase;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SQLITE_STATE_DIR = path.resolve(
  __dirname,
  "../../../../.infinite/state"
);
export const SQLITE_DB_PATH =
  process.env.INFINITE_DB_PATH?.trim() ||
  path.join(SQLITE_STATE_DIR, "infinite.db");

const require = createRequire(import.meta.url);

let dbInstance: SqliteDatabase | null = null;
let sqliteAvailable = false;
let initialized = false;

function initSchema(db: SqliteDatabase): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      spent_usd REAL NOT NULL DEFAULT 0,
      budget_cap_usd REAL NOT NULL DEFAULT 15,
      last_persisted_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
    CREATE INDEX IF NOT EXISTS idx_tasks_last_persisted ON tasks(last_persisted_at DESC);

    CREATE TABLE IF NOT EXISTS budget_ledger_entries (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      step_id TEXT NOT NULL,
      actor TEXT NOT NULL,
      amount_usd REAL NOT NULL,
      recorded_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_budget_task ON budget_ledger_entries(task_id, recorded_at DESC);

    CREATE TABLE IF NOT EXISTS watchdog_events (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_watchdog_created ON watchdog_events(created_at DESC);
  `);
}

function migrateLegacyJsonTasks(db: SqliteDatabase): void {
  if (!fs.existsSync(SQLITE_STATE_DIR)) return;
  const files = fs
    .readdirSync(SQLITE_STATE_DIR)
    .filter((f) => f.endsWith(".json") && !f.endsWith(".tmp"));
  if (files.length === 0) return;

  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO tasks (
      id, title, status, spent_usd, budget_cap_usd, last_persisted_at, updated_at, payload_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const file of files) {
    try {
      const fullPath = path.join(SQLITE_STATE_DIR, file);
      const raw = fs.readFileSync(fullPath, "utf8");
      const parsed = JSON.parse(raw) as Partial<AgentTask>;
      if (
        !parsed ||
        typeof parsed.id !== "string" ||
        !parsed.id.trim() ||
        typeof parsed.title !== "string" ||
        !Array.isArray(parsed.checklist)
      ) {
        continue;
      }
      const nowIso = new Date().toISOString();
      const persistedAt = parsed.resilience?.lastPersistedAt || nowIso;
      insertStmt.run(
        parsed.id,
        parsed.title,
        parsed.status || "working",
        Number(parsed.spentUsd || 0),
        Number(parsed.budgetCapUsd || 15),
        persistedAt,
        nowIso,
        raw
      );
    } catch {
      // skip corrupt legacy files
    }
  }
}

export function getSqliteDb(): SqliteDatabase | null {
  if (initialized) return dbInstance;
  initialized = true;

  try {
    const dir = path.dirname(SQLITE_DB_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const mod = require("node:sqlite") as NodeSqliteModule;
    const db = new mod.DatabaseSync(SQLITE_DB_PATH);
    initSchema(db);
    migrateLegacyJsonTasks(db);
    dbInstance = db;
    sqliteAvailable = true;
    return dbInstance;
  } catch (err) {
    console.warn(
      "[Infinite SQLite] node:sqlite unavailable, falling back to JSON store:",
      err instanceof Error ? err.message : String(err)
    );
    dbInstance = null;
    sqliteAvailable = false;
    return null;
  }
}

export function isSqliteEnabled(): boolean {
  getSqliteDb();
  return sqliteAvailable;
}

export function upsertTaskInSqlite(task: AgentTask): boolean {
  const db = getSqliteDb();
  if (!db) return false;

  const nowIso = new Date().toISOString();
  const persistedAt = task.resilience?.lastPersistedAt || nowIso;
  const payloadJson = JSON.stringify(task);

  db.prepare(`
    INSERT INTO tasks (
      id, title, status, spent_usd, budget_cap_usd, last_persisted_at, updated_at, payload_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      status = excluded.status,
      spent_usd = excluded.spent_usd,
      budget_cap_usd = excluded.budget_cap_usd,
      last_persisted_at = excluded.last_persisted_at,
      updated_at = excluded.updated_at,
      payload_json = excluded.payload_json
  `).run(
    task.id,
    task.title,
    task.status,
    Number(task.spentUsd || 0),
    Number(task.budgetCapUsd || 15),
    persistedAt,
    nowIso,
    payloadJson
  );

  // Sync budget ledger entries idempotently
  const entries = task.resilience?.budgetLedger?.entries;
  if (Array.isArray(entries) && entries.length > 0) {
    const ledgerStmt = db.prepare(`
      INSERT OR IGNORE INTO budget_ledger_entries (
        id, task_id, step_id, actor, amount_usd, recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const entry of entries) {
      ledgerStmt.run(
        entry.id,
        task.id,
        entry.stepId,
        entry.actor,
        entry.amountUsd,
        entry.recordedAt
      );
    }
  }

  return true;
}

export function getTaskFromSqlite(taskId: string): AgentTask | null {
  const db = getSqliteDb();
  if (!db) return null;

  const row = db
    .prepare("SELECT payload_json FROM tasks WHERE id = ?")
    .get(taskId);
  if (!row || typeof row.payload_json !== "string") return null;
  try {
    return JSON.parse(row.payload_json) as AgentTask;
  } catch {
    return null;
  }
}

export function getAllTasksFromSqlite(): AgentTask[] | null {
  const db = getSqliteDb();
  if (!db) return null;

  const rows = db
    .prepare("SELECT payload_json FROM tasks ORDER BY last_persisted_at DESC")
    .all();
  const tasks: AgentTask[] = [];
  for (const row of rows) {
    if (typeof row.payload_json !== "string") continue;
    try {
      tasks.push(JSON.parse(row.payload_json) as AgentTask);
    } catch {
      // skip corrupt row
    }
  }
  return tasks;
}

export function deleteTaskFromSqlite(taskId: string): boolean {
  const db = getSqliteDb();
  if (!db) return false;
  db.prepare("DELETE FROM budget_ledger_entries WHERE task_id = ?").run(taskId);
  db.prepare("DELETE FROM tasks WHERE id = ?").run(taskId);
  return true;
}

export function recordWatchdogEventInSqlite(
  event: WatchdogEventRecord
): void {
  const db = getSqliteDb();
  if (!db) return;
  try {
    db.prepare(`
      INSERT OR REPLACE INTO watchdog_events (
        id, task_id, event_type, detail, created_at
      ) VALUES (?, ?, ?, ?, ?)
    `).run(
      event.id,
      event.taskId,
      event.eventType,
      event.detail,
      event.createdAt
    );
    // Keep table bounded to latest 200 events
    db.exec(`
      DELETE FROM watchdog_events
      WHERE id NOT IN (
        SELECT id FROM watchdog_events ORDER BY created_at DESC LIMIT 200
      )
    `);
  } catch {
    // non-fatal audit logging
  }
}

export function getRecentWatchdogEventsFromSqlite(
  limit = 25
): WatchdogEventRecord[] {
  const db = getSqliteDb();
  if (!db) return [];
  try {
    const rows = db
      .prepare(
        "SELECT id, task_id, event_type, detail, created_at FROM watchdog_events ORDER BY created_at DESC LIMIT ?"
      )
      .all(Math.max(1, Math.min(100, limit)));
    return rows.map((r) => ({
      id: String(r.id),
      taskId: String(r.task_id),
      eventType: String(r.event_type) as WatchdogEventRecord["eventType"],
      detail: String(r.detail),
      createdAt: String(r.created_at),
    }));
  } catch {
    return [];
  }
}
