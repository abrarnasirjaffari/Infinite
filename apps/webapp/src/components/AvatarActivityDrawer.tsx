"use client";

import type {
  AgentTask,
  DedicatedAgentIdentity,
  PermissionMode,
  PostHogTelemetrySummary,
  WorkOSAuthSession,
} from "@infinite/shared";
import { Activity, BarChart3, Mail, Shield, X } from "lucide-react";

interface AvatarActivityDrawerProps {
  open: boolean;
  onClose: () => void;
  authSession: WorkOSAuthSession | null;
  agentIdentity: DedicatedAgentIdentity | null;
  telemetry: PostHogTelemetrySummary | null;
  selectedTask: AgentTask;
  onChangePermission: (
    permissionId: string,
    mode: PermissionMode
  ) => Promise<void>;
  onToggleOtpFilter: (enabled: boolean) => Promise<void>;
  onOpenSettings: () => void;
}

const MODE_OPTIONS: Array<{ value: PermissionMode; label: string }> = [
  { value: "allowed", label: "Allow" },
  { value: "ask_first", label: "Ask" },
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
}: AvatarActivityDrawerProps) {
  if (!open) return null;

  const user = authSession?.user;
  const agentMail = agentIdentity?.accounts.find((a) => a.id === "agentmail");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Activity, Permissions & PostHog Telemetry"
      className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-[420px] flex-col gap-5 overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xl"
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
              {user?.email || "abrar@infinite.dev"} · WorkOS RBAC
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
                : "Telemetry Active"}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-[12px] bg-[var(--bg-card)] p-2.5">
              <div className="text-[15px] font-semibold text-[var(--ink-primary)]">
                {telemetry
                  ? `${(telemetry.kpis.avgBuildSpeedMs / 1000).toFixed(1)}s`
                  : "2.5s"}
              </div>
              <div className="text-[10.5px] text-[var(--ink-secondary)]">
                Build speed
              </div>
            </div>
            <div className="rounded-[12px] bg-[var(--bg-card)] p-2.5">
              <div className="text-[15px] font-semibold text-[var(--ink-primary)]">
                {telemetry?.kpis.avgFixLoopCount ?? 1.0}
              </div>
              <div className="text-[10.5px] text-[var(--ink-secondary)]">
                Avg fix loops
              </div>
            </div>
            <div className="rounded-[12px] bg-[var(--bg-card)] p-2.5">
              <div className="text-[15px] font-semibold text-[var(--ink-primary)]">
                {telemetry?.kpis.avgApprovalLatencyMs ?? 18}ms
              </div>
              <div className="text-[10.5px] text-[var(--ink-secondary)]">
                Approval lag
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11.5px] text-[var(--ink-secondary)]">
            <span>{telemetry?.totalEvents ?? 0} tracked events</span>
            <span>
              QA pass rate: {telemetry?.kpis.taskSuccessRatePct ?? 100}%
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

        {/* Quick 3-Way Tool Permission Switches */}
        {authSession && authSession.permissions.length > 0 && (
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink-primary)]">
                <Shield className="size-3.5 text-[var(--accent-blue)]" />
                Quick Tool Permissions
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
              {authSession.permissions.slice(0, 5).map((perm) => (
                <div
                  key={perm.id}
                  className="flex items-center justify-between gap-2 py-2.5"
                >
                  <span className="truncate text-[12.5px] font-medium text-[var(--ink-primary)]">
                    {perm.label}
                  </span>
                  <div className="inline-flex shrink-0 rounded-full bg-[var(--bg-subtle)] p-0.5">
                    {MODE_OPTIONS.map((opt) => {
                      const active = perm.mode === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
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
        )}

        {/* Recent Activity Timeline */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink-primary)]">
            <Activity className="size-3.5 text-[var(--accent-blue)]" />
            Recent Activity ({selectedTask.title})
          </div>
          <div className="flex flex-col gap-1.5">
            {selectedTask.logs.slice(-5).reverse().map((log) => (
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
            ))}
          </div>
        </section>
      </aside>
    </div>
  );
}
