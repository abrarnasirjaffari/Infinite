import { Router } from "express";
import type { AgentTask } from "@infinite/shared";
import { findOwnedTask, getTasksForCurrentScope } from "../store.js";
import { getAuthSessionFromRequest, requireOwnerRole } from "../auth/workos.js";
import { firewallEngine } from "../firewall/firewallEngine.js";
import {
  parseStrictBudgetCapUsd,
  SAFE_TELEMETRY_EVENT_RE,
  validateStructuredStringField,
} from "../lib/validation.js";
import { persistTaskState } from "../resilience/stateStore.js";
import { spriteRuntime } from "../sprites/service.js";
import { createNewTask } from "../store.js";
import { posthogTelemetry } from "../telemetry/posthog.js";
import {
  executeVoiceAction,
  getDeepgramVoiceStatus,
  handleLivePartialTranscript,
  transcribeWithDeepgram,
} from "../voice/deepgramVoice.js";

export interface VoiceTelemetryRouterDeps {
  tasks: AgentTask[];
  broadcast: (event: string, payload: unknown) => void;
  runGeminiPmBrainLoop: (task: AgentTask) => Promise<void>;
}

export function createVoiceTelemetryRouter(
  deps: VoiceTelemetryRouterDeps
): Router {
  const router = Router();
  const { tasks, broadcast, runGeminiPmBrainLoop } = deps;

  // === Deepgram Voice Input, Live Partial Pre-Warm & Voice Approval Endpoints ===

  router.get("/api/voice/status", (_req, res) => {
    res.json(getDeepgramVoiceStatus());
  });

  router.post("/api/voice/partial", async (req, res) => {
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

  router.post("/api/voice/transcribe", async (req, res) => {
    const session = getAuthSessionFromRequest(req);
    const decidedBy = session.user
      ? `${session.user.firstName}${session.user.lastName ? " " + session.user.lastName : ""}`
      : "Workspace Owner";
    const taskId = typeof req.body?.taskId === "string" ? req.body.taskId : "";
    const scopedTasks = getTasksForCurrentScope();
    const task = findOwnedTask(taskId) || scopedTasks[0];

    const audioBase64 =
      typeof req.body?.audioBase64 === "string"
        ? req.body.audioBase64.trim()
        : "";
    const audioBuffer = audioBase64
      ? Buffer.from(audioBase64, "base64")
      : undefined;

    const tr = await transcribeWithDeepgram({
      audioBuffer,
      mimeType:
        typeof req.body?.mimeType === "string"
          ? req.body.mimeType
          : "audio/webm",
      fallbackTranscript:
        typeof req.body?.transcript === "string"
          ? req.body.transcript
          : undefined,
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

    const previewIntent = await handleLivePartialTranscript(
      tr.transcript
    ).catch(() => null);
    if (
      previewIntent &&
      (previewIntent.detectedIntent === "approve_once" ||
        previewIntent.detectedIntent === "approve_for_task" ||
        previewIntent.detectedIntent === "reject_undo")
    ) {
      const auth = requireOwnerRole(
        req,
        "approve or reject Firewall actions via voice"
      );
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
      await persistTaskState(task, { mirrorToSprite: true }).catch(
        () => undefined
      );
      broadcast("firewall:update", firewallEngine.getStatus(getTasksForCurrentScope()));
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

  router.post("/api/voice/approval", async (req, res) => {
    const session = getAuthSessionFromRequest(req);
    if (session.workosConfigured && !session.authenticated) {
      res.status(401).json({ error: "Sign in with WorkOS for voice approval." });
      return;
    }
    const decidedBy = session.user
      ? `${session.user.firstName}${session.user.lastName ? " " + session.user.lastName : ""}`
      : "Workspace Owner";
    const task = findOwnedTask(String(req.body?.taskId || ""));
    if (!task) {
      res.status(404).json({ error: "Task not found." });
      return;
    }

    const audioBase64 =
      typeof req.body?.audioBase64 === "string"
        ? req.body.audioBase64.trim()
        : "";
    const tr = await transcribeWithDeepgram({
      audioBuffer: audioBase64 ? Buffer.from(audioBase64, "base64") : undefined,
      mimeType:
        typeof req.body?.mimeType === "string"
          ? req.body.mimeType
          : "audio/webm",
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

    await persistTaskState(task, { mirrorToSprite: true }).catch(
      () => undefined
    );
    const voiceStatus = getDeepgramVoiceStatus();
    broadcast("firewall:update", firewallEngine.getStatus(getTasksForCurrentScope()));
    broadcast("voice:update", voiceStatus);
    broadcast("task:update", task);
    res.json({ ...executed, task, voiceStatus });
  });

  // === PostHog Telemetry (Build Speed, Fix Loops & Approval Latency) ===

  router.get("/api/telemetry/status", (_req, res) => {
    res.json(posthogTelemetry.getSummary());
  });

  router.post("/api/telemetry/track", async (req, res) => {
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

  return router;
}
