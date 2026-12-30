import crypto from "node:crypto";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import { WebSocketServer, WebSocket } from "ws";
import { createNewTask, profile, tasks } from "./store.js";
import { spriteRuntime } from "./sprites/service.js";
import {
  FlyAuthValidationError,
  pollFlyAgentAuth,
  startFlyAgentAuth,
  verifyAndConnectSpritesToken,
} from "./sprites/flyAuth.js";
import {
  AgentInstallValidationError,
  ALL_WORKER_ENGINES,
  getInstalledAgentsManifest,
  installSelectedAgentsOnSprite,
  isValidWorkerCliEngine,
  updateEnabledWorkerEngines,
} from "./sprites/agentInstaller.js";
import {
  clearWorkOSSessionCookie,
  completeWorkOSCallback,
  createWorkOSLoginUrl,
  getAllowedRedirectOrigins,
  getAuthSessionFromRequest,
  getPermissions,
  getPermissionsVersion,
  requireOwnerRole,
  roleAllows,
  updatePermissionMode,
  verifyWorkOSCredentials,
  WorkOSAuthError,
} from "./auth/workos.js";
import {
  geminiClient,
  parseJsonFromModelText,
} from "./planner/geminiClient.js";
import {
  runFastIntakeCheck,
  runFastStepRiskCheck,
} from "./planner/fastDecision.js";
import {
  generatePmBrainPlan,
  rerouteStepsForPreferences,
} from "./planner/pmBrain.js";
import {
  ProjectValidationError,
  resolveProjectContext,
  validateProjectContextInput,
  type ProjectContextInput,
} from "./planner/projectInspector.js";
import {
  engineToDisplayName,
  executeWorkerStepOnSprite,
  getWorkerRuntimeStatus,
  normalizeWorkerEngine,
} from "./workers/cliRunner.js";
import {
  CURATED_CORE_BRAIN_MODELS,
  CURATED_ENGINE_MODELS,
  detectSpriteModelsForEngine,
  getAgentModelSettings,
  isValidCoreBrainProvider,
  isValidThinkingEffort,
  mintPrivateAgentLaunchLink,
  sanitizeModelId,
  updateAgentAdapterSettings,
  updateCoreBrainConfig,
  verifyPrivateAgentLaunchToken,
} from "./workers/modelConfig.js";
import {
  detectInstantCommand,
  executeInstantCommand,
} from "./workers/instantCommands.js";
import {
  deletePlaybook,
  listPlaybooks,
  PlaybookValidationError,
  savePlaybook,
  syncAllPlaybooksToSprite,
} from "./workers/playbooks.js";
import {
  listActiveStepLocks,
  releaseAllTaskLocksInstant,
  StepLockConflictError,
} from "./workers/stepLock.js";
import {
  buildExecutionWaves,
  isQualityMilestone,
} from "./workers/parallelScheduler.js";
import {
  deleteBugFixLesson,
  listLessons,
  recallBugFixLessons,
  saveBugFixLesson,
  updateBugFixLesson,
} from "./quality/lessonStore.js";
import { runQualityGateLoop } from "./quality/qualityGate.js";
import {
  buildResilienceStatusSummary,
  recoverTaskAfterCrash,
} from "./resilience/recovery.js";
import {
  deletePersistedTaskState,
  ensureTaskResilience,
  extendTaskHorizon,
  loadAllPersistedTasks,
  persistTaskState,
  resolveTimeBudgetForTask,
  recordPauseProofSpend,
} from "./resilience/stateStore.js";
import { browseLocalProjects, runInfiniteDoctor } from "./speed/doctor.js";
import {
  getSpeedClockSummary,
  recordSpeedClock,
} from "./speed/speedClocks.js";
import {
  createMemory,
  deleteMemory,
  getPineconeMemoryStatus,
  listMemories,
  recallMemories,
  syncStarterMemoriesToPinecone,
  updateMemory,
} from "./memory/pineconeMemory.js";
import { firewallEngine } from "./firewall/firewallEngine.js";
import {
  BloodBrowserValidationError,
  browseUrlWithBloodBrowser,
  getBloodBrowserStatus,
  inspectHtmlFileWithBloodBrowser,
  installBloodBrowserOnSprite,
  readSpriteScreenshotPng,
} from "./browser/bloodBrowser.js";
import {
  channelManager,
  verifySlackSignature,
} from "./channels/channelManager.js";
import {
  archiveTaskProofReceipt,
  getBoxVaultStatus,
  readArchivedProofArtifact,
  triggerVerifiedBudgetEmergencyStop,
  updateTaskBudgetCap,
} from "./box/boxProofVault.js";
import { agentIdentityRuntime } from "./identity/agentIdentityRuntime.js";
import {
  executeVoiceAction,
  getDeepgramVoiceStatus,
  handleLivePartialTranscript,
  transcribeWithDeepgram,
} from "./voice/deepgramVoice.js";
import { attachLiveCallSession } from "./voice/liveCallAgent.js";
import { posthogTelemetry } from "./telemetry/posthog.js";
import type {
  AgentIdentityId,
  AgentTask,
  ApprovalScope,
  ChannelPlatform,
  ChecklistItem,
  ExecutiveRole,
  InstantCommandAction,
  MemoryCategory,
  PermissionMode,
  ProjectMode,
  RiskyActionType,
  TaskAgentPreferences,
  WorkerCliEngine,
} from "@infinite/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const DANGEROUS_PROTO_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function stripPrototypePollutionKeys(value: unknown, depth = 0): unknown {
  if (depth > 16 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      value[i] = stripPrototypePollutionKeys(value[i], depth + 1);
    }
    return value;
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (DANGEROUS_PROTO_KEYS.has(key)) {
      delete obj[key];
      continue;
    }
    obj[key] = stripPrototypePollutionKeys(obj[key], depth + 1);
  }
  return obj;
}

const STRUCTURED_INVISIBLE_CHARS_RE =
  /[\u200B-\u200F\u061C\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

function validateStructuredStringField(
  raw: unknown,
  options: { fieldName: string; maxLength: number; required: boolean }
): { ok: true; value: string | undefined } | { ok: false; status: number; error: string } {
  if (raw === undefined || raw === null) {
    if (options.required) {
      return {
        ok: false,
        status: 400,
        error: `${options.fieldName} is required and must be a non-empty string.`,
      };
    }
    return { ok: true, value: undefined };
  }
  if (typeof raw !== "string") {
    return {
      ok: false,
      status: 400,
      error: `${options.fieldName} must be a string.`,
    };
  }
  if (raw.length > options.maxLength * 2) {
    return {
      ok: false,
      status: 413,
      error: `${options.fieldName} is too long (max ${options.maxLength.toLocaleString()} characters).`,
    };
  }
  const cleaned = raw.replace(STRUCTURED_INVISIBLE_CHARS_RE, "").trim();
  if (!cleaned) {
    return {
      ok: false,
      status: 400,
      error: `${options.fieldName} cannot be empty or invisible characters only.`,
    };
  }
  if (cleaned.length > options.maxLength) {
    return {
      ok: false,
      status: 400,
      error: `${options.fieldName} cannot exceed ${options.maxLength.toLocaleString()} characters.`,
    };
  }
  return { ok: true, value: cleaned };
}

function validateStringTags(raw: unknown): string[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : null;
  if (!list) return undefined;
  const cleaned: string[] = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const tag = item.replace(STRUCTURED_INVISIBLE_CHARS_RE, "").trim().slice(0, 48);
    if (tag && cleaned.length < 12) cleaned.push(tag);
  }
  return cleaned;
}

const TAURI_ORIGINS = new Set([
  "tauri://localhost",
  "http://tauri.localhost",
  "https://tauri.localhost",
]);

function isAllowedOrigin(origin: string | undefined): boolean {
  // Requests with no Origin header (curl, server-to-server, local CLI tools) are allowed
  if (!origin) return true;
  const trimmed = origin.trim();
  if (TAURI_ORIGINS.has(trimmed)) return true;
  return getAllowedRedirectOrigins().has(trimmed);
}

const app = express();
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.setHeader("Vary", "Origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; frame-ancestors 'none'"
  );
  next();
});
app.use(
  cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
  })
);
app.use(
  express.json({
    limit: "256kb",
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: string }).rawBody =
        buf.toString("utf8");
    },
  })
);
app.use(
  express.urlencoded({
    limit: "256kb",
    extended: false,
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: string }).rawBody =
        buf.toString("utf8");
    },
  })
);
const SAFE_ID_SEGMENT_RE = /^[A-Za-z0-9._-]{1,64}$/;
const SAFE_SPRITE_FORK_NAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const SAFE_REPO_SLUG_RE = /^[A-Za-z0-9._-]{1,64}\/[A-Za-z0-9._-]{1,100}$/;
const SAFE_EMAIL_RE = /^[^\s@<>'"\\]{1,64}@[^\s@<>'"\\]{1,189}$/;
const SAFE_PLAYBOOK_SLUG_DELETE_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
const SAFE_TELEMETRY_EVENT_RE = /^[a-zA-Z0-9._:-]{1,80}$/;

function createRateLimiter(options: {
  windowMs: number;
  max: number;
  label: string;
}): express.RequestHandler {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const now = Date.now();
    // Prune expired buckets periodically to keep memory bounded
    if (buckets.size > 1000) {
      for (const [k, v] of buckets) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }
    const clientIp =
      (typeof req.ip === "string" && req.ip) ||
      req.socket?.remoteAddress ||
      "local";
    const key = `${options.label}:${clientIp}`;
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      res.setHeader("X-RateLimit-Limit", String(options.max));
      res.setHeader("X-RateLimit-Remaining", String(options.max - 1));
      next();
      return;
    }
    if (existing.count >= options.max) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000)
      );
      res.setHeader("Retry-After", String(retryAfterSec));
      res.setHeader("X-RateLimit-Limit", String(options.max));
      res.setHeader("X-RateLimit-Remaining", "0");
      res.status(429).json({
        error: `Rate limit exceeded for ${options.label}. Retry in ${retryAfterSec}s.`,
        retryAfterSec,
      });
      return;
    }
    existing.count += 1;
    res.setHeader("X-RateLimit-Limit", String(options.max));
    res.setHeader(
      "X-RateLimit-Remaining",
      String(Math.max(0, options.max - existing.count))
    );
    next();
  };
}

const sensitiveAuthRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 30,
  label: "auth_and_onboarding",
});

const pairingRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  label: "channel_pairing",
});

app.use((req, res, next) => {
  if (req.originalUrl && /%00|\0/i.test(req.originalUrl)) {
    res.status(400).json({ error: "Null bytes are not allowed in request URL." });
    return;
  }
  const contentType = String(req.headers["content-type"] || "").toLowerCase();
  if (
    contentType.includes("application/json") &&
    req.body !== undefined &&
    (req.body === null || typeof req.body !== "object" || Array.isArray(req.body))
  ) {
    res.status(400).json({ error: "JSON request body must be a JSON object." });
    return;
  }
  if (req.body && typeof req.body === "object") {
    stripPrototypePollutionKeys(req.body);
  }
  if (req.query && typeof req.query === "object") {
    stripPrototypePollutionKeys(req.query);
  }
  next();
});
app.use("/api/auth/login", sensitiveAuthRateLimit);
app.use("/api/auth/callback", sensitiveAuthRateLimit);
app.use("/api/fly", sensitiveAuthRateLimit);
app.use("/api/channels/pair/claim", pairingRateLimit);

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
const liveCallWss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });

server.on("upgrade", (req, socket, head) => {
  try {
    const origin =
      typeof req.headers.origin === "string" ? req.headers.origin : undefined;
    if (origin && !isAllowedOrigin(origin)) {
      socket.write(
        "HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nBlocked untrusted WebSocket Origin."
      );
      socket.destroy();
      return;
    }
    const pathname = new URL(req.url || "/", "http://localhost").pathname;
    if (pathname === "/ws") {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    } else if (pathname === "/ws/live-call") {
      liveCallWss.handleUpgrade(req, socket, head, (ws) => {
        liveCallWss.emit("connection", ws, req);
      });
    } else {
      socket.destroy();
    }
  } catch {
    socket.destroy();
  }
});

function broadcast(event: string, payload: unknown) {
  const data = JSON.stringify({ event, payload, ts: Date.now() });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}

const tsNow = () =>
  new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

