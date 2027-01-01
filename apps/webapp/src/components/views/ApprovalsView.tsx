"use client";

import { useState } from "react";
import type {
  AgentTask,
  ApprovalRequest,
  ApprovalScope,
  FirewallPolicyToggle,
  FirewallStatusSummary,
  RiskyActionType,
  WorkOSAuthSession,
} from "@infinite/shared";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Lock,
  Mic,
  Shield,
  ShieldAlert,
  Trash2,
} from "lucide-react";

interface ApprovalsViewProps {
  task: AgentTask | null;
  history: ApprovalRequest[];
  firewallStatus: FirewallStatusSummary | null;
  authSession?: WorkOSAuthSession | null;
  onWorkOSLogin?: () => Promise<void>;
  onDecideApproval: (
    decision: "approve" | "reject",
    via?: "web" | "voice",
    scope?: ApprovalScope
  ) => Promise<void>;
  onTogglePolicy: (type: RiskyActionType, enabled: boolean) => Promise<void>;
  onRevokeGrant: (taskId: string, grantId?: string) => Promise<void>;
  onOpenVoiceApproval: () => void;
}

const FALLBACK_POLICIES: FirewallPolicyToggle[] = [
  {
    type: "deploy",
    title: "Publishing",
    subtitle: "Live deploys & rollouts",
    enabled: true,
    permissionTool: "fly.deploy",
  },
  {
    type: "send",
    title: "Sending",
    subtitle: "Emails, Slack & X posts",
    enabled: true,
    permissionTool: "email.send",
  },
  {
    type: "pay",
    title: "Paying",
    subtitle: "Billing & >20% spikes",
    enabled: true,
    permissionTool: "billing.spend",
  },
  {
    type: "delete",
    title: "Deleting",
    subtitle: "Files & databases",
    enabled: true,
    permissionTool: "destructive.delete",
  },
];

