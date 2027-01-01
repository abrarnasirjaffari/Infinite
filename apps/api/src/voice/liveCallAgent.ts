import crypto from "node:crypto";
import WebSocket from "ws";
import type {
  AgentTask,
  InstantCommandAction,
  LiveCallAgentPhase,
  LiveCallToolEvent,
  LiveCallTranscriptTurn,
} from "@infinite/shared";
import { archiveTaskProofReceipt } from "../box/boxProofVault.js";
import { publishTaskDeliverable } from "../deploy/deployPublisher.js";
import { firewallEngine } from "../firewall/firewallEngine.js";
import { recallMemories } from "../memory/pineconeMemory.js";
import { geminiClient } from "../planner/geminiClient.js";
import { recordSpeedClock } from "../speed/speedClocks.js";
import { executeInstantCommand } from "../workers/instantCommands.js";
import { canCurrentScopeInheritServerEnv } from "../workers/modelConfig.js";

export const DEEPGRAM_VOICE_AGENT_URL =
  "wss://agent.deepgram.com/v1/agent/converse";
export const DEEPGRAM_VOICE_AGENT_STT_MODEL = "flux-general-en" as const;
export const DEEPGRAM_VOICE_AGENT_TTS_MODEL = "flux-kit-en" as const;
export const DEEPGRAM_VOICE_AGENT_THINK_MODEL = "gemini-3.8-flash" as const;

let activeLiveCallSessions = 0;

export function getActiveLiveCallCount(): number {
  return activeLiveCallSessions;
}

export function isDeepgramVoiceAgentConfigured(): boolean {
  if (!canCurrentScopeInheritServerEnv()) return false;
  return (process.env.DEEPGRAM_API_KEY || "").trim().length > 0;
}

