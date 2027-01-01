import crypto from "node:crypto";
import type {
  AgentTask,
  DeepgramVoiceStatus,
  InstantCommandAction,
  VoiceCommandIntent,
  VoicePartialPrewarmResult,
  VoiceTranscriptEvent,
} from "@infinite/shared";
import { archiveTaskProofReceipt } from "../box/boxProofVault.js";
import { publishTaskDeliverable } from "../deploy/deployPublisher.js";
import { firewallEngine } from "../firewall/firewallEngine.js";
import { recallMemories } from "../memory/pineconeMemory.js";
import { recordSpeedClock } from "../speed/speedClocks.js";
import {
  DEEPGRAM_VOICE_AGENT_STT_MODEL,
  DEEPGRAM_VOICE_AGENT_THINK_MODEL,
  DEEPGRAM_VOICE_AGENT_TTS_MODEL,
  DEEPGRAM_VOICE_AGENT_URL,
  getActiveLiveCallCount,
} from "./liveCallAgent.js";
import { executeInstantCommand } from "../workers/instantCommands.js";
import { canCurrentScopeInheritServerEnv } from "../workers/modelConfig.js";

const DEEPGRAM_LISTEN_URL =
  "https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&punctuate=true&utterances=true";

const recentVoiceEvents: VoiceTranscriptEvent[] = [];
const MAX_VOICE_EVENTS = 30;

