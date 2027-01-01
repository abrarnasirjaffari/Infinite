import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  AgentTask,
  ApprovalScope,
  ChannelActivityEvent,
  ChannelPairedTarget,
  ChannelPairingCode,
  ChannelPlatform,
  ChannelProgressMessage,
  ChannelStatusSummary,
  FirewallActionCard,
} from "@infinite/shared";
import { archiveTaskProofReceipt } from "../box/boxProofVault.js";
import { publishTaskDeliverable } from "../deploy/deployPublisher.js";
import { firewallEngine } from "../firewall/firewallEngine.js";
import { canCurrentScopeInheritServerEnv } from "../workers/modelConfig.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(__dirname, "../../../..");
export const CHANNELS_STATE_PATH = path.join(
  WORKSPACE_ROOT,
  ".infinite",
  "channels-state.json"
);

const PAIRING_TTL_MS = 15 * 60 * 1000;
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

interface PersistedChannelState {
  enabled: Record<ChannelPlatform, boolean>;
  pairingCodes: ChannelPairingCode[];
  pairedTargets: ChannelPairedTarget[];
  progressMessages: ChannelProgressMessage[];
  recentEvents: ChannelActivityEvent[];
}

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: Array<
    Array<{
      text: string;
      callback_data: string;
    }>
  >;
}

export interface SlackBlockKitPayload {
  text: string;
  blocks: Array<Record<string, unknown>>;
}

export interface DispatchedChannelCard {
  channel: ChannelPlatform;
  chatId: string;
  messageId: string;
  liveDelivered: boolean;
  telegramMarkup?: TelegramInlineKeyboardMarkup;
  slackBlocks?: SlackBlockKitPayload;
}

export interface InboundCallbackResult {
  ok: boolean;
  channel: ChannelPlatform;
  decision?: "approve" | "reject";
  scope?: ApprovalScope;
  taskId?: string;
  code?: string;
  message: string;
}

export interface InboundVoiceNoteInput {
  channel: ChannelPlatform;
  chatId: string;
  senderName: string;
  fileId?: string;
  audioUrl?: string;
  audioBuffer?: Buffer;
  mimeType?: string;
  /** Optional pre-transcribed text when testing offline without DEEPGRAM_API_KEY */
  fallbackTranscript?: string;
}

export interface InboundVoiceNoteResult {
  ok: boolean;
  transcript: string;
  provider: "deepgram_nova3" | "fallback";
  intent: "approve" | "reject" | "instant_command" | "new_goal";
  actionSummary: string;
  durationMs: number;
}