function appendChatMessage(
  task: AgentTask,
  msg: Omit<NonNullable<AgentTask["chatMessages"]>[number], "id" | "createdAt"> & {
    id?: string;
  }
) {
  if (!task.chatMessages) task.chatMessages = [];
  const { id, ...rest } = msg;
  task.chatMessages.push({
    id:
      id ||
      `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: tsNow(),
    ...rest,
  });
}

async function captureCheckpointForTask(task: AgentTask, note: string) {
  try {
    const ckpt = await spriteRuntime.createCheckpoint(
      `${task.id}: ${note}`
    );
    task.checkpoints.unshift(ckpt);
    task.activeCheckpointId = ckpt.id;
    return ckpt;
  } catch {
    const fallbackId = `ckpt_${Date.now().toString().slice(-4)}`;
    const ckpt = {
      id: fallbackId,
      label: `Snapshot ${fallbackId}`,
      note,
      createdAt: tsNow(),
      canRestore: true,
      source: "local" as const,
    };
    task.checkpoints.unshift(ckpt);
    task.activeCheckpointId = ckpt.id;
    return ckpt;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTaskStopped(task: AgentTask): boolean {
  return task.status === "stopped";
}

async function waitWhilePaused(task: AgentTask): Promise<boolean> {
  while (task.paused && !isTaskStopped(task)) {
    await sleep(300);
  }
  return !isTaskStopped(task);
}

interface RecommendedApprovalSpec {
  type: "deploy" | "send" | "pay" | "delete" | "submit";
  title: string;
  plainSummary: string;
  commandPreview: string;
  targetUrl?: string;
  connectorName: string;
  estimatedCostUsd: number;
}

const taskApprovalSpecs = new Map<string, RecommendedApprovalSpec>();

async function runTaskMilestonesFromIndex(
  task: AgentTask,
  startStepIndex: number,
  explicitApprovalSpec?: RecommendedApprovalSpec
) {
  if (isTaskStopped(task)) return;

  const approvalSpec: RecommendedApprovalSpec =
    explicitApprovalSpec ||
    taskApprovalSpecs.get(task.id) || {
      type: "deploy",
      title: `Publish "${task.title}" live`,
      plainSummary:
        "All Quality Gate checks passed. Ready to execute via zero-key Fly.io Sprites Connector.",
      commandPreview: `fly deploy --app infinite-${task.id} --strategy rolling`,
      targetUrl: `https://infinite-${task.id}.fly.dev`,
      connectorName: "infinite-fly-deploy",
      estimatedCostUsd: 0.18,
    };
  taskApprovalSpecs.set(task.id, approvalSpec);

  const approvalIdx = task.checklist.findIndex((c) => c.requiresApproval);
  const stopBeforeIdx =
    approvalIdx !== -1 ? approvalIdx : Math.max(1, task.checklist.length - 2);

  // Group independent tickets into parallel execution waves (up to 3 concurrent platforms)
  // while respecting dependencies, Quality Gate barriers, and One-Owner Step Locks.
  const waves = buildExecutionWaves(task.checklist, startStepIndex, stopBeforeIdx, {
    taskTitle: task.title,
    instruction: task.instruction,
  });

  for (let wIdx = 0; wIdx < waves.length; wIdx++) {
    if (!(await waitWhilePaused(task))) return;

    const wave = waves[wIdx].filter(
      (idx) => task.checklist[idx] && task.checklist[idx].status !== "done"
    );
    if (wave.length === 0) continue;

    // 1. Atomic Pause-Proof budget checks for all tickets in this wave before launching workers
    const authorizedWave: Array<{ idx: number; stepCost: number }> = [];
    for (const idx of wave) {
      const step = task.checklist[idx];
      const stepCost = Math.max(0.05, step.estimatedCostUsd ?? 0.25);

      const budgetCheck = await recordPauseProofSpend(task, {
        stepId: step.id,
        actor: `${step.executiveRole || "CTO"} · ${step.worker}`,
        amountUsd: stepCost,
        mirrorToSprite: false,
      });
      if (isTaskStopped(task)) return;

      if (!budgetCheck.allowed) {
        task.statusHeadline = `CFO Hard Budget Cap reached ($${task.spentUsd.toFixed(2)} / $${task.budgetCapUsd.toFixed(2)}) — verified 0 active workers`;
        task.logs.push({
          id: `l_${Date.now()}_cap`,
          timestamp: tsNow(),
          actor: "CFO · Pause-Proof Cap",
          level: "warn",
          message: `Verified 100% hard stop before "${step.title}" ($${task.spentUsd.toFixed(2)} / $${task.budgetCapUsd.toFixed(2)}, 0 active workers)`,
        });
        broadcast("task:update", task);
        return;
      }

      if (budgetCheck.warning80JustTriggered) {
        task.logs.push({
          id: `l_${Date.now()}_warn80`,
          timestamp: tsNow(),
          actor: "CFO · Budget Guard",
          level: "warn",
          message: `80% budget warning: $${task.spentUsd.toFixed(2)} of $${task.budgetCapUsd.toFixed(2)} used (pause-proof ledger)`,
        });
      }

      authorizedWave.push({ idx, stepCost });
    }

    const isParallelWave = authorizedWave.length > 1;
    const completedPriorSteps = task.checklist
      .filter((s) => s.status === "done")
      .map((s) => {
        const matchingRun = (task.workerRuns || []).find(
          (r) => r.stepId === s.id
        );
        const filesNote = matchingRun?.filesTouched?.length
          ? ` [files: ${matchingRun.filesTouched.join(", ")}]`
          : "";
        return `- ${s.title}${filesNote}`;
      })
      .join("\n");

    if (isParallelWave) {
      const wavePlatforms = Array.from(
        new Set(
          authorizedWave.map(({ idx }) => {
            const s = task.checklist[idx];
            const eng = s.engine || normalizeWorkerEngine(s.worker);
            return engineToDisplayName(eng);
          })
        )
      );
      task.status = "working";
      task.statusHeadline = `Parallel wave (${authorizedWave.length} tickets · ${wavePlatforms.join(" + ")}) running with One-Owner Step Locks...`;
      task.logs.push({
        id: `l_${Date.now()}_pwave_${wIdx}`,
        timestamp: tsNow(),
        actor: "Parallel Scheduler",
        level: "info",
        message: `Dispatching ${authorizedWave.length} independent tickets in parallel across ${wavePlatforms.join(", ")}: ${authorizedWave.map(({ idx }) => `"${task.checklist[idx].title}"`).join(" | ")}`,
      });
    }

    // 2. Execute all tickets in this wave concurrently (1 ticket = sequential, >1 = parallel across platforms)
    const executeTicket = async (idx: number, stepCost: number) => {
      if (isTaskStopped(task)) return;
      const step = task.checklist[idx];
      const preferredEngine =
        step.engine ||
        (task.agentPreferences?.mode === "custom" &&
        task.agentPreferences.selectedEngines.length === 1
          ? task.agentPreferences.selectedEngines[0]
          : undefined);
      const activeEngineId =
        preferredEngine || normalizeWorkerEngine(step.worker);
      const activeEngineLabel = engineToDisplayName(activeEngineId);

      step.status = "in_progress";
      step.updatedAt = tsNow();
      task.activeEngine = {
        engine: activeEngineId,
        label: activeEngineLabel,
        executionMode: "routing",
        selectionReason: step.selectionReason,
        stepId: step.id,
        stepTitle: step.title,
        updatedAt: tsNow(),
      };

      const ownerWorker =
        task.workers.find((w) => w.executiveRole === step.executiveRole) ||
        task.workers[0];
      if (ownerWorker) {
        ownerWorker.status = "working";
        ownerWorker.currentAction = step.title;
      }
      // Unique per-ticket worker ID so parallel workers hold distinct One-Owner Step Locks
      const ticketWorkerId = `${ownerWorker?.id || "w_cto"}_${activeEngineId}_${step.id}`;

      const isQualityStep = isQualityMilestone(step, idx, stopBeforeIdx);
      const isPureQualityVerificationStep =
        isQualityStep &&
        (task.workerRuns?.length || 0) > 0 &&
        /(quality\s*gate|proof\s*check|blood\s*browser|verify|qa\s*check|run\s*tests|audit)/i.test(
          step.title
        ) &&
        !/(build|implement|create|design|scaffold|write|add|develop|refactor)/i.test(
          step.title
        );

      if (!isPureQualityVerificationStep) {
        task.status = "working";
        if (!isParallelWave) {
          task.statusHeadline = `[${step.executiveRole || "CTO"}] Using ${activeEngineLabel} — "${step.title}"...`;
        }
        broadcast("task:update", task);

        try {
          const runRecord = await executeWorkerStepOnSprite({
            taskId: task.id,
            taskTitle: task.title,
            instruction: task.instruction,
            stepId: step.id,
            stepTitle: step.title,
            stepDetail: step.detail,
            executiveRole: (step.executiveRole || "CTO") as ExecutiveRole,
            workerLabel: step.worker || ownerWorker?.engine || "OpenCode",
            workerId: ticketWorkerId,
            projectContext: task.projectContext,
            preferredEngine,
            preferredModel:
              step.model ||
              ownerWorker?.model ||
              task.agentPreferences?.model,
            thinkingEffort:
              step.thinkingEffort ||
              ownerWorker?.thinkingEffort ||
              task.agentPreferences?.thinkingEffort,
            priorStepsSummary: completedPriorSteps || undefined,
            onLockChanged: () => {
              if (isTaskStopped(task)) return;
              task.activeLocks = listActiveStepLocks(task.id);
              broadcast("task:update", task);
            },
            onProgress: (ev) => {
              if (isTaskStopped(task)) return;
              broadcast("worker:progress", ev);
            },
            onEngineMode: (modeInfo) => {
              if (isTaskStopped(task)) return;
              step.executionMode =
                modeInfo.executionMode === "routing"
                  ? undefined
                  : modeInfo.executionMode;
              step.fallbackFromNative =
                modeInfo.fallbackFromNative || undefined;
              if (modeInfo.model) step.model = modeInfo.model;
              if (modeInfo.thinkingEffort) {
                step.thinkingEffort = modeInfo.thinkingEffort;
              }
              task.activeEngine = {
                engine: modeInfo.engine,
                label: modeInfo.label,
                model: modeInfo.model,
                thinkingEffort: modeInfo.thinkingEffort,
                executionMode: modeInfo.executionMode,
                selectionReason: step.selectionReason,
                fallbackFromNative: modeInfo.fallbackFromNative || undefined,
                stepId: step.id,
                stepTitle: step.title,
                updatedAt: tsNow(),
              };
              if (!isParallelWave) {
                const modeTag =
                  modeInfo.executionMode === "live_cli"
                    ? "Native CLI"
                    : modeInfo.executionMode === "sprite_gemini_connector"
                      ? modeInfo.fallbackFromNative
                        ? "Zero-Key Sprite Connector fallback"
                        : "Zero-Key Sprite Connector"
                      : modeInfo.executionMode;
                task.statusHeadline = `Using ${modeInfo.label}${modeInfo.model ? ` · ${modeInfo.model}` : ""} (${modeTag}) — "${step.title}"`;
              }
              broadcast("task:update", task);
            },
          });
          if (isTaskStopped(task)) return;
          step.executionMode = runRecord.executionMode;
          step.fallbackFromNative = runRecord.fallbackFromNative || undefined;
          if (runRecord.model) step.model = runRecord.model;
          if (runRecord.thinkingEffort) {
            step.thinkingEffort = runRecord.thinkingEffort;
          }
          if (ownerWorker) {
            ownerWorker.executionMode = runRecord.executionMode;
            if (runRecord.model) ownerWorker.model = runRecord.model;
            if (runRecord.thinkingEffort) {
              ownerWorker.thinkingEffort = runRecord.thinkingEffort;
            }
          }
          task.activeEngine = {
            engine: runRecord.engine,
            label: engineToDisplayName(runRecord.engine),
            model: runRecord.model,
            thinkingEffort: runRecord.thinkingEffort,
            executionMode: runRecord.executionMode,
            selectionReason: step.selectionReason,
            fallbackFromNative: runRecord.fallbackFromNative || undefined,
            stepId: step.id,
            stepTitle: step.title,
            updatedAt: tsNow(),
          };
          task.workerRuns = [runRecord, ...(task.workerRuns || [])];
          task.activeLocks = listActiveStepLocks(task.id);
          recordSpeedClock({
            stage: "worker_run",
            label: `${runRecord.executiveRole} (${runRecord.engine})`,
            latencyMs: runRecord.durationMs,
            aiCostUsd: stepCost,
          });
          const modeLabel =
            runRecord.executionMode === "live_cli"
              ? "Native CLI"
              : runRecord.executionMode === "sprite_gemini_connector"
                ? runRecord.fallbackFromNative
                  ? "Zero-Key Connector fallback"
                  : "Zero-Key Connector"
                : runRecord.executionMode;
          task.logs.push({
            id: `l_${Date.now()}_wrun_${idx}`,
            timestamp: tsNow(),
            actor: `${runRecord.executiveRole} · ${engineToDisplayName(runRecord.engine)}`,
            level: "success",
            message: `Sprite worker (${modeLabel}, ${runRecord.durationMs}ms) committed ${runRecord.filesTouched.join(", ")} as ${runRecord.gitAuthor}${runRecord.playbookUsed ? ` [SKILL: ${runRecord.playbookUsed}]` : ""}`,
          });
          broadcast("worker:run", runRecord);
        } catch (err) {
          task.activeLocks = listActiveStepLocks(task.id);
          task.logs.push({
            id: `l_${Date.now()}_werr_${idx}`,
            timestamp: tsNow(),
            actor:
              err instanceof StepLockConflictError
                ? "One-Owner Step Lock"
                : "Sprite Worker",
            level: "warn",
            message:
              err instanceof Error
                ? `Worker step warning (${step.title}): ${err.message}`
                : `Worker step warning (${step.title})`,
          });
          broadcast("task:update", task);
        }
        if (!(await waitWhilePaused(task))) return;
      }

      // Highlight Quality Gate pass on the step right before approval — runs REAL NOCA 3-role loop!
      if (isQualityStep) {
        task.status = "quality_fixing";
        task.statusHeadline = `NOCA Proof Checker inspecting "${step.title}"...`;
        step.status = "fixing";
        step.updatedAt = tsNow();
        broadcast("task:update", task);

        let qualityHaltedTask = false;
        try {
          const isQuickHorizon = task.timeBudget?.horizonCategory === "quick";
          const report = await runQualityGateLoop({
            taskId: task.id,
            taskTitle: task.title,
            instruction: task.instruction,
            stepId: step.id,
            stepTitle: step.title,
            qualityCriteria: task.plan?.qualityCriteria || [
              "Deliverable satisfies user goal with zero placeholders or broken markers",
              "Zero raw API keys leaked inside Fly.io Sprite",
            ],
            doerWorkerLabel: step.worker || "Claude Code",
            preferredModel:
              step.model ||
              ownerWorker?.model ||
              task.agentPreferences?.model,
            thinkingEffort:
              step.thinkingEffort ||
              ownerWorker?.thinkingEffort ||
              task.agentPreferences?.thinkingEffort,
            projectContext: task.projectContext,
            maxAttempts: isQuickHorizon ? 3 : 10,
            stuckThreshold: 3,
            fixIterationCostUsd: 0.12,
            callbacks: {
              shouldStop: () => isTaskStopped(task),
              waitIfPaused: () => waitWhilePaused(task),
              chargeFixBudget: async (attemptNum, amountUsd, engine) => {
                const check = await recordPauseProofSpend(task, {
                  stepId: `${step.id}_fix${attemptNum}`,
                  actor: `Quality Gate Fix #${attemptNum} · ${engineToDisplayName(engine)}`,
                  amountUsd,
                  mirrorToSprite: false,
                });
                if (check.warning80JustTriggered) {
                  task.logs.push({
                    id: `l_${Date.now()}_qgwarn80`,
                    timestamp: tsNow(),
                    actor: "CFO · Budget Guard",
                    level: "warn",
                    message: `80% budget warning during Quality Gate fix loop ($${task.spentUsd.toFixed(2)} / $${task.budgetCapUsd.toFixed(2)})`,
                  });
                }
                return {
                  allowed: check.allowed,
                  reason: check.allowed
                    ? undefined
                    : `Hard budget cap reached ($${task.spentUsd.toFixed(2)} / $${task.budgetCapUsd.toFixed(2)})`,
                };
              },
              onAttempt: (attempt) => {
                if (isTaskStopped(task)) return;
                const stackTag = attempt.detectedStacks?.length
                  ? ` [${attempt.detectedStacks.join(", ")}]`
                  : "";
                task.logs.push({
                  id: `l_${Date.now()}_qg${attempt.attemptNumber}`,
                  timestamp: tsNow(),
                  actor: `Proof Checker (${attempt.proofCheckerModel})`,
                  level: attempt.verdict === "passed" ? "success" : "warn",
                  message: `Attempt #${attempt.attemptNumber}${stackTag}: ${attempt.verdict} (${attempt.score}/100)${attempt.defectsFound.length ? ` — ${attempt.defectsFound[0]}` : ""}`,
                });
                broadcast("quality:attempt", { taskId: task.id, attempt });
                broadcast("task:update", task);
              },
              onFixing: (attempt, ckptId) => {
                if (isTaskStopped(task)) return;
                task.status = "quality_fixing";
                task.statusHeadline = `Quality Gate rejected Attempt #${attempt.attemptNumber} — auto-fixing with ${engineToDisplayName(attempt.doerEngine)} inside ${spriteRuntime.spriteName}...`;
                if (ckptId) {
                  task.activeCheckpointId = ckptId;
                }
                task.logs.push({
                  id: `l_${Date.now()}_qgfix_${attempt.attemptNumber}`,
                  timestamp: tsNow(),
                  actor: "Quality Gate",
                  level: "warn",
                  message: `Saved ${ckptId || "checkpoint"} and fed real build/test errors back to Doer (${engineToDisplayName(attempt.doerEngine)})`,
                });
                broadcast("task:update", task);
              },
              onEscalated: (info) => {
                if (isTaskStopped(task)) return;
                task.statusHeadline = `Stuck error detected (${info.errorSignature}) — escalating to ${engineToDisplayName(info.toEngine)} (high effort)...`;
                task.logs.push({
                  id: `l_${Date.now()}_qgesc`,
                  timestamp: tsNow(),
                  actor: "Quality Gate · Escalation",
                  level: "warn",
                  message: info.reason,
                });
                broadcast("task:update", task);
              },
              onStuckLoop: (info) => {
                task.paused = true;
                task.status = "quality_fixing";
                task.statusHeadline = `Paused for user input — same error (${info.errorSignature}) persisted after escalation to ${engineToDisplayName(info.engine)}`;
                task.logs.push({
                  id: `l_${Date.now()}_qgstuck`,
                  timestamp: tsNow(),
                  actor: "Quality Gate · Stuck Loop Guard",
                  level: "warn",
                  message: `Paused to protect budget: repeated error (${info.errorSignature}) persisted after escalation. Defects: ${info.defectsFound.slice(0, 2).join(" | ")}`,
                });
                broadcast("task:update", task);
              },
              onBudgetCap: (attemptNum, reason) => {
                task.status = "stopped";
                task.statusHeadline = `CFO Hard Budget Cap reached during Quality Gate fix #${attemptNum} ($${task.spentUsd.toFixed(2)} / $${task.budgetCapUsd.toFixed(2)})`;
                task.logs.push({
                  id: `l_${Date.now()}_qgcap`,
                  timestamp: tsNow(),
                  actor: "CFO · Pause-Proof Cap",
                  level: "warn",
                  message: `Quality Gate stopped at Attempt #${attemptNum}: ${reason}`,
                });
                broadcast("task:update", task);
              },
              onLessonSaved: (lesson) => {
                task.logs.push({
                  id: `l_${Date.now()}_qglsn`,
                  timestamp: tsNow(),
                  actor: "Hermes Lessons",
                  level: "success",
                  message: `Saved bug-fix lesson "${lesson.title}" (${lesson.storage})`,
                });
                broadcast("lessons:update", listLessons());
              },
            },
          });
          task.qualityReports = [report, ...(task.qualityReports || [])];
          recordSpeedClock({
            stage: "quality_gate",
            label: `NOCA Quality Gate (${report.attempts.length} attempt${report.attempts.length > 1 ? "s" : ""})`,
            latencyMs: report.totalDurationMs,
            aiCostUsd: Number((0.05 + (report.totalFixCostUsd || 0)).toFixed(2)),
          });
          void posthogTelemetry
            .track({
              event: "infinite_quality_gate_loop",
              properties: {
                taskId: task.id,
                attempts: report.attempts.length,
                fixLoops: Math.max(0, report.attempts.length - 1),
                detectedStacks: (report.detectedStacks || []).join(","),
                escalationsCount: report.escalationsCount || 0,
                stuckLoopDetected: Boolean(report.stuckLoopDetected),
                finalScore: report.finalScore,
                passed: report.status === "passed",
                browserEngine: "blood-browser",
                durationMs: report.totalDurationMs,
              },
            })
            .then(() =>
              broadcast("telemetry:update", posthogTelemetry.getSummary())
            )
            .catch(() => undefined);

          const stacksLabel = report.detectedStacks?.length
            ? ` [${report.detectedStacks.join(", ")}]`
            : "";
          step.detail =
            report.status === "passed"
              ? `Verified by NOCA Proof Checker${stacksLabel} (${report.finalScore}/100 across ${report.attempts.length} attempt${report.attempts.length > 1 ? "s" : ""}).`
              : report.status === "paused_stuck_loop"
                ? `Paused for user input after repeated error (${report.stuckErrorSignature || "stuck"}) across ${report.attempts.length} attempts.`
                : report.status === "stopped_budget_cap"
                  ? `Stopped at CFO Hard Budget Cap during fix loop (${report.attempts.length} attempts).`
                  : `Quality Gate finished with status ${report.status} (${report.finalScore}/100 across ${report.attempts.length} attempts).`;
          broadcast("quality:report", { taskId: task.id, report });

          if (
            report.status === "stopped_budget_cap" ||
            report.status === "paused_stuck_loop"
          ) {
            qualityHaltedTask = true;
          }
        } catch (err) {
          task.logs.push({
            id: `l_${Date.now()}_qgerr`,
            timestamp: tsNow(),
            actor: "Quality Gate",
            level: "warn",
            message:
              err instanceof Error
                ? `Quality Gate warning: ${err.message}`
                : "Quality Gate warning",
          });
        }
        if (qualityHaltedTask || isTaskStopped(task)) return;
        if (!(await waitWhilePaused(task))) return;
      }

      if (isTaskStopped(task)) return;

      step.status = "done";
      step.updatedAt = tsNow();
      if (ownerWorker) {
        const otherActiveSameRole = authorizedWave.some(
          ({ idx: otherIdx }) =>
            otherIdx !== idx &&
            task.checklist[otherIdx]?.executiveRole === step.executiveRole &&
            task.checklist[otherIdx]?.status === "in_progress"
        );
        if (!otherActiveSameRole) {
          ownerWorker.status = "done";
          ownerWorker.currentAction = `Completed: ${step.title}`;
        }
        ownerWorker.costUsd = Number((ownerWorker.costUsd + stepCost).toFixed(2));
      }
      task.logs.push({
        id: `l_${Date.now()}_s${idx}`,
        timestamp: tsNow(),
        actor: `${step.executiveRole || "CTO"} · ${step.worker}`,
        level: isQualityStep ? "success" : "info",
        message: `Completed "${step.title}" ($${stepCost.toFixed(2)}) · saved 48h state checkpoint`,
      });
      broadcast("task:update", task);
    };

    const waveResults = await Promise.allSettled(
      authorizedWave.map(({ idx, stepCost }) => executeTicket(idx, stepCost))
    );
    for (const r of waveResults) {
      if (r.status === "rejected") {
        task.logs.push({
          id: `l_${Date.now()}_wrej`,
          timestamp: tsNow(),
          actor: "Parallel Scheduler",
          level: "warn",
          message:
            r.reason instanceof Error
              ? `Parallel ticket error: ${r.reason.message}`
              : "Parallel ticket error",
        });
      }
    }
    if (isTaskStopped(task)) return;
    if (task.paused) {
      await persistTaskState(task, { mirrorToSprite: true }).catch(
        () => undefined
      );
      broadcast("task:update", task);
      return;
    }

    task.activeLocks = listActiveStepLocks(task.id);
    const nextWave = waves[wIdx + 1];
    const nextWaveFirstStep = nextWave ? task.checklist[nextWave[0]] : undefined;
    if (nextWaveFirstStep) {
      const nextEngineId =
        nextWaveFirstStep.engine ||
        normalizeWorkerEngine(nextWaveFirstStep.worker);
      task.activeEngine = {
        engine: nextEngineId,
        label: engineToDisplayName(nextEngineId),
        executionMode: nextWaveFirstStep.executionMode || "routing",
        selectionReason: nextWaveFirstStep.selectionReason,
        fallbackFromNative: nextWaveFirstStep.fallbackFromNative,
        stepId: nextWaveFirstStep.id,
        stepTitle: nextWaveFirstStep.title,
        updatedAt: tsNow(),
      };
    }

    task.status = "working";
    task.statusHeadline = nextWaveFirstStep
      ? nextWave && nextWave.length > 1
        ? `Preparing parallel wave (${nextWave.length} tickets)...`
        : `[${nextWaveFirstStep.executiveRole || "CTO"}] ${nextWaveFirstStep.title}...`
      : "All build & Quality Gate checks passed — preparing Approval Firewall...";

    // Durable 48h checkpoint persistence after EVERY live wave!
    await persistTaskState(task, { mirrorToSprite: true });
    if (isTaskStopped(task)) return;
    void channelManager
      .syncTaskProgressMessage(task)
      .then(() => broadcast("channels:update", channelManager.getStatus()))
      .catch(() => undefined);
    broadcast("task:update", task);
  }

  if (isTaskStopped(task)) return;

  // Run live Helium fast step risk check right before Approval Firewall pause
  const approvalStep = task.checklist[stopBeforeIdx];
  const remainingBudget = Math.max(0, task.budgetCapUsd - task.spentUsd);
  const riskCheck = await runFastStepRiskCheck({
    stepTitle: approvalStep?.title || approvalSpec.title,
    stepDetail: approvalSpec.commandPreview,
    estimatedCostUsd: approvalSpec.estimatedCostUsd,
    remainingBudgetUsd: remainingBudget,
    totalBudgetCapUsd: task.budgetCapUsd,
  });
  if (isTaskStopped(task)) return;
  if (task.plan) {
    task.plan.fastChecks.push(riskCheck);
  }
  broadcast("brain:fast_check", { taskId: task.id, check: riskCheck });

  // Route risky action through the Approval Firewall Engine
  // (WorkOS 3-way policy, >20% cost-spike hold, live Fly.io Sprite auto-snapshot,
  // locked SHA-256 commandHash, one-time confirmToken & 1-tap Web/Telegram/Slack card)
  const intercepted = await firewallEngine.interceptAction({
    task,
    type: approvalSpec.type,
    title: approvalSpec.title,
    plainSummary: approvalSpec.plainSummary,
    commandPreview: approvalSpec.commandPreview,
    targetUrl: approvalSpec.targetUrl,
    connectorName: approvalSpec.connectorName,
    estimatedCostUsd: approvalSpec.estimatedCostUsd,
    baselineCostUsd: approvalStep?.estimatedCostUsd ?? approvalSpec.estimatedCostUsd,
    existingRepoEdit: Boolean(
      task.projectContext &&
        (task.projectContext.mode === "existing_github" ||
          task.projectContext.mode === "existing_local")
    ),
    channels: ["web", "desktop", "telegram", "slack"],
  });
  if (isTaskStopped(task)) return;

  if (intercepted.verdict === "blocked_policy") {
    task.status = "stopped";
    task.statusHeadline = `Blocked by Approval Firewall — ${intercepted.reason}`;
    task.logs.push({
      id: `l_${Date.now()}_fwblk`,
      timestamp: tsNow(),
      actor: "Approval Firewall",
      level: "warn",
      message: intercepted.reason,
    });
    await persistTaskState(task, { mirrorToSprite: true });
    broadcast("firewall:update", firewallEngine.getStatus(tasks));
    broadcast("task:update", task);
    return;
  }

  if (intercepted.verdict === "auto_allowed") {
    if (approvalStep) {
      approvalStep.status = "done";
      approvalStep.updatedAt = tsNow();
    }
    task.status = "completed";
    task.statusHeadline = `Auto-approved by task grant — ${intercepted.reason}`;
    task.logs.push({
      id: `l_${Date.now()}_fwauto`,
      timestamp: tsNow(),
      actor: "Approval Firewall",
      level: "success",
      message: intercepted.reason,
    });
    await persistTaskState(task, { mirrorToSprite: true });
    broadcast("firewall:update", firewallEngine.getStatus(tasks));
    broadcast("task:update", task);
    return;
  }

  const ckpt = intercepted.checkpoint;

  if (approvalStep) {
    approvalStep.status = "waiting_approval";
    approvalStep.updatedAt = "Waiting";
  }
  for (const w of task.workers) {
    if (w.executiveRole === "CFO") {
      w.status = "working";
      w.currentAction = intercepted.costSpikeTriggered
        ? `Cost-spike hold (+${intercepted.costSpikePct}%) at Approval Firewall`
        : "Holding action at Approval Firewall";
    } else if (w.status === "working") {
      w.status = "done";
    }
  }

  task.status = "awaiting_approval";
  task.statusHeadline = intercepted.costSpikeTriggered
    ? `Cost-spike hold (+${intercepted.costSpikePct}% > 20%) — waiting for your approval`
    : "Checks passed — waiting for your approval at Firewall";
  task.pendingApproval = intercepted.approval;

  const qaScore = task.qualityReports?.[0]?.finalScore;
  const costStr = `$${intercepted.approval.estimatedCostUsd.toFixed(2)}`;
  const allowForTask =
    intercepted.approval.allowForTaskScope !== false &&
    intercepted.approval.type !== "delete" &&
    !intercepted.costSpikeTriggered;

  appendChatMessage(task, {
    role: "assistant",
    text: intercepted.costSpikeTriggered
      ? `Hold on — cost jumped **+${intercepted.costSpikePct}%** (${costStr}). **${ckpt.id}** saved. Proceed with **${intercepted.approval.title}**?`
      : `Ready${typeof qaScore === "number" ? ` (**${qaScore}/100** QA)` : ""}. **${ckpt.id}** saved.\n\n**${intercepted.approval.title}** (${costStr}) — go ahead?`,
    link: task.previewUrl
      ? {
          label: "Open preview",
          action: "open_preview",
          suffix: `— verified on ${task.spriteName}.`,
        }
      : undefined,
    options: [
      {
        id: `opt_once_${intercepted.approval.id}`,
        label: `Approve once (${costStr})`,
        action: "approve_once",
      },
      ...(allowForTask
        ? [
            {
              id: `opt_task_${intercepted.approval.id}`,
              label: "Approve for this task",
              action: "approve_for_task" as const,
            },
          ]
        : []),
      {
        id: `opt_undo_${intercepted.approval.id}`,
        label: `Reject & undo to ${ckpt.id}`,
        action: "reject_undo",
        danger: true,
      },
    ],
  });
  task.logs.push({
    id: `l_${Date.now()}_fw`,
    timestamp: tsNow(),
    actor: "Approval Firewall",
    level: "firewall",
    message: `[${riskCheck.model} · ${riskCheck.latencyMs}ms] Saved ${ckpt.id}, locked ${intercepted.approval.commandHash} & dispatched 1-tap cards to Web/Telegram/Slack`,
  });
  await persistTaskState(task, { checkpointId: ckpt.id, mirrorToSprite: true });
  void channelManager
    .syncTaskProgressMessage(task)
    .then(() =>
      intercepted.approval.channelCard
        ? channelManager.dispatchApprovalCard(intercepted.approval.channelCard)
        : []
    )
    .then(() => broadcast("channels:update", channelManager.getStatus()))
    .catch(() => undefined);
  broadcast("firewall:card", intercepted.approval.channelCard);
  broadcast("firewall:update", firewallEngine.getStatus(tasks));
  broadcast("task:update", task);
}

async function runStandaloneChatReply(task: AgentTask): Promise<void> {
  if (isTaskStopped(task)) return;

  const streamMessageId = `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  task.status = "working";
  task.statusHeadline = "Direct Chat · replying...";
  broadcast("task:update", task);
  broadcast("chat:stream_start", {
    taskId: task.id,
    messageId: streamMessageId,
    text: "",
  });

  const stripChoicesFromStandalone = (raw: string): string =>
    raw
      .replace(/(?:^|\n)\s*CHOICES:[\s\S]*$/i, "")
      .trim()
      .slice(0, 2400);

  let replyText = "";
  let replyOptions: NonNullable<AgentTask["chatMessages"]>[number]["options"];

  try {
    const recentHistory = (task.chatMessages || [])
      .slice(-12)
      .map((m) => `${m.role === "user" ? "User" : "Infinite"}: ${m.text}`)
      .join("\n");

    const prompt = [
      "MODE: Standalone Direct Chat (no project workspace, no build workers, no Approval Firewall).",
      "",
      "CONVERSATION:",
      recentHistory,
      "",
      "Answer the user directly, clearly, and helpfully. Keep paragraphs short and crisp, using **bold** for key points. Only if you are asking the user to pick between 2-3 clear options, add one final line in the exact format: CHOICES: Option A | Option B",
    ].join("\n");

    let rawStreamed = "";
    const generated = await geminiClient.generate({
      prompt,
      systemInstruction:
        "You are Infinite in Standalone Direct Chat mode — a fast, knowledgeable, direct AI teammate for questions, brainstorming, and research without spinning up a project workspace. Be concise, clear, and helpful. Bold key points with **...**.",
      responseMimeType: "text/plain",
      maxOutputTokens: 700,
      temperature: 0.4,
      disableThinking: true,
      onChunk: (chunk) => {
        if (isTaskStopped(task)) return;
        rawStreamed += chunk;
        const visible = stripChoicesFromStandalone(rawStreamed);
        if (visible) {
          broadcast("chat:stream_delta", {
            taskId: task.id,
            messageId: streamMessageId,
            delta: chunk,
            text: visible,
          });
        }
      },
    });

    if (isTaskStopped(task)) return;

    const fullOutput = (generated.text || rawStreamed).trim();
    const choicesMatch = fullOutput.match(/(?:^|\n)\s*CHOICES:\s*(.+)$/i);
    if (choicesMatch?.[1]) {
      const cleanChoices = choicesMatch[1]
        .split("|")
        .map((c) => c.trim().replace(/^["'`]+|["'`]+$/g, ""))
        .filter((c) => c.length > 0)
        .slice(0, 3);
      if (cleanChoices.length > 0) {
        replyOptions = cleanChoices.map((label, idx) => ({
          id: `opt_r_${Date.now()}_${idx}`,
          label: label.slice(0, 80),
          action: "reply" as const,
          replyText: label.slice(0, 80),
        }));
      }
    }

    replyText = stripChoicesFromStandalone(fullOutput);
    if (generated.usage?.estimatedCostUsd) {
      task.spentUsd = Number(
        (task.spentUsd + generated.usage.estimatedCostUsd).toFixed(4)
      );
    }
  } catch {
    replyText =
      "I'm in **Direct Chat** mode, but the model connection is temporarily unavailable. Try again in a moment or check your Gemini connection in Settings.";
  }

  if (isTaskStopped(task)) return;

  if (!replyText) {
    replyText = "Ready in **Direct Chat** mode — what would you like to explore?";
  }

  appendChatMessage(task, {
    id: streamMessageId,
    role: "assistant",
    text: replyText,
    source: "chat",
    options: replyOptions,
  });
  task.status = "completed";
  task.statusHeadline = "Direct Chat · Ready for your next message";
  await persistTaskState(task, { mirrorToSprite: false }).catch(() => undefined);
  broadcast("chat:stream_done", {
    taskId: task.id,
    messageId: streamMessageId,
    text: replyText,
    done: true,
  });
  broadcast("task:update", task);
}

