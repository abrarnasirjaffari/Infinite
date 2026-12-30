import type {
  ExecutiveRole,
  StepOwnerLock,
  WorkerCliEngine,
} from "@infinite/shared";
import { spriteRuntime } from "../sprites/service.js";

const DEFAULT_LOCK_TTL_MS = 10 * 60 * 1000; // 10 minutes per milestone, refreshed via heartbeat
const SPRITE_LOCK_DIR = "/home/sprite/workspace/.infinite/locks";

export class StepLockConflictError extends Error {
  readonly existingLock: StepOwnerLock;
  constructor(existingLock: StepOwnerLock) {
    super(
      `Step "${existingLock.stepId}" on task "${existingLock.taskId}" is already locked by ${existingLock.ownerRole} (${existingLock.ownerWorkerId} · ${existingLock.engine})`
    );
    this.name = "StepLockConflictError";
    this.existingLock = existingLock;
  }
}

interface InternalLockRecord {
  lock: StepOwnerLock;
  expiresAtMs: number;
}

const activeLocks = new Map<string, InternalLockRecord>();

function lockKey(taskId: string, stepId: string): string {
  return `${taskId}::${stepId}`;
}

function sanitizeFilename(s: string): string {
  const cleaned = s
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/^\.+/, "_")
    .replace(/\.\./g, "_")
    .slice(0, 80);
  return cleaned && cleaned !== "." && cleaned !== ".." ? cleaned : "lock";
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function pruneExpiredLocks() {
  const now = Date.now();
  for (const [key, rec] of activeLocks.entries()) {
    if (rec.expiresAtMs <= now) {
      rec.lock.status = "expired";
      activeLocks.delete(key);
    }
  }
}

/**
 * Paperclip-style One-Owner Step Lock:
 * Guarantees only ONE worker owns a given (taskId, stepId) at any instant.
 * Mirrors an atomic lock file inside the persistent Fly.io Sprite disk when live.
 */
export async function acquireStepLock(input: {
  taskId: string;
  stepId: string;
  ownerWorkerId: string;
  ownerRole: ExecutiveRole;
  engine: WorkerCliEngine;
  ttlMs?: number;
  mirrorToSprite?: boolean;
}): Promise<StepOwnerLock> {
  pruneExpiredLocks();

  const key = lockKey(input.taskId, input.stepId);
  const existing = activeLocks.get(key);
  if (existing && existing.lock.ownerWorkerId !== input.ownerWorkerId) {
    throw new StepLockConflictError(existing.lock);
  }

  const now = Date.now();
  const rawTtl = input.ttlMs ?? DEFAULT_LOCK_TTL_MS;
  const ttlMs =
    typeof rawTtl === "number" && Number.isFinite(rawTtl)
      ? Math.max(1_000, Math.min(3_600_000, Math.round(rawTtl)))
      : DEFAULT_LOCK_TTL_MS;
  const expiresAtMs = now + ttlMs;
  const lock: StepOwnerLock = {
    taskId: input.taskId,
    stepId: input.stepId,
    ownerWorkerId: input.ownerWorkerId,
    ownerRole: input.ownerRole,
    engine: input.engine,
    acquiredAt: new Date(now).toISOString(),
    heartbeatAt: new Date(now).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
    status: "locked",
  };

  activeLocks.set(key, { lock, expiresAtMs });

  if (input.mirrorToSprite !== false && spriteRuntime.isLive) {
    const file = `${SPRITE_LOCK_DIR}/${sanitizeFilename(input.taskId)}_${sanitizeFilename(input.stepId)}.lock`;
    const payload = Buffer.from(JSON.stringify(lock), "utf8").toString("base64");
    await spriteRuntime
      .execCommand(
        `mkdir -p ${shellQuote(SPRITE_LOCK_DIR)} && printf '%s' ${shellQuote(payload)} | base64 -d > ${shellQuote(file)}`
      )
      .catch(() => undefined);
  }

  return lock;
}

export function heartbeatStepLock(
  taskId: string,
  stepId: string,
  ownerWorkerId: string,
  ttlMs = DEFAULT_LOCK_TTL_MS
): StepOwnerLock | null {
  pruneExpiredLocks();
  const rec = activeLocks.get(lockKey(taskId, stepId));
  if (!rec || rec.lock.ownerWorkerId !== ownerWorkerId) return null;
  const now = Date.now();
  rec.expiresAtMs = now + ttlMs;
  rec.lock.heartbeatAt = new Date(now).toISOString();
  rec.lock.expiresAt = new Date(rec.expiresAtMs).toISOString();
  return rec.lock;
}

export async function releaseStepLock(
  taskId: string,
  stepId: string,
  ownerWorkerId?: string,
  mirrorToSprite = true
): Promise<boolean> {
  const key = lockKey(taskId, stepId);
  const rec = activeLocks.get(key);
  if (!rec) return false;
  if (ownerWorkerId && rec.lock.ownerWorkerId !== ownerWorkerId) {
    return false;
  }
  rec.lock.status = "released";
  activeLocks.delete(key);

  if (mirrorToSprite && spriteRuntime.isLive) {
    const file = `${SPRITE_LOCK_DIR}/${sanitizeFilename(taskId)}_${sanitizeFilename(stepId)}.lock`;
    await spriteRuntime.execCommand(`rm -f '${file}'`).catch(() => undefined);
  }
  return true;
}

/**
 * Instant zero-AI lock release used by Stop / Pause / Undo commands.
 * Synchronous in-memory release (<1ms) + non-blocking Sprite lock cleanup.
 */
export function releaseAllTaskLocksInstant(taskId: string): number {
  let released = 0;
  for (const [key, rec] of activeLocks.entries()) {
    if (rec.lock.taskId === taskId) {
      rec.lock.status = "released";
      activeLocks.delete(key);
      released++;
    }
  }
  if (released > 0 && spriteRuntime.isLive) {
    const prefix = sanitizeFilename(taskId);
    void spriteRuntime
      .execCommand(`rm -f '${SPRITE_LOCK_DIR}/${prefix}_'*.lock`)
      .catch(() => undefined);
  }
  return released;
}

export function listActiveStepLocks(taskId?: string): StepOwnerLock[] {
  pruneExpiredLocks();
  const out: StepOwnerLock[] = [];
  for (const rec of activeLocks.values()) {
    if (!taskId || rec.lock.taskId === taskId) {
      out.push({ ...rec.lock });
    }
  }
  return out;
}