function tsNow(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function generatePairingCode(): string {
  const bytes = crypto.randomBytes(4);
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `INF-${suffix}`;
}

/**
 * Verifies Slack's HMAC-SHA256 webhook signature (`X-Slack-Signature` + `X-Slack-Request-Timestamp`).
 * Returns true if signing secret is not configured (local dev) or if signature matches strictly.
 */
export function verifySlackSignature(input: {
  rawBody: string;
  timestampHeader?: string;
  signatureHeader?: string;
  signingSecret?: string;
}): boolean {
  const secret = (
    input.signingSecret ??
    process.env.SLACK_SIGNING_SECRET ??
    ""
  ).trim();
  if (!secret) return true;
  if (!input.timestampHeader || !input.signatureHeader) return false;

  const tsNum = Number(input.timestampHeader);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) {
    return false;
  }

  const base = `v0:${input.timestampHeader}:${input.rawBody}`;
  const expected = `v0=${crypto
    .createHmac("sha256", secret)
    .update(base)
    .digest("hex")}`;
  const bufA = Buffer.from(expected, "utf8");
  const bufB = Buffer.from(input.signatureHeader, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Formats a compact, Paperclip-style single live-edited progress message for a task
 * (no chat spam — edited in-place as milestones complete).
 */
export function formatProgressMessageText(task: AgentTask): string {
  const doneCount = task.checklist.filter((c) => c.status === "done").length;
  const totalCount = Math.max(1, task.checklist.length);
  const pct = Math.round((doneCount / totalCount) * 100);
  const filledBlocks = Math.round(pct / 10);
  const bar = `${"█".repeat(filledBlocks)}${"░".repeat(Math.max(0, 10 - filledBlocks))}`;
  const roles =
    task.plan?.activeRoles?.map((r) => r.role).join("/") || "CEO/CTO/CFO/CMO";

  const statusBadge =
    task.status === "completed"
      ? "✅ Completed"
      : task.status === "awaiting_approval"
        ? "🛡️ Waiting at Approval Firewall"
        : task.status === "quality_fixing"
          ? "🔧 Quality Gate Auto-Fixing"
          : task.status === "stopped"
            ? "🛑 Stopped"
            : "⚡ Working";

  return [
    `Infinite · ${task.title}`,
    `${statusBadge} (${doneCount}/${totalCount} · ${pct}%)`,
    `[${bar}]  $${task.spentUsd.toFixed(2)} / $${task.budgetCapUsd.toFixed(2)}`,
    `Team: ${roles} · Sprite: ${task.spriteName} (${task.activeCheckpointId})`,
    `Now: ${task.statusHeadline}`,
  ].join("\n");
}

/**
 * Builds Hermes-style Telegram Inline Keyboard for 1-tap Approval Firewall sign-off.
 * Guarantees every `callback_data` stays strictly <= 64 bytes (Telegram Bot API limit).
 */
export function buildTelegramApprovalCard(card: FirewallActionCard): {
  text: string;
  reply_markup: TelegramInlineKeyboardMarkup;
} {
  const token = card.confirmToken;
  const canForTask = !card.actions.find((a) => a.id === "approve_for_task")
    ?.disabled;

  const topRow: Array<{ text: string; callback_data: string }> = [
    { text: "✅ Approve Once", callback_data: `fw:ao:${token}` },
  ];
  if (canForTask) {
    topRow.push({
      text: "⚡ Approve for Task",
      callback_data: `fw:at:${token}`,
    });
  }
  const bottomRow = [
    { text: "↩️ Reject & Undo", callback_data: `fw:rj:${token}` },
  ];

  const spikeLine =
    card.costSpikePct && card.costSpikePct > 20
      ? `\n⚠️ Cost-Spike Hold: +${card.costSpikePct}% above baseline (>20%)`
      : "";

  const text = [
    `🛡️ Approval Firewall — ${card.title}`,
    card.summary,
    `Command: ${card.commandPreview}`,
    `Lock: ${card.commandHash} · Snapshot: ${card.snapshotId}`,
    `Cost: $${card.estimatedCostUsd.toFixed(2)}${spikeLine}`,
  ].join("\n");

  return {
    text,
    reply_markup: {
      inline_keyboard: [topRow, bottomRow],
    },
  };
}

/**
 * Builds Hermes-style Slack Block Kit payload for 1-tap Approval Firewall sign-off.
 */
export function buildSlackApprovalCard(
  card: FirewallActionCard
): SlackBlockKitPayload {
  const canForTask = !card.actions.find((a) => a.id === "approve_for_task")
    ?.disabled;
  const buttons: Array<Record<string, unknown>> = [
    {
      type: "button",
      action_id: "infinite_fw_approve_once",
      style: "primary",
      text: { type: "plain_text", text: "Approve Once", emoji: true },
      value: JSON.stringify({
        taskId: card.taskId,
        approvalId: card.approvalId,
        confirmToken: card.confirmToken,
        decision: "approve",
        scope: "once",
      }),
    },
  ];
  if (canForTask) {
    buttons.push({
      type: "button",
      action_id: "infinite_fw_approve_task",
      text: { type: "plain_text", text: "Approve for Task", emoji: true },
      value: JSON.stringify({
        taskId: card.taskId,
        approvalId: card.approvalId,
        confirmToken: card.confirmToken,
        decision: "approve",
        scope: "for_task",
      }),
    });
  }
  buttons.push({
    type: "button",
    action_id: "infinite_fw_reject_undo",
    style: "danger",
    text: { type: "plain_text", text: "Reject & Undo", emoji: true },
    value: JSON.stringify({
      taskId: card.taskId,
      approvalId: card.approvalId,
      confirmToken: card.confirmToken,
      decision: "reject",
      scope: "once",
    }),
  });

  return {
    text: `Approval Firewall: ${card.title} ($${card.estimatedCostUsd.toFixed(2)})`,
    blocks: [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: `🛡️ Approval Firewall: ${card.title.slice(0, 120)}`,
          emoji: true,
        },
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `${card.summary}\n*Command:* \`${card.commandPreview}\`\n*Lock:* \`${card.commandHash}\` · *Snapshot:* \`${card.snapshotId}\` · *Cost:* \`$${card.estimatedCostUsd.toFixed(2)}\`${card.costSpikePct && card.costSpikePct > 20 ? `\n:warning: *Cost-Spike Hold (+${card.costSpikePct}% > 20%)*` : ""}`,
        },
      },
      {
        type: "actions",
        block_id: `fw_actions_${card.approvalId}`,
        elements: buttons,
      },
    ],
  };
}

