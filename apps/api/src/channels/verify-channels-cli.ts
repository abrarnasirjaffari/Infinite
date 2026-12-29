import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import type { AgentTask } from "@infinite/shared";
import {
  buildSlackApprovalCard,
  buildTelegramApprovalCard,
  channelManager,
  verifySlackSignature,
} from "./channelManager.js";
import { firewallEngine } from "../firewall/firewallEngine.js";
import crypto from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

function makeTask(id: string): AgentTask {
  return {
    id,
    title: "Telegram & Slack Channel Verification",
    instruction: "Build pricing page & verify 1-tap phone approvals.",
    status: "working",
    statusHeadline: "Building Hero & Pricing...",
    budgetCapUsd: 15,
    spentUsd: 1.2,
    spriteName: "infinite-sprite-01",
    activeCheckpointId: "v13",
    previewUrl: "https://acme-cloud.fly.dev",
    workers: [],
    checklist: [
      {
        id: "s1",
        title: "Plan layout",
        detail: "Done",
        status: "done",
        worker: "Gemini",
        executiveRole: "CEO",
        updatedAt: "now",
      },
      {
        id: "s2",
        title: "Build pricing page",
        detail: "Working",
        status: "in_progress",
        worker: "Claude Code",
        executiveRole: "CTO",
        updatedAt: "now",
      },
      {
        id: "s3",
        title: "Publish live to Fly.io",
        detail: "Waiting",
        status: "remaining",
        worker: "Approval Firewall",
        executiveRole: "CFO",
        requiresApproval: true,
        updatedAt: "next",
      },
    ],
    pendingApproval: null,
    approvalHistory: [],
    checkpoints: [],
    logs: [],
    proofReceipt: null,
    createdAt: "Just now",
  };
}

