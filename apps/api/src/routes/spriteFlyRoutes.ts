import { Router } from "express";
import type { AgentTask, WorkerCliEngine } from "@infinite/shared";
import {
  SAFE_ID_SEGMENT_RE,
  SAFE_SPRITE_FORK_NAME_RE,
  tsNow,
  validateStructuredStringField,
} from "../lib/validation.js";
import {
  AgentInstallValidationError,
  ALL_WORKER_ENGINES,
  getInstalledAgentsManifest,
  installSelectedAgentsOnSprite,
  isValidWorkerCliEngine,
  updateEnabledWorkerEngines,
} from "../sprites/agentInstaller.js";
import {
  FlyAuthValidationError,
  pollFlyAgentAuth,
  startFlyAgentAuth,
  verifyAndConnectSpritesToken,
} from "../sprites/flyAuth.js";
import { findOwnedTask } from "../store.js";
import { spriteRuntime } from "../sprites/service.js";
import { getWorkerRuntimeStatus } from "../workers/cliRunner.js";

export interface SpriteFlyRouterDeps {
  tasks: AgentTask[];
  broadcast: (event: string, payload: unknown) => void;
}

export function createSpriteFlyRouter(deps: SpriteFlyRouterDeps): Router {
  const router = Router();
  const { tasks, broadcast } = deps;

  // === Fly.io Sprites 2.0 & Connectors Endpoints ===

  router.get("/api/sprite/status", async (_req, res) => {
    const status = await spriteRuntime.getStatus();
    res.json(status);
  });

  router.post("/api/sprite/provision", async (_req, res) => {
    if (!spriteRuntime.isLive) {
      res.status(400).json({
        error:
          "SPRITES_TOKEN is not set in .env. Add your Fly.io Sprites token first.",
      });
      return;
    }
    try {
      const result = await spriteRuntime.provisionAll();
      broadcast("sprite:status", result.status);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to provision Sprite",
      });
    }
  });

  router.get("/api/sprite/checkpoints", async (_req, res) => {
    try {
      const checkpoints = await spriteRuntime.listCheckpoints();
      res.json({
        spriteName: spriteRuntime.spriteName,
        mode: spriteRuntime.isLive ? "live" : "local_fallback",
        checkpoints,
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to list checkpoints",
      });
    }
  });

  router.post("/api/sprite/checkpoints", async (req, res) => {
    try {
      const commentCheck = validateStructuredStringField(req.body?.comment, {
        fieldName: "comment",
        maxLength: 240,
        required: false,
      });
      if (!commentCheck.ok) {
        res.status(commentCheck.status).json({ error: commentCheck.error });
        return;
      }
      const comment =
        commentCheck.value || "Manual checkpoint from Infinite Control Plane";
      let customId: string | undefined;
      if (req.body?.id !== undefined) {
        if (
          typeof req.body.id !== "string" ||
          !SAFE_ID_SEGMENT_RE.test(req.body.id.trim()) ||
          req.body.id.includes("..")
        ) {
          res.status(400).json({ error: "Invalid checkpoint id format." });
          return;
        }
        customId = req.body.id.trim();
      }
      const checkpoint = await spriteRuntime.createCheckpoint(
        comment,
        customId
      );
      const taskId =
        typeof req.body?.taskId === "string"
          ? req.body.taskId.trim()
          : undefined;
      if (taskId) {
        const task = findOwnedTask(taskId);
        if (task) {
          task.checkpoints.unshift(checkpoint);
          task.activeCheckpointId = checkpoint.id;
          task.logs.push({
            id: `l_${Date.now()}`,
            timestamp: tsNow(),
            actor: "Sprite",
            level: "info",
            message: `Saved ${checkpoint.source === "fly_sprite" ? "native Fly.io" : "local"} checkpoint ${checkpoint.id}`,
          });
          broadcast("task:update", task);
        }
      }
      res.status(201).json({ checkpoint });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to create checkpoint",
      });
    }
  });

  router.post("/api/sprite/restore", async (req, res) => {
    if (typeof req.body?.checkpointId !== "string") {
      res.status(400).json({ error: "checkpointId must be a string." });
      return;
    }
    const checkpointId = req.body.checkpointId.trim();
    if (
      !checkpointId ||
      !SAFE_ID_SEGMENT_RE.test(checkpointId) ||
      checkpointId.includes("..")
    ) {
      res.status(400).json({ error: "Invalid checkpointId format." });
      return;
    }
    try {
      const result = await spriteRuntime.restoreCheckpoint(checkpointId);
      res.json({
        ok: true,
        mode: spriteRuntime.isLive ? "live" : "local_fallback",
        ...result,
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to restore checkpoint",
      });
    }
  });

  router.post("/api/sprite/fork", async (req, res) => {
    if (
      typeof req.body?.checkpointId !== "string" ||
      typeof req.body?.newSpriteName !== "string"
    ) {
      res
        .status(400)
        .json({ error: "checkpointId and newSpriteName must be strings." });
      return;
    }
    const checkpointId = req.body.checkpointId.trim();
    const newSpriteName = req.body.newSpriteName.trim();
    if (
      !checkpointId ||
      !SAFE_ID_SEGMENT_RE.test(checkpointId) ||
      checkpointId.includes("..")
    ) {
      res.status(400).json({ error: "Invalid checkpointId format." });
      return;
    }
    if (!SAFE_SPRITE_FORK_NAME_RE.test(newSpriteName)) {
      res.status(400).json({
        error: "Invalid newSpriteName (1–63 alphanumeric/hyphen characters).",
      });
      return;
    }
    try {
      const result = await spriteRuntime.forkCheckpoint(
        checkpointId,
        newSpriteName
      );
      res.status(201).json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to fork checkpoint",
      });
    }
  });

  router.post("/api/sprite/test-checkpoint", async (_req, res) => {
    const result = await spriteRuntime.runCheckpointRestoreSelfTest();
    res.status(result.passed ? 200 : 400).json(result);
  });

  router.get("/api/sprite/connectors", async (_req, res) => {
    const status = await spriteRuntime.getStatus();
    res.json({
      mode: status.mode,
      spriteName: status.spriteName,
      gatewayBaseUrl: status.gatewayBaseUrl,
      zeroRawKeysVerified: status.zeroRawKeysVerified,
      connectors: status.connectors,
    });
  });

  router.post("/api/sprite/connectors/sync", async (_req, res) => {
    try {
      const result = await spriteRuntime.syncConnectors();
      res.json({
        mode: spriteRuntime.isLive ? "live" : "local_fallback",
        ...result,
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to sync connectors",
      });
    }
  });

  // === Fly.io Official Agentic Auth (fly.io/auth.md) & BYO Free Cloud PC ===

  router.post("/api/fly/agent-auth/start", async (req, res) => {
    try {
      if (typeof req.body?.email !== "string") {
        res.status(400).json({ error: "A valid email string is required." });
        return;
      }
      const result = await startFlyAgentAuth(req.body.email);
      res.json(result);
    } catch (err) {
      if (err instanceof FlyAuthValidationError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to initiate Fly.io verification.",
      });
    }
  });

  router.post("/api/fly/agent-auth/poll", async (req, res) => {
    try {
      if (typeof req.body?.claimToken !== "string") {
        res.status(400).json({ error: "claimToken must be a string." });
        return;
      }
      if (
        req.body?.tokenEndpoint !== undefined &&
        typeof req.body.tokenEndpoint !== "string"
      ) {
        res.status(400).json({ error: "tokenEndpoint must be a string." });
        return;
      }
      const result = await pollFlyAgentAuth({
        claimToken: req.body.claimToken,
        tokenEndpoint: req.body?.tokenEndpoint,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof FlyAuthValidationError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to poll Fly.io claim status.",
      });
    }
  });

  router.post("/api/fly/connect-token", async (req, res) => {
    try {
      if (typeof req.body?.token !== "string") {
        res
          .status(400)
          .json({ status: "error", error: "token must be a string." });
        return;
      }
      const result = await verifyAndConnectSpritesToken(req.body.token);
      res.status(result.status === "connected" ? 200 : 400).json(result);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to verify Sprites token.",
      });
    }
  });

  router.get("/api/fly/agents/installed", async (_req, res) => {
    try {
      const manifest = getInstalledAgentsManifest();
      const workers = await getWorkerRuntimeStatus(false);
      res.json({
        manifest,
        installedPlatforms: workers.installedPlatforms || [],
        enabledEngines: manifest.enabledEngines,
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to load installed agent platforms.",
      });
    }
  });

  router.put("/api/fly/agents/enabled", async (req, res) => {
    try {
      if (!Array.isArray(req.body?.engines)) {
        res.status(400).json({
          error: `engines must be an array of valid platform IDs (${ALL_WORKER_ENGINES.join(", ")}).`,
        });
        return;
      }
      const invalid = req.body.engines.filter(
        (e: unknown) => !isValidWorkerCliEngine(e)
      );
      if (invalid.length > 0) {
        res.status(400).json({
          error: `Unsupported agent platform(s): ${invalid.slice(0, 5).map(String).join(", ")}`,
        });
        return;
      }
      const manifest = await updateEnabledWorkerEngines(
        req.body.engines as WorkerCliEngine[]
      );
      const workers = await getWorkerRuntimeStatus(false);
      broadcast("workers:update", workers);
      res.json({
        manifest,
        installedPlatforms: workers.installedPlatforms || [],
        enabledEngines: manifest.enabledEngines,
      });
    } catch (err) {
      if (err instanceof AgentInstallValidationError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to update enabled agent platforms.",
      });
    }
  });

  router.post("/api/fly/agents/install", async (req, res) => {
    try {
      if (req.body?.agents !== undefined && !Array.isArray(req.body.agents)) {
        res
          .status(400)
          .json({ error: "agents must be an array of supported agent IDs." });
        return;
      }
      if (
        req.body?.spriteName !== undefined &&
        typeof req.body.spriteName !== "string"
      ) {
        res.status(400).json({ error: "spriteName must be a string." });
        return;
      }
      const agents = Array.isArray(req.body?.agents)
        ? req.body.agents
        : [
            "infinite",
            "claude",
            "opencode",
            "openclaw",
            "hermes",
            "codex",
            "antigravity",
            "vscode",
          ];
      const result = await installSelectedAgentsOnSprite({
        agents,
        spriteName: req.body?.spriteName,
      });
      void getWorkerRuntimeStatus(true)
        .then((workers) => broadcast("workers:update", workers))
        .catch(() => undefined);
      res.json(result);
    } catch (err) {
      if (err instanceof AgentInstallValidationError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to install selected agents on Fly.io Sprite.",
      });
    }
  });

  return router;
}