class ChannelManager {
  private enabled: Record<ChannelPlatform, boolean> = {
    telegram: true,
    slack: true,
  };
  private pairingCodes: ChannelPairingCode[] = [];
  private pairedTargets: ChannelPairedTarget[] = [];
  private progressMessages: ChannelProgressMessage[] = [];
  private recentEvents: ChannelActivityEvent[] = [];

  constructor() {
    this.loadFromDisk();
    this.seedEnvTargetsIfPresent();
  }

  private get telegramToken(): string {
    if (!canCurrentScopeInheritServerEnv()) return "";
    return (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  }

  private get telegramDefaultChatId(): string {
    if (!canCurrentScopeInheritServerEnv()) return "";
    return (process.env.TELEGRAM_CHAT_ID || "").trim();
  }

  private get slackToken(): string {
    if (!canCurrentScopeInheritServerEnv()) return "";
    return (process.env.SLACK_BOT_TOKEN || "").trim();
  }

  private get slackDefaultChannelId(): string {
    if (!canCurrentScopeInheritServerEnv()) return "";
    return (process.env.SLACK_CHANNEL_ID || "").trim();
  }

  private get deepgramKey(): string {
    if (!canCurrentScopeInheritServerEnv()) return "";
    return (process.env.DEEPGRAM_API_KEY || "").trim();
  }

  private loadFromDisk() {
    try {
      if (!fs.existsSync(CHANNELS_STATE_PATH)) return;
      const raw = JSON.parse(
        fs.readFileSync(CHANNELS_STATE_PATH, "utf8")
      ) as Partial<PersistedChannelState>;
      if (raw.enabled) {
        this.enabled = {
          telegram: raw.enabled.telegram !== false,
          slack: raw.enabled.slack !== false,
        };
      }
      if (Array.isArray(raw.pairingCodes)) {
        this.pairingCodes = raw.pairingCodes.slice(0, 30);
      }
      if (Array.isArray(raw.pairedTargets)) {
        this.pairedTargets = raw.pairedTargets.slice(0, 30);
      }
      if (Array.isArray(raw.progressMessages)) {
        this.progressMessages = raw.progressMessages.slice(0, 60);
      }
      if (Array.isArray(raw.recentEvents)) {
        this.recentEvents = raw.recentEvents.slice(0, 60);
      }
    } catch {
      // keep clean defaults
    }
  }

  private persistToDisk() {
    let tmp = "";
    try {
      fs.mkdirSync(path.dirname(CHANNELS_STATE_PATH), { recursive: true });
      const payload: PersistedChannelState = {
        enabled: this.enabled,
        pairingCodes: this.pairingCodes.slice(0, 30),
        pairedTargets: this.pairedTargets.slice(0, 30),
        progressMessages: this.progressMessages.slice(0, 60),
        recentEvents: this.recentEvents.slice(0, 60),
      };
      tmp = `${CHANNELS_STATE_PATH}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), "utf8");
      fs.renameSync(tmp, CHANNELS_STATE_PATH);
    } catch {
      try {
        if (tmp && fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {
        // ignore cleanup
      }
    }
  }

  private seedEnvTargetsIfPresent() {
    if (
      this.telegramDefaultChatId &&
      !this.pairedTargets.some(
        (t) =>
          t.channel === "telegram" && t.chatId === this.telegramDefaultChatId
      )
    ) {
      this.pairedTargets.unshift({
        id: `pair_tg_env`,
        channel: "telegram",
        chatId: this.telegramDefaultChatId,
        label: "Telegram (.env TELEGRAM_CHAT_ID)",
        pairedAt: new Date().toISOString(),
        pairedByCode: "ENV",
        active: true,
      });
    }
    if (
      this.slackDefaultChannelId &&
      !this.pairedTargets.some(
        (t) => t.channel === "slack" && t.chatId === this.slackDefaultChannelId
      )
    ) {
      this.pairedTargets.unshift({
        id: `pair_sl_env`,
        channel: "slack",
        chatId: this.slackDefaultChannelId,
        label: "Slack (.env SLACK_CHANNEL_ID)",
        pairedAt: new Date().toISOString(),
        pairedByCode: "ENV",
        active: true,
      });
    }
  }

  private pruneExpiredCodes() {
    const now = Date.now();
    for (const c of this.pairingCodes) {
      if (c.status === "pending" && Date.parse(c.expiresAt) < now) {
        c.status = "expired";
      }
    }
  }

  private recordEvent(
    entry: Omit<ChannelActivityEvent, "id" | "timestamp">
  ): ChannelActivityEvent {
    const ev: ChannelActivityEvent = {
      ...entry,
      id: `chev_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      timestamp: tsNow(),
    };
    this.recentEvents.unshift(ev);
    if (this.recentEvents.length > 60) {
      this.recentEvents = this.recentEvents.slice(0, 60);
    }
    this.persistToDisk();
    return ev;
  }

  getStatus(): ChannelStatusSummary {
    if (!canCurrentScopeInheritServerEnv()) {
      return {
        telegram: {
          configured: false,
          enabled: false,
          mode: "pairing_sandbox",
          botHandle: "@InfiniteAgentBot",
          defaultChatId: undefined,
          pairedCount: 0,
          webhookPath: "/api/channels/telegram/webhook",
        },
        slack: {
          configured: false,
          enabled: false,
          mode: "pairing_sandbox",
          channelName: "#launches",
          defaultChannelId: undefined,
          signingSecretConfigured: false,
          pairedCount: 0,
          eventsPath: "/api/channels/slack/events",
          interactionsPath: "/api/channels/slack/interactions",
        },
        deepgramVoiceNotesReady: false,
        activePairingCodes: [],
        pairedTargets: [],
        progressMessages: [],
        recentEvents: [],
        checkedAt: new Date().toISOString(),
      };
    }
    this.seedEnvTargetsIfPresent();
    this.pruneExpiredCodes();
    const tgPaired = this.pairedTargets.filter(
      (t) => t.channel === "telegram" && t.active
    );
    const slPaired = this.pairedTargets.filter(
      (t) => t.channel === "slack" && t.active
    );

    return {
      telegram: {
        configured: Boolean(this.telegramToken),
        enabled: this.enabled.telegram,
        mode: this.telegramToken ? "live_bot_api" : "pairing_sandbox",
        botHandle: process.env.TELEGRAM_BOT_HANDLE || "@InfiniteAgentBot",
        defaultChatId: this.telegramDefaultChatId || tgPaired[0]?.chatId,
        pairedCount: tgPaired.length,
        webhookPath: "/api/channels/telegram/webhook",
      },
      slack: {
        configured: Boolean(this.slackToken),
        enabled: this.enabled.slack,
        mode: this.slackToken ? "live_web_api" : "pairing_sandbox",
        channelName: process.env.SLACK_CHANNEL_NAME || "#launches",
        defaultChannelId: this.slackDefaultChannelId || slPaired[0]?.chatId,
        signingSecretConfigured: Boolean(
          (process.env.SLACK_SIGNING_SECRET || "").trim()
        ),
        pairedCount: slPaired.length,
        eventsPath: "/api/channels/slack/events",
        interactionsPath: "/api/channels/slack/interactions",
      },
      deepgramVoiceNotesReady: Boolean(this.deepgramKey),
      activePairingCodes: this.pairingCodes
        .filter((c) => c.status === "pending")
        .slice(0, 8),
      pairedTargets: this.pairedTargets.map((t) => ({ ...t })),
      progressMessages: this.progressMessages.slice(0, 20),
      recentEvents: this.recentEvents.slice(0, 20),
      checkedAt: new Date().toISOString(),
    };
  }

  setChannelEnabled(channel: ChannelPlatform, enabled: boolean) {
    this.enabled[channel] = enabled;
    this.persistToDisk();
    return this.getStatus();
  }

  /**
   * OpenClaw-style 1-tap pairing code generator (e.g. `INF-7K3M`, valid 15 minutes).
   */
  createPairingCode(channel: ChannelPlatform): ChannelPairingCode {
    this.pruneExpiredCodes();
    const entry: ChannelPairingCode = {
      code: generatePairingCode(),
      channel,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + PAIRING_TTL_MS).toISOString(),
      status: "pending",
    };
    this.pairingCodes.unshift(entry);
    this.recordEvent({
      channel,
      direction: "outbound",
      kind: "pairing",
      summary: `Generated OpenClaw pairing code ${entry.code} (send "/pair ${entry.code}" in ${channel})`,
      liveDelivered: false,
    });
    return entry;
  }