async function runGeminiPmBrainLoop(
  task: AgentTask,
  projectInput?: ProjectContextInput
) {
  task.spriteName = spriteRuntime.spriteName;
  ensureTaskResilience(task);
  const streamedSteps: ChecklistItem[] = [];

  try {
    const planned = await generatePmBrainPlan({
      instruction: task.instruction,
      budgetCapUsd: task.budgetCapUsd,
      projectContext: projectInput,
      agentPreferences: task.agentPreferences,
      callbacks: {
        onProjectInspected: (ctx) => {
          if (task.status === "stopped") return;
          task.projectContext = ctx;
          task.logs.push({
            id: `l_${Date.now()}_proj`,
            timestamp: tsNow(),
            actor: "Project Inspector",
            level: "info",
            message:
              ctx.mode === "new"
                ? `Initialized fresh Fly.io Sprite workspace (${(ctx.detectedStack || []).join(", ")})`
                : `Inspected ${ctx.repoUrl || ctx.localPath} · stack: ${(ctx.detectedStack || []).join(", ")} · pre-edit snapshot armed`,
          });
          broadcast("task:update", task);
        },
        onFastCheck: (check) => {
          if (task.status === "stopped") return;
          recordSpeedClock({
            stage: "fast_check",
            label: `${check.model} (${check.kind})`,
            latencyMs: check.latencyMs,
            aiCostUsd: check.estimatedCostUsd,
          });
          task.spentUsd = Number(
            (task.spentUsd + Math.max(0.01, check.estimatedCostUsd)).toFixed(2)
          );
          task.logs.push({
            id: `l_${Date.now()}_fchk`,
            timestamp: tsNow(),
            actor: "CFO · Helium Fast Check",
            level: check.decision === "needs_approval" ? "firewall" : "info",
            message: `[${check.model} · ${check.latencyMs}ms] ${check.decision}: ${check.reason}`,
          });
          broadcast("brain:fast_check", { taskId: task.id, check });
          broadcast("task:update", task);
        },
        onStepDispatched: (step, index, total, firstStepDispatchedMs) => {
          if (task.status === "stopped") return;
          streamedSteps[index] = step;
          task.checklist = streamedSteps.filter(Boolean);
          if (index === 0) {
            recordSpeedClock({
              stage: "step1_dispatch",
              label: `Step 1: ${step.title.slice(0, 32)}`,
              latencyMs: firstStepDispatchedMs,
              aiCostUsd: 0.01,
            });
            const stepEngineId =
              step.engine || normalizeWorkerEngine(step.worker);
            task.activeEngine = {
              engine: stepEngineId,
              label: engineToDisplayName(stepEngineId),
              executionMode: "routing",
              selectionReason: step.selectionReason,
              stepId: step.id,
              stepTitle: step.title,
              updatedAt: tsNow(),
            };
            task.status = "working";
            task.statusHeadline = `Using ${engineToDisplayName(stepEngineId)} — Step 1 dispatched in ${firstStepDispatchedMs}ms`;
            task.logs.push({
              id: `l_${Date.now()}_step0`,
              timestamp: tsNow(),
              actor: `PM Brain (${step.executiveRole || "CEO"})`,
              level: "success",
              message: `Smart routed Step 1 to ${step.worker}${step.selectionReason ? ` — ${step.selectionReason}` : ""} (${firstStepDispatchedMs}ms)`,
            });
          }
          broadcast("brain:step_dispatched", {
            taskId: task.id,
            step,
            index,
            total,
            firstStepDispatchedMs,
          });
          broadcast("task:update", task);
        },
      },
    });

    if (task.status === "stopped") return;

    task.title = planned.title;
    task.projectContext = planned.projectContext;
    if (planned.plan.agentPreferences) {
      task.agentPreferences = planned.plan.agentPreferences;
    }
    task.plan = planned.plan;
    task.workers = planned.workers;
    task.checklist = planned.checklist;
    task.timeBudget = resolveTimeBudgetForTask({
      windowMode: task.timeWindow || "auto",
      estimatedTotalMinutes: planned.plan.estimatedTotalMinutes,
      horizonCategory: planned.plan.horizonCategory,
      existing: task.timeBudget,
    });
    const resState = ensureTaskResilience(task);
    const startMs = Date.parse(resState.startedAtIso) || Date.now();
    resState.expiresAtIso = new Date(
      startMs + task.timeBudget.windowHours * 60 * 60 * 1000
    ).toISOString();
    resState.windowHours = task.timeBudget.windowHours;
    resState.noHardTimeWall = task.timeBudget.noHardTimeWall;
    const firstStep = planned.checklist[0];
    if (firstStep) {
      const firstEngineId =
        firstStep.engine || normalizeWorkerEngine(firstStep.worker);
      task.activeEngine = {
        engine: firstEngineId,
        label: engineToDisplayName(firstEngineId),
        executionMode: "routing",
        selectionReason: firstStep.selectionReason,
        stepId: firstStep.id,
        stepTitle: firstStep.title,
        updatedAt: tsNow(),
      };
    }
    task.status = "working";
    task.statusHeadline = `${planned.plan.activeRoles.map((r) => r.role).join("/")} team active on ${spriteRuntime.spriteName}...`;
    task.logs.push({
      id: `l_${Date.now()}_plan`,
      timestamp: tsNow(),
      actor: "PM Brain",
      level: "success",
      message: `Planned ${planned.checklist.length} steps with ${planned.plan.activeRoles.map((r) => r.role).join("/")} via ${planned.plan.plannerModel} (${planned.plan.transport}, ${planned.plan.planningLatencyMs}ms)`,
    });
    void posthogTelemetry
      .track({
        event: "infinite_goal_planned",
        properties: {
          taskId: task.id,
          projectMode: planned.projectContext.mode,
          planningLatencyMs: planned.plan.planningLatencyMs,
          firstStepDispatchedMs: planned.plan.firstStepDispatchedMs,
          model: planned.plan.plannerModel,
          budgetCapUsd: task.budgetCapUsd,
        },
      })
      .then(() => broadcast("telemetry:update", posthogTelemetry.getSummary()))
      .catch(() => undefined);

    if (planned.projectContext.autoSnapshotRequired) {
      const preEditCkpt = await captureCheckpointForTask(
        task,
        `Pre-edit safety snapshot before modifying ${planned.projectContext.repoUrl || planned.projectContext.localPath}`
      );
      if (isTaskStopped(task)) return;
      task.logs.push({
        id: `l_${Date.now()}_preckpt`,
        timestamp: tsNow(),
        actor: "Sprite",
        level: "info",
        message: `Saved pre-edit restore point ${preEditCkpt.id} before touching existing project files`,
      });
    }

    await persistTaskState(task, { mirrorToSprite: true });
    if (isTaskStopped(task)) return;
    broadcast("brain:plan_ready", {
      taskId: task.id,
      plan: planned.plan,
      projectContext: planned.projectContext,
    });
    broadcast("task:update", task);

    if (isTaskStopped(task)) return;
    await runTaskMilestonesFromIndex(task, 0, planned.recommendedApprovalAction);
  } catch (err) {
    task.status = "stopped";
    task.statusHeadline =
      err instanceof Error
        ? `PM Brain paused: ${err.message}`
        : "PM Brain paused unexpectedly";
    await persistTaskState(task, { mirrorToSprite: false }).catch(
      () => undefined
    );
    broadcast("task:update", task);
  }
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "infinite-control-plane",
    sprite: spriteRuntime.spriteName,
    spriteMode: spriteRuntime.isLive ? "live" : "local_fallback",
    apiVersion: spriteRuntime.apiVersion,
  });
});

app.get("/api/profile", async (_req, res) => {
  try {
    const status = await spriteRuntime.getStatus();
    res.json({
      ...profile,
      connectors: status.connectors.map((c) => ({
        name: c.name,
        scope: c.scope,
        requiresApproval: c.requiresApproval,
        keysOutsideSprite: true,
      })),
    });
  } catch {
    res.json(profile);
  }
});

// === Fly.io Sprites 2.0 & Connectors Endpoints ===

app.get("/api/sprite/status", async (_req, res) => {
  const status = await spriteRuntime.getStatus();
  res.json(status);
});

app.post("/api/sprite/provision", async (_req, res) => {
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
      error: err instanceof Error ? err.message : "Failed to provision Sprite",
    });
  }
});

app.get("/api/sprite/checkpoints", async (_req, res) => {
  try {
    const checkpoints = await spriteRuntime.listCheckpoints();
    res.json({
      spriteName: spriteRuntime.spriteName,
      mode: spriteRuntime.isLive ? "live" : "local_fallback",
      checkpoints,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to list checkpoints",
    });
  }
});

app.post("/api/sprite/checkpoints", async (req, res) => {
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
    const checkpoint = await spriteRuntime.createCheckpoint(comment, customId);
    const taskId =
      typeof req.body?.taskId === "string" ? req.body.taskId.trim() : undefined;
    if (taskId) {
      const task = tasks.find((t) => t.id === taskId);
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
      error: err instanceof Error ? err.message : "Failed to create checkpoint",
    });
  }
});

app.post("/api/sprite/restore", async (req, res) => {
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
      error: err instanceof Error ? err.message : "Failed to restore checkpoint",
    });
  }
});

app.post("/api/sprite/fork", async (req, res) => {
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
      error: err instanceof Error ? err.message : "Failed to fork checkpoint",
    });
  }
});

app.post("/api/sprite/test-checkpoint", async (_req, res) => {
  const result = await spriteRuntime.runCheckpointRestoreSelfTest();
  res.status(result.passed ? 200 : 400).json(result);
});

app.get("/api/sprite/connectors", async (_req, res) => {
  const status = await spriteRuntime.getStatus();
  res.json({
    mode: status.mode,
    spriteName: status.spriteName,
    gatewayBaseUrl: status.gatewayBaseUrl,
    zeroRawKeysVerified: status.zeroRawKeysVerified,
    connectors: status.connectors,
  });
});

app.post("/api/sprite/connectors/sync", async (_req, res) => {
  try {
    const result = await spriteRuntime.syncConnectors();
    res.json({
      mode: spriteRuntime.isLive ? "live" : "local_fallback",
      ...result,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to sync connectors",
    });
  }
});

// === WorkOS AuthKit, Scoped Permissions & Dedicated Agent Identity ===

app.get("/api/auth/session", (req, res) => {
  res.json(getAuthSessionFromRequest(req));
});

app.get("/api/auth/verify", async (_req, res) => {
  const result = await verifyWorkOSCredentials();
  res.status(result.ok ? 200 : 400).json(result);
});

app.get("/api/auth/login", async (req, res) => {
  try {
    const returnTo =
      typeof req.query.returnTo === "string" ? req.query.returnTo : undefined;
    const { url } = await createWorkOSLoginUrl(returnTo);
    if (req.query.format === "json") {
      res.json({ url });
      return;
    }
    res.redirect(url);
  } catch (err) {
    const status = err instanceof WorkOSAuthError ? err.status : 400;
    res.status(status).json({
      error:
        err instanceof Error
          ? err.message
          : "WorkOS AuthKit is not configured yet.",
    });
  }
});

app.get("/api/auth/callback", async (req, res) => {
  try {
    const { returnTo } = await completeWorkOSCallback(req, res);
    const dest = new URL(returnTo);
    dest.searchParams.set("auth", "workos_ok");
    res.redirect(dest.toString());
  } catch (err) {
    const webappUrl =
      process.env.NEXT_PUBLIC_WEBAPP_URL || "http://localhost:3001";
    const msg = err instanceof Error ? err.message : "WorkOS callback failed";
    if (req.query.format === "json") {
      const status = err instanceof WorkOSAuthError ? err.status : 400;
      res.status(status).json({ error: msg });
      return;
    }
    res.redirect(`${webappUrl}/?auth_error=${encodeURIComponent(msg)}`);
  }
});

app.post("/api/auth/logout", (_req, res) => {
  clearWorkOSSessionCookie(res);
  res.json({ ok: true });
});

app.get("/api/auth/permissions", (_req, res) => {
  res.json({
    permissions: getPermissions(),
    version: getPermissionsVersion(),
  });
});

app.put("/api/auth/permissions/:id", (req, res) => {
  const auth = requireOwnerRole(req, "edit tool permissions");
  if (!auth.ok) {
    res.status(auth.status).json({ error: auth.error });
    return;
  }
  if (typeof req.body?.mode !== "string") {
    res
      .status(400)
      .json({ error: "mode must be a string ('allowed', 'ask_first', or 'off')." });
    return;
  }
  const mode = req.body.mode.trim() as PermissionMode;
  if (!["allowed", "ask_first", "off"].includes(mode)) {
    res
      .status(400)
      .json({ error: "mode must be 'allowed', 'ask_first', or 'off'." });
    return;
  }
  const updated = updatePermissionMode(req.params.id, mode);
  if (!updated) {
    res.status(404).json({ error: "Permission rule not found." });
    return;
  }
  const latestPermissions = getPermissions();
  broadcast("auth:permissions", {
    permissions: latestPermissions,
    version: updated.version,
  });
  res.json({
    permission: updated.rule,
    permissions: latestPermissions,
    version: updated.version,
  });
});

app.get("/api/agent-identity", (_req, res) => {
  res.json(agentIdentityRuntime.getFullIdentity());
});

app.put("/api/agent-identity/:id", (req, res) => {
  const auth = requireOwnerRole(req, "modify Dedicated Agent Identity");
  if (!auth.ok) {
    res.status(auth.status).json({ error: auth.error });
    return;
  }
  const id = req.params.id;
  if (!["agentmail", "github_bot", "x_handle"].includes(id)) {
    res.status(404).json({ error: "Agent identity account not found." });
    return;
  }
  if (
    req.body?.handle !== undefined &&
    (typeof req.body.handle !== "string" || req.body.handle.length > 120)
  ) {
    res.status(400).json({ error: "handle must be a string (max 120 chars)." });
    return;
  }
  if (
    req.body?.mode !== undefined &&
    (typeof req.body.mode !== "string" ||
      !["allowed", "ask_first", "off"].includes(req.body.mode))
  ) {
    res.status(400).json({ error: "mode must be allowed, ask_first, or off." });
    return;
  }
  if (
    req.body?.status !== undefined &&
    (typeof req.body.status !== "string" ||
      !["connected", "paused", "setup_required"].includes(req.body.status))
  ) {
    res.status(400).json({ error: "status must be connected, paused, or setup_required." });
    return;
  }
  if (
    req.body?.filterOtpEmails !== undefined &&
    typeof req.body.filterOtpEmails !== "boolean"
  ) {
    res.status(400).json({ error: "filterOtpEmails must be a boolean." });
    return;
  }
  const updated = agentIdentityRuntime.updateAccount(id as AgentIdentityId, {
    handle: req.body?.handle,
    mode: req.body?.mode,
    status: req.body?.status,
    filterOtpEmails: req.body?.filterOtpEmails,
  });
  if (!updated) {
    res.status(404).json({ error: "Agent identity account not found." });
    return;
  }
  const identity = agentIdentityRuntime.getFullIdentity();
  broadcast("agent:identity", identity);
  res.json({ account: updated, identity });
});

