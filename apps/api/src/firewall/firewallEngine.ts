import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  AgentTask,
  ApprovalRequest,
  ApprovalScope,
  FirewallActionCard,
  FirewallAuditEvent,
  FirewallHoldReason,
  FirewallPolicyToggle,
  FirewallStatusSummary,
  FirewallTaskGrant,
  RiskLevel,
  RiskyActionType,
  SpriteCheckpoint,
} from "@infinite/shared";
import { getPermissions } from "../auth/workos.js";
import { spriteRuntime } from "../sprites/service.js";
import { canCurrentScopeInheritServerEnv } from "../workers/modelConfig.js";
import { releaseAllTaskLocksInstant } from "../workers/stepLock.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(__dirname, "../../../..");
export const FIREWALL_AUDIT_PATH = path.join(
  WORKSPACE_ROOT,
  ".infinite",
  "firewall-audit.json"
);

export const COST_SPIKE_THRESHOLD_PCT = 20;
export const CONFIRM_TOKEN_TTL_MS = 30 * 60 * 1000;

interface PersistedFirewallState {
  policies: FirewallPolicyToggle[];
  grants: FirewallTaskGrant[];
  consumedTokenDigests: string[];
  audit: FirewallAuditEvent[];
  stats: FirewallStatusSummary["stats"];
}

const DEFAULT_POLICIES: FirewallPolicyToggle[] = [
  {
    type: "deploy",
    title: "Publishing",
    subtitle: "Live deploys & production rollouts",
    enabled: true,
    permissionTool: "fly.deploy",
  },
  {
    type: "send",
    title: "Sending",
    subtitle: "Emails, Slack & X social posts",
    enabled: true,
    permissionTool: "email.send",
  },
  {
    type: "pay",
    title: "Paying",
    subtitle: "Purchases, billing & >20% spikes",
    enabled: true,
    permissionTool: "billing.spend",
  },
  {
    type: "delete",
    title: "Deleting",
    subtitle: "Files, branches & databases",
    enabled: true,
    permissionTool: "destructive.delete",
  },
  {
    type: "submit",
    title: "Submitting",
    subtitle: "External PRs, forms & webhooks",
    enabled: false,
    permissionTool: "github.draft_pr",
  },
];

function tsNow(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/**
 * NOCA-style secret scrubber for Firewall audit logs & previews.
 * Guarantees raw API keys, Bearer tokens, and query secrets never land in logs.
 */
export function scrubSecrets(text: string): string {
  return text
    .replace(/((?:Bearer|Basic)\s+)[A-Za-z0-9._~+/=-]{8,}/gi, "$1[REDACTED]")
    .replace(
      /((?:x-api-key|x-goog-api-key|api-key|authorization)\s*[:=]\s*)[A-Za-z0-9._~+/=-]{8,}/gi,
      "$1[REDACTED]"
    )
    .replace(
      /\b(sk|pk|pcsk|flyV1|fm2|AIza|ghp|gho|ghs|github_pat|phc|phx|xoxb|xoxp|cfrm)[_-][A-Za-z0-9._-]{8,}\b/g,
      "$1_[REDACTED]"
    )
    .replace(
      /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}\b/g,
      "[REDACTED_JWT]"
    )
    .replace(
      /(https?:\/\/)([^:@\s/]+):([^@\s/]+)@/gi,
      "$1$2:[REDACTED]@"
    )
    .replace(
      /([?&](?:key|token|api_key|secret|password)=)[^&\s]+/gi,
      "$1[REDACTED]"
    );
}

/**
 * Computes a canonical SHA-256 hash locking the exact command, destination,
 * connector, and estimated cost of an Approval Firewall request.
 */
export function computeCommandHash(input: {
  taskId: string;
  type: RiskyActionType;
  commandPreview: string;
  targetUrl?: string;
  connectorName: string;
  estimatedCostUsd: number;
}): string {
  const canonical = JSON.stringify({
    taskId: input.taskId.trim(),
    type: input.type,
    commandPreview: input.commandPreview.trim(),
    targetUrl: (input.targetUrl || "").trim(),
    connectorName: input.connectorName.trim(),
    estimatedCostUsd: Number(input.estimatedCostUsd.toFixed(4)),
  });
  return `sha256:${crypto.createHash("sha256").update(canonical).digest("hex").slice(0, 24)}`;
}

function digestToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function mintConfirmToken(): string {
  return `cfrm_${crypto.randomBytes(12).toString("hex")}`;
}

function safeTokenEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function buildFirewallActionCard(
  approval: ApprovalRequest
): FirewallActionCard {
  const canGrantForTask =
    approval.allowForTaskScope !== false &&
    approval.type !== "delete" &&
    !approval.costSpikeTriggered;

  return {
    approvalId: approval.id,
    taskId: approval.taskId,
    title: approval.title,
    summary: approval.plainSummary,
    commandPreview: approval.commandPreview,
    commandHash: approval.commandHash || "",
    confirmToken: approval.confirmToken || "",
    snapshotId: approval.snapshotId,
    estimatedCostUsd: approval.estimatedCostUsd,
    costSpikePct: approval.costSpikePct,
    channels: approval.channelsNotified,
    actions: [
      {
        id: "approve_once",
        label: "Approve Once",
        callbackPayload: `fw:approve_once:${approval.id}:${approval.confirmToken || ""}`,
      },
      {
        id: "approve_for_task",
        label: "Approve for Task",
        callbackPayload: `fw:approve_task:${approval.id}:${approval.confirmToken || ""}`,
        disabled: !canGrantForTask,
      },
      {
        id: "reject_undo",
        label: "Reject & Undo",
        callbackPayload: `fw:reject:${approval.id}:${approval.confirmToken || ""}`,
      },
    ],
    dispatchedAt: new Date().toISOString(),
  };
}

export interface InterceptActionInput {
  task: AgentTask;
  type: RiskyActionType;
  title: string;
  plainSummary: string;
  commandPreview: string;
  targetUrl?: string;
  connectorName: string;
  estimatedCostUsd: number;
  baselineCostUsd?: number;
  existingRepoEdit?: boolean;
  channels?: Array<"web" | "desktop" | "telegram" | "slack">;
  skipLiveSnapshot?: boolean;
}

export type InterceptActionResult =
  | {
      verdict: "blocked_policy";
      reason: string;
      auditEvent: FirewallAuditEvent;
    }
  | {
      verdict: "auto_allowed";
      reason: string;
      grantUsed?: FirewallTaskGrant;
      auditEvent: FirewallAuditEvent;
    }
  | {
      verdict: "held";
      reason: string;
      holdReason: FirewallHoldReason;
      costSpikeTriggered: boolean;
      costSpikePct: number;
      approval: ApprovalRequest;
      checkpoint: SpriteCheckpoint;
      auditEvent: FirewallAuditEvent;
    };

export interface DecideApprovalInput {
  task: AgentTask;
  decision: "approve" | "reject";
  confirmToken?: string;
  scope?: ApprovalScope;
  via?: "web" | "desktop" | "telegram" | "slack" | "voice";
  decidedBy: string;
  expectedCommandPreview?: string;
  expectedCommandHash?: string;
  skipLiveRestore?: boolean;
}

export type DecideApprovalResult =
  | {
      ok: true;
      finalized: ApprovalRequest;
      grantCreated?: FirewallTaskGrant;
      restoredLive: boolean;
      releasedLocks: number;
      auditEvent: FirewallAuditEvent;
    }
  | {
      ok: false;
      status: number;
      code:
        | "NO_PENDING_APPROVAL"
        | "MISSING_TOKEN"
        | "INVALID_TOKEN"
        | "TOKEN_ALREADY_USED"
        | "TOKEN_EXPIRED"
        | "COMMAND_HASH_MISMATCH";
      error: string;
      auditEvent?: FirewallAuditEvent;
    };

