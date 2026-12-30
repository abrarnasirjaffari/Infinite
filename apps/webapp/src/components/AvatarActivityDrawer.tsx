"use client";

import type {
  AgentTask,
  DedicatedAgentIdentity,
  ExecutiveRole,
  PermissionMode,
  PostHogTelemetrySummary,
  ScopedPermissionRule,
  WorkOSAuthSession,
} from "@infinite/shared";
import { Activity, AlertTriangle, BarChart3, Mail, Shield, X } from "lucide-react";
import { RoleBadge } from "./RoleBadge";

interface AvatarActivityDrawerProps {
  open: boolean;
  onClose: () => void;
  authSession: WorkOSAuthSession | null;
  agentIdentity: DedicatedAgentIdentity | null;
  telemetry: PostHogTelemetrySummary | null;
  selectedTask: AgentTask | null;
  onChangePermission: (
    permissionId: string,
    mode: PermissionMode
  ) => Promise<void>;
  onToggleOtpFilter: (enabled: boolean) => Promise<void>;
  onOpenSettings: () => void;
  onOpenLibrary: () => void;
}

const FALLBACK_PERMISSIONS: ScopedPermissionRule[] = [
  {
    id: "perm_sprite_edit",
    tool: "sprite.read_edit",
    label: "Read & edit code on Sprite",
    description: "Safe workspace edits inside the isolated Fly.io Sprite sandbox.",
    mode: "allowed",
    risk: "low",
    requiresRole: "operator",
  },
  {
    id: "perm_github_pr",
    tool: "github.draft_pr",
    label: "Open Draft PR as infinite[bot]",
    description: "1-hour repo-scoped bot token; self-merge is always blocked.",
    mode: "allowed",
    risk: "medium",
    requiresRole: "operator",
  },
  {
    id: "perm_fly_deploy",
    tool: "fly.deploy",
    label: "Publish live to Fly.io",
    description: "Snapshots Sprite first and requires Approval Firewall sign-off.",
    mode: "ask_first",
    risk: "high",
    requiresRole: "owner",
  },
  {
    id: "perm_email_send",
    tool: "email.send",
    label: "Send outbound email (AgentMail)",
    description: "Reading mail is allowed (OTPs hidden); sending pauses for approval.",
    mode: "ask_first",
    risk: "high",
    requiresRole: "owner",
  },
  {
    id: "perm_social_post",
    tool: "social.post_x",
    label: "Post to X / social handle",
    description: "CMO drafts freely; Approval Firewall shows exact post preview first.",
    mode: "ask_first",
    risk: "high",
    requiresRole: "owner",
  },
  {
    id: "perm_billing_spend",
    tool: "billing.spend",
    label: "Spend above soft warning (80%)",
    description: "Alerts at 80% budget and hard-stops execution at 100% cap.",
    mode: "ask_first",
    risk: "high",
    requiresRole: "owner",
  },
  {
    id: "perm_destructive",
    tool: "destructive.delete",
    label: "Delete repos, branches, or prod data",
    description: "Blocked by default — agent cannot perform destructive deletes.",
    mode: "off",
    risk: "high",
    requiresRole: "owner",
  },
];

const MODE_OPTIONS: Array<{ value: PermissionMode; label: string }> = [
  { value: "allowed", label: "Allowed" },
  { value: "ask_first", label: "Ask first" },
  { value: "off", label: "Off" },
];