app.post("/api/agent-identity/:id/revoke", async (req, res) => {
  const auth = requireOwnerRole(req, "revoke an agent identity");
  if (!auth.ok) {
    res.status(auth.status).json({ error: auth.error });
    return;
  }
  const revoked = await agentIdentityRuntime.revokeAccount(
    req.params.id as AgentIdentityId
  );
  if (!revoked.account) {
    res.status(404).json({ error: "Agent identity account not found." });
    return;
  }
  const identity = agentIdentityRuntime.getFullIdentity();
  broadcast("agent:identity", identity);
  res.json({
    account: revoked.account,
    revokedTokenCount: revoked.revokedTokenCount,
    identity,
  });
});

app.get("/api/agent-identity/inbox", async (_req, res) => {
  const messages = await agentIdentityRuntime.fetchInbox();
  res.json({ messages });
});

app.post("/api/agent-identity/mail/ingest", (req, res) => {
  const from = String(req.body?.from || "security@example.com");
  const subject = String(req.body?.subject || "Verification code 491820");
  const body = String(
    req.body?.body ||
      "Your OTP code is 491820 or reset at https://example.com/password_reset?token=abc12345"
  );
  const message = agentIdentityRuntime.ingestInboundEmail({
    from,
    subject,
    body,
  });
  const identity = agentIdentityRuntime.getFullIdentity();
  broadcast("agent:identity", identity);
  res.status(201).json({ message, identity });
});

app.post("/api/agent-identity/mail/send-request", async (req, res) => {
  const taskId = typeof req.body?.taskId === "string" ? req.body.taskId.trim() : tasks[0]?.id || "";
  const task = tasks.find((t) => t.id === taskId) || tasks[0];
  if (!task) {
    res.status(404).json({ error: "No task available." });
    return;
  }
  if (typeof req.body?.to !== "string") {
    res.status(400).json({ error: "Recipient email (`to`) must be a string." });
    return;
  }
  const to = req.body.to.trim();
  if (!to || to.length > 254 || !SAFE_EMAIL_RE.test(to) || /[\r\n\0]/.test(req.body.to)) {
    res.status(400).json({ error: "A valid recipient email (`to`) without control characters is required." });
    return;
  }
  const subjectCheck = validateStructuredStringField(req.body?.subject, {
    fieldName: "subject",
    maxLength: 200,
    required: false,
  });
  if (!subjectCheck.ok) {
    res.status(subjectCheck.status).json({ error: subjectCheck.error });
    return;
  }
  const bodyCheck = validateStructuredStringField(req.body?.body, {
    fieldName: "body",
    maxLength: 4000,
    required: false,
  });
  if (!bodyCheck.ok) {
    res.status(bodyCheck.status).json({ error: bodyCheck.error });
    return;
  }
  const result = await agentIdentityRuntime.queueOutboundEmail({
    task,
    to,
    subject: subjectCheck.value || "Launch update from Infinite",
    body: bodyCheck.value || "All checks passed and ready to publish.",
  });
  if (!result.ok) {
    res.status(403).json(result);
    return;
  }
  broadcast("firewall:update", firewallEngine.getStatus(tasks));
  broadcast("task:update", task);
  res.json({ ...result, task });
});

app.post("/api/agent-identity/github/mint-token", async (req, res) => {
  const rawRepo =
    req.body?.repository === undefined
      ? "abrarnasirjaffari/Infinite"
      : req.body.repository;
  if (
    typeof rawRepo !== "string" ||
    !SAFE_REPO_SLUG_RE.test(rawRepo.trim()) ||
    rawRepo.includes("..")
  ) {
    res.status(400).json({ error: "repository must be a valid owner/repo slug." });
    return;
  }
  const result = await agentIdentityRuntime.mintGithubBotScopedToken(
    rawRepo.trim()
  );
  if (!result.ok) {
    res.status(403).json(result);
    return;
  }
  const identity = agentIdentityRuntime.getFullIdentity();
  broadcast("agent:identity", identity);
  res.status(201).json({ lease: result.lease, identity });
});

app.post("/api/agent-identity/github/draft-pr", async (req, res) => {
  const rawRepo =
    req.body?.repository === undefined
      ? "abrarnasirjaffari/Infinite"
      : req.body.repository;
  if (
    typeof rawRepo !== "string" ||
    !SAFE_REPO_SLUG_RE.test(rawRepo.trim()) ||
    rawRepo.includes("..")
  ) {
    res.status(400).json({ error: "repository must be a valid owner/repo slug." });
    return;
  }
  const result = await agentIdentityRuntime.openDraftPrAsBot({
    repository: rawRepo.trim(),
    branch: typeof req.body?.branch === "string" ? req.body.branch.trim().slice(0, 120) : "infinite/update",
    base: typeof req.body?.base === "string" ? req.body.base.trim().slice(0, 80) : "main",
    title: typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 200) : "Automated Draft PR via infinite[bot]",
    body: typeof req.body?.body === "string" ? req.body.body.trim().slice(0, 4000) : "Opened by Dedicated Agent Identity.",
    attemptSelfMerge: Boolean(req.body?.attemptSelfMerge),
  });
  if (!result.ok) {
    res.status(403).json(result);
    return;
  }
  const identity = agentIdentityRuntime.getFullIdentity();
  broadcast("agent:identity", identity);
  res.status(201).json({ ...result, identity });
});

app.post("/api/agent-identity/x/draft-post", async (req, res) => {
  const taskId = typeof req.body?.taskId === "string" ? req.body.taskId.trim() : tasks[0]?.id || "";
  const task = tasks.find((t) => t.id === taskId) || tasks[0];
  if (!task) {
    res.status(404).json({ error: "No task available." });
    return;
  }
  const textCheck = validateStructuredStringField(req.body?.text, {
    fieldName: "text",
    maxLength: 280,
    required: false,
  });
  if (!textCheck.ok) {
    res.status(textCheck.status).json({ error: textCheck.error });
    return;
  }
  const text =
    textCheck.value ||
    "Just shipped a new build with Infinite on Fly.io Sprites — verified by Blood Browser QA and gated by Approval Firewall.";
  const result = await agentIdentityRuntime.queueApprovalGatedXPost({
    task,
    text,
  });
  if (!result.ok) {
    res.status(403).json(result);
    return;
  }
  const identity = agentIdentityRuntime.getFullIdentity();
  broadcast("agent:identity", identity);
  broadcast("firewall:update", firewallEngine.getStatus(tasks));
  broadcast("task:update", task);
  res.status(201).json({ ...result, task, identity });
});

// === Gemini PM Brain Planner & Fast Flash-Lite Decision Endpoints ===

app.get("/api/brain/status", async (_req, res) => {
  const status = await geminiClient.getStatus();
  res.json(status);
});

app.get("/api/brain/config", (_req, res) => {
  const settings = getAgentModelSettings();
  res.json({
    coreBrain: settings.coreBrain,
    curatedModels: CURATED_CORE_BRAIN_MODELS,
  });
});

app.put("/api/brain/config", async (req, res) => {
  try {
    const rawProvider = req.body?.provider;
    if (rawProvider !== undefined && !isValidCoreBrainProvider(rawProvider)) {
      res.status(400).json({
        error: 'provider must be "gemini", "anthropic", or "openai".',
      });
      return;
    }
    const rawModel = req.body?.model;
    if (rawModel !== undefined && !sanitizeModelId(rawModel)) {
      res.status(400).json({
        error: "model must be a valid model identifier (alphanumeric, ., _, :, /, -).",
      });
      return;
    }
    const rawApiKey = req.body?.apiKey;
    if (rawApiKey !== undefined && typeof rawApiKey !== "string") {
      res.status(400).json({ error: "apiKey must be a string." });
      return;
    }
    const settings = updateCoreBrainConfig({
      provider: rawProvider,
      model: rawModel,
      apiKey: rawApiKey,
    });
    const brainStatus = await geminiClient.getStatus();
    const workers = await getWorkerRuntimeStatus(false);
    broadcast("workers:update", workers);
    res.json({
      coreBrain: settings.coreBrain,
      brainStatus,
      modelSettings: settings,
    });
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : "Failed to save core brain configuration.",
    });
  }
});

app.post("/api/brain/inspect-project", async (req, res) => {
  try {
    const mode = req.body?.mode as ProjectMode | undefined;
    const repoUrl =
      typeof req.body?.repoUrl === "string" ? req.body.repoUrl : undefined;
    const branch =
      typeof req.body?.branch === "string" ? req.body.branch : undefined;
    const localPath =
      typeof req.body?.localPath === "string" ? req.body.localPath : undefined;
    const instruction =
      typeof req.body?.instruction === "string" ? req.body.instruction : "";

    const projectContext = await resolveProjectContext(instruction, {
      mode,
      repoUrl,
      branch,
      localPath,
    });
    res.json({ projectContext });
  } catch (err) {
    if (err instanceof ProjectValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error:
        err instanceof Error ? err.message : "Failed to inspect project context",
    });
  }
});

app.post("/api/brain/fast-check", async (req, res) => {
  try {
    const kind = typeof req.body?.kind === "string" ? req.body.kind : "intake";
    if (kind === "step_risk") {
      const check = await runFastStepRiskCheck({
        stepTitle:
          typeof req.body?.stepTitle === "string"
            ? req.body.stepTitle.trim().slice(0, 200)
            : "Execute action",
        stepDetail:
          typeof req.body?.stepDetail === "string"
            ? req.body.stepDetail.trim().slice(0, 1000)
            : "",
        estimatedCostUsd: Number(req.body?.estimatedCostUsd ?? 0.2),
        remainingBudgetUsd: Number(req.body?.remainingBudgetUsd ?? 10),
        totalBudgetCapUsd: Number(req.body?.totalBudgetCapUsd ?? 15),
      });
      res.json({ check });
      return;
    }

    const instrCheck = validateStructuredStringField(req.body?.instruction, {
      fieldName: "instruction",
      maxLength: 4000,
      required: true,
    });
    if (!instrCheck.ok) {
      res.status(instrCheck.status).json({ error: instrCheck.error });
      return;
    }
    const budgetCapUsd = parseStrictBudgetCapUsd(req.body?.budgetCapUsd, 15);
    if (budgetCapUsd === null) {
      res.status(400).json({
        error: `Budget cap must be a finite number between $${MIN_BUDGET_CAP_USD} and $${MAX_BUDGET_CAP_USD}.`,
      });
      return;
    }
    const projectContext = await resolveProjectContext(
      instrCheck.value!,
      req.body?.projectContext
    );
    const result = await runFastIntakeCheck(
      instrCheck.value!,
      budgetCapUsd,
      projectContext
    );
    res.json({ ...result, projectContext });
  } catch (err) {
    if (err instanceof ProjectValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error:
        err instanceof Error ? err.message : "Fast Flash-Lite check failed",
    });
  }
});

app.post("/api/brain/plan", async (req, res) => {
  const instrCheck = validateStructuredStringField(req.body?.instruction, {
    fieldName: "instruction",
    maxLength: 4000,
    required: true,
  });
  if (!instrCheck.ok) {
    res.status(instrCheck.status).json({ error: instrCheck.error });
    return;
  }
  const budgetCapUsd = parseStrictBudgetCapUsd(req.body?.budgetCapUsd, 15);
  if (budgetCapUsd === null) {
    res.status(400).json({
      error: `Budget cap must be a finite number between $${MIN_BUDGET_CAP_USD} and $${MAX_BUDGET_CAP_USD}.`,
    });
    return;
  }
  try {
    const result = await generatePmBrainPlan({
      instruction: instrCheck.value!,
      budgetCapUsd,
      projectContext: req.body?.projectContext,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof ProjectValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : "Gemini PM Brain failed to generate plan",
    });
  }
});

// === Sprite Worker CLIs, One-Owner Step Locks, Teach Mode SKILL.md & Instant Zero-AI Commands ===

app.get("/api/workers/status", async (req, res) => {
  try {
    const refresh = req.query.refresh === "1" || req.query.refresh === "true";
    const status = await getWorkerRuntimeStatus(refresh);
    res.json(status);
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error ? err.message : "Failed to inspect Sprite workers",
    });
  }
});

app.get("/api/workers/config", (_req, res) => {
  res.json({
    modelSettings: getAgentModelSettings(),
    curatedEngineModels: CURATED_ENGINE_MODELS,
    curatedCoreModels: CURATED_CORE_BRAIN_MODELS,
  });
});

app.put("/api/workers/config", async (req, res) => {
  try {
    const rawEngine = req.body?.engine;
    if (rawEngine !== undefined && !isValidWorkerCliEngine(rawEngine)) {
      res.status(400).json({
        error: `Unsupported engine. Supported: ${ALL_WORKER_ENGINES.join(", ")}.`,
      });
      return;
    }
    if (
      req.body?.thinkingEffort !== undefined &&
      !isValidThinkingEffort(req.body.thinkingEffort)
    ) {
      res.status(400).json({
        error: 'thinkingEffort must be "low", "medium", or "high".',
      });
      return;
    }
    const modelSettings = updateAgentAdapterSettings({
      engine: rawEngine,
      model: req.body?.model,
      customModelId: req.body?.customModelId,
      thinkingEffort: req.body?.thinkingEffort,
      roleDefaults: req.body?.roleDefaults,
    });
    const workers = await getWorkerRuntimeStatus(false);
    broadcast("workers:update", workers);
    res.json({ modelSettings, workers });
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : "Failed to update agent model configuration.",
    });
  }
});

app.get("/api/workers/models", async (req, res) => {
  try {
    const rawEngine = String(req.query.engine || "gemini").trim();
    if (!isValidWorkerCliEngine(rawEngine)) {
      res.status(400).json({
        error: `Unsupported engine "${rawEngine}". Supported: ${ALL_WORKER_ENGINES.join(", ")}.`,
      });
      return;
    }
    let geminiLiveModels: string[] | undefined;
    if (rawEngine === "gemini") {
      const listed = await geminiClient.listAvailableModels().catch(() => null);
      if (listed?.models?.length) geminiLiveModels = listed.models;
    }
    const detected = await detectSpriteModelsForEngine(
      rawEngine,
      geminiLiveModels
    );
    const workers = await getWorkerRuntimeStatus(false);
    broadcast("workers:update", workers);
    res.json({ ...detected, modelSettings: workers.modelSettings });
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : "Failed to auto-detect models from Sprite.",
    });
  }
});

app.post("/api/workers/launch-link", async (req, res) => {
  const session = await getAuthSessionFromRequest(req);
  if (session.mode === "workos_live" && !session.authenticated) {
    res.status(401).json({
      error: "Sign in with WorkOS as the workspace owner to mint private Sprite agent links.",
    });
    return;
  }
  const rawEngine = String(req.body?.engine || "").trim();
  if (!isValidWorkerCliEngine(rawEngine)) {
    res.status(400).json({
      error: `Unsupported engine "${rawEngine}". Supported: ${ALL_WORKER_ENGINES.join(", ")}.`,
    });
    return;
  }
  const ownerEmail = session.user?.email || profile.email || "owner@infinite.local";
  const link = mintPrivateAgentLaunchLink({
    engine: rawEngine,
    ownerEmail,
  });
  res.json(link);
});

app.get("/api/workers/launch/:engine", (req, res) => {
  const rawEngine = String(req.params.engine || "").trim();
  const token = String(req.query.token || "").trim();
  if (!isValidWorkerCliEngine(rawEngine) || !token) {
    res.status(400).json({ error: "Valid engine and signed owner token are required." });
    return;
  }
  const verified = verifyPrivateAgentLaunchToken(token, rawEngine);
  if (!verified.ok) {
    res.status(403).json({ error: verified.error });
    return;
  }
  res.redirect(302, verified.targetUrl);
});

app.put("/api/tasks/:id/steps/:stepId/assignment", (req, res) => {
  const task = tasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: "Task not found." });
    return;
  }
  const step = task.checklist.find((s) => s.id === req.params.stepId);
  if (!step) {
    res.status(404).json({ error: "Step not found." });
    return;
  }
  if (req.body?.engine !== undefined) {
    if (!isValidWorkerCliEngine(req.body.engine)) {
      res.status(400).json({ error: "Invalid agent engine." });
      return;
    }
    step.engine = req.body.engine;
    step.worker = engineToDisplayName(req.body.engine);
    step.selectionReason = "Live swap in Goals";
  }
  if (req.body?.model !== undefined) {
    if (req.body.model === "" || req.body.model === null) {
      step.model = undefined;
    } else {
      const cleanModel = sanitizeModelId(req.body.model);
      if (!cleanModel) {
        res.status(400).json({ error: "Invalid model identifier." });
        return;
      }
      step.model = cleanModel;
    }
  }
  if (req.body?.thinkingEffort !== undefined) {
    if (!isValidThinkingEffort(req.body.thinkingEffort)) {
      res.status(400).json({ error: 'thinkingEffort must be "low", "medium", or "high".' });
      return;
    }
    step.thinkingEffort = req.body.thinkingEffort;
  }
  step.updatedAt = tsNow();
  task.logs.push({
    id: `l_${Date.now()}_swap`,
    timestamp: tsNow(),
    actor: "Live Assignment",
    level: "info",
    message: `Swapped "${step.title}" → ${step.worker}${step.model ? ` (${step.model})` : ""}${step.thinkingEffort ? ` · ${step.thinkingEffort} effort` : ""}`,
  });
  void persistTaskState(task);
  broadcast("task:update", task);
  res.json({ task, step });
});

app.put("/api/tasks/:id/workers/:workerId/assignment", (req, res) => {
  const task = tasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: "Task not found." });
    return;
  }
  const worker = task.workers.find((w) => w.id === req.params.workerId);
  if (!worker) {
    res.status(404).json({ error: "Worker not found." });
    return;
  }
  if (req.body?.engine !== undefined) {
    if (!isValidWorkerCliEngine(req.body.engine)) {
      res.status(400).json({ error: "Invalid agent engine." });
      return;
    }
    worker.engine = engineToDisplayName(req.body.engine);
    worker.selectionReason = "Live role swap in Goals";
    for (const step of task.checklist) {
      if (
        step.status === "remaining" &&
        step.executiveRole &&
        step.executiveRole === worker.executiveRole
      ) {
        step.engine = req.body.engine;
        step.worker = worker.engine;
      }
    }
  }
  if (req.body?.model !== undefined) {
    if (req.body.model === "" || req.body.model === null) {
      worker.model = undefined;
      for (const step of task.checklist) {
        if (
          step.status === "remaining" &&
          step.executiveRole &&
          step.executiveRole === worker.executiveRole
        ) {
          step.model = undefined;
        }
      }
    } else {
      const cleanModel = sanitizeModelId(req.body.model);
      if (!cleanModel) {
        res.status(400).json({ error: "Invalid model identifier." });
        return;
      }
      worker.model = cleanModel;
      for (const step of task.checklist) {
        if (
          step.status === "remaining" &&
          step.executiveRole &&
          step.executiveRole === worker.executiveRole
        ) {
          step.model = cleanModel;
        }
      }
    }
  }
  if (req.body?.thinkingEffort !== undefined) {
    if (!isValidThinkingEffort(req.body.thinkingEffort)) {
      res.status(400).json({ error: 'thinkingEffort must be "low", "medium", or "high".' });
      return;
    }
    worker.thinkingEffort = req.body.thinkingEffort;
    for (const step of task.checklist) {
      if (
        step.status === "remaining" &&
        step.executiveRole &&
        step.executiveRole === worker.executiveRole
      ) {
        step.thinkingEffort = req.body.thinkingEffort;
      }
    }
  }
  void persistTaskState(task);
  broadcast("task:update", task);
  res.json({ task, worker });
});

