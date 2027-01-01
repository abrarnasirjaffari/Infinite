import path from "node:path";
import { Router } from "express";
import type { AgentTask, SpriteCheckpoint } from "@infinite/shared";
import {
  archiveTaskProofReceipt,
  getBoxVaultStatus,
  readArchivedProofArtifact,
  refreshBoxCcgToken,
  triggerVerifiedBudgetEmergencyStop,
  updateBoxDeveloperToken,
  updateTaskBudgetCap,
} from "../box/boxProofVault.js";
import {
  MAX_BUDGET_CAP_USD,
  MIN_BUDGET_CAP_USD,
  parseStrictBudgetCapUsd,
  tsNow,
} from "../lib/validation.js";
import {
  buildResilienceStatusSummary,
  recoverTaskAfterCrash,
} from "../resilience/recovery.js";
import {
  extendTaskHorizon,
  persistTaskState,
} from "../resilience/stateStore.js";
import { findOwnedTask, getTasksForCurrentScope } from "../store.js";
import type { HeartbeatWatchdog } from "../resilience/watchdog.js";

export interface ProofBudgetResilienceRouterDeps {
  tasks: AgentTask[];
  broadcast: (event: string, payload: unknown) => void;
  captureCheckpointForTask: (
    task: AgentTask,
    note: string
  ) => Promise<SpriteCheckpoint>;
  runTaskMilestonesFromIndex: (
    task: AgentTask,
    startStepIndex: number
  ) => Promise<void>;
  getWatchdog: () => HeartbeatWatchdog | null;
}

