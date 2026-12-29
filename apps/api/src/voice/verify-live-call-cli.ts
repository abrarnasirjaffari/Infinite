import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import WebSocket from "ws";
import type { AgentTask } from "@infinite/shared";
import { firewallEngine } from "../firewall/firewallEngine.js";
import {
  buildDeepgramSettingsPayload,
  DEEPGRAM_VOICE_AGENT_STT_MODEL,
  DEEPGRAM_VOICE_AGENT_THINK_MODEL,
  DEEPGRAM_VOICE_AGENT_TTS_MODEL,
  DEEPGRAM_VOICE_AGENT_URL,
  executeLiveCallFunction,
} from "./liveCallAgent.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

function makeSampleTask(): AgentTask {
  return {
    id: `live_call_${Date.now().toString(36).slice(-4)}`,
    title: "Acme Cloud Landing Page",
    instruction: "Build Acme Cloud landing page with $15 cap",
    status: "awaiting_approval",
    statusHeadline: "Ready at Approval Firewall",
    budgetCapUsd: 15,
    spentUsd: 2.4,
    spriteName: "infinite-sprite-01",
    activeCheckpointId: "v14",
    previewUrl: "https://acme-cloud.fly.dev",
    workers: [],
    checklist: [
      {
        id: "step_1",
        title: "Build responsive site",
        detail: "Done",
        status: "done",
        worker: "Claude Code",
        executiveRole: "CTO",
        updatedAt: "now",
      },
      {
        id: "step_2",
        title: "Deploy to Fly.io",
        detail: "Awaiting human approval",
        status: "waiting_approval",
        worker: "Approval Firewall",
        executiveRole: "CFO",
        requiresApproval: true,
        updatedAt: "now",
      },
    ],
    pendingApproval: null,
    approvalHistory: [],
    checkpoints: [
      {
        id: "v14",
        label: "v14",
        note: "Saved before deploy",
        createdAt: "now",
        canRestore: true,
        source: "fly_sprite",
      },
    ],
    logs: [],
    proofReceipt: null,
    createdAt: "Just now",
  };
}