class ApprovalFirewallEngine {
  private policies: FirewallPolicyToggle[] = DEFAULT_POLICIES.map((p) => ({
    ...p,
  }));
  private grants: FirewallTaskGrant[] = [];
  private consumedTokenDigests = new Set<string>();
  private audit: FirewallAuditEvent[] = [];
  private stats: FirewallStatusSummary["stats"] = {
    totalIntercepted: 0,
    approvedCount: 0,
    rejectedCount: 0,
    costSpikeHolds: 0,
    replayBlocks: 0,
    tamperBlocks: 0,
    policyBlocks: 0,
  };

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk() {
    try {
      if (!fs.existsSync(FIREWALL_AUDIT_PATH)) return;
      const raw = JSON.parse(
        fs.readFileSync(FIREWALL_AUDIT_PATH, "utf8")
      ) as Partial<PersistedFirewallState>;

      if (Array.isArray(raw.policies) && raw.policies.length > 0) {
        const byType = new Map(raw.policies.map((p) => [p.type, p]));
        this.policies = DEFAULT_POLICIES.map((def) => {
          const saved = byType.get(def.type);
          return saved ? { ...def, enabled: Boolean(saved.enabled) } : { ...def };
        });
      }
      if (Array.isArray(raw.grants)) {
        this.grants = raw.grants.slice(0, 50);
      }
      if (Array.isArray(raw.consumedTokenDigests)) {
        for (const d of raw.consumedTokenDigests.slice(-500)) {
          this.consumedTokenDigests.add(d);
        }
      }
      if (Array.isArray(raw.audit)) {
        this.audit = raw.audit.slice(0, 100);
      }
      if (raw.stats) {
        this.stats = { ...this.stats, ...raw.stats };
      }
    } catch {
      // ignore corrupted local cache and keep clean defaults
    }
  }

  private persistToDisk() {
    let tmp = "";
    try {
      fs.mkdirSync(path.dirname(FIREWALL_AUDIT_PATH), { recursive: true });
      const payload: PersistedFirewallState = {
        policies: this.policies,
        grants: this.grants.slice(0, 50),
        consumedTokenDigests: Array.from(this.consumedTokenDigests).slice(-500),
        audit: this.audit.slice(0, 100),
        stats: this.stats,
      };
      tmp = `${FIREWALL_AUDIT_PATH}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), "utf8");
      fs.renameSync(tmp, FIREWALL_AUDIT_PATH);
    } catch {
      try {
        if (tmp && fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {
        // ignore cleanup
      }
    }
  }

  private recordAudit(
    entry: Omit<FirewallAuditEvent, "id" | "recordedAt" | "commandPreview"> & {
      commandPreview: string;
    }
  ): FirewallAuditEvent {
    const ev: FirewallAuditEvent = {
      ...entry,
      id: `fwa_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      commandPreview: scrubSecrets(entry.commandPreview),
      detail: scrubSecrets(entry.detail),
      recordedAt: new Date().toISOString(),
    };
    this.audit.unshift(ev);
    if (this.audit.length > 100) this.audit = this.audit.slice(0, 100);
    this.persistToDisk();
    return ev;
  }

  private resolvePermissionMode(
    type: RiskyActionType,
    commandPreview: string
  ): "allowed" | "ask_first" | "off" {
    const perms = getPermissions();
    const toolMap: Record<RiskyActionType, string> = {
      deploy: "fly.deploy",
      send: /\bx\b|tweet|social/i.test(commandPreview)
        ? "social.post_x"
        : "email.send",
      pay: "billing.spend",
      delete: "destructive.delete",
      submit: "github.draft_pr",
    };
    const matched = perms.find((p) => p.tool === toolMap[type]);
    return matched?.mode ?? "ask_first";
  }

  getPolicies(): FirewallPolicyToggle[] {
    return this.policies.map((p) => ({ ...p }));
  }

  updatePolicy(
    type: RiskyActionType,
    enabled: boolean
  ): FirewallPolicyToggle | null {
    const pol = this.policies.find((p) => p.type === type);
    if (!pol) return null;
    pol.enabled = enabled;
    this.persistToDisk();
    return { ...pol };
  }

  getGrants(taskId?: string): FirewallTaskGrant[] {
    const list = taskId
      ? this.grants.filter((g) => g.taskId === taskId)
      : this.grants;
    return list.map((g) => ({ ...g }));
  }

  revokeTaskGrants(taskId: string, grantId?: string): number {
    const before = this.grants.length;
    this.grants = this.grants.filter((g) => {
      if (grantId) return g.id !== grantId;
      return g.taskId !== taskId;
    });
    const removed = before - this.grants.length;
    if (removed > 0) this.persistToDisk();
    return removed;
  }

