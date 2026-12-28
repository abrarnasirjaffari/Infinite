"use client";

import { useState } from "react";
import type { AgentTask, ApprovalRequest } from "@infinite/shared";
import { CheckCircle2, Mic, Shield } from "lucide-react";

interface ApprovalsViewProps {
  task: AgentTask;
  history: ApprovalRequest[];
  onDecideApproval: (
    decision: "approve" | "reject",
    via?: "web" | "voice"
  ) => Promise<void>;
}

const DEFAULT_POLICIES = [
  { id: "publishing", title: "Publishing", sub: "Live deploys", enabled: true },
  {
    id: "sending",
    title: "Sending",
    sub: "Emails, Slack & posts",
    enabled: true,
  },
  { id: "paying", title: "Paying", sub: "Purchases & billing", enabled: true },
  {
    id: "deleting",
    title: "Deleting",
    sub: "Files & databases",
    enabled: true,
  },
];

export function ApprovalsView({
  task,
  history,
  onDecideApproval,
}: ApprovalsViewProps) {
  const [selectedId, setSelectedId] = useState<string>(
    task.pendingApproval?.id || history[0]?.id || ""
  );
  const [policies, setPolicies] = useState(DEFAULT_POLICIES);

  const pending = task.pendingApproval;
  const activeItem: ApprovalRequest | null =
    (pending && (selectedId === pending.id || !selectedId) ? pending : null) ||
    history.find((h) => h.id === selectedId) ||
    pending ||
    history[0] ||
    null;

  function togglePolicy(id: string) {
    setPolicies((prev) =>
      prev.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p))
    );
  }

  return (
    <div className="flex h-full min-w-0 flex-1 overflow-hidden">
      {/* Left 300px Approvals Queue */}
      <section
        aria-label="Approvals queue"
        className="hidden h-full w-[300px] shrink-0 flex-col gap-[16px] overflow-y-auto border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-[20px] md:flex"
      >
        <h1 className="text-[20px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
          Approvals
        </h1>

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
            <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
              Publish website live
            </span>
            <span className="text-[12px] text-[var(--ink-secondary)]">
              {(pending.targetUrl || "acme-cloud.fly.dev").replace(
                /^https?:\/\//,
                ""
              )}{" "}
              · ${pending.estimatedCostUsd.toFixed(2)}
            </span>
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
          {history.map((item) => {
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
                    ? `Approved · ${(item.decidedVia || "web").replace(/^./, (c) => c.toUpperCase())}`
                    : `Undone · ${item.snapshotId}`}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Approval Detail Panel */}
      <section className="flex h-full min-w-0 flex-1 flex-col gap-[32px] overflow-y-auto bg-[var(--bg-app)] px-6 py-8 lg:px-[72px] lg:py-[48px]">
        {activeItem && (
          <div
            className="flex flex-col gap-[22px] rounded-[24px] border border-[var(--border-card)] bg-[var(--bg-card)] p-6 sm:p-[32px]"
            style={{ boxShadow: "var(--shadow-soft)" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-[10px]">
                <Shield className="size-[21px] text-[var(--accent-blue)]" />
                <h2 className="text-[19px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)] sm:text-[21px]">
                  {activeItem.title}
                </h2>
              </div>
              <span className="text-[13px] font-medium text-[var(--accent-blue)]">
                {activeItem.snapshotId.startsWith("Snapshot")
                  ? `${activeItem.snapshotId} saved`
                  : "Snapshot #14 saved"}
              </span>
            </div>

            <p className="max-w-[780px] text-[15px] leading-[1.55] text-[var(--ink-secondary)]">
              {activeItem.plainSummary}
            </p>

            <div className="flex flex-col gap-[12px] border-y border-[var(--border-subtle)] py-[16px] text-[14px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--ink-secondary)]">Destination</span>
                <span className="font-medium text-[var(--ink-primary)]">
                  {activeItem.targetUrl || "https://acme-cloud.fly.dev"}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--ink-secondary)]">
                  Checks passed
                </span>
                <span className="font-medium text-[var(--ink-primary)]">
                  14 / 14 visual &amp; link checks
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--ink-secondary)]">
                  Estimated cost
                </span>
                <span className="font-medium text-[var(--ink-primary)]">
                  ${activeItem.estimatedCostUsd.toFixed(2)} ($
                  {(task.spentUsd + activeItem.estimatedCostUsd).toFixed(2)} of
                  ${task.budgetCapUsd.toFixed(2)} budget)
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--ink-secondary)]">Undo safety</span>
                <span className="font-medium text-[var(--ink-primary)]">
                  Snapshot #14 armed — 1-click OS rollback
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--ink-secondary)]">Command</span>
                <code className="font-mono text-[12.5px] font-medium text-[var(--ink-primary)]">
                  {activeItem.commandPreview}
                </code>
              </div>
            </div>

            {activeItem.status === "pending" ? (
              <div className="flex flex-wrap items-center gap-[12px]">
                <button
                  type="button"
                  onClick={() => onDecideApproval("approve", "web")}
                  className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-[28px] py-[12px] text-[14.5px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => onDecideApproval("reject", "web")}
                  className="cursor-pointer rounded-full bg-[var(--bg-danger-soft)] px-[24px] py-[12px] text-[14.5px] font-semibold text-[var(--accent-red)] transition-opacity hover:opacity-85"
                >
                  Reject &amp; Undo
                </button>
                <button
                  type="button"
                  onClick={() => onDecideApproval("approve", "voice")}
                  className="inline-flex cursor-pointer items-center gap-[7px] rounded-full bg-[var(--bg-subtle)] px-[20px] py-[12px] text-[14px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
                >
                  <Mic className="size-[16px]" />
                  Voice
                </button>
              </div>
            ) : (
              <div
                className={`inline-flex w-fit items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold ${
                  activeItem.status === "approved"
                    ? "bg-[var(--bg-success-soft)] text-[var(--accent-green)]"
                    : "bg-[var(--bg-danger-soft)] text-[var(--accent-red)]"
                }`}
              >
                <CheckCircle2 className="size-4" />
                {activeItem.status === "approved"
                  ? `Approved via ${activeItem.decidedVia || "web"} (${activeItem.decidedAt || "today"})`
                  : `Undone and rolled back to ${activeItem.snapshotId}`}
              </div>
            )}
          </div>
        )}

        {/* Always ask me before */}
        <div className="flex flex-col gap-[14px]">
          <h3 className="text-[16px] font-semibold text-[var(--ink-primary)]">
            Always ask me before
          </h3>
          <div className="grid grid-cols-1 gap-[14px] sm:grid-cols-2 xl:grid-cols-4">
            {policies.map((pol) => (
              <div
                key={pol.id}
                className="flex items-center justify-between gap-3 rounded-[16px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[16px]"
              >
                <div>
                  <div className="text-[13.5px] font-medium text-[var(--ink-primary)]">
                    {pol.title}
                  </div>
                  <div className="text-[12px] text-[var(--ink-secondary)]">
                    {pol.sub}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={pol.enabled}
                  aria-label={`Always ask before ${pol.title}`}
                  onClick={() => togglePolicy(pol.id)}
                  className={`relative h-[24px] w-[40px] shrink-0 cursor-pointer rounded-full transition-colors ${
                    pol.enabled
                      ? "bg-[var(--accent-blue)]"
                      : "bg-[var(--bg-active-row)]"
                  }`}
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
      </section>
    </div>
  );
}