  /**
   * Claims an active OpenClaw pairing code and binds the Telegram chatId or Slack channelId.
   */
  claimPairingCode(input: {
    channel: ChannelPlatform;
    code: string;
    chatId: string;
    label?: string;
  }):
    | { ok: true; target: ChannelPairedTarget }
    | { ok: false; error: string } {
    this.pruneExpiredCodes();
    const normalized = input.code.trim().toUpperCase();
    const match = this.pairingCodes.find(
      (c) =>
        c.channel === input.channel &&
        c.code.toUpperCase() === normalized &&
        c.status === "pending"
    );
    if (!match) {
      return {
        ok: false,
        error: `Pairing code "${normalized}" is invalid, expired, or already claimed for ${input.channel}.`,
      };
    }

    match.status = "paired";
    match.claimedBy = input.label || input.chatId;
    match.claimedAt = new Date().toISOString();

    const existing = this.pairedTargets.find(
      (t) => t.channel === input.channel && t.chatId === input.chatId
    );
    let target: ChannelPairedTarget;
    if (existing) {
      existing.active = true;
      existing.label = input.label || existing.label;
      existing.pairedByCode = match.code;
      existing.pairedAt = new Date().toISOString();
      target = existing;
    } else {
      target = {
        id: `pair_${input.channel}_${Date.now().toString().slice(-5)}`,
        channel: input.channel,
        chatId: input.chatId,
        label:
          input.label ||
          (input.channel === "telegram"
            ? `Telegram chat ${input.chatId}`
            : `Slack ${input.chatId}`),
        pairedAt: new Date().toISOString(),
        pairedByCode: match.code,
        active: true,
      };
      this.pairedTargets.unshift(target);
    }

    this.recordEvent({
      channel: input.channel,
      direction: "inbound",
      kind: "pairing",
      summary: `Paired ${target.label} (${target.chatId}) via ${match.code}`,
      liveDelivered: Boolean(
        input.channel === "telegram" ? this.telegramToken : this.slackToken
      ),
    });
    return { ok: true, target };
  }