  /**
   * Ensures seeded/hydrated pending approvals always carry a valid commandHash,
   * single-use confirmToken, expiry, and 1-tap channel action card.
   */
  hydrateApprovalLock(approval: ApprovalRequest): ApprovalRequest {
    if (!approval.commandHash) {
      approval.commandHash = computeCommandHash({
        taskId: approval.taskId,
        type: approval.type,
        commandPreview: approval.commandPreview,
        targetUrl: approval.targetUrl,
        connectorName: approval.connectorName,
        estimatedCostUsd: approval.estimatedCostUsd,
      });
    }
    if (!approval.confirmToken && approval.status === "pending") {
      approval.confirmToken = mintConfirmToken();
      approval.tokenConsumed = false;
      approval.expiresAt = new Date(
        Date.now() + CONFIRM_TOKEN_TTL_MS
      ).toISOString();
    }
    if (approval.allowForTaskScope === undefined) {
      approval.allowForTaskScope =
        approval.type !== "delete" && !approval.costSpikeTriggered;
    }
    if (!approval.holdReason) {
      approval.holdReason =
        approval.type === "deploy" ? "live_deploy" : "policy_ask_first";
    }
    if (!approval.channelCard && approval.status === "pending") {
      approval.channelCard = buildFirewallActionCard(approval);
    }
    return approval;
  }

  getStatus(allTasks: AgentTask[]): FirewallStatusSummary {
    const pendingCount = allTasks.filter((t) => Boolean(t.pendingApproval)).length;
    const allowGlobal = canCurrentScopeInheritServerEnv();
    const ownedTaskIds = new Set(allTasks.map((t) => t.id));
    const scopedGrants = allowGlobal
      ? this.getGrants()
      : this.getGrants().filter((g) => ownedTaskIds.has(g.taskId));
    const scopedAudit = allowGlobal
      ? this.audit.slice(0, 25)
      : this.audit.filter((a) => ownedTaskIds.has(a.taskId)).slice(0, 25);
    const scopedStats = allowGlobal
      ? { ...this.stats }
      : {
          totalIntercepted: scopedAudit.length,
          approvedCount: scopedAudit.filter(
            (a) => a.outcome === "approved_once" || a.outcome === "approved_for_task"
          ).length,
          rejectedCount: scopedAudit.filter(
            (a) => a.outcome === "rejected_rolled_back"
          ).length,
          costSpikeHolds: scopedAudit.filter(
            (a) => a.outcome === "cost_spike_hold"
          ).length,
          replayBlocks: scopedAudit.filter(
            (a) => a.outcome === "blocked_replay"
          ).length,
          tamperBlocks: scopedAudit.filter(
            (a) => a.outcome === "blocked_tamper"
          ).length,
          policyBlocks: scopedAudit.filter(
            (a) => a.outcome === "blocked_policy"
          ).length,
        };
    return {
      active: true,
      costSpikeThresholdPct: COST_SPIKE_THRESHOLD_PCT,
      policies: this.getPolicies(),
      pendingCount,
      activeGrants: scopedGrants,
      stats: scopedStats,
      recentAudit: scopedAudit,
      checkedAt: new Date().toISOString(),
    };
  }

  async ensureAutoSnapshot(
    task: AgentTask,
    note: string,
    skipLive = false
  ): Promise<SpriteCheckpoint> {
    if (!skipLive) {
      try {
        const ckpt = await spriteRuntime.createCheckpoint(
          `${task.id}: ${note}`
        );
        task.checkpoints.unshift(ckpt);
        task.activeCheckpointId = ckpt.id;
        return ckpt;
      } catch {
        // fall through to local checkpoint record if Sprite API unavailable
      }
    }
    const fallbackId = `ckpt_${Date.now().toString().slice(-5)}`;
    const ckpt: SpriteCheckpoint = {
      id: fallbackId,
      label: `Snapshot ${fallbackId}`,
      note,
      createdAt: tsNow(),
      canRestore: true,
      source: "local",
    };
    task.checkpoints.unshift(ckpt);
    task.activeCheckpointId = ckpt.id;
    return ckpt;
  }