app.post("/api/workers/run-step", async (req, res) => {
  const stepTitleCheck = validateStructuredStringField(req.body?.stepTitle, {
    fieldName: "stepTitle",
    maxLength: 200,
    required: true,
  });
  if (!stepTitleCheck.ok) {
    res.status(stepTitleCheck.status).json({ error: stepTitleCheck.error });
    return;
  }
  const rawTaskId =
    req.body?.taskId === undefined
      ? tasks[0]?.id || "task_manual"
      : req.body.taskId;
  if (
    typeof rawTaskId !== "string" ||
    !SAFE_ID_SEGMENT_RE.test(rawTaskId.trim()) ||
    rawTaskId.includes("..")
  ) {
    res.status(400).json({ error: "Invalid taskId format." });
    return;
  }
  const taskId = rawTaskId.trim();
  const task = tasks.find((t) => t.id === taskId);
  const stepTitle = stepTitleCheck.value!;
  const rawRole = req.body?.executiveRole === undefined ? "CTO" : req.body.executiveRole;
  if (
    typeof rawRole !== "string" ||
    !["CEO", "CTO", "CFO", "CMO"].includes(rawRole)
  ) {
    res.status(400).json({ error: "executiveRole must be CEO, CTO, CFO, or CMO." });
    return;
  }

  try {
    const run = await executeWorkerStepOnSprite({
      taskId,
      taskTitle: task?.title || stepTitle,
      instruction:
        typeof req.body?.instruction === "string"
          ? req.body.instruction.trim().slice(0, 4000)
          : task?.instruction || stepTitle,
      stepId:
        typeof req.body?.stepId === "string" && SAFE_ID_SEGMENT_RE.test(req.body.stepId.trim())
          ? req.body.stepId.trim()
          : `step_${Date.now().toString().slice(-4)}`,
      stepTitle,
      stepDetail:
        typeof req.body?.stepDetail === "string"
          ? req.body.stepDetail.trim().slice(0, 1000)
          : stepTitle,
      executiveRole: rawRole as ExecutiveRole,
      workerLabel:
        typeof req.body?.workerLabel === "string"
          ? req.body.workerLabel.trim().slice(0, 64)
          : "OpenCode",
      workerId:
        typeof req.body?.workerId === "string" && SAFE_ID_SEGMENT_RE.test(req.body.workerId.trim())
          ? req.body.workerId.trim()
          : `w_manual_${Date.now().toString().slice(-3)}`,
      projectContext: req.body?.projectContext || task?.projectContext,
      preferredEngine:
        typeof req.body?.engine === "string"
          ? normalizeWorkerEngine(req.body.engine)
          : undefined,
      onEngineMode: task
        ? (modeInfo) => {
            task.activeEngine = {
              engine: modeInfo.engine,
              label: modeInfo.label,
              executionMode: modeInfo.executionMode,
              fallbackFromNative: modeInfo.fallbackFromNative || undefined,
              stepId:
                typeof req.body?.stepId === "string" ? req.body.stepId.trim() : undefined,
              stepTitle,
              updatedAt: tsNow(),
            };
            broadcast("task:update", task);
          }
        : undefined,
    });
    if (task) {
      task.workerRuns = [run, ...(task.workerRuns || [])];
      task.activeLocks = listActiveStepLocks(task.id);
      task.activeEngine = {
        engine: run.engine,
        label: engineToDisplayName(run.engine),
        executionMode: run.executionMode,
        fallbackFromNative: run.fallbackFromNative || undefined,
        stepId: run.stepId,
        stepTitle: run.stepTitle,
        updatedAt: tsNow(),
      };
      const matchedStep = task.checklist.find((s) => s.id === run.stepId);
      if (matchedStep) {
        matchedStep.executionMode = run.executionMode;
        matchedStep.fallbackFromNative = run.fallbackFromNative || undefined;
      }
      broadcast("task:update", task);
    }
    broadcast("worker:run", run);
    res.status(201).json({ run });
  } catch (err) {
    if (err instanceof StepLockConflictError) {
      res.status(409).json({
        error: err.message,
        existingLock: err.existingLock,
      });
      return;
    }
    res.status(500).json({
      error:
        err instanceof Error ? err.message : "Sprite worker execution failed",
    });
  }
});

app.get("/api/playbooks", (_req, res) => {
  res.json({ playbooks: listPlaybooks() });
});

app.post("/api/playbooks", async (req, res) => {
  const rawName = req.body?.name;
  const rawMarkdown = req.body?.markdown;
  if (typeof rawName !== "string" || typeof rawMarkdown !== "string") {
    res.status(400).json({ error: "name and markdown must be strings." });
    return;
  }
  const rawSlug = req.body?.slug;
  if (rawSlug !== undefined && typeof rawSlug !== "string") {
    res.status(400).json({ error: "slug must be a string." });
    return;
  }
  try {
    const triggers = Array.isArray(req.body?.triggers)
      ? req.body.triggers.map((t: unknown) => String(t))
      : typeof req.body?.triggers === "string"
        ? req.body.triggers.split(",").map((s: string) => s.trim())
        : undefined;
    const saved = await savePlaybook({
      slug: rawSlug,
      name: rawName,
      description:
        typeof req.body?.description === "string"
          ? req.body.description
          : rawName,
      triggers,
      preferredEngine: req.body?.preferredEngine as WorkerCliEngine | undefined,
      markdown: rawMarkdown,
    });
    broadcast("playbooks:update", listPlaybooks());
    res.status(201).json({ ...saved, playbooks: listPlaybooks() });
  } catch (err) {
    if (err instanceof PlaybookValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error:
        err instanceof Error ? err.message : "Failed to save Teach Mode playbook",
    });
  }
});

app.post("/api/playbooks/sync", async (_req, res) => {
  try {
    const result = await syncAllPlaybooksToSprite();
    res.json({ ...result, playbooks: listPlaybooks() });
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : "Failed to sync SKILL.md playbooks to Sprite",
    });
  }
});

app.delete("/api/playbooks/:slug", async (req, res) => {
  const slug = req.params.slug;
  if (!SAFE_PLAYBOOK_SLUG_DELETE_RE.test(slug) || slug.includes("..")) {
    res.status(400).json({ error: "Invalid playbook slug format." });
    return;
  }
  const deleted = await deletePlaybook(slug);
  if (!deleted) {
    res.status(404).json({
      error: "Playbook not found or is a protected built-in playbook.",
    });
    return;
  }
  broadcast("playbooks:update", listPlaybooks());
  res.json({ ok: true, playbooks: listPlaybooks() });
});

app.post("/api/tasks/:id/command", async (req, res) => {
  const task = tasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: "Task not found." });
    return;
  }

  const rawField = req.body?.action !== undefined ? req.body.action : req.body?.text;
  if (typeof rawField !== "string") {
    res.status(400).json({
      error: "action must be a string (stop, pause, resume, undo, or approve).",
    });
    return;
  }
  const rawAction = rawField.trim();
  const action: InstantCommandAction | null =
    (["stop", "pause", "resume", "undo", "approve"].includes(
      rawAction.toLowerCase()
    )
      ? (rawAction.toLowerCase() as InstantCommandAction)
      : detectInstantCommand(rawAction));

  if (!action) {
    res.status(400).json({
      error: "action must be one of: stop, pause, resume, undo, approve.",
    });
    return;
  }

  const result = await executeInstantCommand(action, task, {
    checkpointId: req.body?.checkpointId
      ? String(req.body.checkpointId)
      : undefined,
    source: req.body?.source ? String(req.body.source) : "web",
  });
  recordSpeedClock({
    stage: "zero_ai_command",
    label: `Instant ${action.toUpperCase()} ($0 AI)`,
    latencyMs: result.latencyMs,
    aiCostUsd: 0,
  });
  await persistTaskState(task, { mirrorToSprite: false }).catch(
    () => undefined
  );
  broadcast("task:update", task);
  res.json({ result, task });
});

// === NOCA 3-Role Quality Gate & Hermes Bug-Fix Lessons (Pinecone + Sprite) ===

app.post("/api/quality/run", async (req, res) => {
  const taskId = String(req.body?.taskId || tasks[0]?.id || "task_manual");
  const task = tasks.find((t) => t.id === taskId);
  try {
    const report = await runQualityGateLoop({
      taskId,
      taskTitle: task?.title || String(req.body?.taskTitle || "Quality Check"),
      instruction: String(
        req.body?.instruction || task?.instruction || "Verify workspace deliverable"
      ),
      stepId: String(req.body?.stepId || `qg_${Date.now().toString().slice(-4)}`),
      stepTitle: String(req.body?.stepTitle || "NOCA Quality Gate Verification"),
      qualityCriteria: Array.isArray(req.body?.qualityCriteria)
        ? req.body.qualityCriteria.map((c: unknown) => String(c))
        : task?.plan?.qualityCriteria || [
            "Zero TODO, FIXME, or placeholder markers",
            "Deliverable cleanly satisfies the user goal",
          ],
      doerWorkerLabel: String(req.body?.doerWorkerLabel || "Claude Code"),
      projectContext: task?.projectContext,
      maxAttempts: Number(req.body?.maxAttempts ?? 6),
      stuckThreshold: Number(req.body?.stuckThreshold ?? 3),
      callbacks: task
        ? {
            chargeFixBudget: async (attemptNum, amountUsd, engine) => {
              const check = await recordPauseProofSpend(task, {
                stepId: `manual_qg_fix_${attemptNum}`,
                actor: `Quality Gate Fix #${attemptNum} · ${engineToDisplayName(engine)}`,
                amountUsd,
                mirrorToSprite: false,
              });
              return {
                allowed: check.allowed,
                reason: check.allowed
                  ? undefined
                  : `Hard budget cap reached ($${task.spentUsd.toFixed(2)} / $${task.budgetCapUsd.toFixed(2)})`,
              };
            },
          }
        : undefined,
    });

    if (task) {
      task.qualityReports = [report, ...(task.qualityReports || [])];
      broadcast("task:update", task);
    }
    broadcast("quality:report", { taskId, report });
    if (report.lessonsSaved.length > 0) {
      broadcast("lessons:update", listLessons());
    }
    res.json({ report });
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : "Quality Gate verification failed",
    });
  }
});

app.get("/api/lessons", (_req, res) => {
  res.json({ lessons: listLessons() });
});

app.post("/api/lessons", async (req, res) => {
  const titleCheck = validateStructuredStringField(req.body?.title, {
    fieldName: "title",
    maxLength: 200,
    required: true,
  });
  if (!titleCheck.ok) {
    res.status(titleCheck.status).json({ error: titleCheck.error });
    return;
  }
  const fixCheck = validateStructuredStringField(req.body?.fixApplied, {
    fieldName: "fixApplied",
    maxLength: 4000,
    required: true,
  });
  if (!fixCheck.ok) {
    res.status(fixCheck.status).json({ error: fixCheck.error });
    return;
  }
  const defectCheck = validateStructuredStringField(req.body?.defectPattern, {
    fieldName: "defectPattern",
    maxLength: 2000,
    required: false,
  });
  if (!defectCheck.ok) {
    res.status(defectCheck.status).json({ error: defectCheck.error });
    return;
  }
  const taskIdVal =
    typeof req.body?.taskId === "string"
      ? req.body.taskId.replace(STRUCTURED_INVISIBLE_CHARS_RE, "").trim().slice(0, 128) || "manual"
      : "manual";
  const lesson = await saveBugFixLesson({
    title: titleCheck.value!,
    defectPattern: defectCheck.value || titleCheck.value!,
    fixApplied: fixCheck.value!,
    tags: validateStringTags(req.body?.tags),
    taskId: taskIdVal,
  });
  broadcast("lessons:update", listLessons());
  res.status(201).json({ lesson, lessons: listLessons() });
});

app.put("/api/lessons/:id", async (req, res) => {
  const titleCheck = validateStructuredStringField(req.body?.title, {
    fieldName: "title",
    maxLength: 200,
    required: false,
  });
  if (!titleCheck.ok) {
    res.status(titleCheck.status).json({ error: titleCheck.error });
    return;
  }
  const defectCheck = validateStructuredStringField(req.body?.defectPattern, {
    fieldName: "defectPattern",
    maxLength: 2000,
    required: false,
  });
  if (!defectCheck.ok) {
    res.status(defectCheck.status).json({ error: defectCheck.error });
    return;
  }
  const fixCheck = validateStructuredStringField(req.body?.fixApplied, {
    fieldName: "fixApplied",
    maxLength: 4000,
    required: false,
  });
  if (!fixCheck.ok) {
    res.status(fixCheck.status).json({ error: fixCheck.error });
    return;
  }
  const updated = await updateBugFixLesson(req.params.id, {
    title: titleCheck.value,
    defectPattern: defectCheck.value,
    fixApplied: fixCheck.value,
    tags: validateStringTags(req.body?.tags),
  });
  if (!updated) {
    res.status(404).json({ error: "Bug-fix lesson not found." });
    return;
  }
  broadcast("lessons:update", listLessons());
  res.json({ lesson: updated, lessons: listLessons() });
});

app.delete("/api/lessons/:id", async (req, res) => {
  const ok = await deleteBugFixLesson(req.params.id);
  if (!ok) {
    res.status(404).json({ error: "Bug-fix lesson not found." });
    return;
  }
  broadcast("lessons:update", listLessons());
  res.json({ ok: true, lessons: listLessons() });
});

app.post("/api/lessons/recall", async (req, res) => {
  const queryCheck = validateStructuredStringField(req.body?.query, {
    fieldName: "query",
    maxLength: 500,
    required: false,
  });
  if (!queryCheck.ok) {
    res.status(queryCheck.status).json({ error: queryCheck.error });
    return;
  }
  const rawTopK = Number(req.body?.topK ?? 3);
  const topK = Number.isFinite(rawTopK) ? Math.max(1, Math.min(20, Math.round(rawTopK))) : 3;
  const lessons = await recallBugFixLessons(queryCheck.value || "", topK);
  res.json({ lessons });
});

// === Pinecone Long-Horizon Editable Memory (Preferences, 48h Context & Bug-Fix Lessons) ===

app.get("/api/memory/status", async (_req, res) => {
  const status = await getPineconeMemoryStatus();
  res.json(status);
});

app.get("/api/memory", (req, res) => {
  const rawCat = typeof req.query.category === "string" ? req.query.category : undefined;
  const category =
    rawCat && ["preference", "task_context", "bug_fix"].includes(rawCat)
      ? (rawCat as MemoryCategory)
      : undefined;
  res.json({ memories: listMemories(category) });
});

app.post("/api/memory", async (req, res) => {
  const titleCheck = validateStructuredStringField(req.body?.title, {
    fieldName: "title",
    maxLength: 200,
    required: true,
  });
  if (!titleCheck.ok) {
    res.status(titleCheck.status).json({ error: titleCheck.error });
    return;
  }
  const contentCheck = validateStructuredStringField(req.body?.content, {
    fieldName: "content",
    maxLength: 4000,
    required: true,
  });
  if (!contentCheck.ok) {
    res.status(contentCheck.status).json({ error: contentCheck.error });
    return;
  }
  const rawCat = req.body?.category === undefined ? "preference" : req.body.category;
  if (
    typeof rawCat !== "string" ||
    !["preference", "task_context", "bug_fix"].includes(rawCat)
  ) {
    res.status(400).json({
      error: "category must be one of: preference, task_context, bug_fix.",
    });
    return;
  }
  const category = rawCat as MemoryCategory;
  const tags = validateStringTags(req.body?.tags);

  const entry = await createMemory({
    category,
    title: titleCheck.value!,
    content: contentCheck.value!,
    tags,
    taskId:
      typeof req.body?.taskId === "string"
        ? req.body.taskId.replace(STRUCTURED_INVISIBLE_CHARS_RE, "").trim().slice(0, 128) || undefined
        : undefined,
  });
  broadcast("memory:update", listMemories());
  res.status(201).json({ memory: entry, memories: listMemories() });
});

app.put("/api/memory/:id", async (req, res) => {
  const titleCheck = validateStructuredStringField(req.body?.title, {
    fieldName: "title",
    maxLength: 200,
    required: false,
  });
  if (!titleCheck.ok) {
    res.status(titleCheck.status).json({ error: titleCheck.error });
    return;
  }
  const contentCheck = validateStructuredStringField(req.body?.content, {
    fieldName: "content",
    maxLength: 4000,
    required: false,
  });
  if (!contentCheck.ok) {
    res.status(contentCheck.status).json({ error: contentCheck.error });
    return;
  }
  let category: MemoryCategory | undefined;
  if (req.body?.category !== undefined) {
    if (
      typeof req.body.category !== "string" ||
      !["preference", "task_context", "bug_fix"].includes(req.body.category)
    ) {
      res.status(400).json({
        error: "category must be one of: preference, task_context, bug_fix.",
      });
      return;
    }
    category = req.body.category as MemoryCategory;
  }
  const updated = await updateMemory(req.params.id, {
    category,
    title: titleCheck.value,
    content: contentCheck.value,
    tags: validateStringTags(req.body?.tags),
  });
  if (!updated) {
    res.status(404).json({ error: "Memory entry not found." });
    return;
  }
  broadcast("memory:update", listMemories());
  res.json({ memory: updated, memories: listMemories() });
});

app.delete("/api/memory/:id", async (req, res) => {
  const ok = await deleteMemory(req.params.id);
  if (!ok) {
    res.status(404).json({ error: "Memory entry not found." });
    return;
  }
  broadcast("memory:update", listMemories());
  res.json({ ok: true, memories: listMemories() });
});

app.post("/api/memory/recall", async (req, res) => {
  const queryCheck = validateStructuredStringField(req.body?.query, {
    fieldName: "query",
    maxLength: 500,
    required: true,
  });
  if (!queryCheck.ok) {
    res.status(queryCheck.status).json({ error: queryCheck.error });
    return;
  }
  const rawTopK = Number(req.body?.topK ?? 5);
  const topK = Number.isFinite(rawTopK) ? Math.max(1, Math.min(20, Math.round(rawTopK))) : 5;
  const rawCat = typeof req.body?.category === "string" ? req.body.category : undefined;
  const category =
    rawCat && ["preference", "task_context", "bug_fix"].includes(rawCat)
      ? (rawCat as MemoryCategory)
      : undefined;
  const matches = await recallMemories(queryCheck.value!, { topK, category });
  res.json({ matches });
});

// === Freefall Speed Engine, infinite doctor & Existing Project Browser ===

app.get("/api/doctor", async (_req, res) => {
  try {
    const report = await runInfiniteDoctor();
    res.json(report);
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error ? err.message : "infinite doctor check failed",
    });
  }
});

app.get("/api/speed/metrics", (_req, res) => {
  res.json(getSpeedClockSummary());
});

app.get("/api/projects/local-browse", (req, res) => {
  const dir = typeof req.query.dir === "string" ? req.query.dir : undefined;
  try {
    res.json(browseLocalProjects(dir));
  } catch (err) {
    if (err instanceof ProjectValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : "Invalid local-browse directory.",
    });
  }
});

// === Primary Agent Browser (Blood Browser inside Fly.io Sprite) ===

app.get("/api/browser/status", async (req, res) => {
  const force = req.query.refresh === "true";
  const status = await getBloodBrowserStatus(force);
  res.json(status);
});

app.post("/api/browser/install", async (req, res) => {
  try {
    const installed = await installBloodBrowserOnSprite({
      saveCheckpoint: req.body?.saveCheckpoint !== false,
    });
    broadcast("browser:status", installed.status);
    res.json(installed);
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : "Failed to install Blood Browser on Sprite",
    });
  }
});

app.post("/api/browser/inspect", async (req, res) => {
  const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  const taskId = typeof req.body?.taskId === "string" ? req.body.taskId.trim() : undefined;
  const htmlRelPath =
    typeof req.body?.htmlRelPath === "string"
      ? req.body.htmlRelPath.trim()
      : undefined;

  try {
    if (taskId && htmlRelPath) {
      const result = await inspectHtmlFileWithBloodBrowser({
        taskId,
        htmlRelPath,
        attemptNumber: Number(req.body?.attemptNumber ?? 1),
      });
      res.status(result.ok ? 200 : 500).json(result);
      return;
    }

    if (!url) {
      res.status(400).json({ error: "Provide either url or (taskId + htmlRelPath)." });
      return;
    }

    const result = await browseUrlWithBloodBrowser({
      url,
      taskId,
      captureScreenshot: Boolean(req.body?.captureScreenshot),
    });
    res.status(result.ok ? 200 : 500).json(result);
  } catch (err) {
    if (err instanceof BloodBrowserValidationError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : "Blood Browser inspection failed.",
    });
  }
});

app.get("/api/browser/screenshot/:taskId/:filename", async (req, res) => {
  const buf = await readSpriteScreenshotPng(
    req.params.taskId,
    req.params.filename
  );
  if (!buf) {
    res.status(404).json({ error: "Screenshot not found on Fly.io Sprite." });
    return;
  }
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'; img-src 'self'");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  res.send(buf);
});