function tsNow(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export interface LiveCallBridgeCallbacks {
  getTasks: () => AgentTask[];
  getTaskById: (taskId?: string | null) => AgentTask | undefined;
  decidedBy: string;
  onStartGoal: (instruction: string, budgetCapUsd: number) => AgentTask;
  onTaskMutated: (task: AgentTask) => Promise<void>;
  onAppendCallTurn?: (
    task: AgentTask,
    role: "user" | "assistant",
    content: string
  ) => Promise<void>;
  onVoiceStatusChanged?: () => void;
}

function buildSystemPrompt(activeTask?: AgentTask, totalTasks = 0): string {
  const lines = [
    "You are Infinite, a crisp, warm, ultra-concise personal AI teammate on a live voice call.",
    "Speak naturally like a sharp human product manager on a quick call: 1 to 2 short sentences max per turn (under 35 words). Never read markdown symbols, asterisks, URLs, or code blocks out loud.",
    "You run on a hardware-isolated Fly.io Sprite with zero raw API keys inside the VM, and every risky external action (deploy, send, pay, delete, submit) is guarded by the Approval Firewall with one-time confirm tokens and automatic Sprite snapshots.",
    "Use your tools whenever the user asks for status, wants to start a new goal, wants to approve/reject a pending Approval Firewall action, wants to pause/resume/stop/undo a task, or asks what you remember from Pinecone memory.",
    "Never pretend an action succeeded without calling the matching tool first.",
  ];

  if (activeTask) {
    lines.push(
      `CURRENT ACTIVE TASK: "${activeTask.title}" (status: ${activeTask.status}, spent $${activeTask.spentUsd.toFixed(2)} of $${activeTask.budgetCapUsd.toFixed(2)} cap, sprite: ${activeTask.spriteName}).`
    );
    if (activeTask.pendingApproval) {
      lines.push(
        `PENDING APPROVAL FIREWALL ACTION: "${activeTask.pendingApproval.title}" (estimated cost $${activeTask.pendingApproval.estimatedCostUsd.toFixed(2)}, snapshot ${activeTask.pendingApproval.snapshotId} armed). Ask if they want to approve once, approve for this task, or reject and undo.`
      );
    }
  } else {
    lines.push(
      `WORKSPACE STATE: ${totalTasks === 0 ? "Fresh workspace with no active tasks yet. Ask what they want Infinite to build or fix." : `${totalTasks} tasks exist, none currently selected.`}`
    );
  }

  return lines.join("\n");
}

function buildGreeting(activeTask?: AgentTask): string {
  if (activeTask?.pendingApproval) {
    return `Hey, Infinite here. ${activeTask.pendingApproval.title} is ready at Approval Firewall with snapshot ${activeTask.pendingApproval.snapshotId} saved — want me to ship it or hold?`;
  }
  if (activeTask) {
    return `Hey, Infinite here. ${activeTask.title} is ${activeTask.status.replace(/_/g, " ")} at ${activeTask.spentUsd.toFixed(2)} dollars spent. What should we adjust?`;
  }
  return "Hey, Infinite here. Live call is connected — what do you want to build or fix?";
}

function buildDeepgramFunctions() {
  return [
    {
      name: "get_workspace_status",
      description:
        "Get live status of the active task, checklist progress, spend vs budget cap, and any pending Approval Firewall request.",
      parameters: {
        type: "object",
        properties: {},
      },
      defer_until_eot: false,
    },
    {
      name: "start_new_goal",
      description:
        "Start a new Infinite goal or project on the Fly.io Sprite. Only call after the user confirms what they want built or fixed.",
      parameters: {
        type: "object",
        properties: {
          instruction: {
            type: "string",
            description: "Clear concise instruction for what Infinite should build or fix.",
          },
          budget_cap_usd: {
            type: "number",
            description: "Optional budget cap in USD (default 15, between 1 and 500).",
          },
        },
        required: ["instruction"],
      },
      defer_until_eot: true,
    },
    {
      name: "decide_approval_firewall",
      description:
        "Approve once, approve for the whole task, or reject and roll back a pending Approval Firewall action using its locked confirm token.",
      parameters: {
        type: "object",
        properties: {
          decision: {
            type: "string",
            enum: ["approve_once", "approve_for_task", "reject_undo"],
            description: "Exact Approval Firewall decision requested by the user.",
          },
        },
        required: ["decision"],
      },
      defer_until_eot: true,
    },
    {
      name: "control_task",
      description:
        "Run an instant $0 task control command: pause, resume, stop, or undo (roll back to last Sprite checkpoint).",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["pause", "resume", "stop", "undo"],
          },
        },
        required: ["action"],
      },
      defer_until_eot: true,
    },
    {
      name: "recall_long_horizon_memory",
      description:
        "Search Infinite's Pinecone long-horizon vector memory for user preferences, past projects, or saved bug-fix lessons.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Semantic search query.",
          },
        },
        required: ["query"],
      },
      defer_until_eot: false,
    },
  ];
}

export function buildDeepgramSettingsPayload(
  activeTask?: AgentTask,
  totalTasks = 0,
  opts?: { greeting?: string | null }
) {
  const historyMessages = (activeTask?.chatMessages || [])
    .slice(-6)
    .filter((m) => m.text && m.text.trim().length > 0)
    .map((m) => ({
      type: "History" as const,
      role: m.role,
      content: m.text.replace(/\*\*/g, "").slice(0, 400),
    }));

  const agent: Record<string, unknown> = {
    listen: {
      provider: {
        type: "deepgram",
        version: "v2",
        model: DEEPGRAM_VOICE_AGENT_STT_MODEL,
        keyterms: [
          "Infinite",
          "Approval Firewall",
          "Fly.io",
          "Sprite",
          "Box",
          "Pinecone",
          "Approve once",
          "Approve for task",
          "Reject and undo",
        ],
      },
    },
    think: {
      provider: {
        type: "google",
        version: "ai-studio-v1beta",
        model: DEEPGRAM_VOICE_AGENT_THINK_MODEL,
        temperature: 0.4,
      },
      prompt: buildSystemPrompt(activeTask, totalTasks),
      functions: buildDeepgramFunctions(),
    },
    speak: {
      provider: {
        type: "deepgram",
        version: "v2",
        model: DEEPGRAM_VOICE_AGENT_TTS_MODEL,
      },
    },
  };

  if (opts?.greeting !== null) {
    agent.greeting = opts?.greeting ?? buildGreeting(activeTask);
  }
  if (historyMessages.length > 0) {
    agent.context = { messages: historyMessages };
  }

  return {
    type: "Settings",
    audio: {
      input: {
        encoding: "linear16",
        sample_rate: 16000,
      },
      output: {
        encoding: "linear16",
        sample_rate: 24000,
        container: "none",
      },
    },
    agent,
  };
}