export function createProofBudgetResilienceRouter(
  deps: ProofBudgetResilienceRouterDeps
): Router {
  const router = Router();
  const {
    tasks,
    broadcast,
    captureCheckpointForTask,
    runTaskMilestonesFromIndex,
    getWatchdog,
  } = deps;

  // === 48h Durable Checkpoints, SQLite State, Watchdog & NOCA Safe Crash Recovery ===

  router.get("/api/resilience/status", (_req, res) => {
    const wd = getWatchdog();
    res.json(buildResilienceStatusSummary(getTasksForCurrentScope(), wd?.getStatus()));
  });

  router.get("/api/resilience/watchdog", (_req, res) => {
    const wd = getWatchdog();
    if (!wd) {
      res.status(503).json({ error: "Watchdog not initialized yet." });
      return;
    }
    res.json(wd.getStatus());
  });

  router.post("/api/resilience/watchdog/tick", async (req, res) => {
    const wd = getWatchdog();
    if (!wd) {
      res.status(503).json({ error: "Watchdog not initialized yet." });
      return;
    }
    const forceStallCheckMs =
      typeof req.body?.forceStallCheckMs === "number" &&
      Number.isFinite(req.body.forceStallCheckMs) &&
      req.body.forceStallCheckMs >= 0
        ? req.body.forceStallCheckMs
        : undefined;
    const result = await wd.tick({ forceStallCheckMs });
    const status = wd.getStatus();
    broadcast("resilience:watchdog", status);
    res.json({ ok: true, ...result, watchdog: status });
  });

  router.post("/api/tasks/:id/checkpoint-state", async (req, res) => {
    const task = findOwnedTask(req.params.id);
    if (!task) {
      res.status(404).json({ error: "Task not found." });
      return;
    }
    const comment = String(
      req.body?.comment || `48h milestone checkpoint for "${task.title}"`
    );
    const ckpt = await captureCheckpointForTask(task, comment);
    const resilience = await persistTaskState(task, {
      checkpointId: ckpt.id,
      mirrorToSprite: true,
    });
    broadcast("task:update", task);
    res.status(201).json({ checkpoint: ckpt, resilience, task });
  });

  router.post("/api/tasks/:id/recover", async (req, res) => {
    const task = findOwnedTask(req.params.id);
    if (!task) {
      res.status(404).json({ error: "Task not found." });
      return;
    }
    const result = await recoverTaskAfterCrash(task, {
      restoreSpriteCheckpoint: Boolean(req.body?.restoreSpriteCheckpoint),
      forceUnpause: req.body?.forceUnpause !== false,
      resumeRunner: (t, startIdx) => runTaskMilestonesFromIndex(t, startIdx),
    });
    broadcast("task:update", task);
    res.json({ ...result, task });
  });

  router.post("/api/tasks/:id/extend-horizon", async (req, res) => {
    const task = findOwnedTask(req.params.id);
    if (!task) {
      res.status(404).json({ error: "Task not found." });
      return;
    }
    const rawHours = req.body?.hours;
    const hours = rawHours === undefined ? 24 : Number(rawHours);
    if (!Number.isFinite(hours) || hours < 1 || hours > 168) {
      res
        .status(400)
        .json({ error: "Extension hours must be between 1 and 168." });
      return;
    }
    const extended = await extendTaskHorizon(task, hours);
    task.logs.push({
      id: `l_${Date.now()}_ext`,
      timestamp: tsNow(),
      actor: "Resilience · Horizon",
      level: "success",
      message: `Extended time window by +${extended.addedHours}h (total ${extended.windowHours}h · 48h+ active)`,
    });
    broadcast("task:update", task);
    res.json({
      ok: true,
      addedHours: extended.addedHours,
      windowHours: extended.windowHours,
      expiresAtIso: extended.expiresAtIso,
      extensionsCount: extended.extensionsCount,
      timeBudget: extended.timeBudget,
      task,
    });
  });

  // === Box Proof Receipts Vault, Token Health & Pause-Proof Budget Cap Endpoints ===

  router.get("/api/proof/status", async (_req, res) => {
    const status = await getBoxVaultStatus();
    res.json(status);
  });

  router.post("/api/proof/box-token", async (req, res) => {
    const mode =
      typeof req.body?.mode === "string"
        ? req.body.mode.trim()
        : typeof req.body?.token === "string" && req.body.token.trim()
          ? "developer_token"
          : "ccg_refresh";

    if (mode === "ccg_refresh") {
      const result = await refreshBoxCcgToken();
      if (result.ok) {
        broadcast("proof:status", result.status);
      }
      res.status(result.ok ? 200 : 400).json(result);
      return;
    }

    if (typeof req.body?.token !== "string" || !req.body.token.trim()) {
      res.status(400).json({
        ok: false,
        error: "Paste a valid Box 60-min Developer Token.",
      });
      return;
    }

    const result = await updateBoxDeveloperToken(req.body.token, {
      persistEnv: req.body?.persistEnv !== false,
    });
    if (result.ok) {
      broadcast("proof:status", result.status);
    }
    res.status(result.ok ? 200 : 400).json(result);
  });

  router.post("/api/proof/archive/:taskId", async (req, res) => {
    const task = findOwnedTask(req.params.taskId);
    if (!task) {
      res.status(404).json({ error: "Task not found." });
      return;
    }
    const receipt = await archiveTaskProofReceipt(task, {
      sourceSpriteTaskId:
        typeof req.body?.sourceSpriteTaskId === "string"
          ? req.body.sourceSpriteTaskId
          : undefined,
    });
    const boxStatus = await getBoxVaultStatus();
    broadcast("task:update", task);
    broadcast("proof:status", boxStatus);
    res.status(201).json({ receipt, task, boxStatus });
  });

  router.get("/api/proof/artifact/:taskId/:filename", (req, res) => {
    const owned = findOwnedTask(req.params.taskId);
    if (!owned) {
      res.status(404).json({ error: "Archived proof artifact not found." });
      return;
    }
    const found = readArchivedProofArtifact(
      req.params.taskId,
      req.params.filename
    );
    if (!found) {
      res.status(404).json({ error: "Archived proof artifact not found." });
      return;
    }
    const safeFilename = path
      .basename(req.params.filename)
      .replace(/[^A-Za-z0-9._-]/g, "_");
    const isActiveMarkup =
      /html|svg|xml|javascript|ecmascript/i.test(found.contentType) ||
      /\.(html?|svg|xml|m?js)$/i.test(safeFilename);
    res.setHeader("Content-Type", found.contentType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "sandbox; default-src 'none'; img-src 'self'"
    );
    if (isActiveMarkup) {
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${safeFilename}"`
      );
    }
    res.setHeader("Cache-Control", "no-store");
    res.send(found.buffer);
  });

  router.put("/api/budget/:taskId/cap", async (req, res) => {
    const task = findOwnedTask(req.params.taskId);
    if (!task) {
      res.status(404).json({ error: "Task not found." });
      return;
    }
    const nextCap = parseStrictBudgetCapUsd(req.body?.budgetCapUsd);
    if (nextCap === null) {
      res.status(400).json({
        error: `Budget cap must be a finite number between $${MIN_BUDGET_CAP_USD} and $${MAX_BUDGET_CAP_USD}.`,
        min: MIN_BUDGET_CAP_USD,
        max: MAX_BUDGET_CAP_USD,
      });
      return;
    }
    const budget = await updateTaskBudgetCap(task, nextCap);
    broadcast("task:update", task);
    res.json({ budget, task });
  });

  router.post("/api/budget/:taskId/emergency-stop", async (req, res) => {
    const task = findOwnedTask(req.params.taskId);
    if (!task) {
      res.status(404).json({ error: "Task not found." });
      return;
    }
    const emergency = await triggerVerifiedBudgetEmergencyStop(
      task,
      String(req.body?.reason || "100% emergency budget stop")
    );
    broadcast("task:update", task);
    res.json({ emergency, task });
  });

  return router;
}