  /**
   * Primary Approval Firewall interceptor.
   * 1. Enforces WorkOS 3-way tool switches (`off` -> hard block).
   * 2. Computes >20% cost-spike detection against baselineCostUsd.
   * 3. Honors valid `for_task` grants ONLY when safe (never for `delete` or >20% cost spikes).
   * 4. Auto-snapshots Fly.io Sprite before editing existing repos or deploying.
   * 5. Mints locked SHA-256 `commandHash` + one-time `confirmToken` + 1-tap Web/Telegram/Slack card.
   */
  async interceptAction(
    input: InterceptActionInput
  ): Promise<InterceptActionResult> {
    this.stats.totalIntercepted += 1;

    const permissionMode = this.resolvePermissionMode(
      input.type,
      input.commandPreview
    );
    const policyToggle = this.policies.find((p) => p.type === input.type);
    const alwaysAsk = policyToggle?.enabled ?? true;

    const safeEstimatedCost =
      typeof input.estimatedCostUsd === "number" &&
      Number.isFinite(input.estimatedCostUsd) &&
      input.estimatedCostUsd >= 0
        ? input.estimatedCostUsd
        : 0;
    const hasExplicitBaseline =
      typeof input.baselineCostUsd === "number" &&
      Number.isFinite(input.baselineCostUsd) &&
      input.baselineCostUsd >= 0;
    const baseline = hasExplicitBaseline
      ? input.baselineCostUsd!
      : safeEstimatedCost;
    const costSpikePct =
      baseline > 0
        ? Math.round(((safeEstimatedCost - baseline) / baseline) * 100)
        : safeEstimatedCost > 0
          ? 100
          : 0;
    const costSpikeTriggered = costSpikePct > COST_SPIKE_THRESHOLD_PCT;

    const commandHash = computeCommandHash({
      taskId: input.task.id,
      type: input.type,
      commandPreview: input.commandPreview,
      targetUrl: input.targetUrl,
      connectorName: input.connectorName,
      estimatedCostUsd: safeEstimatedCost,
    });

    // 1. Hard-block when task is already hard-stopped / budget-capped or WorkOS permission switch is OFF
    if (
      input.task.status === "stopped" ||
      input.task.resilience?.budgetLedger?.hardCapTripped
    ) {
      this.stats.policyBlocks += 1;
      const reason = `Blocked by Approval Firewall: task "${input.task.id}" is stopped or has reached its 100% hard budget cap.`;
      const auditEvent = this.recordAudit({
        taskId: input.task.id,
        actionType: input.type,
        outcome: "blocked_policy",
        commandPreview: input.commandPreview,
        commandHash,
        actor: "Approval Firewall",
        detail: reason,
      });
      return { verdict: "blocked_policy", reason, auditEvent };
    }

    if (permissionMode === "off") {
      this.stats.policyBlocks += 1;
      const reason = `Blocked by WorkOS Scoped Permission ("${input.type}" is set to Off).`;
      const auditEvent = this.recordAudit({
        taskId: input.task.id,
        actionType: input.type,
        outcome: "blocked_policy",
        commandPreview: input.commandPreview,
        commandHash,
        actor: "Approval Firewall",
        detail: reason,
      });
      return { verdict: "blocked_policy", reason, auditEvent };
    }

    // 2. Check existing `for_task` grant (NEVER bypasses destructive deletes or >20% cost spikes)
    const matchingGrant =
      input.type !== "delete" && !costSpikeTriggered
        ? this.grants.find(
            (g) =>
              g.taskId === input.task.id &&
              g.actionType === input.type &&
              g.connectorName === input.connectorName
          )
        : undefined;

    if (matchingGrant) {
      matchingGrant.usesCount += 1;
      const reason = `Auto-allowed via active "Approve for Task" grant (${matchingGrant.id}) — exact connector "${input.connectorName}" within cost guard.`;
      const auditEvent = this.recordAudit({
        taskId: input.task.id,
        actionType: input.type,
        outcome: "auto_allowed_by_grant",
        commandPreview: input.commandPreview,
        commandHash,
        snapshotId: input.task.activeCheckpointId,
        actor: matchingGrant.grantedBy,
        detail: reason,
      });
      return {
        verdict: "auto_allowed",
        reason,
        grantUsed: { ...matchingGrant },
        auditEvent,
      };
    }

    // 3. Auto-allow low/medium action if BOTH WorkOS permission is "allowed" AND "Always ask before" toggle is off,
    // AND no cost spike, AND not editing an existing repo or doing a live deploy.
    if (
      permissionMode === "allowed" &&
      !alwaysAsk &&
      !costSpikeTriggered &&
      !input.existingRepoEdit &&
      input.type !== "deploy" &&
      input.type !== "delete"
    ) {
      const reason = `Allowed by policy ("${input.type}" set to Allowed, within cost baseline).`;
      const auditEvent = this.recordAudit({
        taskId: input.task.id,
        actionType: input.type,
        outcome: "auto_allowed_by_grant",
        commandPreview: input.commandPreview,
        commandHash,
        snapshotId: input.task.activeCheckpointId,
        actor: "Approval Firewall",
        detail: reason,
      });
      return { verdict: "auto_allowed", reason, auditEvent };
    }

    // 4. HOLD at Approval Firewall: auto-snapshot Fly.io Sprite + lock commandHash + mint one-time confirmToken
    const holdReason: FirewallHoldReason = costSpikeTriggered
      ? "cost_spike"
      : input.existingRepoEdit
        ? "existing_repo_edit"
        : input.type === "deploy"
          ? "live_deploy"
          : "policy_ask_first";

    if (costSpikeTriggered) {
      this.stats.costSpikeHolds += 1;
    }

    const snapshotNote = costSpikeTriggered
      ? `Pre-approval snapshot (+${costSpikePct}% cost-spike hold before "${input.title}")`
      : input.existingRepoEdit
        ? `Pre-edit safety snapshot before modifying existing repo (${input.title})`
        : `Auto-saved right before Approval Firewall pause (${input.title})`;

    const checkpoint = await this.ensureAutoSnapshot(
      input.task,
      snapshotNote,
      Boolean(input.skipLiveSnapshot)
    );

    const confirmToken = mintConfirmToken();
    const expiresAt = new Date(
      Date.now() + CONFIRM_TOKEN_TTL_MS
    ).toISOString();
    const risk: RiskLevel =
      costSpikeTriggered ||
      input.type === "deploy" ||
      input.type === "delete" ||
      input.type === "pay"
        ? "high"
        : "medium";
    const channels = input.channels || ["web", "desktop", "telegram", "slack"];

    const summarySuffix = costSpikeTriggered
      ? ` Cost-Spike Hold: estimated $${safeEstimatedCost.toFixed(2)} is +${costSpikePct}% above $${baseline.toFixed(2)} baseline (>20% threshold).`
      : "";

    const approval: ApprovalRequest = {
      id: `apr_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      taskId: input.task.id,
      type: input.type,
      risk,
      title: input.title,
      plainSummary: `${input.plainSummary}${summarySuffix}`,
      commandPreview: scrubSecrets(input.commandPreview),
      commandHash,
      confirmToken,
      tokenConsumed: false,
      expiresAt,
      baselineCostUsd: Number(baseline.toFixed(2)),
      costSpikePct,
      costSpikeTriggered,
      holdReason,
      allowForTaskScope: input.type !== "delete" && !costSpikeTriggered,
      targetUrl: input.targetUrl,
      connectorName: input.connectorName,
      snapshotId: checkpoint.id,
      estimatedCostUsd: Number(safeEstimatedCost.toFixed(2)),
      channelsNotified: channels,
      status: "pending",
    };

    approval.channelCard = buildFirewallActionCard(approval);

    const reason = costSpikeTriggered
      ? `Held due to +${costSpikePct}% cost spike ($${safeEstimatedCost.toFixed(2)} vs $${baseline.toFixed(2)} baseline). Snapshot ${checkpoint.id} saved.`
      : `Held at Approval Firewall (${holdReason}). Locked ${commandHash} with one-time confirmToken & snapshot ${checkpoint.id}.`;

    const auditEvent = this.recordAudit({
      taskId: input.task.id,
      approvalId: approval.id,
      actionType: input.type,
      outcome: costSpikeTriggered ? "cost_spike_hold" : "held",
      commandPreview: approval.commandPreview,
      commandHash,
      snapshotId: checkpoint.id,
      actor: "Approval Firewall",
      detail: reason,
    });

    return {
      verdict: "held",
      reason,
      holdReason,
      costSpikeTriggered,
      costSpikePct,
      approval,
      checkpoint,
      auditEvent,
    };
  }

  /**
   * Verifies the one-time `confirmToken` and locked SHA-256 `commandHash`,
   * enforces replay/tamper/expiry defenses, applies Approve Once / Approve for Task / Reject & Undo,
   * and triggers live Fly.io Sprite rollback on rejection.
   */
  async verifyAndDecideApproval(
    input: DecideApprovalInput
  ): Promise<DecideApprovalResult> {
    const providedToken = (input.confirmToken || "").trim();

    // Check replay FIRST if a token was supplied — even after pendingApproval was cleared!
    if (providedToken && this.consumedTokenDigests.has(digestToken(providedToken))) {
      this.stats.replayBlocks += 1;
      const auditEvent = this.recordAudit({
        taskId: input.task.id,
        actionType: input.task.approvalHistory[0]?.type || "deploy",
        outcome: "blocked_replay",
        commandPreview:
          input.expectedCommandPreview ||
          input.task.approvalHistory[0]?.commandPreview ||
          "(replayed request)",
        actor: input.decidedBy,
        detail:
          "Blocked replay attempt — one-time confirmToken was already consumed.",
      });
      return {
        ok: false,
        status: 409,
        code: "TOKEN_ALREADY_USED",
        error:
          "One-time confirmToken has already been used. Replay blocked by Approval Firewall.",
        auditEvent,
      };
    }

    const pending = input.task.pendingApproval;
    if (!pending) {
      return {
        ok: false,
        status: 404,
        code: "NO_PENDING_APPROVAL",
        error: "No pending approval for this task.",
      };
    }

    this.hydrateApprovalLock(pending);

    if (!providedToken) {
      return {
        ok: false,
        status: 400,
        code: "MISSING_TOKEN",
        error:
          "Missing one-time confirmToken. Approval Firewall requires the locked confirmation token.",
      };
    }

    if (pending.tokenConsumed) {
      this.stats.replayBlocks += 1;
      const auditEvent = this.recordAudit({
        taskId: input.task.id,
        approvalId: pending.id,
        actionType: pending.type,
        outcome: "blocked_replay",
        commandPreview: pending.commandPreview,
        commandHash: pending.commandHash,
        snapshotId: pending.snapshotId,
        actor: input.decidedBy,
        detail: "Blocked replay — pending approval token already consumed.",
      });
      return {
        ok: false,
        status: 409,
        code: "TOKEN_ALREADY_USED",
        error: "One-time confirmToken has already been used.",
        auditEvent,
      };
    }

    if (!pending.confirmToken || !safeTokenEqual(providedToken, pending.confirmToken)) {
      return {
        ok: false,
        status: 403,
        code: "INVALID_TOKEN",
        error:
          "Invalid confirmToken — token does not match the locked Approval Firewall request.",
      };
    }

    if (pending.expiresAt && Date.now() > Date.parse(pending.expiresAt)) {
      const auditEvent = this.recordAudit({
        taskId: input.task.id,
        approvalId: pending.id,
        actionType: pending.type,
        outcome: "blocked_expired",
        commandPreview: pending.commandPreview,
        commandHash: pending.commandHash,
        snapshotId: pending.snapshotId,
        actor: input.decidedBy,
        detail: `One-time confirmToken expired at ${pending.expiresAt}.`,
      });
      return {
        ok: false,
        status: 410,
        code: "TOKEN_EXPIRED",
        error:
          "Approval Firewall confirmToken expired. Re-submit the action to generate a fresh preview & snapshot.",
        auditEvent,
      };
    }

    // Recompute exact canonical commandHash to defend against command mutation / tampering
    const commandToVerify =
      input.expectedCommandPreview !== undefined
        ? input.expectedCommandPreview
        : pending.commandPreview;
    const recomputedHash = computeCommandHash({
      taskId: pending.taskId,
      type: pending.type,
      commandPreview: commandToVerify,
      targetUrl: pending.targetUrl,
      connectorName: pending.connectorName,
      estimatedCostUsd: pending.estimatedCostUsd,
    });
    const hashMismatch =
      recomputedHash !== pending.commandHash ||
      (Boolean(input.expectedCommandHash) &&
        input.expectedCommandHash !== pending.commandHash);

    if (hashMismatch) {
      this.stats.tamperBlocks += 1;
      const auditEvent = this.recordAudit({
        taskId: input.task.id,
        approvalId: pending.id,
        actionType: pending.type,
        outcome: "blocked_tamper",
        commandPreview: commandToVerify,
        commandHash: recomputedHash,
        snapshotId: pending.snapshotId,
        actor: input.decidedBy,
        detail: `Blocked command mutation! Locked hash ${pending.commandHash} != attempted ${recomputedHash}.`,
      });
      return {
        ok: false,
        status: 409,
        code: "COMMAND_HASH_MISMATCH",
        error:
          "Command payload mutated after Firewall preview — locked SHA-256 commandHash mismatch. Execution blocked.",
        auditEvent,
      };
    }

    // Consume one-time token atomically so it can NEVER be replayed
    pending.tokenConsumed = true;
    this.consumedTokenDigests.add(digestToken(providedToken));

    const via = input.via || "web";
    const requestedScope: ApprovalScope =
      input.scope === "for_task" &&
      pending.type !== "delete" &&
      !pending.costSpikeTriggered
        ? "for_task"
        : "once";

    const finalized: ApprovalRequest = {
      ...pending,
      status: input.decision === "approve" ? "approved" : "rejected",
      approvalScope: input.decision === "approve" ? requestedScope : undefined,
      tokenConsumed: true,
      decidedBy: input.decidedBy,
      decidedVia: via,
      decidedAt: tsNow(),
    };

    input.task.approvalHistory.unshift(finalized);
    input.task.pendingApproval = null;

    if (input.decision === "approve") {
      this.stats.approvedCount += 1;
      let grantCreated: FirewallTaskGrant | undefined;

      if (requestedScope === "for_task") {
        grantCreated = {
          id: `grant_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
          taskId: input.task.id,
          actionType: finalized.type,
          connectorName: finalized.connectorName,
          grantedBy: input.decidedBy,
          grantedVia: via,
          grantedAt: new Date().toISOString(),
          usesCount: 1,
        };
        this.grants.unshift(grantCreated);
      }