export function AvatarActivityDrawer({
  open,
  onClose,
  authSession,
  agentIdentity,
  telemetry,
  selectedTask,
  onChangePermission,
  onToggleOtpFilter,
  onOpenSettings,
  onOpenLibrary,
}: AvatarActivityDrawerProps) {
  if (!open) return null;

  const user = authSession?.user;
  const agentMail = agentIdentity?.accounts.find((a) => a.id === "agentmail");
  const permissions =
    authSession && authSession.permissions.length > 0
      ? authSession.permissions
      : FALLBACK_PERMISSIONS;
  const budgetCap = Math.max(0.01, selectedTask?.budgetCapUsd || 15);
  const spent = selectedTask?.spentUsd || 0;
  const budgetPct = selectedTask
    ? Math.min(100, Math.round((spent / budgetCap) * 100))
    : 0;
  const warning80 = Boolean(selectedTask && budgetPct >= 80);
  const hardStopped = Boolean(
    selectedTask && (budgetPct >= 100 || selectedTask.status === "stopped")
  );
  const activeRoles: ExecutiveRole[] = selectedTask
    ? Array.from(
        new Set(
          selectedTask.plan?.activeRoles.map((r) => r.role) ??
            selectedTask.workers
              .map((w) => w.executiveRole)
              .filter((r): r is ExecutiveRole => Boolean(r))
        )
      )
    : [];
  const displayRoles: ExecutiveRole[] =
    activeRoles.length > 0 ? activeRoles : ["CEO", "CTO", "CFO", "CMO"];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Activity, Permissions & PostHog Telemetry"
      className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-[420px] flex-col gap-5 overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[17px] font-semibold text-[var(--ink-primary)]">
                {user
                  ? `${user.firstName}${user.lastName ? " " + user.lastName : ""}`
                  : "Infinite Workspace"}
              </h2>
              <span className="rounded-full bg-[var(--bg-success-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--accent-green)]">
                {user?.role || "owner"} · 0 keys in VM
              </span>
            </div>
            <p className="mt-0.5 text-[12.5px] text-[var(--ink-secondary)]">
              {user?.email || "Not signed in"} · WorkOS RBAC
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="cursor-pointer rounded-full p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* PostHog Speed, Fix Loops & Approval Latency KPIs */}
        <section className="flex flex-col gap-2.5 rounded-[18px] bg-[var(--bg-subtle)] p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink-primary)]">
              <BarChart3 className="size-4 text-[var(--accent-blue)]" />
              PostHog Speed &amp; Quality Metrics
            </div>
            <span className="rounded-full bg-[var(--bg-card)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent-blue)]">
              {telemetry?.mode === "posthog_live"
                ? "PostHog Live"
                : "Telemetry Ready"}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-[12px] bg-[var(--bg-card)] p-2.5">
              <div className="text-[15px] font-semibold text-[var(--ink-primary)]">
                {telemetry && telemetry.kpis.avgBuildSpeedMs > 0
                  ? `${(telemetry.kpis.avgBuildSpeedMs / 1000).toFixed(1)}s`
                  : "—"}
              </div>
              <div className="text-[10.5px] text-[var(--ink-secondary)]">
                Build speed
              </div>
            </div>
            <div className="rounded-[12px] bg-[var(--bg-card)] p-2.5">
              <div className="text-[15px] font-semibold text-[var(--ink-primary)]">
                {telemetry &&
                (telemetry.kpis.qualityPassCount > 0 ||
                  telemetry.kpis.avgFixLoopCount > 0)
                  ? telemetry.kpis.avgFixLoopCount
                  : "—"}
              </div>
              <div className="text-[10.5px] text-[var(--ink-secondary)]">
                Avg fix loops
              </div>
            </div>
            <div className="rounded-[12px] bg-[var(--bg-card)] p-2.5">
              <div className="text-[15px] font-semibold text-[var(--ink-primary)]">
                {telemetry && telemetry.kpis.avgApprovalLatencyMs > 0
                  ? `${telemetry.kpis.avgApprovalLatencyMs}ms`
                  : "—"}
              </div>
              <div className="text-[10.5px] text-[var(--ink-secondary)]">
                Approval lag
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11.5px] text-[var(--ink-secondary)]">
            <span>{telemetry?.totalEvents ?? 0} tracked events</span>
            <span>
              QA pass rate:{" "}
              {telemetry && telemetry.kpis.taskSuccessRatePct > 0
                ? `${telemetry.kpis.taskSuccessRatePct}%`
                : "—"}
            </span>
          </div>
        </section>

        {/* AgentMail OTP & Password-Reset Filter Quick Guard */}
        {agentMail && (
          <section className="flex items-center justify-between gap-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink-primary)]">
                <Mail className="size-3.5 text-[var(--accent-blue)]" />
                OTP &amp; Password-Reset Filter
              </div>
              <p className="mt-0.5 text-[11.5px] text-[var(--ink-secondary)]">
                Auto-redacts 2FA codes &amp; reset links on {agentMail.handle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onToggleOtpFilter(!agentMail.filterOtpEmails)}
              className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-[11.5px] font-semibold ${
                agentMail.filterOtpEmails
                  ? "bg-[var(--bg-success-soft)] text-[var(--accent-green)]"
                  : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
              }`}
            >
              {agentMail.filterOtpEmails ? "ON" : "OFF"}
            </button>
          </section>
        )}

        {/* Active Executive Team + 80% Budget Guard */}
        <section className="flex flex-col gap-2.5 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {displayRoles.map((role) => (
                <RoleBadge key={role} role={role} size="xs" />
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLibrary();
              }}
              className="cursor-pointer text-[11.5px] font-medium text-[var(--accent-blue)] hover:underline"
            >
              Budget &amp; Memory
            </button>
          </div>
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-medium text-[var(--ink-primary)]">
              ${spent.toFixed(2)} / ${budgetCap.toFixed(2)}
            </span>
            {hardStopped ? (
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-red)]">
                <AlertTriangle className="size-3" />
                100% Hard Stop
              </span>
            ) : warning80 ? (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                <AlertTriangle className="size-3" />
                80% Warning ({budgetPct}%)
              </span>
            ) : (
              <span className="text-[11px] text-[var(--ink-secondary)]">
                80% alert at ${(budgetCap * 0.8).toFixed(2)}
              </span>
            )}
          </div>
          <div className="h-[6px] w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div
              className={`h-[6px] rounded-full transition-all ${
                hardStopped
                  ? "bg-[var(--accent-red)]"
                  : warning80
                    ? "bg-amber-500"
                    : "bg-[var(--accent-blue)]"
              }`}
              style={{ width: `${Math.max(6, budgetPct)}%` }}
            />
          </div>
        </section>

        {/* Quick 3-Way Tool Permission Switches */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink-primary)]">
              <Shield className="size-3.5 text-[var(--accent-blue)]" />
              3-Way Tool Permissions
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="cursor-pointer text-[11.5px] font-medium text-[var(--accent-blue)] hover:underline"
            >
              Full settings
            </button>
          </div>
          <div className="flex flex-col divide-y divide-[var(--border-subtle)] rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3">
            {permissions.map((perm) => (
              <div
                key={perm.id}
                data-drawer-permission-row={perm.id}
                className="flex flex-col items-start gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="min-w-0 max-w-full truncate text-[12.5px] font-medium text-[var(--ink-primary)]">
                  {perm.label}
                </span>
                <div className="inline-flex shrink-0 rounded-full bg-[var(--bg-subtle)] p-0.5">
                  {MODE_OPTIONS.map((opt) => {
                    const active = perm.mode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        data-permission-id={perm.id}
                        data-permission-mode={opt.value}
                        onClick={() => void onChangePermission(perm.id, opt.value)}
                        className={`cursor-pointer rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                          active
                            ? opt.value === "off"
                              ? "bg-rose-500 text-white"
                              : opt.value === "ask_first"
                                ? "bg-[var(--accent-blue)] text-white"
                                : "bg-[var(--accent-green)] text-white"
                            : "text-[var(--ink-secondary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Recent Activity Timeline */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink-primary)]">
            <Activity className="size-3.5 text-[var(--accent-blue)]" />
            Recent Activity{selectedTask ? ` (${selectedTask.title})` : ""}
          </div>
          <div className="flex flex-col gap-1.5">
            {!selectedTask || selectedTask.logs.length === 0 ? (
              <div className="rounded-[12px] bg-[var(--bg-subtle)] px-3 py-3 text-[12px] text-[var(--ink-secondary)]">
                No activity yet. Start a goal in Chat to see live logs here.
              </div>
            ) : (
              selectedTask.logs.slice(-5).reverse().map((log) => (
                <div
                  key={log.id}
                  className="rounded-[12px] bg-[var(--bg-subtle)] px-3 py-2 text-[11.5px]"
                >
                  <div className="flex items-center justify-between text-[10.5px] text-[var(--ink-secondary)]">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {log.actor}
                    </span>
                    <span>{log.timestamp}</span>
                  </div>
                  <p className="mt-0.5 text-[var(--ink-secondary)]">
                    {log.message}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </aside>
    </div>
  );
}