async function main() {
  console.log(
    "\n=== Infinite Telegram & Slack Channels — Live Verification ===\n"
  );

  // 1. OpenClaw-style Pairing Codes for Telegram & Slack
  const tgCode = channelManager.createPairingCode("telegram");
  const slCode = channelManager.createPairingCode("slack");
  const tgClaim = channelManager.claimPairingCode({
    channel: "telegram",
    code: tgCode.code,
    chatId: "tg_verify_chat_1",
    label: "Abrar Phone (Telegram)",
  });
  const slClaim = channelManager.claimPairingCode({
    channel: "slack",
    code: slCode.code,
    chatId: "C_VERIFY_LAUNCHES",
    label: "#launches (Slack)",
  });
  if (!tgClaim.ok || !slClaim.ok) {
    throw new Error("Failed to claim OpenClaw pairing codes!");
  }
  console.log(
    `1. OpenClaw Pairing Codes Claimed: Telegram=${tgCode.code} -> ${tgClaim.target.chatId} | Slack=${slCode.code} -> ${slClaim.target.chatId}`
  );

  // Re-claiming same code must fail
  const duplicateClaim = channelManager.claimPairingCode({
    channel: "telegram",
    code: tgCode.code,
    chatId: "attacker_chat",
  });
  if (duplicateClaim.ok) {
    throw new Error("Reused pairing code should have been rejected!");
  }

  // 2. Paperclip 1 Live-Edited Progress Message (0 chat spam across 3 updates!)
  const task = makeTask(`ch_test_${Date.now().toString().slice(-4)}`);
  const p1 = await channelManager.syncTaskProgressMessage(task);
  task.checklist[1].status = "done";
  task.spentUsd = 3.4;
  task.statusHeadline = "Quality Gate passed — preparing Firewall...";
  const p2 = await channelManager.syncTaskProgressMessage(task);
  task.status = "awaiting_approval";
  task.statusHeadline = "Waiting at Approval Firewall";
  const p3 = await channelManager.syncTaskProgressMessage(task);

  const tgMsg1 = p1.find((m) => m.chatId === "tg_verify_chat_1");
  const tgMsg3 = p3.find((m) => m.chatId === "tg_verify_chat_1");
  const slMsg1 = p1.find((m) => m.chatId === "C_VERIFY_LAUNCHES");
  const slMsg3 = p3.find((m) => m.chatId === "C_VERIFY_LAUNCHES");

  if (
    !tgMsg1 ||
    !tgMsg3 ||
    tgMsg1.messageId !== tgMsg3.messageId ||
    tgMsg3.editCount !== 2 ||
    !slMsg1 ||
    !slMsg3 ||
    slMsg1.messageId !== slMsg3.messageId ||
    slMsg3.editCount !== 2
  ) {
    throw new Error(
      `Expected 1 live-edited message (editCount=2) per channel, got tg=${JSON.stringify(tgMsg3)} sl=${JSON.stringify(slMsg3)}`
    );
  }
  console.log(
    `2. Paperclip 1 Live-Edited Message Verified (0 spam): Telegram msg=${tgMsg3.messageId} (edits=${tgMsg3.editCount}) | Slack ts=${slMsg3.messageId} (edits=${slMsg3.editCount})`
  );

  // 3. Hermes 1-Tap Approval Firewall Cards (Telegram inline_keyboard <= 64B + Slack Block Kit)
  const intercepted = await firewallEngine.interceptAction({
    task,
    type: "deploy",
    title: "Publish Acme Cloud to acme-cloud.fly.dev",
    plainSummary: "All Blood Browser desktop & mobile PNG checks passed.",
    commandPreview: "fly deploy --app acme-cloud --strategy rolling",
    targetUrl: "https://acme-cloud.fly.dev",
    connectorName: "infinite-fly-deploy",
    estimatedCostUsd: 0.18,
    baselineCostUsd: 0.18,
    skipLiveSnapshot: true,
  });
  if (intercepted.verdict !== "held" || !intercepted.approval.channelCard) {
    throw new Error("Expected Firewall hold with channelCard!");
  }
  task.pendingApproval = intercepted.approval;

  const tgCard = buildTelegramApprovalCard(intercepted.approval.channelCard);
  const slCard = buildSlackApprovalCard(intercepted.approval.channelCard);
  for (const row of tgCard.reply_markup.inline_keyboard) {
    for (const btn of row) {
      if (Buffer.byteLength(btn.callback_data, "utf8") > 64) {
        throw new Error(
          `Telegram callback_data exceeds 64-byte limit: ${btn.callback_data}`
        );
      }
    }
  }
  const sent = await channelManager.dispatchApprovalCard(
    intercepted.approval.channelCard
  );
  console.log(
    `3. Hermes 1-Tap Approval Cards Dispatched (${sent.length} targets): Telegram callback_data=${tgCard.reply_markup.inline_keyboard[0][0].callback_data} (${Buffer.byteLength(tgCard.reply_markup.inline_keyboard[0][0].callback_data)}B <= 64B) | Slack blocks=${slCard.blocks.length}`
  );

  // 4. Slack HMAC-SHA256 Webhook Signature Verification
  const rawBody = 'payload={"type":"block_actions"}';
  const ts = String(Math.floor(Date.now() / 1000));
  const testSecret = "test_slack_signing_secret_123";
  const goodSig = `v0=${crypto.createHmac("sha256", testSecret).update(`v0:${ts}:${rawBody}`).digest("hex")}`;
  if (
    !verifySlackSignature({
      rawBody,
      timestampHeader: ts,
      signatureHeader: goodSig,
      signingSecret: testSecret,
    }) ||
    verifySlackSignature({
      rawBody,
      timestampHeader: ts,
      signatureHeader: "v0=tampered",
      signingSecret: testSecret,
    })
  ) {
    throw new Error("Slack HMAC-SHA256 signature verification failed!");
  }
  console.log("4. Slack HMAC-SHA256 Signature Guard Verified (valid=PASS, tampered=BLOCK)");

  // 5. Simulate 1-Tap Telegram Approve Once -> consumes one-time token & blocks double-tap replay!
  const approvePayload = tgCard.reply_markup.inline_keyboard[0][0].callback_data;
  const tap1 = await channelManager.handleApprovalCallback({
    channel: "telegram",
    callbackData: approvePayload,
    senderName: "Abrar",
    chatId: "tg_verify_chat_1",
    tasks: [task],
  });
  const finalStatus: string = task.status;
  if (!tap1.ok || finalStatus !== "completed") {
    throw new Error(`Expected 1-tap Telegram approval to succeed: ${JSON.stringify(tap1)}`);
  }
  const tap2Replay = await channelManager.handleApprovalCallback({
    channel: "telegram",
    callbackData: approvePayload,
    senderName: "Abrar",
    chatId: "tg_verify_chat_1",
    tasks: [task],
  });
  if (tap2Replay.ok || tap2Replay.code !== "TOKEN_ALREADY_USED") {
    throw new Error(`Expected double-tap replay block, got: ${JSON.stringify(tap2Replay)}`);
  }
  console.log(
    `5. 1-Tap Phone Approval + Double-Tap Replay Defense Verified: tap1=${tap1.message} | tap2=${tap2Replay.code}`
  );

  // 6. Hermes Deepgram Voice Note Intent Routing
  const voiceApprove = await channelManager.transcribeAndRouteVoiceNote({
    channel: "telegram",
    chatId: "tg_verify_chat_1",
    senderName: "Abrar",
    fallbackTranscript: "Approve and ship it live",
  });
  const voiceGoal = await channelManager.transcribeAndRouteVoiceNote({
    channel: "telegram",
    chatId: "tg_verify_chat_1",
    senderName: "Abrar",
    fallbackTranscript: "Create a SaaS docs site with dark mode, $12 budget",
  });
  if (voiceApprove.intent !== "approve" || voiceGoal.intent !== "new_goal") {
    throw new Error("Voice note intent classification failed!");
  }
  console.log(
    `6. Hermes Voice Note Routing Verified: "${voiceApprove.transcript}" -> ${voiceApprove.intent} | "${voiceGoal.transcript}" -> ${voiceGoal.intent}`
  );

  // Clean up test targets so real Settings stays clean
  channelManager.unpairTarget(tgClaim.target.id);
  channelManager.unpairTarget(slClaim.target.id);

  const st = channelManager.getStatus();
  console.log(
    `7. Channel Status: telegram=${st.telegram.mode} | slack=${st.slack.mode} | deepgramVoiceNotesReady=${st.deepgramVoiceNotesReady} | recentEvents=${st.recentEvents.length}`
  );

  console.log(
    "\n=== Telegram & Slack Channels Verification PASSED LIVE ===\n"
  );
}

main().catch((err) => {
  console.error("\nChannel verification failed:", err);
  process.exit(1);
});