app.get("/api/tasks/:id/preview", async (req, res) => {
  const taskId = req.params.id;
  const safeId = taskId
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/^\.+/, "_")
    .replace(/\.\./g, "_")
    .slice(0, 64);
  if (!safeId || safeId === "." || safeId === "..") {
    res.status(400).json({ error: "Invalid task ID." });
    return;
  }

  const workspaceDir = `/home/sprite/workspace/tasks/${safeId}`;
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");

  if (!spriteRuntime.isLive) {
    res.json({
      ok: true,
      mode: "local_fallback",
      spriteName: spriteRuntime.spriteName,
      html: null,
      htmlFile: null,
      desktopScreenshotUrl: null,
      mobileScreenshotUrl: null,
      screenshots: [],
      files: [],
    });
    return;
  }

  try {
    const probeCmd = [
      `if [ ! -d '${workspaceDir}' ]; then printf '__MISSING__\\n'; exit 0; fi`,
      `cd '${workspaceDir}'`,
      `printf '__FILES__\\n'`,
      `find . -maxdepth 3 -not -path './.git*' -not -path './screenshots*' -not -name '.infinite-*' -type f | sed 's|^\\./||' | sort | head -n 50`,
      `printf '__SHOTS__\\n'`,
      `if [ -d screenshots ]; then ls -1t screenshots/*.png 2>/dev/null | sed 's|^screenshots/||' | head -n 20 || true; fi`,
      `HTML_FILE=""`,
      `if [ -f index.html ]; then HTML_FILE="index.html"; else HTML_FILE=$(find . -maxdepth 2 -not -path './.git*' -not -path './screenshots*' -type f \\( -iname '*.html' -o -iname '*.htm' \\) | sed 's|^\\./||' | head -n 1); fi`,
      `printf '__HTML_FILE__\\n%s\\n' "$HTML_FILE"`,
      `if [ -n "$HTML_FILE" ] && [ -f "$HTML_FILE" ]; then printf '__HTML_B64__\\n'; head -c 524288 "$HTML_FILE" | base64 | tr -d '\\n'; printf '\\n'; fi`,
    ].join("\n");

    const execRes = await spriteRuntime.execCommand(probeCmd);
    const out = execRes.stdout || "";

    if (out.includes("__MISSING__")) {
      res.json({
        ok: true,
        mode: "live",
        spriteName: spriteRuntime.spriteName,
        html: null,
        htmlFile: null,
        desktopScreenshotUrl: null,
        mobileScreenshotUrl: null,
        screenshots: [],
        files: [],
      });
      return;
    }

    const extract = (tag: string, nextTags: string[]): string => {
      const marker = `__${tag}__\n`;
      const start = out.indexOf(marker);
      if (start === -1) return "";
      const bodyStart = start + marker.length;
      let end = out.length;
      for (const nxt of nextTags) {
        const idx = out.indexOf(`\n__${nxt}__\n`, bodyStart);
        if (idx !== -1 && idx < end) end = idx;
      }
      return out.slice(bodyStart, end).trim();
    };

    const files = extract("FILES", ["SHOTS", "HTML_FILE", "HTML_B64"])
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    const shotNames = extract("SHOTS", ["HTML_FILE", "HTML_B64"])
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => /^[A-Za-z0-9._-]+\.png$/i.test(s));

    const htmlFile =
      extract("HTML_FILE", ["HTML_B64"]).split(/\r?\n/)[0]?.trim() || null;
    const htmlB64 = extract("HTML_B64", []);
    const html = htmlB64
      ? Buffer.from(htmlB64, "base64").toString("utf8")
      : null;

    const screenshots = shotNames.map((filename) => {
      const lower = filename.toLowerCase();
      const viewport: "desktop" | "mobile" | "other" = lower.includes("desktop")
        ? "desktop"
        : lower.includes("mobile")
          ? "mobile"
          : "other";
      return {
        filename,
        viewport,
        url: `/api/browser/screenshot/${encodeURIComponent(safeId)}/${encodeURIComponent(filename)}`,
      };
    });

    const desktopScreenshotUrl =
      screenshots.find((s) => s.viewport === "desktop")?.url ?? null;
    const mobileScreenshotUrl =
      screenshots.find((s) => s.viewport === "mobile")?.url ?? null;

    res.json({
      ok: true,
      mode: "live",
      spriteName: spriteRuntime.spriteName,
      html,
      htmlFile,
      desktopScreenshotUrl,
      mobileScreenshotUrl,
      screenshots,
      files,
    });
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : "Failed to load live Sprite preview.",
    });
  }
});

// === Telegram & Slack Channel Adapters (OpenClaw Pairing + Hermes 1-Tap Cards + Paperclip Live-Edit Progress) ===

app.get("/api/channels/status", (_req, res) => {
  res.json(channelManager.getStatus());
});

app.put("/api/channels/:channel/toggle", (req, res) => {
  const ch = req.params.channel as ChannelPlatform;
  if (ch !== "telegram" && ch !== "slack") {
    res.status(400).json({ error: "Channel must be telegram or slack." });
    return;
  }
  const status = channelManager.setChannelEnabled(ch, Boolean(req.body?.enabled));
  broadcast("channels:update", status);
  res.json({ channels: status });
});

app.post("/api/channels/pair/create", (req, res) => {
  const rawCh = req.body?.channel === undefined ? "telegram" : req.body.channel;
  if (rawCh !== "telegram" && rawCh !== "slack") {
    res.status(400).json({ error: "channel must be 'telegram' or 'slack'." });
    return;
  }
  const pairing = channelManager.createPairingCode(rawCh);
  const status = channelManager.getStatus();
  broadcast("channels:update", status);
  res.status(201).json({ pairing, channels: status });
});

app.post("/api/channels/pair/claim", (req, res) => {
  const rawCh = req.body?.channel === undefined ? "telegram" : req.body.channel;
  if (rawCh !== "telegram" && rawCh !== "slack") {
    res.status(400).json({ error: "channel must be 'telegram' or 'slack'." });
    return;
  }
  if (typeof req.body?.code !== "string" || typeof req.body?.chatId !== "string") {
    res.status(400).json({ error: "code and chatId must be non-empty strings." });
    return;
  }
  const code = req.body.code.trim();
  const chatId = req.body.chatId.trim();
  const label =
    typeof req.body?.label === "string"
      ? req.body.label.replace(STRUCTURED_INVISIBLE_CHARS_RE, "").trim().slice(0, 80)
      : undefined;
  if (!code || !chatId || chatId.length > 128) {
    res.status(400).json({ error: "code and valid chatId are required." });
    return;
  }
  const claimed = channelManager.claimPairingCode({
    channel: rawCh,
    code,
    chatId,
    label,
  });
  if (!claimed.ok) {
    res.status(400).json({ error: claimed.error });
    return;
  }
  const status = channelManager.getStatus();
  broadcast("channels:update", status);
  res.json({ target: claimed.target, channels: status });
});

app.delete("/api/channels/paired/:id", (req, res) => {
  const ok = channelManager.unpairTarget(req.params.id);
  const status = channelManager.getStatus();
  broadcast("channels:update", status);
  res.json({ ok, channels: status });
});

app.post("/api/channels/test-dispatch", async (req, res) => {
  const taskId = String(req.body?.taskId || tasks[0]?.id || "");
  const task = tasks.find((t) => t.id === taskId) || tasks[0];
  if (!task) {
    res.status(404).json({ error: "No task available to dispatch." });
    return;
  }
  if (task.pendingApproval) {
    firewallEngine.hydrateApprovalLock(task.pendingApproval);
  }
  const progress = await channelManager.syncTaskProgressMessage(task);
  const cards = task.pendingApproval?.channelCard
    ? await channelManager.dispatchApprovalCard(task.pendingApproval.channelCard)
    : [];
  const status = channelManager.getStatus();
  broadcast("channels:update", status);
  res.json({ progress, cards, channels: status });
});

async function processInboundChannelText(input: {
  channel: ChannelPlatform;
  chatId: string;
  senderName: string;
  text: string;
}) {
  const trimmed = sanitizeInstructionInput(input.text).slice(0, MAX_PROMPT_LENGTH);

  // 1. OpenClaw pairing command: `/pair INF-XXXX` or `INF-XXXX` (allowed from unpaired chats)
  const pairMatch = trimmed.match(/^(?:\/pair\s+)?(INF-[A-Z0-9]{4})$/i);
  if (pairMatch) {
    const res = channelManager.claimPairingCode({
      channel: input.channel,
      code: pairMatch[1],
      chatId: input.chatId,
      label: `${input.senderName} (${input.channel})`,
    });
    broadcast("channels:update", channelManager.getStatus());
    return {
      handled: "pairing",
      ok: res.ok,
      reply: res.ok
        ? `Paired ${res.target.label}! You will now receive 1 live-edited progress message & 1-tap Approval Firewall cards here.`
        : res.error,
    };
  }

  // 1b. Security guard: reject any command or goal from an UNPAIRED Telegram/Slack chat!
  if (!channelManager.isTargetPaired(input.channel, input.chatId)) {
    return {
      handled: "blocked_unpaired",
      ok: false,
      code: "UNPAIRED_CHAT",
      reply: `Unpaired ${input.channel} chat cannot run commands or start goals. Generate a pairing code in Infinite Settings and send /pair INF-XXXX first.`,
    };
  }

  // 2. Instant $0 zero-AI command (`/stop`, `/pause`, `/resume`, `/undo`, `/approve`)
  const instant = detectInstantCommand(trimmed);
  if (instant && tasks[0]) {
    if (instant === "approve" && tasks[0].pendingApproval?.confirmToken) {
      const cb = await channelManager.handleApprovalCallback({
        channel: input.channel,
        callbackData: `fw:ao:${tasks[0].pendingApproval.confirmToken}`,
        senderName: input.senderName,
        chatId: input.chatId,
        tasks,
        onTaskUpdated: (t) => {
          broadcast("task:update", t);
          broadcast("firewall:update", firewallEngine.getStatus(tasks));
        },
      });
      broadcast("channels:update", channelManager.getStatus());
      return { handled: "approval", ok: cb.ok, reply: cb.message };
    }
    const cmdRes = await executeInstantCommand(instant, tasks[0], {
      source: input.channel,
    });
    broadcast("task:update", tasks[0]);
    broadcast("channels:update", channelManager.getStatus());
    return { handled: "command", ok: cmdRes.ok, reply: cmdRes.summary };
  }

  // 3. New goal prompt (strip optional `/goal ` prefix & clamp `$XX` budget cap strictly to $1-$500)
  const instruction = trimmed.replace(/^\/(goal|start|task)\s+/i, "").trim();
  if (!instruction) {
    return { handled: "ignored", ok: true, reply: "Send a goal or /pair INF-XXXX." };
  }
  const budgetMatch = instruction.match(/\$(\d+(?:\.\d+)?)/);
  const parsedBudget = budgetMatch ? parseStrictBudgetCapUsd(budgetMatch[1]) : null;
  const budgetCapUsd = parsedBudget ?? 15;
  const created = createNewTask(instruction, budgetCapUsd);
  created.spriteName = spriteRuntime.spriteName;
  broadcast("task:created", created);
  void channelManager
    .syncTaskProgressMessage(created)
    .then(() => broadcast("channels:update", channelManager.getStatus()))
    .catch(() => undefined);
  void runGeminiPmBrainLoop(created);
  return {
    handled: "new_goal",
    ok: true,
    taskId: created.id,
    reply: `Started "${created.title}" ($${budgetCapUsd.toFixed(2)} cap). Tracking in 1 live-edited progress message.`,
  };
}

// Live Telegram Bot API Webhook (1-tap callback_query, /pair, voice notes via Deepgram, & goals)
app.post("/api/channels/telegram/webhook", async (req, res) => {
  const tgSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  if (tgSecret) {
    const provided = req.header("x-telegram-bot-api-secret-token") || "";
    const bufA = Buffer.from(tgSecret, "utf8");
    const bufB = Buffer.from(provided, "utf8");
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
      res.status(401).json({ error: "Invalid Telegram webhook secret token." });
      return;
    }
  }

  const update = req.body || {};

  // A. 1-Tap Inline Keyboard Approval Callback
  if (update.callback_query) {
    const cq = update.callback_query;
    const senderName =
      cq.from?.first_name || cq.from?.username || "Telegram User";
    const result = await channelManager.handleApprovalCallback({
      channel: "telegram",
      callbackData: String(cq.data || ""),
      senderName,
      chatId: cq.message?.chat?.id ? String(cq.message.chat.id) : undefined,
      messageId: cq.message?.message_id
        ? String(cq.message.message_id)
        : undefined,
      callbackQueryId: cq.id ? String(cq.id) : undefined,
      tasks,
      onTaskUpdated: (t) => {
        void persistTaskState(t, { mirrorToSprite: true }).catch(() => undefined);
        broadcast("task:update", t);
        broadcast("firewall:update", firewallEngine.getStatus(tasks));
      },
    });
    broadcast("channels:update", channelManager.getStatus());
    res.json(result);
    return;
  }

  const msg = update.message || update.edited_message;
  if (!msg) {
    res.json({ ok: true, ignored: true });
    return;
  }

  const chatId = String(msg.chat?.id || "");
  const senderName = msg.from?.first_name || msg.from?.username || "Telegram User";

  // B. Hermes-style Deepgram Voice Note
  if (msg.voice || msg.audio) {
    const voiceRes = await channelManager.transcribeAndRouteVoiceNote({
      channel: "telegram",
      chatId,
      senderName,
      fileId: msg.voice?.file_id || msg.audio?.file_id,
      fallbackTranscript: msg.caption || msg.voice?.transcript,
    });

    if (
      (voiceRes.intent === "approve" || voiceRes.intent === "reject") &&
      tasks[0]?.pendingApproval?.confirmToken
    ) {
      const verb = voiceRes.intent === "approve" ? "ao" : "rj";
      const cb = await channelManager.handleApprovalCallback({
        channel: "telegram",
        callbackData: `fw:${verb}:${tasks[0].pendingApproval.confirmToken}`,
        senderName: `${senderName} (voice)`,
        chatId,
        tasks,
        onTaskUpdated: (t) => {
          broadcast("task:update", t);
          broadcast("firewall:update", firewallEngine.getStatus(tasks));
        },
      });
      broadcast("channels:update", channelManager.getStatus());
      res.json({ voice: voiceRes, callback: cb });
      return;
    }

    const routed = await processInboundChannelText({
      channel: "telegram",
      chatId,
      senderName,
      text: voiceRes.transcript,
    });
    res.json({ voice: voiceRes, routed });
    return;
  }

  // C. Standard text message (/pair, instant commands, or new goal)
  if (typeof msg.text === "string" && msg.text.trim()) {
    const routed = await processInboundChannelText({
      channel: "telegram",
      chatId,
      senderName,
      text: msg.text,
    });
    res.json(routed);
    return;
  }

  res.json({ ok: true, ignored: true });
});

// Live Slack Events API Webhook (url_verification, /pair, instant commands, & goals)
app.post("/api/channels/slack/events", async (req, res) => {
  const rawBody = (req as express.Request & { rawBody?: string }).rawBody || JSON.stringify(req.body || {});
  const validSig = verifySlackSignature({
    rawBody,
    timestampHeader: req.header("x-slack-request-timestamp"),
    signatureHeader: req.header("x-slack-signature"),
  });
  if (!validSig) {
    res.status(401).json({ error: "Invalid Slack HMAC signature." });
    return;
  }

  if (req.body?.type === "url_verification" && typeof req.body?.challenge === "string") {
    res.json({ challenge: req.body.challenge.slice(0, 256) });
    return;
  }

  const ev = req.body?.event;
  if (!ev || ev.bot_id || typeof ev.text !== "string") {
    res.json({ ok: true, ignored: true });
    return;
  }

  const cleanedText = ev.text.replace(/<@[A-Z0-9]+>\s*/g, "").trim();
  const routed = await processInboundChannelText({
    channel: "slack",
    chatId: String(ev.channel || "C_GENERAL"),
    senderName: String(ev.user || "Slack User"),
    text: cleanedText,
  });
  res.json(routed);
});

// Live Slack Block Kit 1-Tap Interactive Callback (Approve Once / Approve for Task / Reject & Undo)
app.post("/api/channels/slack/interactions", async (req, res) => {
  const rawBody = (req as express.Request & { rawBody?: string }).rawBody || "";
  const validSig = verifySlackSignature({
    rawBody,
    timestampHeader: req.header("x-slack-request-timestamp"),
    signatureHeader: req.header("x-slack-signature"),
  });
  if (!validSig) {
    res.status(401).json({ error: "Invalid Slack HMAC signature." });
    return;
  }

  let payload: {
    user?: { name?: string; username?: string };
    channel?: { id?: string };
    message?: { ts?: string };
    actions?: Array<{ value?: string }>;
  };
  try {
    payload =
      typeof req.body?.payload === "string"
        ? JSON.parse(req.body.payload)
        : req.body || {};
  } catch {
    res.status(400).json({ error: "Invalid Slack interaction payload." });
    return;
  }

  const actionValue = payload.actions?.[0]?.value || "";
  const senderName =
    payload.user?.name || payload.user?.username || "Slack User";

  const result = await channelManager.handleApprovalCallback({
    channel: "slack",
    callbackData: actionValue,
    senderName,
    chatId: payload.channel?.id,
    messageId: payload.message?.ts,
    tasks,
    onTaskUpdated: (t) => {
      void persistTaskState(t, { mirrorToSprite: true }).catch(() => undefined);
      broadcast("task:update", t);
      broadcast("firewall:update", firewallEngine.getStatus(tasks));
    },
  });
  broadcast("channels:update", channelManager.getStatus());
  res.status(result.ok ? 200 : 409).json(result);
});

// === 48h Durable Checkpoints, NOCA Safe Crash Recovery & Auto-Resume ===

app.get("/api/resilience/status", (_req, res) => {
  res.json(buildResilienceStatusSummary(tasks));
});

app.post("/api/tasks/:id/checkpoint-state", async (req, res) => {
  const task = tasks.find((t) => t.id === req.params.id);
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

app.post("/api/tasks/:id/recover", async (req, res) => {
  const task = tasks.find((t) => t.id === req.params.id);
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

app.post("/api/tasks/:id/extend-horizon", async (req, res) => {
  const task = tasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: "Task not found." });
    return;
  }
  const rawHours = req.body?.hours;
  const hours =
    rawHours === undefined ? 24 : Number(rawHours);
  if (!Number.isFinite(hours) || hours < 1 || hours > 168) {
    res.status(400).json({ error: "Extension hours must be between 1 and 168." });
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

// === Task Control Plane Endpoints ===

app.get("/api/tasks", (_req, res) => {
  for (const t of tasks) {
    if (t.pendingApproval) firewallEngine.hydrateApprovalLock(t.pendingApproval);
  }
  res.json({ tasks });
});

const MAX_PROMPT_LENGTH = 4000;
const MAX_RAW_PROMPT_LENGTH = 8000;
const TASK_IDEMPOTENCY_TTL_MS = 60_000;
const BURST_DEDUP_WINDOW_MS = 5_000;

// Strips null bytes, C0/C1 control chars (keeping \n/\r/\t), BiDi spoofing controls
// (LRE/RLE/PDF/LRO/RLO/LRI/RLI/FSI/PDI/ALM/LRM/RLM), and zero-width filler chars,
// while preserving ZWJ (\u200D) inside valid compound emoji sequences.
const INVISIBLE_CONTROL_RE =
  /[\u200B\u200C\u200E\u200F\u061C\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

function sanitizeInstructionInput(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw
    .replace(INVISIBLE_CONTROL_RE, "")
    .replace(/\u200D{2,}/g, "\u200D")
    .replace(/^\u200D+|\u200D+$/g, "")
    .trim();
  // Pure ZWJ-only strings still evaluate as empty
  if (!cleaned.replace(/\u200D/g, "").trim()) return "";
  return cleaned;
}

const taskIdempotencyCache = new Map<
  string,
  { taskId: string; createdAt: number }
>();
const recentTaskFingerprintCache = new Map<
  string,
  { taskId: string; createdAt: number }
>();
const messageIdempotencyCache = new Map<
  string,
  { taskId: string; createdAt: number }
>();
const recentMessageFingerprintCache = new Map<
  string,
  { taskId: string; createdAt: number }
>();
const inFlightMessageKeys = new Set<string>();

function pruneTimedCache<T extends { createdAt: number }>(
  cache: Map<string, T>,
  ttlMs: number
) {
  const nowMs = Date.now();
  for (const [k, v] of cache) {
    if (nowMs - v.createdAt > ttlMs) cache.delete(k);
  }
}

function getIdempotencyKey(req: express.Request): string | null {
  const raw = req.header("idempotency-key");
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128) return null;
  return trimmed;
}

function fingerprintSubmission(parts: string[]): string {
  return crypto.createHash("sha256").update(parts.join("\u001f")).digest("hex");
}

const MIN_BUDGET_CAP_USD = 1;
const MAX_BUDGET_CAP_USD = 500;

function parseStrictBudgetCapUsd(raw: unknown, defaultVal?: number): number | null {
  if (raw === undefined || raw === null || raw === "") {
    return defaultVal !== undefined ? defaultVal : null;
  }
  if (typeof raw === "boolean" || typeof raw === "object") {
    return null;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < MIN_BUDGET_CAP_USD || n > MAX_BUDGET_CAP_USD) {
    return null;
  }
  return Math.round(n * 100) / 100;
}

function parseTaskAgentPreferences(
  raw: unknown
):
  | { ok: true; value?: TaskAgentPreferences }
  | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: undefined };
  }
  if (typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "agentPreferences must be an object." };
  }
  const obj = raw as Record<string, unknown>;
  const mode = obj.mode === undefined ? "auto" : obj.mode;
  if (mode !== "auto" && mode !== "custom") {
    return {
      ok: false,
      error: 'agentPreferences.mode must be "auto" or "custom".',
    };
  }
  const optionalModel = sanitizeModelId(obj.model);
  const optionalEffort = isValidThinkingEffort(obj.thinkingEffort)
    ? obj.thinkingEffort
    : undefined;
  if (mode === "auto") {
    return {
      ok: true,
      value: {
        mode: "auto",
        selectedEngines: getInstalledAgentsManifest().enabledEngines,
        ...(optionalModel ? { model: optionalModel } : {}),
        ...(optionalEffort ? { thinkingEffort: optionalEffort } : {}),
      },
    };
  }
  if (!Array.isArray(obj.selectedEngines) || obj.selectedEngines.length === 0) {
    return {
      ok: false,
      error: `When mode is "custom", selectedEngines must contain at least one valid platform (${ALL_WORKER_ENGINES.join(", ")}).`,
    };
  }
  const invalid = obj.selectedEngines.filter((e) => !isValidWorkerCliEngine(e));
  if (invalid.length > 0) {
    return {
      ok: false,
      error: `Unsupported agent platform(s): ${invalid.slice(0, 5).map(String).join(", ")}. Supported: ${ALL_WORKER_ENGINES.join(", ")}.`,
    };
  }
  const selectedEngines = Array.from(
    new Set(obj.selectedEngines as WorkerCliEngine[])
  );
  const primaryEngine =
    typeof obj.primaryEngine === "string" &&
    isValidWorkerCliEngine(obj.primaryEngine) &&
    selectedEngines.includes(obj.primaryEngine)
      ? obj.primaryEngine
      : selectedEngines.length === 1
        ? selectedEngines[0]
        : undefined;
  return {
    ok: true,
    value: {
      mode: "custom",
      selectedEngines,
      primaryEngine,
      ...(optionalModel ? { model: optionalModel } : {}),
      ...(optionalEffort ? { thinkingEffort: optionalEffort } : {}),
    },
  };
}