export function ApprovalsView({
  task,
  history,
  firewallStatus,
  authSession,
  onWorkOSLogin,
  onDecideApproval,
  onTogglePolicy,
  onRevokeGrant,
  onOpenVoiceApproval,
}: ApprovalsViewProps) {
  const [selectedId, setSelectedId] = useState<string>(
    task?.pendingApproval?.id || history[0]?.id || ""
  );
  const [localPolicies, setLocalPolicies] =
    useState<FirewallPolicyToggle[]>(FALLBACK_POLICIES);

  const pending = task?.pendingApproval ?? null;
  const activeItem: ApprovalRequest | null =
    (pending && (selectedId === pending.id || !selectedId) ? pending : null) ||
    history.find((h) => h.id === selectedId) ||
    pending ||
    history[0] ||
    null;

  const policies = firewallStatus?.policies?.length
    ? firewallStatus.policies
    : localPolicies;

  const isPolicyLocked = Boolean(
    authSession?.workosConfigured && !authSession.authenticated
  );

  async function handleToggle(pol: FirewallPolicyToggle) {
    if (isPolicyLocked) {
      if (onWorkOSLogin) {
        await onWorkOSLogin();
      }
      return;
    }
    const next = !pol.enabled;
    setLocalPolicies((prev) =>
      prev.map((p) => (p.type === pol.type ? { ...p, enabled: next } : p))
    );
    await onTogglePolicy(pol.type, next);
  }

  const canApproveForTask = Boolean(
    activeItem &&
      activeItem.allowForTaskScope !== false &&
      activeItem.type !== "delete" &&
      !activeItem.costSpikeTriggered
  );

  const uniqueHistory = (() => {
    const seen = new Set<string>();
    return history.filter((item) => {
      if (!item?.id || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  })();

  return (
    <div className="flex h-full min-w-0 flex-1 overflow-hidden">
      {/* Left 300px Approvals Queue */}
      <section
        aria-label="Approvals queue"
        className="hidden h-full w-[232px] shrink-0 flex-col gap-[16px] overflow-y-auto border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-[16px] md:flex lg:w-[300px] lg:p-[20px]"
      >
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-[20px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
            Approvals
          </h1>
          <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-blue)]">
            Esc Esc stop
          </span>
        </div>

        <span className="text-[12px] font-medium text-[var(--accent-blue)]">
          Waiting for you
        </span>

        {pending ? (
          <button
            type="button"
            onClick={() => setSelectedId(pending.id)}
            className={`flex w-full cursor-pointer flex-col gap-[4px] rounded-[14px] border-[1.5px] bg-[var(--bg-card)] p-[14px] text-left transition-colors ${
              activeItem?.id === pending.id
                ? "border-[var(--accent-blue)]"
                : "border-[var(--border-subtle)]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[14px] font-semibold text-[var(--ink-primary)]">
                {pending.title}
              </span>
            </div>
            <span className="text-[12px] text-[var(--ink-secondary)]">
              {(pending.targetUrl || pending.connectorName).replace(
                /^https?:\/\//,
                ""
              )}{" "}
              · ${pending.estimatedCostUsd.toFixed(2)}
            </span>
            {pending.costSpikeTriggered ? (
              <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-full bg-[var(--bg-danger-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-red)]">
                <AlertTriangle className="size-3" />+{pending.costSpikePct}% cost
                spike hold
              </span>
            ) : (
              <span className="mt-1 inline-flex w-fit items-center gap-1 font-mono text-[10.5px] text-[var(--ink-secondary)]">
                <Lock className="size-3 text-[var(--accent-blue)]" />
                {pending.commandHash?.slice(0, 16) || "sha256:locked"}
              </span>
            )}
          </button>
        ) : (
          <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-[14px] text-[12.5px] text-[var(--ink-secondary)]">
            No pending approvals right now.
          </div>
        )}

        <span className="text-[12px] font-medium text-[var(--ink-secondary)]">
          History
        </span>

        <div className="flex flex-col gap-[4px]">
          {uniqueHistory.map((item) => {
            const isSelected = activeItem?.id === item.id;
            const approved = item.status === "approved";
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`flex w-full cursor-pointer flex-col gap-[2px] rounded-[12px] px-[12px] py-[10px] text-left transition-colors ${
                  isSelected
                    ? "bg-[var(--bg-active-row)]"
                    : "hover:bg-[var(--bg-active-row)]/50"
                }`}
              >
                <span className="text-[13.5px] font-medium text-[var(--ink-primary)]">
                  {item.title}
                </span>
                <span
                  className={`text-[12px] ${
                    approved
                      ? "text-[var(--accent-green)]"
                      : "text-[var(--accent-red)]"
                  }`}
                >
                  {approved
                    ? `Approved${item.approvalScope === "for_task" ? " (task)" : ""} · ${(item.decidedVia || "web").replace(/^./, (c) => c.toUpperCase())}`
                    : `Undone · ${item.snapshotId}`}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Approval Detail Panel */}
      <section className="flex h-full min-w-0 flex-1 flex-col gap-[22px] overflow-y-auto bg-[var(--bg-app)] px-4 py-5 sm:gap-[28px] sm:px-6 sm:py-8 lg:px-[72px] lg:py-[48px]">
        {/* Mobile Approvals Queue Switcher (< md) */}
        {(pending || history.length > 0) && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 md:hidden">
            {pending && (
              <button
                type="button"
                onClick={() => setSelectedId(pending.id)}
                className={`shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-[12px] font-semibold ${
                  activeItem?.id === pending.id
                    ? "border-[var(--accent-blue)] bg-[var(--bg-dock-active)] text-[var(--accent-blue)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--ink-primary)]"
                }`}
              >
                Pending: {pending.title}
              </button>
            )}
            {uniqueHistory.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-[12px] font-medium ${
                  activeItem?.id === item.id
                    ? "border-[var(--accent-blue)] bg-[var(--bg-active-row)] text-[var(--ink-primary)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--ink-secondary)]"
                }`}
              >
                {item.title}
              </button>
            ))}
          </div>
        )}
        {!activeItem && (
          <div className="flex flex-col items-start gap-[10px] rounded-[24px] border border-[var(--border-card)] bg-[var(--bg-card)] p-6 sm:p-[32px]">
            <div className="flex items-center gap-[10px]">
              <Shield className="size-[21px] text-[var(--accent-blue)]" />
              <h2 className="text-[19px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
                Approval Firewall Standing By
              </h2>
            </div>
            <p className="max-w-[680px] text-[14.5px] leading-[1.55] text-[var(--ink-secondary)]">
              No pending or past approvals yet. Whenever Infinite prepares to
              deploy live, send an email or Slack/X message, incur a &gt;20%
              cost spike, or delete data, it will save a Fly.io Sprite
              checkpoint and pause right here for your explicit sign-off.
            </p>
          </div>
        )}
        {activeItem && (
          <div
            className="flex flex-col gap-[20px] rounded-[24px] border border-[var(--border-card)] bg-[var(--bg-card)] p-6 sm:p-[32px]"
            style={{ boxShadow: "var(--shadow-soft)" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-[10px]">
                <Shield className="size-[21px] text-[var(--accent-blue)]" />
                <h2 className="text-[19px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)] sm:text-[21px]">
                  {activeItem.title}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {activeItem.costSpikeTriggered && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-danger-soft)] px-3 py-1 text-[12px] font-semibold text-[var(--accent-red)]">
                    <AlertTriangle className="size-3.5" />+
                    {activeItem.costSpikePct}% cost spike (&gt;20% guard)
                  </span>
                )}
                <span className="text-[13px] font-medium text-[var(--accent-blue)]">
                  {activeItem.snapshotId} saved
                </span>
              </div>
            </div>

            <p className="max-w-[780px] text-[15px] leading-[1.55] text-[var(--ink-secondary)]">
              {activeItem.plainSummary}
            </p>

            {/* Cryptographic Command Lock & One-Time Token Strip */}
            <div className="flex flex-wrap items-center gap-2 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-[12px]">
              <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 break-all font-mono text-[var(--ink-primary)]">
                <Lock className="size-3.5 shrink-0 text-[var(--accent-blue)]" />
                {activeItem.commandHash || "sha256:locked"}
              </span>
              <span className="text-[var(--ink-secondary)]">·</span>
              <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 break-all font-mono text-[var(--ink-secondary)]">
                <KeyRound className="size-3.5 shrink-0 text-[var(--accent-blue)]" />
                {activeItem.tokenConsumed
                  ? "confirmToken consumed (replay blocked)"
                  : activeItem.confirmToken
                    ? `${activeItem.confirmToken.slice(0, 14)}… (1-time)`
                    : "1-time confirmToken armed"}
              </span>
              <span className="text-[var(--ink-secondary)]">·</span>
              <span className="text-[var(--ink-secondary)]">
                Cards sent:{" "}
                <strong className="font-medium text-[var(--ink-primary)]">
                  {activeItem.channelsNotified.join(", ")}
                </strong>
              </span>
            </div>

            <div className="flex flex-col gap-[12px] border-y border-[var(--border-subtle)] py-[16px] text-[14px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--ink-secondary)]">
                  {activeItem.publishedUrl ? "Live URL" : "Destination"}
                </span>
                {(() => {
                  const destUrl = activeItem.publishedUrl || activeItem.targetUrl;
                  if (destUrl && /^https?:\/\//i.test(destUrl)) {
                    return (
                      <a
                        href={destUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-w-0 items-center gap-1.5 break-all font-medium text-[var(--accent-blue)] hover:underline"
                      >
                        <span>{destUrl}</span>
                        <ExternalLink className="size-3.5 shrink-0" />
                      </a>
                    );
                  }
                  return (
                    <span className="min-w-0 break-all font-medium text-[var(--ink-primary)]">
                      {destUrl || activeItem.connectorName}
                    </span>
                  );
                })()}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--ink-secondary)]">
                  Quality Gate
                </span>
                <span className="font-medium text-[var(--ink-primary)]">
                  {task?.qualityReports?.[0]
                    ? `${task.qualityReports[0].status === "passed" ? "Passed" : "Checked"} (${task.qualityReports[0].finalScore}/100)`
                    : "Verified before sign-off"}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--ink-secondary)]">
                  Estimated cost
                </span>
                <span className="font-medium text-[var(--ink-primary)]">
                  ${activeItem.estimatedCostUsd.toFixed(2)} ($
                  {((task?.spentUsd ?? 0) + activeItem.estimatedCostUsd).toFixed(
                    2
                  )}{" "}
                  of ${(task?.budgetCapUsd ?? 15).toFixed(2)} budget)
                  {activeItem.baselineCostUsd &&
                  activeItem.costSpikePct &&
                  activeItem.costSpikePct > 0
                    ? ` · baseline $${activeItem.baselineCostUsd.toFixed(2)}`
                    : ""}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--ink-secondary)]">Undo safety</span>
                <span className="font-medium text-[var(--ink-primary)]">
                  {activeItem.snapshotId} armed — 1-click OS rollback
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--ink-secondary)]">
                  Locked command
                </span>
                <code className="min-w-0 max-w-full break-all font-mono text-[12.5px] font-medium text-[var(--ink-primary)]">
                  {activeItem.commandPreview}
                </code>
              </div>
            </div>

            {activeItem.status === "pending" ? (
              <div className="flex flex-wrap items-center gap-[10px]">
                <button
                  type="button"
                  onClick={() => onDecideApproval("approve", "web", "once")}
                  className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-[24px] py-[11px] text-[14px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
                >
                  Approve Once
                </button>
                <button
                  type="button"
                  disabled={!canApproveForTask}
                  title={
                    canApproveForTask
                      ? "Approve this connector action for the remainder of this task (cost spikes >20% still hold)"
                      : "Disabled for destructive actions or >20% cost spikes"
                  }
                  onClick={() => onDecideApproval("approve", "web", "for_task")}
                  className={`rounded-full px-[20px] py-[11px] text-[14px] font-semibold transition-colors ${
                    canApproveForTask
                      ? "cursor-pointer border border-[var(--border-card)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
                      : "cursor-not-allowed bg-[var(--bg-subtle)] text-[var(--ink-secondary)] opacity-50"
                  }`}
                >
                  Approve for Task
                </button>
                <button
                  type="button"
                  onClick={() => onDecideApproval("reject", "web", "once")}
                  className="cursor-pointer rounded-full bg-[var(--bg-danger-soft)] px-[22px] py-[11px] text-[14px] font-semibold text-[var(--accent-red)] transition-opacity hover:opacity-85"
                >
                  Reject &amp; Undo
                </button>
                <button
                  type="button"
                  onClick={onOpenVoiceApproval}
                  className="inline-flex cursor-pointer items-center gap-[7px] rounded-full bg-[var(--bg-subtle)] px-[18px] py-[11px] text-[14px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
                >
                  <Mic className="size-[16px]" />
                  Voice
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <div
                  className={`inline-flex w-fit items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold ${
                    activeItem.status === "approved"
                      ? "bg-[var(--bg-success-soft)] text-[var(--accent-green)]"
                      : "bg-[var(--bg-danger-soft)] text-[var(--accent-red)]"
                  }`}
                >
                  <CheckCircle2 className="size-4" />
                  {activeItem.status === "approved"
                    ? `Approved (${activeItem.approvalScope === "for_task" ? "for task" : "once"}) via ${activeItem.decidedVia || "web"} (${activeItem.decidedAt || "today"})`
                    : `Undone and rolled back to ${activeItem.snapshotId}`}
                </div>
                {activeItem.status === "approved" &&
                  /^https?:\/\//i.test(
                    activeItem.publishedUrl || task?.publishedUrl || ""
                  ) && (
                    <a
                      href={activeItem.publishedUrl || task?.publishedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-blue)] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
                    >
                      Open Live Site
                      <ExternalLink className="size-3.5" />
                    </a>
                  )}
              </div>
            )}
          </div>
        )}

        {/* Always ask me before (Live Firewall Policy Switches) */}
        <div className="flex flex-col gap-[14px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                Always ask me before
              </h3>
              {isPolicyLocked && (
                <button
                  type="button"
                  onClick={() => void onWorkOSLogin?.()}
                  title="Sign in with WorkOS to modify Firewall policy switches"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11.5px] font-semibold text-amber-600 transition-colors hover:bg-amber-500/25 dark:text-amber-400"
                >
                  <Lock className="size-3" />
                  Sign in with WorkOS to edit
                </button>
              )}
            </div>
            <span className="text-[12px] text-[var(--ink-secondary)]">
              &gt;{firewallStatus?.costSpikeThresholdPct ?? 20}% cost spikes
              always hold automatically
            </span>
          </div>
          <div className="grid grid-cols-1 gap-[14px] sm:grid-cols-2 xl:grid-cols-5">
            {policies.map((pol) => (
              <div
                key={pol.type}
                title={
                  isPolicyLocked
                    ? "Sign in with WorkOS to change Firewall policies"
                    : undefined
                }
                className={`flex items-center justify-between gap-3 rounded-[16px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[16px] ${
                  isPolicyLocked ? "opacity-80" : ""
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-[13.5px] font-medium text-[var(--ink-primary)]">
                    {pol.title}
                    {isPolicyLocked && (
                      <Lock
                        className="size-3 text-[var(--ink-secondary)]"
                        aria-label="Sign in with WorkOS"
                      />
                    )}
                  </div>
                  <div className="text-[12px] text-[var(--ink-secondary)]">
                    {pol.subtitle}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={pol.enabled}
                  aria-label={
                    isPolicyLocked
                      ? `Sign in with WorkOS to edit ${pol.title}`
                      : `Always ask before ${pol.title}`
                  }
                  title={
                    isPolicyLocked ? "Sign in with WorkOS" : `Toggle ${pol.title}`
                  }
                  onClick={() => void handleToggle(pol)}
                  className={`relative h-[24px] w-[40px] shrink-0 cursor-pointer rounded-full transition-colors ${
                    pol.enabled
                      ? "bg-[var(--accent-blue)]"
                      : "bg-[var(--bg-active-row)]"
                  } ${isPolicyLocked ? "opacity-60" : ""}`}
                >
                  <span
                    className={`absolute top-[2px] size-[20px] rounded-full bg-white shadow-xs transition-transform ${
                      pol.enabled ? "left-[18px]" : "left-[2px]"
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Active Task Grants & Security Telemetry */}
        {firewallStatus && (
          <div className="grid grid-cols-1 gap-[16px] lg:grid-cols-2">
            {/* Active Approve-for-Task Grants */}
            <div className="flex flex-col gap-[12px] rounded-[20px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[20px]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="size-4 text-[var(--accent-blue)]" />
                  <h3 className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
                    Active Task Grants ({firewallStatus.activeGrants.length})
                  </h3>
                </div>
                <span className="text-[11.5px] text-[var(--ink-secondary)]">
                  Never bypasses deletes or &gt;20% spikes
                </span>
              </div>

              {firewallStatus.activeGrants.length === 0 ? (
                <p className="text-[13px] text-[var(--ink-secondary)]">
                  No active &ldquo;Approve for Task&rdquo; grants. Every risky
                  action requires fresh one-time sign-off.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {firewallStatus.activeGrants.map((grant) => (
                    <div
                      key={grant.id}
                      className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-[12.5px]"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--ink-primary)]">
                          {grant.actionType} · {grant.connectorName}
                        </div>
                        <div className="text-[11.5px] text-[var(--ink-secondary)]">
                          Task {grant.taskId} · used {grant.usesCount}x · by{" "}
                          {grant.grantedBy}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void onRevokeGrant(grant.taskId, grant.id)
                        }
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[var(--bg-danger-soft)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--accent-red)] hover:opacity-85"
                      >
                        <Trash2 className="size-3" />
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Firewall Security Telemetry & Scrubbed Audit */}
            <div className="flex flex-col gap-[12px] rounded-[20px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[20px]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="size-4 text-[var(--accent-blue)]" />
                  <h3 className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
                    Firewall Defenses &amp; Scrubbed Audit
                  </h3>
                </div>
                <span className="rounded-full bg-[var(--bg-success-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-green)]">
                  Active
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                <div className="rounded-[12px] bg-[var(--bg-subtle)] p-2">
                  <div className="text-[15px] font-semibold text-[var(--ink-primary)]">
                    {firewallStatus.stats.totalIntercepted}
                  </div>
                  <div className="text-[10.5px] text-[var(--ink-secondary)]">
                    Checked
                  </div>
                </div>
                <div className="rounded-[12px] bg-[var(--bg-subtle)] p-2">
                  <div className="text-[15px] font-semibold text-[var(--ink-primary)]">
                    {firewallStatus.stats.costSpikeHolds}
                  </div>
                  <div className="text-[10.5px] text-[var(--ink-secondary)]">
                    Spike Holds
                  </div>
                </div>
                <div className="rounded-[12px] bg-[var(--bg-subtle)] p-2">
                  <div className="text-[15px] font-semibold text-[var(--ink-primary)]">
                    {firewallStatus.stats.replayBlocks}
                  </div>
                  <div className="text-[10.5px] text-[var(--ink-secondary)]">
                    Replay Blks
                  </div>
                </div>
                <div className="rounded-[12px] bg-[var(--bg-subtle)] p-2">
                  <div className="text-[15px] font-semibold text-[var(--ink-primary)]">
                    {firewallStatus.stats.tamperBlocks}
                  </div>
                  <div className="text-[10.5px] text-[var(--ink-secondary)]">
                    Tamper Blks
                  </div>
                </div>
              </div>

              {firewallStatus.recentAudit.length > 0 && (
                <div className="flex max-h-[120px] flex-col gap-1.5 overflow-y-auto pt-1">
                  {firewallStatus.recentAudit.slice(0, 5).map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-2 text-[11.5px]"
                    >
                      <span className="truncate text-[var(--ink-secondary)]">
                        <strong className="font-medium text-[var(--ink-primary)]">
                          {ev.outcome.replace(/_/g, " ")}
                        </strong>{" "}
                        — {ev.detail}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
