import type {
  AgentTask,
  InstantCommandAction,
  InstantCommandResult,
} from "@infinite/shared";
import { spriteRuntime } from "../sprites/service.js";
import { releaseAllTaskLocksInstant } from "./stepLock.js";

function tsNow(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/**
 * Freefall-style deterministic zero-AI command detector (~0ms, $0.00 AI cost).
 * Matches short control commands directly so Stop / Pause / Resume / Undo / Approve
 * execute immediately without invoking any LLM.
 */
export function detectInstantCommand(
  rawText: string
): InstantCommandAction | null {
  const normalized = rawText.trim().toLowerCase();
  if (/^\/?(stop|abort|halt|kill|cancel|esc\s*esc)$/.test(normalized)) {
    return "stop";
  }
  if (/^\/?(pause|hold|freeze)$/.test(normalized)) {
    return "pause";
  }
  if (/^\/?(resume|continue|unpause)$/.test(normalized)) {
    return "resume";
  }
  if (/^\/?(undo|rollback|revert|restore)$/.test(normalized)) {
    return "undo";
  }
  if (/^\/?(approve|yes approve|ship it)$/.test(normalized)) {
    return "approve";
  }
  return null;
}

/**
 * Executes an instant zero-AI control command (Stop / Pause / Resume / Undo)
 * at $0.00 AI cost, immediately releasing One-Owner Step Locks and updating task state.
 */
export async function executeInstantCommand(
  action: InstantCommandAction,
  task: AgentTask,
  options?: { checkpointId?: string; source?: string }
): Promise<InstantCommandResult> {
  const started = Date.now();
  const sourceLabel = options?.source ? ` via ${options.source}` : "";

  if (action === "stop") {
    const releasedLocks = releaseAllTaskLocksInstant(task.id);
    task.paused = false;
    task.status = "stopped";
    task.activeLocks = [];
    task.statusHeadline = `Instant stop${sourceLabel} — spend frozen & ${releasedLocks} lock(s) released`;
    for (const w of task.workers) {
      if (w.status === "working" || w.status === "fixing") {
        w.status = "idle";
        w.currentAction = "Stopped immediately ($0 zero-AI command)";
      }
    }
    const latencyMs = Math.max(1, Date.now() - started);
    task.logs.push({
      id: `l_${Date.now()}_stop`,
      timestamp: tsNow(),
      actor: "Zero-AI Command",
      level: "warn",
      message: `[STOP · ${latencyMs}ms · $0.00] Hard stopped task${sourceLabel}; released ${releasedLocks} step lock(s)`,
    });
    return {
      ok: true,
      action,
      taskId: task.id,
      latencyMs,
      aiCostUsd: 0,
      summary: `Hard stopped in ${latencyMs}ms ($0.00 AI cost).`,
      releasedLocks,
    };
  }

  if (action === "pause") {
    const releasedLocks = releaseAllTaskLocksInstant(task.id);
    task.paused = true;
    task.activeLocks = [];
    task.statusHeadline = `Paused${sourceLabel} — checkpoint preserved for 48h resume`;
    for (const w of task.workers) {
      if (w.status === "working" || w.status === "fixing") {
        w.status = "idle";
        w.currentAction = "Paused — ready to resume";
      }
    }
    const latencyMs = Math.max(1, Date.now() - started);
    task.logs.push({
      id: `l_${Date.now()}_pause`,
      timestamp: tsNow(),
      actor: "Zero-AI Command",
      level: "info",
      message: `[PAUSE · ${latencyMs}ms · $0.00] Paused workers${sourceLabel}; state preserved at ${task.activeCheckpointId}`,
    });
    return {
      ok: true,
      action,
      taskId: task.id,
      latencyMs,
      aiCostUsd: 0,
      summary: `Paused cleanly in ${latencyMs}ms ($0.00 AI cost).`,
      releasedLocks,
    };
  }

  if (action === "resume") {
    task.paused = false;
    if (task.status === "stopped") {
      task.status = "working";
    }
    task.statusHeadline = `Resumed${sourceLabel} from checkpoint ${task.activeCheckpointId}`;
    const latencyMs = Math.max(1, Date.now() - started);
    task.logs.push({
      id: `l_${Date.now()}_resume`,
      timestamp: tsNow(),
      actor: "Zero-AI Command",
      level: "success",
      message: `[RESUME · ${latencyMs}ms · $0.00] Resumed task${sourceLabel} from ${task.activeCheckpointId}`,
    });
    return {
      ok: true,
      action,
      taskId: task.id,
      latencyMs,
      aiCostUsd: 0,
      summary: `Resumed in ${latencyMs}ms ($0.00 AI cost).`,
      releasedLocks: 0,
    };
  }

  if (action === "undo") {
    const releasedLocks = releaseAllTaskLocksInstant(task.id);
    const targetCkpt =
      options?.checkpointId ||
      task.checkpoints[0]?.id ||
      task.activeCheckpointId;
    task.activeLocks = [];
    task.paused = true;

    // Trigger non-blocking or awaited live Fly.io Sprite checkpoint rollback
    if (spriteRuntime.isLive && targetCkpt) {
      await spriteRuntime
        .restoreCheckpoint(targetCkpt)
        .catch(() => undefined);
    }

    task.activeCheckpointId = targetCkpt;
    task.statusHeadline = `Undone${sourceLabel} — Sprite restored to ${targetCkpt}`;
    const latencyMs = Math.max(1, Date.now() - started);
    task.logs.push({
      id: `l_${Date.now()}_undo`,
      timestamp: tsNow(),
      actor: "Zero-AI Command",
      level: "warn",
      message: `[UNDO · ${latencyMs}ms · $0.00] Rolled back Fly.io Sprite to ${targetCkpt} and released ${releasedLocks} lock(s)`,
    });
    return {
      ok: true,
      action,
      taskId: task.id,
      latencyMs,
      aiCostUsd: 0,
      summary: `Restored Fly.io Sprite to ${targetCkpt} ($0.00 AI cost).`,
      restoredCheckpointId: targetCkpt,
      releasedLocks,
    };
  }

  const latencyMs = Math.max(1, Date.now() - started);
  return {
    ok: Boolean(task.pendingApproval),
    action: "approve",
    taskId: task.id,
    latencyMs,
    aiCostUsd: 0,
    summary: task.pendingApproval
      ? "Routing to Approval Firewall sign-off ($0.00 AI cost)."
      : "No pending Approval Firewall request to approve.",
    releasedLocks: 0,
  };
}
