import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  AgentTask,
  TaskBudgetLedger,
  TaskHorizonCategory,
  TaskResilienceState,
  TaskTimeBudget,
  TaskTimeWindowOption,
} from "@infinite/shared";
import { spriteRuntime } from "../sprites/service.js";
import {
  listActiveStepLocks,
  releaseAllTaskLocksInstant,
} from "../workers/stepLock.js";
import {
  deleteTaskFromSqlite,
  getAllTasksFromSqlite,
  getTaskFromSqlite,
  isSqliteEnabled,
  SQLITE_DB_PATH,
  upsertTaskInSqlite,
} from "./sqliteStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const LOCAL_STATE_DIR = path.resolve(
  __dirname,
  "../../../../.infinite/state"
);
export const SPRITE_STATE_DIR = "/home/sprite/workspace/.infinite/state";
export const MAX_HORIZON_HOURS = 48;

export function resolveTimeBudgetForTask(input: {
  windowMode?: TaskTimeWindowOption;
  estimatedTotalMinutes?: number;
  horizonCategory?: TaskHorizonCategory;
  existing?: TaskTimeBudget;
}): TaskTimeBudget {
  const windowMode: TaskTimeWindowOption =
    input.windowMode || input.existing?.windowMode || "auto";
  const horizonCategory: TaskHorizonCategory =
    input.horizonCategory || input.existing?.horizonCategory || "standard";
  const estimatedTotalMinutes = Math.max(
    1,
    Math.round(
      input.estimatedTotalMinutes ??
        input.existing?.estimatedTotalMinutes ??
        30
    )
  );
  const extensionsCount = input.existing?.extensionsCount ?? 0;
  const extendedHoursTotal = input.existing?.extendedHoursTotal ?? 0;

  let baseHours = MAX_HORIZON_HOURS;
  let noHardTimeWall = false;

  if (windowMode === "1h") {
    baseHours = 1;
  } else if (windowMode === "12h") {
    baseHours = 12;
  } else if (windowMode === "48h") {
    baseHours = 48;
  } else if (windowMode === "48h+") {
    baseHours = 72;
    noHardTimeWall = true;
  } else {
    // Smart Auto window based on PM Brain horizon classification & estimated duration
    if (horizonCategory === "quick") {
      baseHours = 1;
    } else if (horizonCategory === "long_horizon") {
      baseHours = 48;
      noHardTimeWall = true;
    } else {
      baseHours = estimatedTotalMinutes <= 60 ? 1 : estimatedTotalMinutes <= 360 ? 12 : 48;
    }
  }

  return {
    windowMode,
    horizonCategory,
    windowHours: baseHours + extendedHoursTotal,
    estimatedTotalMinutes,
    extensionsCount,
    extendedHoursTotal,
    noHardTimeWall: noHardTimeWall || extensionsCount > 0,
  };
}

function sanitizeTaskId(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 64);
}

function ensureLocalStateDir(): void {
  if (!fs.existsSync(LOCAL_STATE_DIR)) {
    fs.mkdirSync(LOCAL_STATE_DIR, { recursive: true });
  }
}