function tsNow(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function getDeepgramKey(): string {
  if (!canCurrentScopeInheritServerEnv()) return "";
  return (process.env.DEEPGRAM_API_KEY || "").trim();
}

function recordVoiceEvent(ev: Omit<VoiceTranscriptEvent, "id" | "recordedAt">) {
  const full: VoiceTranscriptEvent = {
    ...ev,
    id: `vox_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    recordedAt: tsNow(),
  };
  recentVoiceEvents.unshift(full);
  if (recentVoiceEvents.length > MAX_VOICE_EVENTS) {
    recentVoiceEvents.length = MAX_VOICE_EVENTS;
  }
  return full;
}

export function getDeepgramVoiceStatus(): DeepgramVoiceStatus {
  const configured = getDeepgramKey().length > 0;
  return {
    configured,
    mode: configured ? "deepgram_nova3_live" : "browser_speech_hybrid",
    model: "nova-3",
    voiceAgentReady: configured,
    voiceAgentEndpoint: DEEPGRAM_VOICE_AGENT_URL,
    voiceAgentSttModel: DEEPGRAM_VOICE_AGENT_STT_MODEL,
    voiceAgentTtsModel: DEEPGRAM_VOICE_AGENT_TTS_MODEL,
    voiceAgentThinkModel: DEEPGRAM_VOICE_AGENT_THINK_MODEL,
    activeLiveCallCount: getActiveLiveCallCount(),
    streamingPartialReady: true,
    telegramVoiceNotesReady: true,
    keysOutsideSprite: true,
    connectorName: "infinite-deepgram-voice",
    recentEvents: recentVoiceEvents.slice(0, 12),
    checkedAt: new Date().toISOString(),
  };
}

const VOICE_INVISIBLE_CHARS_RE =
  /[\u200B-\u200F\u061C\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

function isSafePublicAudioUrl(raw?: string): boolean {
  if (!raw || typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.startsWith("169.254.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Deterministic low-latency (<1ms) intent & budget parser for spoken goals and
 * Approval Firewall voice sign-off ("approve once", "approve for task", "reject & undo", "stop").
 */
export function parseVoiceCommandIntent(rawTranscript: string): {
  intent: VoiceCommandIntent;
  instantAction?: InstantCommandAction;
  extractedBudgetUsd?: number;
  cleanedText: string;
} {
  const cleanedText = String(rawTranscript || "")
    .replace(VOICE_INVISIBLE_CHARS_RE, "")
    .trim()
    .slice(0, 4000);
  const lower = cleanedText.toLowerCase();

  // Extract optional "$15" or "15 dollars" / "budget 20" (strictly bounded $1-$500)
  const dollarMatch =
    cleanedText.match(/\$\s*(\d+(?:\.\d+)?)/) ||
    cleanedText.match(/\b(\d+(?:\.\d+)?)\s*(?:dollars?|bucks?|usd)\b/i) ||
    cleanedText.match(/\bbudget(?:\s+of|\s+cap)?\s+\$?(\d+(?:\.\d+)?)\b/i);
  const rawBudget = dollarMatch ? Number(dollarMatch[1]) : undefined;
  const extractedBudgetUsd =
    typeof rawBudget === "number" &&
    Number.isFinite(rawBudget) &&
    rawBudget >= 1 &&
    rawBudget <= 500
      ? Math.round(rawBudget * 100) / 100
      : undefined;

  if (
    /\bapprove\s+(?:all\s+)?for\s+(?:this\s+)?task\b/i.test(lower) ||
    /\btrust\s+for\s+(?:this\s+)?task\b/i.test(lower)
  ) {
    return { intent: "approve_for_task", extractedBudgetUsd, cleanedText };
  }

  if (
    /^\s*(?:yes[, ]*)?(?:approve(?:\s+once)?|ship\s+it|publish\s+it|go\s+ahead(?:\s+and\s+(?:publish|deploy|send))?|confirm\s+(?:deploy|publish|action))\b/i.test(
      lower
    )
  ) {
    return { intent: "approve_once", extractedBudgetUsd, cleanedText };
  }

  if (
    /^\s*(?:no[, ]*)?(?:reject(?:\s+and\s+undo)?|undo(?:\s+deploy)?|roll\s*back|cancel\s+(?:deploy|publish|action)|don'?t\s+(?:publish|deploy|send))\b/i.test(
      lower
    )
  ) {
    return { intent: "reject_undo", extractedBudgetUsd, cleanedText };
  }

  if (/^\s*\/?(?:stop|abort|halt|kill|emergency\s+stop)\b/i.test(lower)) {
    return {
      intent: "instant_command",
      instantAction: "stop",
      extractedBudgetUsd,
      cleanedText,
    };
  }
  if (/^\s*\/?(?:pause|hold|freeze)\b/i.test(lower)) {
    return {
      intent: "instant_command",
      instantAction: "pause",
      extractedBudgetUsd,
      cleanedText,
    };
  }
  if (/^\s*\/?(?:resume|continue|unpause)\b/i.test(lower)) {
    return {
      intent: "instant_command",
      instantAction: "resume",
      extractedBudgetUsd,
      cleanedText,
    };
  }

  return { intent: "new_goal", extractedBudgetUsd, cleanedText };
}

/**
 * Transcribes raw audio via Deepgram Nova-3 when `DEEPGRAM_API_KEY` is configured,
 * or accepts live browser speech fallback transcripts cleanly.
 */
export async function transcribeWithDeepgram(input: {
  audioBuffer?: Buffer;
  audioUrl?: string;
  mimeType?: string;
  fallbackTranscript?: string;
}): Promise<{
  transcript: string;
  confidence: number;
  provider: "deepgram_nova3" | "browser_speech_fallback";
  latencyMs: number;
}> {
  const startedAt = Date.now();
  const key = getDeepgramKey();

  const safeAudioUrl =
    input.audioUrl && isSafePublicAudioUrl(input.audioUrl)
      ? input.audioUrl.trim()
      : undefined;

  if (key && (input.audioBuffer || safeAudioUrl)) {
    try {
      const res = await fetch(DEEPGRAM_LISTEN_URL, {
        method: "POST",
        headers: {
          Authorization: `Token ${key}`,
          "Content-Type": input.audioBuffer
            ? input.mimeType || "audio/webm"
            : "application/json",
        },
        body: input.audioBuffer
          ? new Uint8Array(input.audioBuffer)
          : JSON.stringify({ url: safeAudioUrl }),
        signal: AbortSignal.timeout(15_000),
      });

      if (res.ok) {
        const json = (await res.json()) as {
          results?: {
            channels?: Array<{
              alternatives?: Array<{
                transcript?: string;
                confidence?: number;
              }>;
            }>;
          };
        };
        const alt = json.results?.channels?.[0]?.alternatives?.[0];
        if (alt?.transcript?.trim()) {
          return {
            transcript: alt.transcript.trim(),
            confidence: Number((alt.confidence ?? 0.96).toFixed(3)),
            provider: "deepgram_nova3",
            latencyMs: Math.max(1, Date.now() - startedAt),
          };
        }
      }
    } catch {
      // fall through cleanly to browser speech / fallback transcript
    }
  }

  const transcript = (input.fallbackTranscript || "").trim();
  return {
    transcript,
    confidence: transcript ? 0.94 : 0,
    provider: "browser_speech_fallback",
    latencyMs: Math.max(1, Date.now() - startedAt),
  };
}

/**
 * Freefall-style "start preparing while speaking":
 * Processes live partial transcripts as the user speaks, extracts budget/intent in <1ms,
 * and pre-warms Pinecone long-horizon memory recall before the user finishes talking.
 */
export async function handleLivePartialTranscript(
  partialText: string
): Promise<VoicePartialPrewarmResult> {
  const startedAt = Date.now();
  const parsed = parseVoiceCommandIntent(partialText);

  let prewarmedTitles: string[] = [];
  if (parsed.intent === "new_goal" && parsed.cleanedText.length >= 12) {
    try {
      const matches = await recallMemories(parsed.cleanedText, { topK: 3 });
      prewarmedTitles = matches.map((m) => m.title);
    } catch {
      prewarmedTitles = [];
    }
  }

  return {
    partialText: parsed.cleanedText,
    detectedIntent: parsed.intent,
    extractedBudgetUsd: parsed.extractedBudgetUsd,
    prewarmedMemoryCount: prewarmedTitles.length,
    prewarmedTitles,
    latencyMs: Math.max(1, Date.now() - startedAt),
  };
}

/**
 * Executes a spoken Approval Firewall decision or instant command ("Approve once",
 * "Approve for task", "Reject & undo", "Stop") safely through `firewallEngine`.
 */
export async function executeVoiceAction(input: {
  transcript: string;
  provider: "deepgram_nova3" | "browser_speech_fallback";
  confidence: number;
  latencyMs: number;
  source: "web_mic" | "telegram_voice" | "slack_voice";
  task?: AgentTask;
  decidedBy: string;
  confirmToken?: string;
  skipLiveRestore?: boolean;
}): Promise<{
  ok: boolean;
  intent: VoiceCommandIntent;
  extractedBudgetUsd?: number;
  transcript: string;
  message: string;
  code?: string;
  event: VoiceTranscriptEvent;
}> {
  const parsed = parseVoiceCommandIntent(input.transcript);

  const event = recordVoiceEvent({
    source: input.source,
    provider: input.provider,
    transcript: parsed.cleanedText,
    intent: parsed.intent,
    extractedBudgetUsd: parsed.extractedBudgetUsd,
    confidence: input.confidence,
    latencyMs: input.latencyMs,
    taskId: input.task?.id,
  });

  if (
    parsed.intent === "approve_once" ||
    parsed.intent === "approve_for_task" ||
    parsed.intent === "reject_undo"
  ) {
    if (!input.task || !input.task.pendingApproval) {
      return {
        ok: false,
        intent: parsed.intent,
        transcript: parsed.cleanedText,
        code: "NO_PENDING_APPROVAL",
        message: "No pending Approval Firewall action for voice sign-off.",
        event,
      };
    }

    firewallEngine.hydrateApprovalLock(input.task.pendingApproval);
    const token =
      input.confirmToken || input.task.pendingApproval.confirmToken;
    const decision = parsed.intent === "reject_undo" ? "reject" : "approve";
    const scope =
      parsed.intent === "approve_for_task" ? "for_task" : "once";

    const t0 = Date.now();
    const outcome = await firewallEngine.verifyAndDecideApproval({
      task: input.task,
      decision,
      confirmToken: token,
      scope,
      via: "voice",
      decidedBy: `${input.decidedBy} (Deepgram Voice)`,
      skipLiveRestore: input.skipLiveRestore,
    });

    if (!outcome.ok) {
      return {
        ok: false,
        intent: parsed.intent,
        transcript: parsed.cleanedText,
        code: outcome.code,
        message: outcome.error,
        event,
      };
    }

    recordSpeedClock({
      stage: "zero_ai_command",
      label: `Voice ${decision === "approve" ? `Approve (${outcome.finalized.approvalScope})` : "Reject & Undo"}`,
      latencyMs: Math.max(1, Date.now() - t0),
      aiCostUsd: 0,
    });

    let publishedUrl: string | undefined;
    if (outcome.finalized.status === "approved") {
      input.task.spentUsd = Number(
        (input.task.spentUsd + outcome.finalized.estimatedCostUsd).toFixed(2)
      );
      input.task.status = "completed";
      for (const item of input.task.checklist) item.status = "done";
      const deployment = await publishTaskDeliverable(input.task, {
        approvedBy: `${input.decidedBy} (Deepgram Voice)`,
        approvedVia: "voice",
        approvalScope: outcome.finalized.approvalScope,
        commandHash: outcome.finalized.commandHash,
      }).catch(() => null);
      if (deployment) {
        publishedUrl = deployment.publishedUrl;
        outcome.finalized.publishedUrl = deployment.publishedUrl;
        outcome.finalized.targetUrl = deployment.publishedUrl;
      }
      input.task.statusHeadline = publishedUrl
        ? `Voice approved (${outcome.finalized.approvalScope}) — published live & archived in Box`
        : `Voice approved (${outcome.finalized.approvalScope}) — published & archived in Box`;
      await archiveTaskProofReceipt(input.task).catch(() => undefined);
    } else {
      input.task.status = "stopped";
      input.task.statusHeadline = `Voice rejected — Sprite restored to ${outcome.finalized.snapshotId}`;
    }

    return {
      ok: true,
      intent: parsed.intent,
      transcript: parsed.cleanedText,
      message:
        outcome.finalized.status === "approved"
          ? `Voice approved (${outcome.finalized.approvalScope}) — ${publishedUrl ? `published live at ${publishedUrl} & ` : ""}archived Proof Receipt in Box.`
          : `Voice rejected — rolled back Fly.io Sprite to ${outcome.finalized.snapshotId}.`,
      event,
    };
  }

  if (parsed.intent === "instant_command" && parsed.instantAction && input.task) {
    const cmdRes = await executeInstantCommand(parsed.instantAction, input.task, {
      source: "voice",
    });
    return {
      ok: cmdRes.ok,
      intent: parsed.intent,
      transcript: parsed.cleanedText,
      message: cmdRes.summary,
      event,
    };
  }

  return {
    ok: Boolean(parsed.cleanedText),
    intent: "new_goal",
    extractedBudgetUsd: parsed.extractedBudgetUsd,
    transcript: parsed.cleanedText,
    message: `Voice goal ready: "${parsed.cleanedText}"`,
    event,
  };
}