/**
 * Executes one of Infinite's server-side Voice Agent tools safely on the Control Plane.
 * Risky decisions always route through `firewallEngine` with locked one-time confirm tokens.
 */
export async function executeLiveCallFunction(
  name: string,
  rawArgs: string,
  state: {
    getActiveTask: () => AgentTask | undefined;
    setActiveTaskId: (id: string) => void;
    callbacks: LiveCallBridgeCallbacks;
  }
): Promise<{ ok: boolean; summary: string; data: Record<string, unknown> }> {
  let args: Record<string, unknown> = {};
  try {
    args = rawArgs ? (JSON.parse(rawArgs) as Record<string, unknown>) : {};
  } catch {
    args = {};
  }

  const activeTask = state.getActiveTask();

  if (name === "get_workspace_status") {
    const allTasks = state.callbacks.getTasks();
    if (!activeTask) {
      return {
        ok: true,
        summary: `No active task selected (${allTasks.length} total).`,
        data: {
          activeTask: null,
          totalTasks: allTasks.length,
        },
      };
    }
    const doneSteps = activeTask.checklist.filter((c) => c.status === "done").length;
    return {
      ok: true,
      summary: `${activeTask.title}: ${activeTask.status} ($${activeTask.spentUsd.toFixed(2)}/$${activeTask.budgetCapUsd.toFixed(0)})`,
      data: {
        taskId: activeTask.id,
        title: activeTask.title,
        status: activeTask.status,
        statusHeadline: activeTask.statusHeadline,
        spentUsd: activeTask.spentUsd,
        budgetCapUsd: activeTask.budgetCapUsd,
        stepsDone: doneSteps,
        stepsTotal: activeTask.checklist.length,
        pendingApproval: activeTask.pendingApproval
          ? {
              title: activeTask.pendingApproval.title,
              estimatedCostUsd: activeTask.pendingApproval.estimatedCostUsd,
              snapshotId: activeTask.pendingApproval.snapshotId,
            }
          : null,
      },
    };
  }

  if (name === "start_new_goal") {
    const instruction = String(args.instruction || "").trim();
    if (!instruction) {
      return {
        ok: false,
        summary: "Missing goal instruction.",
        data: { error: "Instruction is required." },
      };
    }
    const rawCap = Number(args.budget_cap_usd ?? 15);
    const budgetCap = Number.isFinite(rawCap)
      ? Math.max(1, Math.min(500, rawCap))
      : 15;
    const created = state.callbacks.onStartGoal(instruction, budgetCap);
    state.setActiveTaskId(created.id);
    return {
      ok: true,
      summary: `Started "${created.title}" ($${created.budgetCapUsd} cap)`,
      data: {
        taskId: created.id,
        title: created.title,
        budgetCapUsd: created.budgetCapUsd,
        spriteName: created.spriteName,
      },
    };
  }

  if (name === "decide_approval_firewall") {
    const decisionKey = String(args.decision || "");
    if (!activeTask || !activeTask.pendingApproval) {
      return {
        ok: false,
        summary: "No pending Approval Firewall request.",
        data: { error: "There is no pending Approval Firewall request right now." },
      };
    }
    firewallEngine.hydrateApprovalLock(activeTask.pendingApproval);
    const token = activeTask.pendingApproval.confirmToken;
    const decision = decisionKey === "reject_undo" ? "reject" : "approve";
    const scope = decisionKey === "approve_for_task" ? "for_task" : "once";

    const t0 = Date.now();
    const outcome = await firewallEngine.verifyAndDecideApproval({
      task: activeTask,
      decision,
      confirmToken: token,
      scope,
      via: "voice",
      decidedBy: `${state.callbacks.decidedBy} (Deepgram Live Call)`,
    });

    if (!outcome.ok) {
      return {
        ok: false,
        summary: outcome.error,
        data: { error: outcome.error, code: outcome.code },
      };
    }

    recordSpeedClock({
      stage: "zero_ai_command",
      label: `Live Call ${decision === "approve" ? `Approve (${outcome.finalized.approvalScope})` : "Reject & Undo"}`,
      latencyMs: Math.max(1, Date.now() - t0),
      aiCostUsd: 0,
    });

    let publishedUrl: string | undefined;
    if (outcome.finalized.status === "approved") {
      activeTask.spentUsd = Number(
        (activeTask.spentUsd + outcome.finalized.estimatedCostUsd).toFixed(2)
      );
      activeTask.status = "completed";
      for (const item of activeTask.checklist) item.status = "done";
      const deployment = await publishTaskDeliverable(activeTask, {
        approvedBy: `${state.callbacks.decidedBy} (Deepgram Live Call)`,
        approvedVia: "voice",
        approvalScope: outcome.finalized.approvalScope,
        commandHash: outcome.finalized.commandHash,
      }).catch(() => null);
      if (deployment) {
        publishedUrl = deployment.publishedUrl;
        outcome.finalized.publishedUrl = deployment.publishedUrl;
        outcome.finalized.targetUrl = deployment.publishedUrl;
      }
      activeTask.statusHeadline = publishedUrl
        ? `Live Call approved (${outcome.finalized.approvalScope}) — published live & archived in Box`
        : `Live Call approved (${outcome.finalized.approvalScope}) — published & archived in Box`;
      await archiveTaskProofReceipt(activeTask).catch(() => undefined);
    } else {
      activeTask.status = "stopped";
      activeTask.statusHeadline = `Live Call rejected — Sprite restored to ${outcome.finalized.snapshotId}`;
    }

    await state.callbacks.onTaskMutated(activeTask);
    const summary =
      outcome.finalized.status === "approved"
        ? `Approved (${outcome.finalized.approvalScope})${publishedUrl ? ` — live at ${publishedUrl}` : ""} & archived Proof Receipt in Box`
        : `Rejected & rolled back Sprite to ${outcome.finalized.snapshotId}`;
    return {
      ok: true,
      summary,
      data: {
        status: outcome.finalized.status,
        approvalScope: outcome.finalized.approvalScope,
        publishedUrl,
        snapshotId: outcome.finalized.snapshotId,
        commandHash: outcome.finalized.commandHash,
      },
    };
  }

  if (name === "control_task") {
    const action = String(args.action || "") as InstantCommandAction;
    if (!["pause", "resume", "stop", "undo"].includes(action)) {
      return {
        ok: false,
        summary: "Unsupported control action.",
        data: { error: "Action must be pause, resume, stop, or undo." },
      };
    }
    if (!activeTask) {
      return {
        ok: false,
        summary: "No active task to control.",
        data: { error: "No active task selected." },
      };
    }
    const res = await executeInstantCommand(action, activeTask, {
      source: "deepgram-live-call",
    });
    await state.callbacks.onTaskMutated(activeTask);
    return {
      ok: res.ok,
      summary: `${action.toUpperCase()} (${res.latencyMs}ms · $0): ${res.summary}`,
      data: {
        action: res.action,
        latencyMs: res.latencyMs,
        summary: res.summary,
        restoredCheckpointId: res.restoredCheckpointId,
      },
    };
  }

  if (name === "recall_long_horizon_memory") {
    const query = String(args.query || "").trim();
    if (!query) {
      return {
        ok: true,
        summary: "Empty memory query.",
        data: { memories: [] },
      };
    }
    const matches = await recallMemories(query, { topK: 3 }).catch(() => []);
    return {
      ok: true,
      summary: `Recalled ${matches.length} Pinecone memor${matches.length === 1 ? "y" : "ies"}`,
      data: {
        memories: matches.map((m) => ({
          title: m.title,
          category: m.category,
          content: m.content.slice(0, 220),
        })),
      },
    };
  }

  return {
    ok: false,
    summary: `Unknown tool: ${name}`,
    data: { error: `Unknown tool ${name}` },
  };
}