export function ensureTaskResilience(task: AgentTask): TaskResilienceState {
  if (!task.timeBudget) {
    task.timeBudget = resolveTimeBudgetForTask({
      windowMode: task.timeWindow || "auto",
      estimatedTotalMinutes: task.plan?.estimatedTotalMinutes,
      horizonCategory: task.plan?.horizonCategory,
    });
  }

  if (task.resilience) {
    // Keep budget ledger cap/spend strictly monotonic & pause-proof
    const ledger = task.resilience.budgetLedger;
    ledger.budgetCapUsd = task.budgetCapUsd;
    ledger.warningThresholdUsd = Number((task.budgetCapUsd * 0.8).toFixed(2));
    if (task.spentUsd > ledger.spentUsd) {
      ledger.spentUsd = Number(task.spentUsd.toFixed(2));
    } else if (ledger.spentUsd > task.spentUsd) {
      // Never allow a reload/pause to decrease cumulative spend!
      task.spentUsd = ledger.spentUsd;
    }
    task.resilience.windowHours = task.timeBudget.windowHours;
    task.resilience.extensionsCount = task.timeBudget.extensionsCount;
    task.resilience.noHardTimeWall = task.timeBudget.noHardTimeWall;
    return task.resilience;
  }

  const now = Date.now();
  const initialWindowHours = Math.max(
    1,
    task.timeBudget?.windowHours || MAX_HORIZON_HOURS
  );
  const expiresAtIso = new Date(
    now + initialWindowHours * 60 * 60 * 1000
  ).toISOString();

  const ledger: TaskBudgetLedger = {
    taskId: task.id,
    budgetCapUsd: task.budgetCapUsd,
    spentUsd: Number(task.spentUsd.toFixed(2)),
    warningThresholdUsd: Number((task.budgetCapUsd * 0.8).toFixed(2)),
    warning80Emitted: task.spentUsd >= task.budgetCapUsd * 0.8,
    hardCapTripped: task.spentUsd >= task.budgetCapUsd,
    verifiedZeroActiveWorkers: listActiveStepLocks(task.id).length === 0,
    entries: [],
    updatedAt: new Date(now).toISOString(),
  };

  let lastDone = -1;
  for (let i = 0; i < task.checklist.length; i++) {
    if (task.checklist[i].status === "done") lastDone = i;
  }

  const state: TaskResilienceState = {
    taskId: task.id,
    startedAtIso: new Date(now).toISOString(),
    expiresAtIso,
    windowHours: initialWindowHours,
    extensionsCount: task.timeBudget.extensionsCount,
    noHardTimeWall: task.timeBudget.noHardTimeWall,
    lastCheckpointId: task.activeCheckpointId || "ckpt_001",
    lastPersistedAt: new Date(now).toISOString(),
    lastCompletedStepIndex: lastDone,
    recoveryCount: 0,
    lastRecoveryDecision: "idle",
    persistedToLocalDisk: false,
    persistedToSpriteDisk: false,
    budgetLedger: ledger,
  };

  task.resilience = state;
  return state;
}

export async function extendTaskHorizon(
  task: AgentTask,
  addHours = 24
): Promise<{
  addedHours: number;
  windowHours: number;
  expiresAtIso: string;
  extensionsCount: number;
  timeBudget: TaskTimeBudget;
  resilience: TaskResilienceState;
}> {
  const safeHours = Math.max(1, Math.min(168, Math.round(Number(addHours) || 24)));
  const res = ensureTaskResilience(task);
  const currentBudget = task.timeBudget!;
  const currentExpiresMs = Date.parse(res.expiresAtIso);
  const baseMs = Number.isFinite(currentExpiresMs)
    ? Math.max(Date.now(), currentExpiresMs)
    : Date.now();
  const nextExpiresIso = new Date(
    baseMs + safeHours * 60 * 60 * 1000
  ).toISOString();

  const nextBudget: TaskTimeBudget = {
    ...currentBudget,
    windowHours: currentBudget.windowHours + safeHours,
    extensionsCount: currentBudget.extensionsCount + 1,
    extendedHoursTotal: currentBudget.extendedHoursTotal + safeHours,
    noHardTimeWall: true,
  };

  task.timeBudget = nextBudget;
  if (nextBudget.windowHours > 48) {
    task.timeWindow = "48h+";
  }
  res.expiresAtIso = nextExpiresIso;
  res.windowHours = nextBudget.windowHours;
  res.extensionsCount = nextBudget.extensionsCount;
  res.noHardTimeWall = true;

  await persistTaskState(task, { mirrorToSprite: true });

  return {
    addedHours: safeHours,
    windowHours: nextBudget.windowHours,
    expiresAtIso: nextExpiresIso,
    extensionsCount: nextBudget.extensionsCount,
    timeBudget: nextBudget,
    resilience: res,
  };
}

/**
 * Pause-proof & crash-proof budget spend recorder (Paperclip + NOCA pattern):
 * - Appends spend to the durable ledger before persisting to disk
 * - Emits 80% warning once
 * - At 100% hard cap, stops the task, releases all One-Owner Step Locks,
 *   and verifies zero active workers remain.
 */