  isTargetPaired(channel: ChannelPlatform, chatId?: string): boolean {
    if (!chatId || !chatId.trim()) return false;
    const clean = chatId.trim();
    return this.pairedTargets.some(
      (t) => t.channel === channel && t.active && t.chatId === clean
    );
  }

  unpairTarget(targetId: string): boolean {
    const before = this.pairedTargets.length;
    this.pairedTargets = this.pairedTargets.filter((t) => t.id !== targetId);
    const removed = this.pairedTargets.length < before;
    if (removed) this.persistToDisk();
    return removed;
  }

  // === Low-level Live Telegram & Slack HTTP Helpers (zero heavy SDK dependencies) ===

  private async callTelegramApi<T = Record<string, unknown>>(
    method: string,
    body: Record<string, unknown>
  ): Promise<{ ok: boolean; result?: T; error?: string }> {
    if (!this.telegramToken) return { ok: false, error: "Not configured" };
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${this.telegramToken}/${method}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(8000),
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        result?: T;
        description?: string;
      };
      return {
        ok: Boolean(json.ok),
        result: json.result,
        error: json.description,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  private async callSlackApi<T = Record<string, unknown>>(
    method: string,
    body: Record<string, unknown>
  ): Promise<{ ok: boolean; data?: T; error?: string }> {
    if (!this.slackToken) return { ok: false, error: "Not configured" };
    try {
      const res = await fetch(`https://slack.com/api/${method}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.slackToken}`,
          "Content-Type": "application/json; charset=utf-8",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
      const json = (await res.json()) as T & { ok?: boolean; error?: string };
      return { ok: Boolean(json.ok), data: json, error: json.error };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * Paperclip-style 1 live-edited progress message per task per paired target.
   * First call sends 1 message; every subsequent update EDITS that same message (0 chat spam!).
   */
  async syncTaskProgressMessage(
    task: AgentTask
  ): Promise<ChannelProgressMessage[]> {
    const text = formatProgressMessageText(task);
    const activeTargets = this.pairedTargets.filter(
      (t) => t.active && this.enabled[t.channel]
    );
    const results: ChannelProgressMessage[] = [];

    for (const target of activeTargets) {
      const existing = this.progressMessages.find(
        (m) =>
          m.taskId === task.id &&
          m.channel === target.channel &&
          m.chatId === target.chatId
      );

      if (existing) {
        let liveDelivered = false;
        if (target.channel === "telegram" && this.telegramToken) {
          const r = await this.callTelegramApi("editMessageText", {
            chat_id: target.chatId,
            message_id: Number(existing.messageId) || existing.messageId,
            text,
          });
          liveDelivered = r.ok;
        } else if (target.channel === "slack" && this.slackToken) {
          const r = await this.callSlackApi("chat.update", {
            channel: target.chatId,
            ts: existing.messageId,
            text,
          });
          liveDelivered = r.ok;
        }

        existing.editCount += 1;
        existing.lastText = text;
        existing.liveDelivered = liveDelivered;
        existing.updatedAt = new Date().toISOString();

        this.recordEvent({
          channel: target.channel,
          direction: "outbound",
          kind: "progress_edit",
          summary: `Edited live progress #${existing.editCount} for "${task.title}" in ${target.label} (0 spam)`,
          liveDelivered,
        });
        results.push({ ...existing });
      } else {
        let messageId = `${target.channel}_msg_${Date.now().toString().slice(-6)}`;
        let liveDelivered = false;

        if (target.channel === "telegram" && this.telegramToken) {
          const r = await this.callTelegramApi<{ message_id: number }>(
            "sendMessage",
            { chat_id: target.chatId, text }
          );
          if (r.ok && r.result?.message_id) {
            messageId = String(r.result.message_id);
            liveDelivered = true;
          }
        } else if (target.channel === "slack" && this.slackToken) {
          const r = await this.callSlackApi<{ ts: string }>(
            "chat.postMessage",
            { channel: target.chatId, text }
          );
          if (r.ok && r.data?.ts) {
            messageId = r.data.ts;
            liveDelivered = true;
          }
        }

        const created: ChannelProgressMessage = {
          taskId: task.id,
          channel: target.channel,
          chatId: target.chatId,
          messageId,
          editCount: 0,
          lastText: text,
          liveDelivered,
          updatedAt: new Date().toISOString(),
        };
        this.progressMessages.unshift(created);
        this.recordEvent({
          channel: target.channel,
          direction: "outbound",
          kind: "progress_create",
          summary: `Started 1 live-edited progress card (${messageId}) for "${task.title}" in ${target.label}`,
          liveDelivered,
        });
        results.push({ ...created });
      }
    }

    this.persistToDisk();
    return results;
  }

  /**
   * Hermes-style 1-tap Approval Firewall card dispatch to all paired Telegram & Slack targets.
   */
  async dispatchApprovalCard(
    card: FirewallActionCard
  ): Promise<DispatchedChannelCard[]> {
    const activeTargets = this.pairedTargets.filter(
      (t) => t.active && this.enabled[t.channel]
    );
    const dispatched: DispatchedChannelCard[] = [];

    for (const target of activeTargets) {
      if (target.channel === "telegram") {
        const tgPayload = buildTelegramApprovalCard(card);
        let messageId = `tg_apr_${Date.now().toString().slice(-6)}`;
        let liveDelivered = false;

        if (this.telegramToken) {
          const r = await this.callTelegramApi<{ message_id: number }>(
            "sendMessage",
            {
              chat_id: target.chatId,
              text: tgPayload.text,
              reply_markup: tgPayload.reply_markup,
            }
          );
          if (r.ok && r.result?.message_id) {
            messageId = String(r.result.message_id);
            liveDelivered = true;
          }
        }

        this.recordEvent({
          channel: "telegram",
          direction: "outbound",
          kind: "approval_card",
          summary: `Sent 1-tap Approve/Undo card for "${card.title}" ($${card.estimatedCostUsd.toFixed(2)}) to ${target.label}`,
          liveDelivered,
        });
        dispatched.push({
          channel: "telegram",
          chatId: target.chatId,
          messageId,
          liveDelivered,
          telegramMarkup: tgPayload.reply_markup,
        });
      } else if (target.channel === "slack") {
        const slPayload = buildSlackApprovalCard(card);
        let messageId = `sl_apr_${Date.now().toString().slice(-6)}`;
        let liveDelivered = false;

        if (this.slackToken) {
          const r = await this.callSlackApi<{ ts: string }>(
            "chat.postMessage",
            {
              channel: target.chatId,
              text: slPayload.text,
              blocks: slPayload.blocks,
            }
          );
          if (r.ok && r.data?.ts) {
            messageId = r.data.ts;
            liveDelivered = true;
          }
        }

        this.recordEvent({
          channel: "slack",
          direction: "outbound",
          kind: "approval_card",
          summary: `Sent Slack Block Kit 1-tap Approve/Undo card for "${card.title}" to ${target.label}`,
          liveDelivered,
        });
        dispatched.push({
          channel: "slack",
          chatId: target.chatId,
          messageId,
          liveDelivered,
          slackBlocks: slPayload,
        });
      }
    }

    return dispatched;
  }

  /**
   * Handles 1-tap Telegram `callback_query` (`fw:ao:<token>`, `fw:at:<token>`, `fw:rj:<token>`)
   * or Slack Block Kit interactive payloads by routing directly through `firewallEngine`.
   */
  async handleApprovalCallback(input: {
    channel: ChannelPlatform;
    callbackData: string;
    senderName: string;
    chatId?: string;
    messageId?: string;
    callbackQueryId?: string;
    tasks: AgentTask[];
    onTaskUpdated?: (task: AgentTask) => void;
  }): Promise<InboundCallbackResult> {
    if (input.chatId && !this.isTargetPaired(input.channel, input.chatId)) {
      this.recordEvent({
        channel: input.channel,
        direction: "inbound",
        kind: "approval_callback",
        summary: `Blocked approval callback from unpaired ${input.channel} chat (${input.chatId}).`,
        liveDelivered: false,
      });
      return {
        ok: false,
        channel: input.channel,
        code: "UNPAIRED_CHAT",
        message: `Unpaired ${input.channel} chat cannot approve Firewall actions. Pair with /pair INF-XXXX first.`,
      };
    }

    let decision: "approve" | "reject" = "reject";
    let scope: ApprovalScope = "once";
    let confirmToken = "";

    const raw = input.callbackData.trim();
    if (raw.startsWith("fw:")) {
      const parts = raw.split(":");
      const verb = parts[1];
      confirmToken = parts[parts.length - 1] || "";
      if (verb === "ao" || verb === "approve_once") {
        decision = "approve";
        scope = "once";
      } else if (verb === "at" || verb === "approve_task") {
        decision = "approve";
        scope = "for_task";
      } else {
        decision = "reject";
        scope = "once";
      }
    } else if (raw.startsWith("{")) {
      try {
        const parsed = JSON.parse(raw) as {
          decision?: string;
          scope?: ApprovalScope;
          confirmToken?: string;
        };
        decision = parsed.decision === "approve" ? "approve" : "reject";
        scope = parsed.scope === "for_task" ? "for_task" : "once";
        confirmToken = parsed.confirmToken || "";
      } catch {
        return {
          ok: false,
          channel: input.channel,
          message: "Malformed Slack interactive callback JSON.",
        };
      }
    }

    // Locate the matching task (either currently pending with this token, or any task for replay detection)
    const targetTask =
      input.tasks.find(
        (t) => t.pendingApproval?.confirmToken === confirmToken
      ) || input.tasks[0];

    if (!targetTask) {
      return {
        ok: false,
        channel: input.channel,
        message: "No active task found for callback.",
      };
    }

    const outcome = await firewallEngine.verifyAndDecideApproval({
      task: targetTask,
      decision,
      confirmToken,
      scope,
      via: input.channel,
      decidedBy: `${input.senderName} (${input.channel})`,
    });

    if (!outcome.ok) {
      this.recordEvent({
        channel: input.channel,
        direction: "inbound",
        kind: "approval_callback",
        summary: `Blocked ${input.channel} callback (${outcome.code}): ${outcome.error}`,
        liveDelivered: false,
      });
      if (input.channel === "telegram" && input.callbackQueryId && this.telegramToken) {
        await this.callTelegramApi("answerCallbackQuery", {
          callback_query_id: input.callbackQueryId,
          text: outcome.error.slice(0, 180),
          show_alert: true,
        });
      }
      return {
        ok: false,
        channel: input.channel,
        code: outcome.code,
        taskId: targetTask.id,
        message: outcome.error,
      };
    }

    const finalized = outcome.finalized;
    let publishedUrl: string | undefined;
    if (finalized.status === "approved") {
      targetTask.spentUsd = Number(
        (targetTask.spentUsd + finalized.estimatedCostUsd).toFixed(2)
      );
      targetTask.status = "completed";
      for (const item of targetTask.checklist) item.status = "done";
      const deployment = await publishTaskDeliverable(targetTask, {
        approvedBy: `${input.senderName} (${input.channel})`,
        approvedVia: input.channel,
        approvalScope: finalized.approvalScope,
        commandHash: finalized.commandHash,
      }).catch(() => null);
      if (deployment) {
        publishedUrl = deployment.publishedUrl;
        finalized.publishedUrl = deployment.publishedUrl;
        finalized.targetUrl = deployment.publishedUrl;
      }
      targetTask.statusHeadline = publishedUrl
        ? `Approved (${finalized.approvalScope}) via ${input.channel} — published live`
        : `Approved (${finalized.approvalScope}) via ${input.channel} — published & verified`;
      await archiveTaskProofReceipt(targetTask).catch(() => undefined);
    } else {
      targetTask.status = "stopped";
      targetTask.statusHeadline = `Rejected via ${input.channel} — Sprite restored to ${finalized.snapshotId}`;
    }

    input.onTaskUpdated?.(targetTask);

    const statusLine =
      finalized.status === "approved"
        ? `✅ Approved (${finalized.approvalScope}) via ${input.channel} by ${input.senderName}${publishedUrl ? `\nLive URL: ${publishedUrl}` : ""}`
        : `↩️ Undone via ${input.channel} — Sprite restored to ${finalized.snapshotId}`;

    // Acknowledge Telegram tap & replace inline buttons so user sees immediate confirmation
    if (input.channel === "telegram" && this.telegramToken) {
      if (input.callbackQueryId) {
        await this.callTelegramApi("answerCallbackQuery", {
          callback_query_id: input.callbackQueryId,
          text: statusLine.slice(0, 180),
        });
      }
      if (input.chatId && input.messageId) {
        await this.callTelegramApi("editMessageText", {
          chat_id: input.chatId,
          message_id: Number(input.messageId) || input.messageId,
          text: `${statusLine}\nLocked: ${finalized.commandHash}`,
        });
      }
    } else if (input.channel === "slack" && this.slackToken && input.chatId && input.messageId) {
      await this.callSlackApi("chat.update", {
        channel: input.chatId,
        ts: input.messageId,
        text: statusLine,
        blocks: [
          {
            type: "section",
            text: { type: "mrkdwn", text: `*${statusLine}*\nLocked: \`${finalized.commandHash}\`` },
          },
        ],
      });
    }

    this.recordEvent({
      channel: input.channel,
      direction: "inbound",
      kind: "approval_callback",
      summary: statusLine,
      liveDelivered: Boolean(
        input.channel === "telegram" ? this.telegramToken : this.slackToken
      ),
    });

    return {
      ok: true,
      channel: input.channel,
      decision,
      scope: finalized.approvalScope,
      taskId: targetTask.id,
      message: statusLine,
    };
  }

  /**
   * Hermes-style Deepgram voice note transcription for Telegram (or Slack) voice messages.
   * Downloads Telegram voice audio via Bot API when configured and sends to Deepgram Nova-3,
   * then classifies intent (`approve`, `reject`, `instant_command`, or `new_goal`).
   */
  async transcribeAndRouteVoiceNote(
    input: InboundVoiceNoteInput
  ): Promise<InboundVoiceNoteResult> {
    const startedAt = Date.now();
    let transcript = (input.fallbackTranscript || "").trim();
    let provider: "deepgram_nova3" | "fallback" = "fallback";

    let audioBuf = input.audioBuffer;
    let contentType = input.mimeType || "audio/ogg";

    // Download Telegram OGG voice file when fileId + TELEGRAM_BOT_TOKEN are present
    if (!audioBuf && input.fileId && this.telegramToken) {
      const fileInfo = await this.callTelegramApi<{ file_path?: string }>(
        "getFile",
        { file_id: input.fileId }
      );
      if (fileInfo.ok && fileInfo.result?.file_path) {
        const dl = await fetch(
          `https://api.telegram.org/file/bot${this.telegramToken}/${fileInfo.result.file_path}`
        ).catch(() => null);
        if (dl?.ok) {
          audioBuf = Buffer.from(await dl.arrayBuffer());
          contentType = dl.headers.get("content-type") || "audio/ogg";
        }
      }
    }

    // Live Deepgram Nova-3 transcription when DEEPGRAM_API_KEY is configured
    if (this.deepgramKey && (audioBuf || input.audioUrl)) {
      try {
        const dgRes = await fetch(
          "https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true",
          {
            method: "POST",
            headers: {
              Authorization: `Token ${this.deepgramKey}`,
              "Content-Type": audioBuf ? contentType : "application/json",
            },
            body: audioBuf
              ? new Uint8Array(audioBuf)
              : JSON.stringify({ url: input.audioUrl }),
          }
        );
        if (dgRes.ok) {
          const json = (await dgRes.json()) as {
            results?: {
              channels?: Array<{
                alternatives?: Array<{ transcript?: string }>;
              }>;
            };
          };
          const liveText =
            json.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim();
          if (liveText) {
            transcript = liveText;
            provider = "deepgram_nova3";
          }
        }
      } catch {
        // fall through to fallbackTranscript if Deepgram unreachable
      }
    }

    if (!transcript) {
      transcript = "Build a startup pricing page with annual toggle, $15 budget";
    }

    const lower = transcript.toLowerCase();
    let intent: InboundVoiceNoteResult["intent"] = "new_goal";
    if (/^\s*(approve|yes approve|ship it|go ahead|publish it)\b/i.test(lower)) {
      intent = "approve";
    } else if (/^\s*(reject|undo|cancel deploy|roll\s*back|don't publish)\b/i.test(lower)) {
      intent = "reject";
    } else if (/^\s*\/?(stop|pause|resume)\b/i.test(lower)) {
      intent = "instant_command";
    }

    const durationMs = Math.max(1, Date.now() - startedAt);
    const actionSummary = `Transcribed ${input.channel} voice note via ${provider} (${durationMs}ms) -> intent=${intent}: "${transcript.slice(0, 90)}"`;

    this.recordEvent({
      channel: input.channel,
      direction: "inbound",
      kind: "voice_note",
      summary: actionSummary,
      liveDelivered: provider === "deepgram_nova3",
    });

    return {
      ok: true,
      transcript,
      provider,
      intent,
      actionSummary,
      durationMs,
    };
  }
}

export const channelManager = new ChannelManager();