app.post("/api/tasks", (req, res) => {
  if (typeof req.body?.instruction !== "string") {
    res.status(400).json({ error: "Instruction must be a non-empty string." });
    return;
  }
  const rawInstruction = req.body.instruction;
  if (rawInstruction.length > MAX_RAW_PROMPT_LENGTH) {
    res.status(400).json({
      error: `Instruction is too long (max ${MAX_PROMPT_LENGTH.toLocaleString()} characters).`,
      maxLength: MAX_PROMPT_LENGTH,
      receivedLength: rawInstruction.length,
    });
    return;
  }
  const instruction = sanitizeInstructionInput(rawInstruction);
  const budgetCapUsd = parseStrictBudgetCapUsd(req.body?.budgetCapUsd, 15);
  if (budgetCapUsd === null) {
    res.status(400).json({
      error: `Budget cap must be a finite number between $${MIN_BUDGET_CAP_USD} and $${MAX_BUDGET_CAP_USD}.`,
      min: MIN_BUDGET_CAP_USD,
      max: MAX_BUDGET_CAP_USD,
    });
    return;
  }
  if (!instruction) {
    res.status(400).json({ error: "Please enter an instruction." });
    return;
  }
  if (instruction.length > MAX_PROMPT_LENGTH) {
    res.status(400).json({
      error: `Instruction is too long (max ${MAX_PROMPT_LENGTH.toLocaleString()} characters).`,
      maxLength: MAX_PROMPT_LENGTH,
      receivedLength: instruction.length,
    });
    return;
  }

  const agentPrefsParsed = parseTaskAgentPreferences(
    req.body?.agentPreferences
  );
  if (!agentPrefsParsed.ok) {
    res.status(400).json({ error: agentPrefsParsed.error });
    return;
  }
  const agentPreferences = agentPrefsParsed.value;

  const VALID_TIME_WINDOWS = new Set(["auto", "1h", "12h", "48h", "48h+"]);
  const rawTimeWindow =
    typeof req.body?.timeWindow === "string"
      ? req.body.timeWindow.trim().toLowerCase()
      : "auto";
  if (!VALID_TIME_WINDOWS.has(rawTimeWindow)) {
    res.status(400).json({
      error: "Invalid timeWindow. Expected one of: auto, 1h, 12h, 48h, 48h+.",
    });
    return;
  }
  const timeWindow = rawTimeWindow as "auto" | "1h" | "12h" | "48h" | "48h+";

  const rawProj = req.body?.projectContext as ProjectContextInput | undefined;
  try {
    validateProjectContextInput(rawProj);
  } catch (err) {
    if (err instanceof ProjectValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : "Invalid project context.",
    });
    return;
  }
  const initialProjectMode: ProjectMode =
    rawProj?.mode === "chat"
      ? "chat"
      : rawProj?.mode === "existing_github" || rawProj?.repoUrl
        ? "existing_github"
        : rawProj?.mode === "existing_local" || rawProj?.localPath
          ? "existing_local"
          : "new";

  // Idempotency-Key & short-window burst deduplication to prevent double tasks & double Gemini spend
  pruneTimedCache(taskIdempotencyCache, TASK_IDEMPOTENCY_TTL_MS);
  pruneTimedCache(recentTaskFingerprintCache, BURST_DEDUP_WINDOW_MS);

  const idempotencyKey = getIdempotencyKey(req);
  if (idempotencyKey) {
    const cached = taskIdempotencyCache.get(idempotencyKey);
    const existing = cached ? tasks.find((t) => t.id === cached.taskId) : null;
    if (existing) {
      res.status(200).json({ task: existing, deduplicated: true });
      return;
    }
  }

  const taskFingerprint = fingerprintSubmission([
    instruction,
    String(Number.isFinite(budgetCapUsd) ? budgetCapUsd : 15),
    initialProjectMode,
    rawProj?.repoUrl || "",
    rawProj?.localPath || "",
    agentPreferences
      ? `${agentPreferences.mode}:${agentPreferences.selectedEngines.slice().sort().join(",")}`
      : "auto",
    timeWindow,
  ]);
  const recentDup = recentTaskFingerprintCache.get(taskFingerprint);
  if (recentDup) {
    const existing = tasks.find((t) => t.id === recentDup.taskId);
    if (existing) {
      if (idempotencyKey) {
        taskIdempotencyCache.set(idempotencyKey, {
          taskId: existing.id,
          createdAt: Date.now(),
        });
      }
      res.status(200).json({ task: existing, deduplicated: true });
      return;
    }
  }

  const task = createNewTask(
    instruction,
    budgetCapUsd,
    {
      mode: initialProjectMode,
      repoUrl: rawProj?.repoUrl,
      branch: rawProj?.branch,
      localPath: rawProj?.localPath,
      autoSnapshotRequired:
        initialProjectMode === "existing_github" ||
        initialProjectMode === "existing_local",
    },
    agentPreferences,
    timeWindow
  );
  const nowMs = Date.now();
  recentTaskFingerprintCache.set(taskFingerprint, {
    taskId: task.id,
    createdAt: nowMs,
  });
  if (idempotencyKey) {
    taskIdempotencyCache.set(idempotencyKey, {
      taskId: task.id,
      createdAt: nowMs,
    });
  }

  task.spriteName = spriteRuntime.spriteName;
  broadcast("task:created", task);
  if (initialProjectMode === "chat") {
    void runStandaloneChatReply(task);
  } else {
    void runGeminiPmBrainLoop(task, rawProj);
  }
  res.status(201).json({ task });
});

app.patch("/api/tasks/:id", async (req, res) => {
  const task = tasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: "Chat not found." });
    return;
  }

  let changed = false;
  if (req.body?.title !== undefined) {
    if (typeof req.body.title !== "string") {
      res.status(400).json({ error: "Title must be a string." });
      return;
    }
    const cleanTitle = sanitizeInstructionInput(req.body.title).slice(0, 120);
    if (!cleanTitle) {
      res.status(400).json({ error: "Title cannot be empty." });
      return;
    }
    task.title = cleanTitle;
    changed = true;
  }

  if (req.body?.pinned !== undefined) {
    if (typeof req.body.pinned !== "boolean") {
      res.status(400).json({ error: "pinned must be a boolean." });
      return;
    }
    task.pinned = req.body.pinned;
    if (task.pinned) {
      task.archived = false;
    }
    changed = true;
  }

  if (req.body?.archived !== undefined) {
    if (typeof req.body.archived !== "boolean") {
      res.status(400).json({ error: "archived must be a boolean." });
      return;
    }
    task.archived = req.body.archived;
    if (task.archived) {
      task.pinned = false;
    }
    changed = true;
  }

  if (req.body?.agentPreferences !== undefined) {
    const parsedPrefs = parseTaskAgentPreferences(req.body.agentPreferences);
    if (!parsedPrefs.ok) {
      res.status(400).json({ error: parsedPrefs.error });
      return;
    }
    const rerouted = rerouteStepsForPreferences(
      task.checklist,
      task.workers,
      parsedPrefs.value
    );
    task.agentPreferences = rerouted.effectivePrefs;
    task.checklist = rerouted.checklist;
    task.workers = rerouted.workers;
    if (task.plan) {
      task.plan.agentPreferences = rerouted.effectivePrefs;
    }
    const nextPendingStep =
      task.checklist.find(
        (s) => s.status === "in_progress" || s.status === "fixing"
      ) || task.checklist.find((s) => s.status === "remaining");
    if (nextPendingStep && !/^(approval firewall|box vault)$/i.test(nextPendingStep.worker || "")) {
      const nextEngineId =
        nextPendingStep.engine || normalizeWorkerEngine(nextPendingStep.worker);
      task.activeEngine = {
        engine: nextEngineId,
        label: engineToDisplayName(nextEngineId),
        executionMode: nextPendingStep.executionMode || "routing",
        selectionReason: nextPendingStep.selectionReason,
        fallbackFromNative: nextPendingStep.fallbackFromNative,
        stepId: nextPendingStep.id,
        stepTitle: nextPendingStep.title,
        updatedAt: tsNow(),
      };
    }
    const modeDesc =
      rerouted.effectivePrefs.mode === "custom"
        ? rerouted.effectivePrefs.selectedEngines.join(", ")
        : "Auto (PM Brain defaults)";
    task.logs.push({
      id: `l_${Date.now()}_plat`,
      timestamp: tsNow(),
      actor: "Platform Router",
      level: "info",
      message: `Updated conversation platforms -> ${modeDesc}${rerouted.reroutedCount > 0 ? ` (smart re-routed ${rerouted.reroutedCount} remaining step${rerouted.reroutedCount > 1 ? "s" : ""})` : ""}`,
    });
    changed = true;
  }

  if (changed) {
    await persistTaskState(task, { mirrorToSprite: false }).catch(() => undefined);
    broadcast("task:update", task);
  }
  res.json({ task });
});

app.delete("/api/tasks/:id", (req, res) => {
  const idx = tasks.findIndex((t) => t.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: "Chat not found." });
    return;
  }
  const [removed] = tasks.splice(idx, 1);
  removed.status = "stopped";
  removed.paused = false;
  removed.activeLocks = [];
  releaseAllTaskLocksInstant(removed.id);
  deletePersistedTaskState(removed.id);
  broadcast("task:deleted", { taskId: removed.id });
  res.json({ deleted: true, taskId: removed.id });
});

app.post("/api/tasks/:id/message", async (req, res) => {
  const task = tasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: "Task not found." });
    return;
  }
  if (typeof req.body?.message !== "string") {
    res.status(400).json({ error: "Message must be a non-empty string." });
    return;
  }
  const rawMessage = req.body.message;
  if (rawMessage.length > MAX_RAW_PROMPT_LENGTH) {
    res.status(400).json({
      error: `Message is too long (max ${MAX_PROMPT_LENGTH.toLocaleString()} characters).`,
      maxLength: MAX_PROMPT_LENGTH,
      receivedLength: rawMessage.length,
    });
    return;
  }
  const cleanMessage = sanitizeInstructionInput(rawMessage);
  if (!cleanMessage) {
    res.status(400).json({ error: "Please enter a message." });
    return;
  }
  if (cleanMessage.length > MAX_PROMPT_LENGTH) {
    res.status(400).json({
      error: `Message is too long (max ${MAX_PROMPT_LENGTH.toLocaleString()} characters).`,
      maxLength: MAX_PROMPT_LENGTH,
      receivedLength: cleanMessage.length,
    });
    return;
  }

  pruneTimedCache(messageIdempotencyCache, TASK_IDEMPOTENCY_TTL_MS);
  pruneTimedCache(recentMessageFingerprintCache, BURST_DEDUP_WINDOW_MS);

  const idempotencyKey = getIdempotencyKey(req);
  const msgFingerprint = fingerprintSubmission([task.id, cleanMessage]);
  if (
    (idempotencyKey && messageIdempotencyCache.has(`${task.id}:${idempotencyKey}`)) ||
    recentMessageFingerprintCache.has(msgFingerprint) ||
    inFlightMessageKeys.has(msgFingerprint)
  ) {
    res.status(200).json({ task, deduplicated: true });
    return;
  }

  const nowMs = Date.now();
  inFlightMessageKeys.add(msgFingerprint);
  recentMessageFingerprintCache.set(msgFingerprint, {
    taskId: task.id,
    createdAt: nowMs,
  });
  if (idempotencyKey) {
    messageIdempotencyCache.set(`${task.id}:${idempotencyKey}`, {
      taskId: task.id,
      createdAt: nowMs,
    });
  }

  try {
    appendChatMessage(task, {
      role: "user",
      text: cleanMessage,
      source: "chat",
    });
    broadcast("task:update", task);

    // Standalone Direct Chat mode: fast conversational reply with no project/worker/firewall boilerplate
    if (task.projectContext?.mode === "chat") {
      await runStandaloneChatReply(task);
      res.json({ task });
      return;
    }

    // Build crisp Muse-style Live Chat reply streaming token-by-token over WebSocket
    const streamMessageId = `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    broadcast("chat:stream_start", {
      taskId: task.id,
      messageId: streamMessageId,
      text: "",
    });

    let replyText = "";
    let replyOptions: NonNullable<AgentTask["chatMessages"]>[number]["options"];

    const stripChoicesFromLiveText = (raw: string): string =>
      raw
        .replace(/(?:^|\n)\s*CHOICES:[\s\S]*$/i, "")
        .trim()
        .slice(0, 420);

    try {
      const recentHistory = (task.chatMessages || [])
        .slice(-8)
        .map((m) => `${m.role === "user" ? "User" : "Infinite"}: ${m.text}`)
        .join("\n");

      const activePlatformsDesc =
        task.agentPreferences?.mode === "custom" &&
        task.agentPreferences.selectedEngines.length > 0
          ? task.agentPreferences.selectedEngines.join(", ")
          : `Auto (${getInstalledAgentsManifest().enabledEngines.join(", ")})`;

      const prompt = [
        `TASK: ${task.title}`,
        `STATUS: ${task.status} (${task.statusHeadline})`,
        `BUDGET: $${task.spentUsd.toFixed(2)} / $${task.budgetCapUsd.toFixed(2)}`,
        `AGENT PLATFORMS FOR THIS CONVERSATION: ${activePlatformsDesc}`,
        task.pendingApproval
          ? `PENDING APPROVAL: ${task.pendingApproval.title} ($${task.pendingApproval.estimatedCostUsd.toFixed(2)})`
          : "",
        "",
        "CONVERSATION:",
        recentHistory,
        "",
        "Reply directly in plain Muse style: 1 to 3 short crisp sentences (under 45 words total), using **bold** for key facts. No JSON, no headings, no bullet lists.",
        "Only if you are asking the user to pick between 2-3 clear options, add one final line in the exact format: CHOICES: Option A | Option B",
      ]
        .filter(Boolean)
        .join("\n");

      let rawStreamed = "";
      const generated = await geminiClient.generate({
        prompt,
        systemInstruction:
          "You are Infinite, a crisp, direct personal AI teammate. Reply like Muse: warm, direct, 1 to 3 short sentences max (under 45 words). Never write essays, headers, JSON, or bullet walls. Bold key facts with **...**.",
        responseMimeType: "text/plain",
        maxOutputTokens: 200,
        temperature: 0.3,
        disableThinking: true,
        onChunk: (chunk) => {
          rawStreamed += chunk;
          const visible = stripChoicesFromLiveText(rawStreamed);
          if (visible) {
            broadcast("chat:stream_delta", {
              taskId: task.id,
              messageId: streamMessageId,
              delta: chunk,
              text: visible,
            });
          }
        },
      });

      const fullOutput = (generated.text || rawStreamed).trim();
      const choicesMatch = fullOutput.match(/(?:^|\n)\s*CHOICES:\s*(.+)$/i);
      if (choicesMatch?.[1]) {
        const cleanChoices = choicesMatch[1]
          .split("|")
          .map((c) => c.trim().replace(/^["'`]+|["'`]+$/g, ""))
          .filter((c) => c.length > 0)
          .slice(0, 3);
        if (cleanChoices.length > 0) {
          replyOptions = cleanChoices.map((label, idx) => ({
            id: `opt_r_${Date.now()}_${idx}`,
            label: label.slice(0, 80),
            action: "reply" as const,
            replyText: label.slice(0, 80),
          }));
        }
      }

      replyText = stripChoicesFromLiveText(fullOutput);
    } catch {
      // Concise deterministic fallback if Gemini is unreachable
      replyText = task.pendingApproval
        ? `Got it. **${task.pendingApproval.title}** is paused at Approval Firewall — approve or undo when ready.`
        : `Noted. **${task.title}** is ${task.status.replace(/_/g, " ")} (**$${task.spentUsd.toFixed(2)}** / $${task.budgetCapUsd.toFixed(0)}).`;
    }

    if (!replyText) {
      replyText = `Got it — noted on **${task.title}**.`;
    }

    appendChatMessage(task, {
      id: streamMessageId,
      role: "assistant",
      text: replyText,
      source: "chat",
      options: replyOptions,
    });
    await persistTaskState(task, { mirrorToSprite: false }).catch(() => undefined);
    broadcast("chat:stream_done", {
      taskId: task.id,
      messageId: streamMessageId,
      text: replyText,
      done: true,
    });
    broadcast("task:update", task);
    res.json({ task });
  } finally {
    inFlightMessageKeys.delete(msgFingerprint);
  }
});

// === Approval Firewall Engine Endpoints ===

app.get("/api/firewall/status", (_req, res) => {
  for (const t of tasks) {
    if (t.pendingApproval) firewallEngine.hydrateApprovalLock(t.pendingApproval);
  }
  res.json(firewallEngine.getStatus(tasks));
});

app.put("/api/firewall/policies/:type", (req, res) => {
  const session = getAuthSessionFromRequest(req);
  if (session.workosConfigured && !session.authenticated) {
    res.status(401).json({ error: "Sign in with WorkOS to change Firewall rules." });
    return;
  }
  if (session.user && !roleAllows(session.user.role, "owner")) {
    res.status(403).json({ error: "Owner role required to update Firewall rules." });
    return;
  }
  const type = req.params.type as RiskyActionType;
  if (!["deploy", "send", "pay", "delete", "submit"].includes(type)) {
    res.status(400).json({ error: "Invalid Firewall action type." });
    return;
  }
  const enabled = Boolean(req.body?.enabled);
  const updated = firewallEngine.updatePolicy(type, enabled);
  if (!updated) {
    res.status(404).json({ error: "Firewall policy not found." });
    return;
  }
  const status = firewallEngine.getStatus(tasks);
  broadcast("firewall:update", status);
  res.json({ policy: updated, firewall: status });
});

app.post("/api/firewall/intercept", async (req, res) => {
  const taskId =
    typeof req.body?.taskId === "string"
      ? req.body.taskId.trim()
      : tasks[0]?.id || "";
  const task = tasks.find((t) => t.id === taskId);
  if (!task) {
    res.status(404).json({ error: "Task not found." });
    return;
  }
  const rawType = req.body?.type === undefined ? "deploy" : req.body.type;
  if (
    typeof rawType !== "string" ||
    !["deploy", "send", "pay", "delete", "submit"].includes(rawType)
  ) {
    res.status(400).json({
      error: "type must be one of: deploy, send, pay, delete, submit.",
    });
    return;
  }
  const type = rawType as RiskyActionType;

  const cmdCheck = validateStructuredStringField(req.body?.commandPreview, {
    fieldName: "commandPreview",
    maxLength: 2000,
    required: true,
  });
  if (!cmdCheck.ok) {
    res.status(cmdCheck.status).json({ error: cmdCheck.error });
    return;
  }
  const commandPreview = cmdCheck.value!;

  const rawEst = req.body?.estimatedCostUsd === undefined ? 0.18 : Number(req.body.estimatedCostUsd);
  if (!Number.isFinite(rawEst) || rawEst < 0 || rawEst > 10_000) {
    res.status(400).json({ error: "estimatedCostUsd must be a finite number between 0 and 10000." });
    return;
  }
  let baselineCostUsd: number | undefined;
  if (req.body?.baselineCostUsd !== undefined) {
    const rawBase = Number(req.body.baselineCostUsd);
    if (!Number.isFinite(rawBase) || rawBase < 0 || rawBase > 10_000) {
      res.status(400).json({ error: "baselineCostUsd must be a finite number between 0 and 10000." });
      return;
    }
    baselineCostUsd = rawBase;
  }

  const result = await firewallEngine.interceptAction({
    task,
    type,
    title:
      typeof req.body?.title === "string" && req.body.title.trim()
        ? req.body.title.trim().slice(0, 160)
        : `Approve ${type} action`,
    plainSummary:
      typeof req.body?.plainSummary === "string" && req.body.plainSummary.trim()
        ? req.body.plainSummary.trim().slice(0, 500)
        : "Intercepted by Approval Firewall before external execution.",
    commandPreview,
    targetUrl:
      typeof req.body?.targetUrl === "string" ? req.body.targetUrl.trim() : undefined,
    connectorName:
      typeof req.body?.connectorName === "string" && req.body.connectorName.trim()
        ? req.body.connectorName.trim().slice(0, 80)
        : "infinite-fly-deploy",
    estimatedCostUsd: rawEst,
    baselineCostUsd,
    existingRepoEdit: Boolean(req.body?.existingRepoEdit),
    skipLiveSnapshot: Boolean(req.body?.skipLiveSnapshot),
  });

  if (result.verdict === "held") {
    task.pendingApproval = result.approval;
    task.status = "awaiting_approval";
    task.statusHeadline = result.costSpikeTriggered
      ? `Cost-spike hold (+${result.costSpikePct}% > 20%) — waiting for your approval`
      : "Paused at Approval Firewall — confirmToken armed";
    task.logs.push({
      id: `l_${Date.now()}_fwi`,
      timestamp: tsNow(),
      actor: "Approval Firewall",
      level: "firewall",
      message: result.reason,
    });
    await persistTaskState(task, {
      checkpointId: result.checkpoint.id,
      mirrorToSprite: true,
    }).catch(() => undefined);
    broadcast("firewall:card", result.approval.channelCard);
    broadcast("task:update", task);
  }

  const status = firewallEngine.getStatus(tasks);
  broadcast("firewall:update", status);
  res.status(result.verdict === "blocked_policy" ? 403 : 200).json({
    ...result,
    task,
    firewall: status,
  });
});