export async function recordPauseProofSpend(
  task: AgentTask,
  input: {
    stepId: string;
    actor: string;
    amountUsd: number;
    mirrorToSprite?: boolean;
  }
): Promise<{
  allowed: boolean;
  warning80JustTriggered: boolean;
  hardCapJustTripped: boolean;
  ledger: TaskBudgetLedger;
}> {
  const res = ensureTaskResilience(task);
  const ledger = res.budgetLedger;
  const amount = Math.max(0, Number(input.amountUsd) || 0);

  // Already hard-capped -> block immediately!
  if (ledger.hardCapTripped || ledger.spentUsd >= ledger.budgetCapUsd) {
    ledger.hardCapTripped = true;
    releaseAllTaskLocksInstant(task.id);
    ledger.verifiedZeroActiveWorkers = listActiveStepLocks(task.id).length === 0;
    task.status = "stopped";
    task.paused = false;
    await persistTaskState(task, { mirrorToSprite: input.mirrorToSprite });
    return {
      allowed: false,
      warning80JustTriggered: false,
      hardCapJustTripped: false,
      ledger,
    };
  }

  // Check if this spend would exceed the hard cap
  const projected = Number((ledger.spentUsd + amount).toFixed(2));
  if (projected >= ledger.budgetCapUsd) {
    ledger.spentUsd = Math.min(projected, ledger.budgetCapUsd);
    task.spentUsd = ledger.spentUsd;
    ledger.hardCapTripped = true;
    ledger.updatedAt = new Date().toISOString();
    ledger.entries.push({
      id: `bud_${Date.now().toString(36)}`,
      stepId: input.stepId,
      actor: input.actor,
      amountUsd: amount,
      recordedAt: ledger.updatedAt,
    });

    // Verified 100% emergency stop: release all locks & confirm zero active workers!
    releaseAllTaskLocksInstant(task.id);
    const remainingLocks = listActiveStepLocks(task.id);
    ledger.verifiedZeroActiveWorkers = remainingLocks.length === 0;
    task.activeLocks = remainingLocks;
    task.status = "stopped";
    task.paused = false;
    for (const w of task.workers) {
      if (w.status === "working" || w.status === "fixing") {
        w.status = "idle";
        w.currentAction = "Stopped by 100% hard budget cap";
      }
    }
    res.lastRecoveryDecision = "budget_cap_locked";
    res.lastRecoveryNote = `Hard cap $${ledger.budgetCapUsd.toFixed(2)} reached — verified 0 active workers.`;
    await persistTaskState(task, { mirrorToSprite: input.mirrorToSprite });

    return {
      allowed: false,
      warning80JustTriggered: false,
      hardCapJustTripped: true,
      ledger,
    };
  }

  // Safe spend within budget
  ledger.spentUsd = projected;
  task.spentUsd = projected;
  ledger.updatedAt = new Date().toISOString();
  ledger.entries.push({
    id: `bud_${Date.now().toString(36)}`,
    stepId: input.stepId,
    actor: input.actor,
    amountUsd: amount,
    recordedAt: ledger.updatedAt,
  });

  let warning80JustTriggered = false;
  if (!ledger.warning80Emitted && ledger.spentUsd >= ledger.warningThresholdUsd) {
    ledger.warning80Emitted = true;
    warning80JustTriggered = true;
  }

  await persistTaskState(task, { mirrorToSprite: input.mirrorToSprite });
  return {
    allowed: true,
    warning80JustTriggered,
    hardCapJustTripped: false,
    ledger,
  };
}

/**
 * Atomically persists full task state (checklist, checkpoints, pause-proof budget ledger,
 * and 48h window) to local `.infinite/state/<taskId>.json` and optionally mirrors to
 * `/home/sprite/workspace/.infinite/state/<taskId>.json` on Fly.io Sprite.
 */
