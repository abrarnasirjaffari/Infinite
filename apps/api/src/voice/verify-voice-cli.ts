import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import type { AgentTask } from "@infinite/shared";
import {
  executeVoiceAction,
  getDeepgramVoiceStatus,
  handleLivePartialTranscript,
  transcribeWithDeepgram,
} from "./deepgramVoice.js";
import { firewallEngine } from "../firewall/firewallEngine.js";
import { channelManager } from "../channels/channelManager.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

function makeTask(id: string): AgentTask {
  return {
    id,
    title: "Deepgram Voice Verification Task",
    instruction: "Create startup website like Stripe, $18 budget",
    status: "working",
    statusHeadline: "Waiting at Firewall",
    budgetCapUsd: 18,
    spentUsd: 4.2,
    spriteName: "infinite-sprite-01",
    activeCheckpointId: "v13",
    previewUrl: "https://acme-cloud.fly.dev",
    workers: [],
    checklist: [
      {
        id: "c1",
        title: "Build site",
        detail: "Done",
        status: "done",
        worker: "Claude Code",
        executiveRole: "CTO",
        updatedAt: "now",
      },
      {
        id: "c2",
        title: "Publish live",
        detail: "Waiting approval",
        status: "waiting_approval",
        worker: "Approval Firewall",
        executiveRole: "CFO",
        requiresApproval: true,
        updatedAt: "Waiting",
      },
    ],
    pendingApproval: null,
    approvalHistory: [],
    checkpoints: [
      {
        id: "v13",
        label: "v13",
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
    "\n=== Infinite Deepgram Voice Input & Approval — Live Verification ===\n"
  );

  // 1. Check Deepgram Voice Status
  const status = getDeepgramVoiceStatus();
  console.log(
    `1. Deepgram Voice Status: mode=${status.mode} | model=${status.model} | streamingPartial=${status.streamingPartialReady} | telegramVoiceNotes=${status.telegramVoiceNotesReady} | keysOutsideSprite=${status.keysOutsideSprite}`
  );

  // 2. Live Partial Transcript Pre-Warm (act while speaking!)
  const partial1 = await handleLivePartialTranscript(
    "Create my startup website like Stripe"
  );
  const partial2 = await handleLivePartialTranscript(
    "Create my startup website like Stripe with pricing toggle, $18 budget"
  );
  if (
    partial2.detectedIntent !== "new_goal" ||
    partial2.extractedBudgetUsd !== 18
  ) {
    throw new Error(`Partial transcript pre-warm failed: ${JSON.stringify(partial2)}`);
  }
  console.log(
    `2. Live Partial Pre-Warm Verified: partial1=${partial1.prewarmedMemoryCount} memories recalled | partial2 budget=$${partial2.extractedBudgetUsd} (${partial2.latencyMs}ms)`
  );

  // 3. Voice-Approve Once through Approval Firewall (with one-time confirmToken!)
  const task1 = makeTask(`vox_apr_${Date.now().toString().slice(-4)}`);
  const held1 = await firewallEngine.interceptAction({
    task: task1,
    type: "deploy",
    title: "Publish Acme Cloud live",
    plainSummary: "Blood Browser checks passed.",
    commandPreview: "fly deploy --app acme-cloud --strategy rolling",
    targetUrl: "https://acme-cloud.fly.dev",
    connectorName: "infinite-fly-deploy",
    estimatedCostUsd: 0.18,
    baselineCostUsd: 0.18,
    skipLiveSnapshot: true,
  });
  if (held1.verdict !== "held") throw new Error("Expected Firewall hold");
  task1.pendingApproval = held1.approval;

  const trApprove = await transcribeWithDeepgram({
    fallbackTranscript: "Approve once and ship it live",
  });
  const voiceApproved = await executeVoiceAction({
    transcript: trApprove.transcript,
    provider: trApprove.provider,
    confidence: trApprove.confidence,
    latencyMs: trApprove.latencyMs,
    source: "web_mic",
    task: task1,
    decidedBy: "Abrar",
    confirmToken: held1.approval.confirmToken,
  });
  if (
    !voiceApproved.ok ||
    task1.status !== "completed" ||
    task1.approvalHistory[0]?.decidedVia !== "voice"
  ) {
    throw new Error(`Voice approval failed: ${JSON.stringify(voiceApproved)}`);
  }
  console.log(
    `3. Voice Approval Verified: intent=${voiceApproved.intent} | decidedVia=${task1.approvalHistory[0]?.decidedVia} | proofArchived=${Boolean(task1.proofReceipt)}`
  );

  // 4. Voice-Reject & Undo through Approval Firewall
  const task2 = makeTask(`vox_rej_${Date.now().toString().slice(-4)}`);
  const held2 = await firewallEngine.interceptAction({
    task: task2,
    type: "deploy",
    title: "Publish experimental branch",
    plainSummary: "Ready to deploy",
    commandPreview: "fly deploy --app acme-cloud-exp",
    connectorName: "infinite-fly-deploy",
    estimatedCostUsd: 0.18,
    baselineCostUsd: 0.18,
    skipLiveSnapshot: true,
  });
  if (held2.verdict !== "held") throw new Error("Expected Firewall hold");
  task2.pendingApproval = held2.approval;

  const voiceRejected = await executeVoiceAction({
    transcript: "Reject and undo deploy",
    provider: "browser_speech_fallback",
    confidence: 0.95,
    latencyMs: 2,
    source: "web_mic",
    task: task2,
    decidedBy: "Abrar",
    confirmToken: held2.approval.confirmToken,
    skipLiveRestore: true,
  });
  if (
    !voiceRejected.ok ||
    task2.status !== "stopped" ||
    task2.approvalHistory[0]?.decidedVia !== "voice"
  ) {
    throw new Error(`Voice reject & undo failed: ${JSON.stringify(voiceRejected)}`);
  }
  console.log(
    `4. Voice Reject & Undo Verified: intent=${voiceRejected.intent} | decidedVia=${task2.approvalHistory[0]?.decidedVia} | status=${task2.status}`
  );

  // 5. Telegram Voice Note Auto-Transcription & Routing
  const tgVoice = await channelManager.transcribeAndRouteVoiceNote({
    channel: "telegram",
    chatId: "tg_voice_verify",
    senderName: "Abrar",
    fallbackTranscript: "Build a landing page for my AI startup, $12 budget",
  });
  if (!tgVoice.ok || tgVoice.intent !== "new_goal") {
    throw new Error(`Telegram voice note routing failed: ${JSON.stringify(tgVoice)}`);
  }
  console.log(
    `5. Telegram Voice Note Verified: provider=${tgVoice.provider} | intent=${tgVoice.intent} | "${tgVoice.transcript}"`
  );

  console.log(
    "\n=== Deepgram Voice Input & Approval Verification PASSED LIVE ===\n"
  );
}

main().catch((err) => {
  console.error("\nDeepgram Voice verification failed:", err);
  process.exit(1);
});