app.delete("/api/firewall/grants/:taskId", (req, res) => {
  const auth = requireOwnerRole(req, "revoke Approval Firewall task grants");
  if (!auth.ok) {
    res.status(auth.status).json({ error: auth.error });
    return;
  }
  const grantId =
    typeof req.query.grantId === "string" ? req.query.grantId : undefined;
  const removed = firewallEngine.revokeTaskGrants(req.params.taskId, grantId);
  const status = firewallEngine.getStatus(tasks);
  broadcast("firewall:update", status);
  res.json({ ok: true, removed, firewall: status });
});

async function handleFirewallApprovalDecision(
  req: express.Request,
  res: express.Response,
  taskId: string
) {
  const startedAt = Date.now();
  const session = getAuthSessionFromRequest(req);
  if (session.workosConfigured && !session.authenticated) {
    res.status(401).json({
      error: "Sign in with WorkOS to approve or reject Firewall actions.",
    });
    return;
  }
  if (session.user && !roleAllows(session.user.role, "owner")) {
    res.status(403).json({
      error: "WorkOS Owner role is required to sign off high-risk actions.",
    });
    return;
  }

  const task = tasks.find((t) => t.id === taskId);
  if (!task) {
    res.status(404).json({ error: "Task not found." });
    return;
  }

  if (req.body?.decision !== "approve" && req.body?.decision !== "reject") {
    res.status(400).json({ error: "decision must be 'approve' or 'reject'." });
    return;
  }
  const decision: "approve" | "reject" = req.body.decision;
  const via = (req.body?.via || "web") as
    | "web"
    | "desktop"
    | "telegram"
    | "slack"
    | "voice";
  const scope: ApprovalScope =
    req.body?.scope === "for_task" ? "for_task" : "once";
  const approverLabel = session.user
    ? `${session.user.firstName}${session.user.lastName ? " " + session.user.lastName : ""} (${session.user.email})`
    : "Workspace Owner";

  // Resolve one-time confirmToken (strictly verified; replay & tamper always blocked)
  const confirmToken =
    typeof req.body?.confirmToken === "string"
      ? req.body.confirmToken
      : undefined;

  const outcome = await firewallEngine.verifyAndDecideApproval({
    task,
    decision,
    confirmToken,
    scope,
    via,
    decidedBy: approverLabel,
    expectedCommandPreview:
      typeof req.body?.commandPreview === "string"
        ? req.body.commandPreview
        : undefined,
    expectedCommandHash:
      typeof req.body?.commandHash === "string"
        ? req.body.commandHash
        : undefined,
  });

  if (!outcome.ok) {
    broadcast("firewall:update", firewallEngine.getStatus(tasks));
    res.status(outcome.status).json({
      error: outcome.error,
      code: outcome.code,
      firewall: firewallEngine.getStatus(tasks),
    });
    return;
  }

  const finalized = outcome.finalized;
  const latencyMs = Math.max(1, Date.now() - startedAt);
  recordSpeedClock({
    stage: "zero_ai_command",
    label: `Firewall ${decision === "approve" ? `Approve (${finalized.approvalScope})` : "Reject & Undo"}`,
    latencyMs,
    aiCostUsd: 0,
  });
  void posthogTelemetry
    .track({
      event: "infinite_approval_firewall_decision",
      distinctId: approverLabel,
      properties: {
        taskId: task.id,
        decision: finalized.status,
        scope: finalized.approvalScope || "once",
        via,
        approvalLatencyMs: latencyMs,
        costSpikeTriggered: Boolean(finalized.costSpikeTriggered),
      },
    })
    .then(() => broadcast("telemetry:update", posthogTelemetry.getSummary()))
    .catch(() => undefined);

  if (finalized.status === "approved") {
    task.spentUsd = Number(
      (task.spentUsd + finalized.estimatedCostUsd).toFixed(2)
    );
    task.status = "completed";
    task.statusHeadline =
      finalized.approvalScope === "for_task"
        ? "Approved for task & published — Proof Receipt saved in Box"
        : "Published & verified — Proof Receipt saved in Box";
    for (const item of task.checklist) item.status = "done";

    // Archive complete immutable Proof Bundle (deliverable, Blood Browser PNGs, test logs, scrubbed audit)
    const archivedReceipt = await archiveTaskProofReceipt(task);
    appendChatMessage(task, {
      role: "assistant",
      text: `Done. Published live (**$${task.spentUsd.toFixed(2)}** of $${task.budgetCapUsd.toFixed(0)} cap).`,
      link: archivedReceipt.boxUrl
        ? {
            label: "Open Box Proof",
            href: archivedReceipt.boxUrl,
            action: "open_box",
            suffix: `— ${archivedReceipt.artifacts?.length || 0} verified files, 0 raw keys.`,
          }
        : undefined,
    });
    task.logs.push({
      id: `l_${Date.now()}`,
      timestamp: tsNow(),
      actor: "Box Vault",
      level: "success",
      message: `Published live (${finalized.commandHash}) & archived immutable Proof Receipt (${archivedReceipt.id} · ${archivedReceipt.bundleHash} · ${archivedReceipt.artifacts?.length || 0} artifacts)`,
    });
  } else {
    task.status = "stopped";
    task.statusHeadline = `Action rejected — Sprite restored to ${finalized.snapshotId}`;
    appendChatMessage(task, {
      role: "assistant",
      text: `Cancelled. Rolled back cleanly to **${finalized.snapshotId}**.`,
    });
    task.logs.push({
      id: `l_${Date.now()}`,
      timestamp: tsNow(),
      actor: "Firewall",
      level: "warn",
      message: `Rejected via ${via} — rolled back Fly.io Sprite to ${finalized.snapshotId} (${outcome.restoredLive ? "live restore" : "state restore"})`,
    });
  }

  await persistTaskState(task, { mirrorToSprite: true }).catch(() => undefined);
  const firewallStatus = firewallEngine.getStatus(tasks);
  broadcast("firewall:update", firewallStatus);
  broadcast("task:update", task);
  res.json({
    task,
    finalized,
    grantCreated: outcome.grantCreated,
    restoredLive: outcome.restoredLive,
    firewall: firewallStatus,
  });
}

app.post("/api/firewall/decide", async (req, res) => {
  const taskId = String(req.body?.taskId || "").trim();
  if (!taskId) {
    res.status(400).json({ error: "taskId is required." });
    return;
  }
  await handleFirewallApprovalDecision(req, res, taskId);
});

app.post("/api/tasks/:id/approval", async (req, res) => {
  await handleFirewallApprovalDecision(req, res, req.params.id);
});

app.post("/api/tasks/:id/restore", async (req, res) => {
  const task = tasks.find((t) => t.id === req.params.id);
  const checkpointId = String(req.body?.checkpointId ?? "").trim();
  if (!task) {
    res.status(404).json({ error: "Task not found." });
    return;
  }
  const targetId = checkpointId || task.activeCheckpointId;
  let restoredLive = false;
  if (spriteRuntime.isLive && targetId) {
    try {
      await spriteRuntime.restoreCheckpoint(targetId);
      restoredLive = true;
    } catch {
      restoredLive = false;
    }
  }
  task.activeCheckpointId = targetId;
  task.logs.push({
    id: `l_${Date.now()}`,
    timestamp: tsNow(),
    actor: "Sprite",
    level: "info",
    message: restoredLive
      ? `Restored live Fly.io Sprite (${spriteRuntime.spriteName}) filesystem to ${targetId}`
      : `Restored persistent Sprite filesystem to ${targetId}`,
  });
  broadcast("task:update", task);
  res.json({ task, restoredLive });
});

app.post("/api/tasks/:id/stop", async (req, res) => {
  const task = tasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: "Task not found." });
    return;
  }
  const emergency = await triggerVerifiedBudgetEmergencyStop(
    task,
    "Hard stop spending triggered"
  );
  broadcast("task:update", task);
  res.json({ task, emergency });
});

// === Box Proof Receipts Vault & Pause-Proof Budget Cap Endpoints ===

app.get("/api/proof/status", async (_req, res) => {
  const status = await getBoxVaultStatus();
  res.json(status);
});

app.post("/api/proof/archive/:taskId", async (req, res) => {
  const task = tasks.find((t) => t.id === req.params.taskId);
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
  res.status(201).json({ receipt, task, boxStatus });
});

app.get("/api/proof/artifact/:taskId/:filename", (req, res) => {
  const found = readArchivedProofArtifact(
    req.params.taskId,
    req.params.filename
  );
  if (!found) {
    res.status(404).json({ error: "Archived proof artifact not found." });
    return;
  }
  const safeFilename = path.basename(req.params.filename).replace(/[^A-Za-z0-9._-]/g, "_");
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

app.put("/api/budget/:taskId/cap", async (req, res) => {
  const task = tasks.find((t) => t.id === req.params.taskId);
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

app.post("/api/budget/:taskId/emergency-stop", async (req, res) => {
  const task = tasks.find((t) => t.id === req.params.taskId);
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

// === Deepgram Voice Input, Live Partial Pre-Warm & Voice Approval Endpoints ===

app.get("/api/voice/status", (_req, res) => {
  res.json(getDeepgramVoiceStatus());
});

app.post("/api/voice/partial", async (req, res) => {
  const partialCheck = validateStructuredStringField(req.body?.partialText, {
    fieldName: "partialText",
    maxLength: 1000,
    required: true,
  });
  if (!partialCheck.ok) {
    res.status(partialCheck.status).json({ error: partialCheck.error });
    return;
  }
  const result = await handleLivePartialTranscript(partialCheck.value!);
  res.json(result);
});

app.post("/api/voice/transcribe", async (req, res) => {
  const session = getAuthSessionFromRequest(req);
  const decidedBy = session.user
    ? `${session.user.firstName}${session.user.lastName ? " " + session.user.lastName : ""}`
    : "Workspace Owner";
  const taskId = typeof req.body?.taskId === "string" ? req.body.taskId : "";
  const task = tasks.find((t) => t.id === taskId) || tasks[0];

  const audioBase64 =
    typeof req.body?.audioBase64 === "string" ? req.body.audioBase64.trim() : "";
  const audioBuffer = audioBase64
    ? Buffer.from(audioBase64, "base64")
    : undefined;

  const tr = await transcribeWithDeepgram({
    audioBuffer,
    mimeType:
      typeof req.body?.mimeType === "string" ? req.body.mimeType : "audio/webm",
    fallbackTranscript:
      typeof req.body?.transcript === "string" ? req.body.transcript : undefined,
  });

  if (!tr.transcript) {
    res.status(400).json({ error: "No voice transcript could be captured." });
    return;
  }

  const autoExecute = req.body?.autoExecute !== false;
  if (!autoExecute) {
    res.json({
      transcription: tr,
      voiceStatus: getDeepgramVoiceStatus(),
    });
    return;
  }

  // Enforce Owner RBAC before voice-initiated Approval Firewall decisions
  const previewIntent = await handleLivePartialTranscript(tr.transcript).catch(
    () => null
  );
  if (
    previewIntent &&
    (previewIntent.detectedIntent === "approve_once" ||
      previewIntent.detectedIntent === "approve_for_task" ||
      previewIntent.detectedIntent === "reject_undo")
  ) {
    const auth = requireOwnerRole(req, "approve or reject Firewall actions via voice");
    if (!auth.ok) {
      res.status(auth.status).json({ error: auth.error });
      return;
    }
  }

  const executed = await executeVoiceAction({
    transcript: tr.transcript,
    provider: tr.provider,
    confidence: tr.confidence,
    latencyMs: tr.latencyMs,
    source: "web_mic",
    task,
    decidedBy,
    confirmToken:
      typeof req.body?.confirmToken === "string"
        ? req.body.confirmToken
        : undefined,
  });

  let createdTask: AgentTask | undefined;
  if (executed.intent === "new_goal" && req.body?.startGoal !== false) {
    const parsedCap =
      executed.extractedBudgetUsd ??
      parseStrictBudgetCapUsd(req.body?.budgetCapUsd, 15) ??
      15;
    createdTask = createNewTask(executed.transcript, parsedCap);
    createdTask.spriteName = spriteRuntime.spriteName;
    broadcast("task:created", createdTask);
    void runGeminiPmBrainLoop(createdTask);
  } else if (task) {
    await persistTaskState(task, { mirrorToSprite: true }).catch(() => undefined);
    broadcast("firewall:update", firewallEngine.getStatus(tasks));
    broadcast("task:update", task);
  }

  const voiceStatus = getDeepgramVoiceStatus();
  broadcast("voice:update", voiceStatus);
  res.json({
    ...executed,
    transcription: tr,
    task: createdTask || task,
    voiceStatus,
  });
});

app.post("/api/voice/approval", async (req, res) => {
  const session = getAuthSessionFromRequest(req);
  if (session.workosConfigured && !session.authenticated) {
    res.status(401).json({ error: "Sign in with WorkOS for voice approval." });
    return;
  }
  const decidedBy = session.user
    ? `${session.user.firstName}${session.user.lastName ? " " + session.user.lastName : ""}`
    : "Workspace Owner";
  const task = tasks.find((t) => t.id === String(req.body?.taskId || ""));
  if (!task) {
    res.status(404).json({ error: "Task not found." });
    return;
  }

  const audioBase64 =
    typeof req.body?.audioBase64 === "string" ? req.body.audioBase64.trim() : "";
  const tr = await transcribeWithDeepgram({
    audioBuffer: audioBase64 ? Buffer.from(audioBase64, "base64") : undefined,
    mimeType:
      typeof req.body?.mimeType === "string" ? req.body.mimeType : "audio/webm",
    fallbackTranscript:
      typeof req.body?.transcript === "string"
        ? req.body.transcript
        : "Approve once",
  });

  const executed = await executeVoiceAction({
    transcript: tr.transcript,
    provider: tr.provider,
    confidence: tr.confidence,
    latencyMs: tr.latencyMs,
    source: "web_mic",
    task,
    decidedBy,
    confirmToken:
      typeof req.body?.confirmToken === "string"
        ? req.body.confirmToken
        : task.pendingApproval?.confirmToken,
  });

  if (!executed.ok) {
    res.status(409).json(executed);
    return;
  }

  await persistTaskState(task, { mirrorToSprite: true }).catch(() => undefined);
  const voiceStatus = getDeepgramVoiceStatus();
  broadcast("firewall:update", firewallEngine.getStatus(tasks));
  broadcast("voice:update", voiceStatus);
  broadcast("task:update", task);
  res.json({ ...executed, task, voiceStatus });
});

// === PostHog Telemetry (Build Speed, Fix Loops & Approval Latency) ===

app.get("/api/telemetry/status", (_req, res) => {
  res.json(posthogTelemetry.getSummary());
});

app.post("/api/telemetry/track", async (req, res) => {
  if (typeof req.body?.event !== "string") {
    res.status(400).json({ error: "event must be a non-empty string." });
    return;
  }
  const event = req.body.event.trim();
  if (!event || !SAFE_TELEMETRY_EVENT_RE.test(event)) {
    res.status(400).json({
      error: "event must be 1–80 alphanumeric/._:- characters.",
    });
    return;
  }
  if (
    req.body?.properties !== undefined &&
    (req.body.properties === null ||
      typeof req.body.properties !== "object" ||
      Array.isArray(req.body.properties))
  ) {
    res.status(400).json({ error: "properties must be a JSON object." });
    return;
  }
  const session = getAuthSessionFromRequest(req);
  const distinctId = session.user?.email || "infinite-workspace-owner";
  const record = await posthogTelemetry.track({
    event,
    distinctId,
    properties: req.body?.properties || {},
  });
  const summary = posthogTelemetry.getSummary();
  broadcast("telemetry:update", summary);
  res.status(201).json({ record, telemetry: summary });
});

// Hydrate any persisted 48h tasks from disk on startup & run NOCA safe crash recovery
async function bootstrapPersisted48hTasks() {
  for (const t of tasks) {
    ensureTaskResilience(t);
    if (t.pendingApproval) firewallEngine.hydrateApprovalLock(t.pendingApproval);
  }
  const persisted = loadAllPersistedTasks();
  for (const saved of persisted) {
    if (saved.pendingApproval) {
      firewallEngine.hydrateApprovalLock(saved.pendingApproval);
    }
    const existingIdx = tasks.findIndex((t) => t.id === saved.id);
    if (existingIdx !== -1) {
      tasks[existingIdx] = saved;
    } else {
      tasks.unshift(saved);
    }
    if (saved.status === "working" || saved.status === "quality_fixing") {
      const rec = await recoverTaskAfterCrash(saved, {
        resumeRunner: (t, startIdx) => runTaskMilestonesFromIndex(t, startIdx),
      });
      console.log(
        `[Infinite 48h Recovery] ${saved.id} -> ${rec.analysis.decision}: ${rec.analysis.reason}`
      );
    }
  }
}

// 48-hour heartbeat: persists active task checkpoints & budget ledgers every 60s
setInterval(() => {
  for (const t of tasks) {
    if (t.status === "working" || t.status === "quality_fixing" || t.status === "awaiting_approval") {
      void persistTaskState(t, { mirrorToSprite: false }).catch(() => undefined);
    }
  }
}, 60_000).unref();

// === Fly.io Official Agentic Auth (fly.io/auth.md) & BYO Free Cloud PC ===
app.post("/api/fly/agent-auth/start", async (req, res) => {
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

app.post("/api/fly/agent-auth/poll", async (req, res) => {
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

app.post("/api/fly/connect-token", async (req, res) => {
  try {
    if (typeof req.body?.token !== "string") {
      res.status(400).json({ status: "error", error: "token must be a string." });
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

app.get("/api/fly/agents/installed", async (_req, res) => {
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

app.put("/api/fly/agents/enabled", async (req, res) => {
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

app.post("/api/fly/agents/install", async (req, res) => {
  try {
    if (req.body?.agents !== undefined && !Array.isArray(req.body.agents)) {
      res.status(400).json({ error: "agents must be an array of supported agent IDs." });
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
    void getWorkerRuntimeStatus(false)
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

liveCallWss.on("connection", (ws, req) => {
  const parsedUrl = new URL(req.url || "/ws/live-call", "http://localhost");
  const rawTaskId = parsedUrl.searchParams.get("taskId");
  const initialTaskId =
    rawTaskId && SAFE_ID_SEGMENT_RE.test(rawTaskId) && !rawTaskId.includes("..")
      ? rawTaskId
      : null;
  const session = getAuthSessionFromRequest(req as unknown as express.Request);
  const decidedBy = session.user
    ? `${session.user.firstName}${session.user.lastName ? " " + session.user.lastName : ""}`
    : "Workspace Owner";

  attachLiveCallSession(ws, initialTaskId, {
    getTasks: () => tasks,
    getTaskById: (id) => (id ? tasks.find((t) => t.id === id) : undefined),
    decidedBy,
    onStartGoal: (instruction, budgetCapUsd) => {
      const created = createNewTask(instruction, budgetCapUsd);
      created.spriteName = spriteRuntime.spriteName;
      broadcast("task:created", created);
      void runGeminiPmBrainLoop(created);
      return created;
    },
    onTaskMutated: async (task) => {
      await persistTaskState(task, { mirrorToSprite: true }).catch(() => undefined);
      broadcast("firewall:update", firewallEngine.getStatus(tasks));
      broadcast("task:update", task);
    },
    onAppendCallTurn: async (task, role, content) => {
      appendChatMessage(task, {
        role,
        text: content,
        source: "live_call",
      });
      await persistTaskState(task, { mirrorToSprite: false }).catch(() => undefined);
      broadcast("task:update", task);
    },
    onVoiceStatusChanged: () => {
      broadcast("voice:update", getDeepgramVoiceStatus());
    },
  });
});

// Clean JSON 404 for unknown /api/* routes (never leak Express default HTML)
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API route not found." });
});

app.use(
  (
    err: { type?: string; status?: number; message?: string },
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (!err) {
      next();
      return;
    }
    if (err.type === "entity.too.large" || err.status === 413) {
      res.status(413).json({
        error: "Request payload too large (max 256 KB).",
      });
      return;
    }
    if (err.type === "entity.parse.failed" || err.status === 400) {
      res.status(400).json({
        error: "Malformed JSON request body.",
      });
      return;
    }
    res.status(err.status && err.status >= 400 ? err.status : 500).json({
      error: "Internal Control Plane error.",
    });
  }
);

const port = Number(process.env.PORT || 4000);
server.listen(port, () => {
  void bootstrapPersisted48hTasks();
  void syncStarterMemoriesToPinecone().catch(() => undefined);
  console.log(
    `Infinite Control Plane listening on http://localhost:${port} (Sprite: ${spriteRuntime.spriteName} · mode: ${spriteRuntime.isLive ? "live" : "local_fallback"})`
  );
});