export async function persistTaskState(
  task: AgentTask,
  options?: { mirrorToSprite?: boolean; checkpointId?: string }
): Promise<TaskResilienceState> {
  const res = ensureTaskResilience(task);
  let lastDone = -1;
  for (let i = 0; i < task.checklist.length; i++) {
    if (task.checklist[i].status === "done") lastDone = i;
  }
  res.lastCompletedStepIndex = lastDone;
  if (options?.checkpointId) {
    res.lastCheckpointId = options.checkpointId;
    task.activeCheckpointId = options.checkpointId;
  } else if (task.activeCheckpointId) {
    res.lastCheckpointId = task.activeCheckpointId;
  }
  res.lastPersistedAt = new Date().toISOString();
  res.budgetLedger.verifiedZeroActiveWorkers =
    listActiveStepLocks(task.id).length === 0;

  ensureLocalStateDir();
  const safeId = sanitizeTaskId(task.id);
  const filePath = path.join(LOCAL_STATE_DIR, `${safeId}.json`);
  const writeAtomicJson = (payload: string) => {
    const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
    try {
      fs.writeFileSync(tmpPath, payload, "utf8");
      fs.renameSync(tmpPath, filePath);
    } catch (err) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
      throw err;
    }
  };
  res.persistedToLocalDisk = true;

  const savedToSqlite = upsertTaskInSqlite(task);
  if (!savedToSqlite) {
    writeAtomicJson(JSON.stringify(task, null, 2));
  }

  if (options?.mirrorToSprite && spriteRuntime.isLive) {
    const compactJson = JSON.stringify(task);
    const b64 = Buffer.from(compactJson, "utf8").toString("base64");
    const spriteFile = `${SPRITE_STATE_DIR}/${safeId}.json`;
    const execRes = await spriteRuntime
      .execCommand(
        `mkdir -p '${SPRITE_STATE_DIR}' && printf '%s' '${b64}' | base64 -d > '${spriteFile}.tmp' && mv '${spriteFile}.tmp' '${spriteFile}' && echo SAVED`
      )
      .catch(() => ({ stdout: "", stderr: "", exitCode: 1 }));
    res.persistedToSpriteDisk =
      execRes.exitCode === 0 && execRes.stdout.includes("SAVED");
    // Re-write local flag cleanly
    if (!upsertTaskInSqlite(task)) {
      writeAtomicJson(JSON.stringify(task, null, 2));
    }
  }

  return res;
}

function isValidPersistedTask(value: unknown): value is AgentTask {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.id === "string" &&
    obj.id.trim().length > 0 &&
    typeof obj.title === "string" &&
    Array.isArray(obj.checklist) &&
    Array.isArray(obj.checkpoints) &&
    Array.isArray(obj.logs)
  );
}

export function getStateStorageInfo(): {
  backend: "sqlite" | "json";
  dbPath: string;
} {
  return {
    backend: isSqliteEnabled() ? "sqlite" : "json",
    dbPath: SQLITE_DB_PATH,
  };
}

export function loadPersistedTaskById(taskId: string): AgentTask | null {
  if (isSqliteEnabled()) {
    const fromDb = getTaskFromSqlite(taskId);
    if (fromDb && isValidPersistedTask(fromDb)) {
      ensureTaskResilience(fromDb);
      return fromDb;
    }
  }
  const safeId = sanitizeTaskId(taskId);
  const filePath = path.join(LOCAL_STATE_DIR, `${safeId}.json`);
  if (!fs.existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (!isValidPersistedTask(parsed)) return null;
    ensureTaskResilience(parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function loadAllPersistedTasks(): AgentTask[] {
  if (isSqliteEnabled()) {
    const fromDb = getAllTasksFromSqlite();
    if (fromDb) {
      const valid: AgentTask[] = [];
      for (const t of fromDb) {
        if (isValidPersistedTask(t)) {
          ensureTaskResilience(t);
          valid.push(t);
        }
      }
      return valid;
    }
  }

  ensureLocalStateDir();
  const files = fs
    .readdirSync(LOCAL_STATE_DIR)
    .filter((f) => f.endsWith(".json") && !f.endsWith(".tmp"));
  const loaded: AgentTask[] = [];
  for (const f of files) {
    try {
      const raw = fs.readFileSync(path.join(LOCAL_STATE_DIR, f), "utf8");
      const parsed = JSON.parse(raw);
      if (isValidPersistedTask(parsed)) {
        ensureTaskResilience(parsed);
        loaded.push(parsed);
      }
    } catch {
      // skip corrupt or unrelated files
    }
  }
  return loaded.sort((a, b) =>
    (b.resilience?.lastPersistedAt || "").localeCompare(
      a.resilience?.lastPersistedAt || ""
    )
  );
}

export function deletePersistedTaskState(taskId: string): void {
  deleteTaskFromSqlite(taskId);
  const safeId = sanitizeTaskId(taskId);
  const filePath = path.join(LOCAL_STATE_DIR, `${safeId}.json`);
  const tmpPath = `${filePath}.tmp`;
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
  if (fs.existsSync(tmpPath)) {
    fs.unlinkSync(tmpPath);
  }
  if (spriteRuntime.isLive) {
    const spriteFile = `${SPRITE_STATE_DIR}/${safeId}.json`;
    void spriteRuntime
      .execCommand(`rm -f '${spriteFile}' '${spriteFile}.tmp'`)
      .catch(() => undefined);
  }
}