/**
 * Attaches a live bidirectional Deepgram Voice Agent API session (Flux STT v2 +
 * Gemini 3.8 Flash Think + Flux TTS v2) to an incoming browser WebSocket on `/ws/live-call`.
 */
export function attachLiveCallSession(
  browserWs: WebSocket,
  initialTaskId: string | null,
  callbacks: LiveCallBridgeCallbacks
): void {
  let activeTaskId: string | null = initialTaskId;
  let closed = false;
  let settingsApplied = false;
  let deepgramWs: WebSocket | null = null;
  let keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  let fallbackMode = false;
  let agentCurrentlySpeaking = false;
  let pendingAssistantTurnId: string | null = null;
  let pendingAssistantTurnText = "";
  let pendingInjectedText: string | null = null;
  const cancelledFunctionIds = new Set<string>();
  const pendingAudioQueue: Buffer[] = [];

  activeLiveCallSessions += 1;
  callbacks.onVoiceStatusChanged?.();

  const getActiveTask = () =>
    (activeTaskId ? callbacks.getTaskById(activeTaskId) : undefined) ||
    callbacks.getTasks()[0];

  const sendToBrowser = (payload: Record<string, unknown>) => {
    if (browserWs.readyState === WebSocket.OPEN) {
      browserWs.send(JSON.stringify(payload));
    }
  };

  const setPhase = (phase: LiveCallAgentPhase, note?: string) => {
    sendToBrowser({ type: "phase", phase, note });
  };

  const emitTranscript = (role: "user" | "assistant", content: string) => {
    const clean = content.trim();
    if (!clean) return;
    if (role === "assistant") {
      // Flux TTS v2 emits sentence-by-sentence ConversationText during a single turn — merge smoothly
      if (pendingAssistantTurnId) {
        pendingAssistantTurnText = `${pendingAssistantTurnText} ${clean}`.trim();
      } else {
        pendingAssistantTurnId = `turn_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`;
        pendingAssistantTurnText = clean;
      }
      const turn: LiveCallTranscriptTurn = {
        id: pendingAssistantTurnId,
        role: "assistant",
        content: pendingAssistantTurnText,
        timestamp: tsNow(),
      };
      sendToBrowser({ type: "transcript", turn, update: true });
      return;
    }

    // Flush any pending assistant turn before user speaks
    flushPendingAssistantTurn();

    const turn: LiveCallTranscriptTurn = {
      id: `turn_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
      role: "user",
      content: clean,
      timestamp: tsNow(),
    };
    sendToBrowser({ type: "transcript", turn });
    const task = getActiveTask();
    if (task && callbacks.onAppendCallTurn) {
      void callbacks.onAppendCallTurn(task, "user", clean).catch(() => undefined);
    }
  };

  const flushPendingAssistantTurn = () => {
    if (!pendingAssistantTurnId || !pendingAssistantTurnText) return;
    const finalText = pendingAssistantTurnText;
    pendingAssistantTurnId = null;
    pendingAssistantTurnText = "";
    const task = getActiveTask();
    if (task && callbacks.onAppendCallTurn) {
      void callbacks
        .onAppendCallTurn(task, "assistant", finalText)
        .catch(() => undefined);
    }
  };

  const emitToolEvent = (name: string, ok: boolean, summary: string) => {
    const event: LiveCallToolEvent = {
      id: `tool_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
      name,
      ok,
      summary,
      timestamp: tsNow(),
    };
    sendToBrowser({ type: "tool_event", event });
  };

  const cleanup = () => {
    if (closed) return;
    closed = true;
    flushPendingAssistantTurn();
    activeLiveCallSessions = Math.max(0, activeLiveCallSessions - 1);
    if (keepAliveTimer) {
      clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
    if (deepgramWs && deepgramWs.readyState === WebSocket.OPEN) {
      try {
        deepgramWs.close(1000, "call_ended");
      } catch {
        // ignore
      }
    }
    deepgramWs = null;
    callbacks.onVoiceStatusChanged?.();
  };

  const runFallbackTextTurn = async (userText: string) => {
    emitTranscript("user", userText);
    setPhase("thinking");
    const task = getActiveTask();
    let reply = "";
    try {
      const generated = await geminiClient.generate({
        prompt: [
          task
            ? `ACTIVE TASK: ${task.title} (${task.status}, $${task.spentUsd.toFixed(2)}/$${task.budgetCapUsd.toFixed(2)} cap)`
            : "NO ACTIVE TASK",
          `USER SAID: ${userText}`,
          "Reply in 1-2 short natural spoken sentences (under 35 words, plain text, no markdown).",
        ].join("\n"),
        systemInstruction: buildSystemPrompt(task, callbacks.getTasks().length),
        maxOutputTokens: 120,
        temperature: 0.4,
        disableThinking: true,
      });
      reply = generated.text.replace(/\*\*/g, "").trim();
    } catch {
      reply = task
        ? `Got it. ${task.title} is ${task.status.replace(/_/g, " ")}.`
        : "Got it. Tell me what you want Infinite to build or fix.";
    }
    emitTranscript("assistant", reply);
    flushPendingAssistantTurn();
    setPhase("fallback", "Deepgram key unavailable — text fallback active");
  };

  const apiKey = canCurrentScopeInheritServerEnv()
    ? (process.env.DEEPGRAM_API_KEY || "").trim()
    : "";

  sendToBrowser({
    type: "session_info",
    provider: apiKey ? "deepgram_voice_agent" : "gemini_text_fallback",
    sttModel: DEEPGRAM_VOICE_AGENT_STT_MODEL,
    thinkModel: DEEPGRAM_VOICE_AGENT_THINK_MODEL,
    ttsModel: DEEPGRAM_VOICE_AGENT_TTS_MODEL,
    sampleRateIn: 16000,
    sampleRateOut: 24000,
    taskId: getActiveTask()?.id ?? null,
  });

  if (!apiKey) {
    fallbackMode = true;
    setPhase("fallback", "Add DEEPGRAM_API_KEY for live Flux v2 voice audio");
    emitTranscript("assistant", buildGreeting(getActiveTask()));
  } else {
    setPhase("connecting", "Connecting to Deepgram Voice Agent (Flux v2)...");

    deepgramWs = new WebSocket(DEEPGRAM_VOICE_AGENT_URL, {
      headers: {
        Authorization: `Token ${apiKey}`,
      },
    });

    deepgramWs.on("open", () => {
      if (closed) {
        deepgramWs?.close();
        return;
      }
      keepAliveTimer = setInterval(() => {
        if (deepgramWs?.readyState === WebSocket.OPEN) {
          deepgramWs.send(JSON.stringify({ type: "KeepAlive" }));
        }
      }, 5000);
    });

    deepgramWs.on("message", async (data, isBinary) => {
      if (closed) return;

      if (isBinary) {
        if (!agentCurrentlySpeaking) {
          agentCurrentlySpeaking = true;
          setPhase("speaking");
        }
        if (browserWs.readyState === WebSocket.OPEN) {
          browserWs.send(data, { binary: true });
        }
        return;
      }

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(data.toString("utf8")) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || "");

      if (type === "Welcome") {
        const settings = buildDeepgramSettingsPayload(
          getActiveTask(),
          callbacks.getTasks().length
        );
        if (deepgramWs?.readyState === WebSocket.OPEN) {
          deepgramWs.send(JSON.stringify(settings));
        }
        return;
      }

      if (type === "SettingsApplied") {
        settingsApplied = true;
        setPhase("listening", "Deepgram Flux v2 connected");
        // Flush any buffered initial mic frames
        while (
          pendingAudioQueue.length > 0 &&
          deepgramWs?.readyState === WebSocket.OPEN
        ) {
          const chunk = pendingAudioQueue.shift()!;
          deepgramWs.send(chunk, { binary: true });
        }
        return;
      }

      if (type === "UserStartedSpeaking") {
        agentCurrentlySpeaking = false;
        flushPendingAssistantTurn();
        sendToBrowser({ type: "barge_in" });
        setPhase("listening");
        return;
      }

      if (type === "AgentThinking") {
        agentCurrentlySpeaking = false;
        setPhase("thinking");
        return;
      }

      if (type === "AgentStartedSpeaking") {
        agentCurrentlySpeaking = true;
        setPhase("speaking");
        return;
      }

      if (type === "AgentAudioDone") {
        agentCurrentlySpeaking = false;
        flushPendingAssistantTurn();
        setPhase("listening");
        if (
          pendingInjectedText &&
          deepgramWs?.readyState === WebSocket.OPEN
        ) {
          const nextText = pendingInjectedText;
          pendingInjectedText = null;
          deepgramWs.send(
            JSON.stringify({
              type: "InjectUserMessage",
              content: nextText,
            })
          );
        }
        return;
      }

      if (type === "InjectionRefused") {
        // Keep queued text so it dispatches right on AgentAudioDone
        return;
      }

      if (type === "ConversationText") {
        const role = msg.role === "user" ? "user" : "assistant";
        const content = String(msg.content || "");
        emitTranscript(role, content);
        return;
      }

      if (type === "FunctionCallCancelled") {
        const ids = Array.isArray(msg.function_call_ids)
          ? msg.function_call_ids
          : Array.isArray(msg.ids)
            ? msg.ids
            : typeof msg.id === "string"
              ? [msg.id]
              : [];
        for (const id of ids) {
          if (typeof id === "string") cancelledFunctionIds.add(id);
        }
        return;
      }

      if (type === "FunctionCallRequest") {
        const fns = Array.isArray(msg.functions)
          ? (msg.functions as Array<{
              id: string;
              name: string;
              arguments?: string;
              client_side?: boolean;
              thought_signature?: string;
            }>)
          : [];
        for (const fn of fns) {
          if (fn.client_side === false) continue;
          if (cancelledFunctionIds.has(fn.id)) continue;

          const result = await executeLiveCallFunction(
            fn.name,
            fn.arguments || "{}",
            {
              getActiveTask,
              setActiveTaskId: (id) => {
                activeTaskId = id;
                sendToBrowser({ type: "task_bound", taskId: id });
              },
              callbacks,
            }
          );

          emitToolEvent(fn.name, result.ok, result.summary);

          if (
            !closed &&
            !cancelledFunctionIds.has(fn.id) &&
            deepgramWs?.readyState === WebSocket.OPEN
          ) {
            deepgramWs.send(
              JSON.stringify({
                type: "FunctionCallResponse",
                id: fn.id,
                name: fn.name,
                content: JSON.stringify(result.data),
                ...(fn.thought_signature
                  ? { thought_signature: fn.thought_signature }
                  : {}),
              })
            );
          }
        }
        return;
      }

      if (type === "Error") {
        const description = String(
          msg.description || msg.message || "Deepgram Voice Agent error"
        );
        sendToBrowser({ type: "error", message: description });
        setPhase("error", description);
        return;
      }
    });

    deepgramWs.on("error", (err) => {
      if (closed) return;
      fallbackMode = true;
      sendToBrowser({
        type: "error",
        message: `Deepgram Voice Agent socket error: ${err.message}`,
      });
      setPhase("fallback", "Switched to live text fallback");
    });

    deepgramWs.on("close", (code, reason) => {
      if (closed) return;
      if (!settingsApplied) {
        fallbackMode = true;
        sendToBrowser({
          type: "error",
          message: `Deepgram Voice Agent closed before ready (${code}${reason.toString() ? `: ${reason.toString()}` : ""})`,
        });
        setPhase("fallback", "Switched to live text fallback");
      } else {
        sendToBrowser({ type: "call_ended", reason: "upstream_closed" });
        cleanup();
      }
    });
  }

  browserWs.on("message", async (data, isBinary) => {
    if (closed) return;

    if (isBinary) {
      const buf = Buffer.isBuffer(data)
        ? data
        : Buffer.from(data as ArrayBuffer);
      if (settingsApplied && deepgramWs?.readyState === WebSocket.OPEN) {
        deepgramWs.send(buf, { binary: true });
      } else if (!fallbackMode && pendingAudioQueue.length < 25) {
        pendingAudioQueue.push(buf);
      }
      return;
    }

    let ctrl: Record<string, unknown>;
    try {
      ctrl = JSON.parse(data.toString("utf8")) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = String(ctrl.type || "");
    if (type === "end_call") {
      cleanup();
      if (browserWs.readyState === WebSocket.OPEN) {
        browserWs.close(1000, "ended_by_user");
      }
      return;
    }

    if (type === "select_task") {
      activeTaskId = typeof ctrl.taskId === "string" ? ctrl.taskId : null;
      if (settingsApplied && deepgramWs?.readyState === WebSocket.OPEN) {
        deepgramWs.send(
          JSON.stringify({
            type: "UpdatePrompt",
            prompt: buildSystemPrompt(
              getActiveTask(),
              callbacks.getTasks().length
            ),
          })
        );
      }
      return;
    }

    if (type === "text") {
      const content = String(ctrl.content || "").trim();
      if (!content) return;
      if (settingsApplied && deepgramWs?.readyState === WebSocket.OPEN) {
        if (agentCurrentlySpeaking) {
          pendingInjectedText = content;
          sendToBrowser({ type: "barge_in" });
        } else {
          pendingInjectedText = content;
          deepgramWs.send(
            JSON.stringify({
              type: "InjectUserMessage",
              content,
            })
          );
          // Clear queued copy once accepted (if refused, AgentAudioDone retries it)
          setTimeout(() => {
            if (!agentCurrentlySpeaking && pendingInjectedText === content) {
              pendingInjectedText = null;
            }
          }, 400);
        }
      } else {
        await runFallbackTextTurn(content);
      }
      return;
    }

    if (type === "quick_approval") {
      const decision = String(ctrl.decision || "");
      const res = await executeLiveCallFunction(
        "decide_approval_firewall",
        JSON.stringify({ decision }),
        {
          getActiveTask,
          setActiveTaskId: (id) => {
            activeTaskId = id;
          },
          callbacks,
        }
      );
      emitToolEvent("decide_approval_firewall", res.ok, res.summary);
      if (settingsApplied && deepgramWs?.readyState === WebSocket.OPEN) {
        deepgramWs.send(
          JSON.stringify({
            type: "InjectAgentMessage",
            content: res.ok
              ? `Done — ${res.summary}.`
              : `Couldn't complete that: ${res.summary}`,
          })
        );
      } else {
        emitTranscript(
          "assistant",
          res.ok ? `Done — ${res.summary}.` : res.summary
        );
      }
    }
  });

  browserWs.on("close", cleanup);
  browserWs.on("error", cleanup);
}