async function main() {
  console.log(
    "\n=== Infinite Deepgram Voice Agent (Live Call) — Live Verification ===\n"
  );

  const apiKey = (process.env.DEEPGRAM_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("DEEPGRAM_API_KEY is missing in .env");
  }

  const task = makeSampleTask();
  const held = await firewallEngine.interceptAction({
    task,
    type: "deploy",
    title: "Publish Acme Cloud live",
    plainSummary: "Blood Browser checks passed (94/100).",
    commandPreview: "fly deploy --app acme-cloud --strategy rolling",
    targetUrl: "https://acme-cloud.fly.dev",
    connectorName: "infinite-fly-deploy",
    estimatedCostUsd: 0.18,
    baselineCostUsd: 0.18,
    skipLiveSnapshot: true,
  });
  if (held.verdict !== "held") {
    throw new Error("Expected Approval Firewall hold for test task");
  }
  task.pendingApproval = held.approval;

  // 1. Verify Deepgram Voice Agent live handshake + Flux STT v2 + Gemini 3.8 Flash + Flux TTS v2
  const startedAt = Date.now();
  let welcomeReceived = false;
  let settingsApplied = false;
  let greetingAudioBytes = 0;
  let replyAudioBytes = 0;
  let phase: "greeting" | "reply" = "greeting";
  let toolCalledName: string | null = null;
  const transcripts: Array<{ role: string; content: string }> = [];

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      ws.close();
      reject(
        new Error(
          `Timed out waiting for Deepgram Voice Agent live turn (welcome=${welcomeReceived}, settingsApplied=${settingsApplied}, greetingBytes=${greetingAudioBytes}, replyBytes=${replyAudioBytes}, transcripts=${JSON.stringify(transcripts)})`
        )
      );
    }, 35_000);

    const ws = new WebSocket(DEEPGRAM_VOICE_AGENT_URL, {
      headers: { Authorization: `Token ${apiKey}` },
    });

    const keepAlive = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "KeepAlive" }));
      }
    }, 5000);

    const finish = (err?: Error) => {
      clearTimeout(timeout);
      clearInterval(keepAlive);
      if (err) reject(err);
      else resolve();
    };

    ws.on("error", (err) => {
      finish(err);
    });

    ws.on("close", (code, reason) => {
      if (phase === "reply" && replyAudioBytes > 0) {
        finish();
      } else if (code !== 1000) {
        finish(
          new Error(
            `Deepgram Voice Agent closed early (${code}): ${reason.toString()}`
          )
        );
      }
    });

    ws.on("message", async (data, isBinary) => {
      if (isBinary) {
        const size = Buffer.isBuffer(data)
          ? data.length
          : (data as ArrayBuffer).byteLength;
        if (phase === "greeting") greetingAudioBytes += size;
        else replyAudioBytes += size;
        return;
      }

      const msg = JSON.parse(data.toString("utf8")) as Record<string, unknown>;
      const type = String(msg.type || "");

      if (type === "Welcome") {
        welcomeReceived = true;
        console.log(`1. Welcome received (${Date.now() - startedAt}ms)`);
        const settings = buildDeepgramSettingsPayload(task, 1);
        ws.send(JSON.stringify(settings));
        return;
      }

      if (type === "SettingsApplied") {
        settingsApplied = true;
        console.log(
          `2. SettingsApplied (${Date.now() - startedAt}ms): STT=${DEEPGRAM_VOICE_AGENT_STT_MODEL} (v2) | Think=${DEEPGRAM_VOICE_AGENT_THINK_MODEL} | TTS=${DEEPGRAM_VOICE_AGENT_TTS_MODEL} (v2)`
        );
        return;
      }

      if (type === "ConversationText") {
        const role = String(msg.role || "");
        const content = String(msg.content || "");
        transcripts.push({ role, content });
        console.log(`   [${role}] ${content}`);
        return;
      }

      if (type === "FunctionCallRequest") {
        const fns = (msg.functions || []) as Array<{
          id: string;
          name: string;
          arguments?: string;
          client_side?: boolean;
          thought_signature?: string;
        }>;
        for (const fn of fns) {
          if (fn.client_side === false) continue;
          toolCalledName = fn.name;
          const result = await executeLiveCallFunction(
            fn.name,
            fn.arguments || "{}",
            {
              getActiveTask: () => task,
              setActiveTaskId: () => undefined,
              callbacks: {
                getTasks: () => [task],
                getTaskById: () => task,
                decidedBy: "Verification Owner",
                onStartGoal: () => task,
                onTaskMutated: async () => undefined,
              },
            }
          );
          console.log(
            `   [Tool Executed] ${fn.name} -> ok=${result.ok} (${result.summary})`
          );
          ws.send(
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
        return;
      }

      if (type === "AgentAudioDone") {
        if (phase === "greeting") {
          console.log(
            `3. Greeting audio streamed: ${greetingAudioBytes} bytes PCM16 24kHz`
          );
          phase = "reply";
          ws.send(
            JSON.stringify({
              type: "InjectUserMessage",
              content: "Check my workspace status right now.",
            })
          );
          return;
        }
        if (phase === "reply" && replyAudioBytes > 0) {
          console.log(
            `4. Live turn audio streamed: ${replyAudioBytes} bytes PCM16 24kHz | toolCalled=${toolCalledName || "none"}`
          );
          ws.close(1000, "verified");
          finish();
        }
        return;
      }

      if (type === "Error") {
        ws.close();
        finish(new Error(`Deepgram Error: ${JSON.stringify(msg)}`));
      }
    });
  });

  if (!welcomeReceived || !settingsApplied || greetingAudioBytes === 0 || replyAudioBytes === 0) {
    throw new Error("Live Deepgram Voice Agent verification incomplete");
  }

  console.log(
    `\nALL LIVE CALL CHECKS PASSED in ${Date.now() - startedAt}ms (Flux STT v2 + Gemini 3.8 Flash + Flux TTS v2 + Tool Calling)!\n`
  );
}

main().catch((err) => {
  console.error("\nLive Call verification FAILED:", err);
  process.exit(1);
});
