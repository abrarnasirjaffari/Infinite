import type {
  AgentTask,
  ChecklistItem,
  RecoveryDecision,
  ResilienceStatusSummary,
  WatchdogStatusSummary,
} from "@infinite/shared";
import { spriteRuntime } from "../sprites/service.js";
import { releaseAllTaskLocksInstant } from "../workers/stepLock.js";
import {
  ensureTaskResilience,
  getStateStorageInfo,
  LOCAL_STATE_DIR,
  MAX_HORIZON_HOURS,
  persistTaskState,
  SPRITE_STATE_DIR,
} from "./stateStore.js";

const RISKY_STEP_PATTERN =
  /\b(deploy|publish|push|force-?push|merge|pr\b|pay|purchase|charge|billing|transfer|refund|wire|invoice|delete|destroy|drop|wipe|truncate|revoke|migrate|release|send|email|tweet|post|submit)\b/i;

export interface CrashRecoveryAnalysis {
  taskId: string;
  decision: RecoveryDecision;
  resumeStepIndex: number;
  interruptedStep?: ChecklistItem;
  interruptedStepRisky: boolean;
  reason: string;
}

function tsNow(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/**
 * NOCA Safe Crash Recovery Classifier:
 * Determines whether an interrupted milestone carries irreversible external side effects.
 * Risky steps (deploy, pay, delete, send, submit, or requiresApproval=true) MUST NEVER
 * be blindly retried after a crash or restart.
 */
export function isStepRiskySideEffect(step?: ChecklistItem | null): boolean {
  if (!step) return false;
  if (step.requiresApproval) return true;
  if (step.status === "waiting_approval") return true;
  if (step.worker.toLowerCase().includes("firewall")) return true;
  return RISKY_STEP_PATTERN.test(`${step.title} ${step.detail}`);
}

export function analyzeCrashRecovery(task: AgentTask): CrashRecoveryAnalysis {
  const res = ensureTaskResilience(task);
  const ledger = res.budgetLedger;

  // 0. Standalone Direct Chat conversations have no build milestones to recover
  if (task.projectContext?.mode === "chat") {
    return {
      taskId: task.id,
      decision: "completed",
      resumeStepIndex: -1,
      interruptedStepRisky: false,
      reason: "Standalone Direct Chat conversation — ready for your next message.",
    };
  }

  // 1. Pause-proof hard budget cap always wins
  if (ledger.hardCapTripped || ledger.spentUsd >= ledger.budgetCapUsd) {
    return {
      taskId: task.id,
      decision: "budget_cap_locked",
      resumeStepIndex: -1,
      interruptedStepRisky: false,
      reason: `Pause-proof budget cap locked ($${ledger.spentUsd.toFixed(2)} / $${ledger.budgetCapUsd.toFixed(2)}).`,
    };
  }

  // 2. Check execution horizon expiry (48h+ / noHardTimeWall tasks never hit an artificial time wall while budget remains)
  const noHardWall = Boolean(
    res.noHardTimeWall ||
      task.timeBudget?.noHardTimeWall ||
      task.timeWindow === "48h+"
  );
  const expiresMs = Date.parse(res.expiresAtIso);
  if (!noHardWall && (Number.isNaN(expiresMs) || expiresMs < Date.now())) {
    const windowHours =
      task.timeBudget?.windowHours ?? res.windowHours ?? MAX_HORIZON_HOURS;
    return {
      taskId: task.id,
      decision: "idle",
      resumeStepIndex: -1,
      interruptedStepRisky: false,
      reason: `${windowHours}h execution window elapsed — click +24h Extend or start a fresh task.`,
    };
  }

  // 3. Completed tasks need no recovery
  if (task.status === "completed") {
    return {
      taskId: task.id,
      decision: "completed",
      resumeStepIndex: -1,
      interruptedStepRisky: false,
      reason: "Task already completed with verified Proof Receipt.",
    };
  }

  // 4. Respect explicit user pause / hard stop unless explicitly recovering
  if (task.paused) {
    return {
      taskId: task.id,
      decision: "idle",
      resumeStepIndex: Math.max(0, res.lastCompletedStepIndex + 1),
      interruptedStepRisky: false,
      reason: `Paused cleanly at checkpoint ${res.lastCheckpointId} — ready to resume on demand.`,
    };
  }

  // 5. Find first incomplete milestone
  const nextIndex = task.checklist.findIndex((c) => c.status !== "done");
  if (nextIndex === -1) {
    return {
      taskId: task.id,
      decision: "completed",
      resumeStepIndex: -1,
      interruptedStepRisky: false,
      reason: "All checklist steps are already marked done.",
    };
  }

  const interruptedStep = task.checklist[nextIndex];
  const risky =
    Boolean(task.pendingApproval) || isStepRiskySideEffect(interruptedStep);

  // 6. NOCA Rule: NEVER blindly retry risky side-effect steps after a crash!
  if (risky) {
    return {
      taskId: task.id,
      decision: "held_risky_action",
      resumeStepIndex: nextIndex,
      interruptedStep,
      interruptedStepRisky: true,
      reason: `NOCA Crash Safety: held risky step "${interruptedStep.title}" at Approval Firewall — will NOT blindly retry deploy/pay/send/delete after crash (checkpoint ${res.lastCheckpointId}).`,
    };
  }

  // 7. Safe idempotent step (inspect, build, test, quality check) -> Auto-Resume!
  return {
    taskId: task.id,
    decision: "auto_resumed",
    resumeStepIndex: nextIndex,
    interruptedStep,
    interruptedStepRisky: false,
    reason: `Safe crash auto-resume from Step #${nextIndex + 1} ("${interruptedStep.title}"), skipping ${nextIndex} completed milestone(s) at checkpoint ${res.lastCheckpointId}.`,
  };
}

/**
 * Executes NOCA safe crash recovery for a persisted task.
 * - Releases stale One-Owner Step Locks from before the crash
 * - Optionally restores the last known good Fly.io Sprite checkpoint
 * - Auto-resumes safe steps via `resumeRunner(task, resumeStepIndex)`
 * - Safely holds risky steps at the Approval Firewall without retrying them
 */
export async function recoverTaskAfterCrash(
  task: AgentTask,
  options?: {
    restoreSpriteCheckpoint?: boolean;
    forceUnpause?: boolean;
    resumeRunner?: (task: AgentTask, startStepIndex: number) => Promise<void>;
  }
): Promise<{
  analysis: CrashRecoveryAnalysis;
  restoredLiveCheckpoint: boolean;
}> {
  const res = ensureTaskResilience(task);
  if (options?.forceUnpause) {
    task.paused = false;
    if (task.status === "stopped" && !res.budgetLedger.hardCapTripped) {
      task.status = "working";
    }
  }

  // Clear any orphaned locks left behind by a crashed worker process
  releaseAllTaskLocksInstant(task.id);
  task.activeLocks = [];

  const analysis = analyzeCrashRecovery(task);
  res.interruptedStepId = analysis.interruptedStep?.id;
  res.interruptedStepTitle = analysis.interruptedStep?.title;
  res.interruptedStepRisky = analysis.interruptedStepRisky;
  res.lastRecoveryDecision = analysis.decision;
  res.lastRecoveryNote = analysis.reason;

  let restoredLiveCheckpoint = false;

  if (analysis.decision === "budget_cap_locked") {
    task.status = "stopped";
    task.statusHeadline = `Budget cap locked ($${res.budgetLedger.spentUsd.toFixed(2)} / $${res.budgetLedger.budgetCapUsd.toFixed(2)})`;
    task.logs.push({
      id: `l_${Date.now()}_recbud`,
      timestamp: tsNow(),
      actor: "CFO · Recovery",
      level: "warn",
      message: analysis.reason,
    });
    await persistTaskState(task, { mirrorToSprite: true });
    return { analysis, restoredLiveCheckpoint };
  }

  if (analysis.decision === "held_risky_action") {
    task.status = "awaiting_approval";
    task.statusHeadline =
      "Crash recovered — risky action held safely for your approval";
    if (analysis.interruptedStep) {
      analysis.interruptedStep.status = "waiting_approval";
      analysis.interruptedStep.updatedAt = "Held (Crash Safe)";
    }
    res.recoveryCount += 1;
    task.logs.push({
      id: `l_${Date.now()}_rechold`,
      timestamp: tsNow(),
      actor: "NOCA Recovery",
      level: "firewall",
      message: analysis.reason,
    });
    await persistTaskState(task, { mirrorToSprite: true });
    return { analysis, restoredLiveCheckpoint };
  }

  if (analysis.decision === "auto_resumed") {
    if (
      options?.restoreSpriteCheckpoint &&
      spriteRuntime.isLive &&
      res.lastCheckpointId
    ) {
      try {
        await spriteRuntime.restoreCheckpoint(res.lastCheckpointId);
        restoredLiveCheckpoint = true;
      } catch {
        restoredLiveCheckpoint = false;
      }
    }

    res.recoveryCount += 1;
    task.status = "working";
    task.statusHeadline = `Auto-resumed at Step #${analysis.resumeStepIndex + 1} (${res.lastCheckpointId})`;
    task.logs.push({
      id: `l_${Date.now()}_recauto`,
      timestamp: tsNow(),
      actor: "48h Auto-Resume",
      level: "success",
      message: `${analysis.reason}${restoredLiveCheckpoint ? ` (restored Sprite checkpoint ${res.lastCheckpointId})` : ""}`,
    });
    await persistTaskState(task, { mirrorToSprite: true });

    if (options?.resumeRunner && analysis.resumeStepIndex >= 0) {
      void options.resumeRunner(task, analysis.resumeStepIndex);
    }
    return { analysis, restoredLiveCheckpoint };
  }

  await persistTaskState(task, { mirrorToSprite: false });
  return { analysis, restoredLiveCheckpoint };
}

export function buildResilienceStatusSummary(
  tasks: AgentTask[],
  watchdog?: WatchdogStatusSummary
): ResilienceStatusSummary {
  const storageInfo = getStateStorageInfo();
  const recoverableTasks = tasks.map((t) => {
    const res = ensureTaskResilience(t);
    const analysis = analyzeCrashRecovery(t);
    return {
      taskId: t.id,
      title: t.title,
      decision: analysis.decision,
      lastCheckpointId: res.lastCheckpointId,
      spentUsd: res.budgetLedger.spentUsd,
      budgetCapUsd: res.budgetLedger.budgetCapUsd,
      note: analysis.reason,
    };
  });

  return {
    storageBackend: storageInfo.backend,
    dbPath: storageInfo.dbPath,
    storageDir: LOCAL_STATE_DIR,
    spriteStateDir: SPRITE_STATE_DIR,
    heartbeatIntervalSec: watchdog?.intervalSec ?? 60,
    maxHorizonHours: MAX_HORIZON_HOURS,
    persistedTaskCount: tasks.filter((t) => t.resilience?.persistedToLocalDisk)
      .length,
    recoverableTasks,
    watchdog,
    checkedAt: new Date().toISOString(),
  };
}