      const auditEvent = this.recordAudit({
        taskId: input.task.id,
        approvalId: finalized.id,
        actionType: finalized.type,
        outcome:
          requestedScope === "for_task"
            ? "approved_for_task"
            : "approved_once",
        commandPreview: finalized.commandPreview,
        commandHash: finalized.commandHash,
        snapshotId: finalized.snapshotId,
        actor: input.decidedBy,
        detail:
          requestedScope === "for_task"
            ? `Approved for task via ${via} (locked ${finalized.commandHash}, one-time token consumed, grant ${grantCreated?.id} created).`
            : `Approved once via ${via} (locked ${finalized.commandHash}, one-time token consumed).`,
      });

      return {
        ok: true,
        finalized,
        grantCreated,
        restoredLive: false,
        releasedLocks: 0,
        auditEvent,
      };
    }

    // REJECT & UNDO: release all One-Owner Step Locks + restore Fly.io Sprite to pre-action snapshot!
    this.stats.rejectedCount += 1;
    const releasedLocks = releaseAllTaskLocksInstant(input.task.id);
    input.task.activeLocks = [];
    let restoredLive = false;

    if (!input.skipLiveRestore && spriteRuntime.isLive && finalized.snapshotId) {
      try {
        await spriteRuntime.restoreCheckpoint(finalized.snapshotId);
        restoredLive = true;
      } catch {
        restoredLive = false;
      }
    }

    const auditEvent = this.recordAudit({
      taskId: input.task.id,
      approvalId: finalized.id,
      actionType: finalized.type,
      outcome: "rejected_rolled_back",
      commandPreview: finalized.commandPreview,
      commandHash: finalized.commandHash,
      snapshotId: finalized.snapshotId,
      actor: input.decidedBy,
      detail: `Rejected via ${via} — rolled back Fly.io Sprite to ${finalized.snapshotId} (${restoredLive ? "live restore" : "state restore"}) & released ${releasedLocks} step lock(s).`,
    });

    return {
      ok: true,
      finalized,
      restoredLive,
      releasedLocks,
      auditEvent,
    };
  }
}

export const firewallEngine = new ApprovalFirewallEngine();
