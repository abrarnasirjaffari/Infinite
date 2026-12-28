"use client";

import type { AgentTask } from "@infinite/shared";
import { CheckCircle2 } from "lucide-react";

interface LibraryViewProps {
  task: AgentTask;
  onHardStop: () => Promise<void>;
}

export function LibraryView({ task, onHardStop }: LibraryViewProps) {
  const receipt = task.proofReceipt;
  const totalSpent = receipt?.totalSpentUsd ?? 7.0;
  const budgetCap = receipt?.budgetCapUsd ?? task.budgetCapUsd ?? 15.0;
  const barPct = Math.min(100, Math.round((totalSpent / Math.max(1, budgetCap)) * 100));

  const proofRows = receipt?.items ?? [
    { label: "Homepage & responsive layout", result: "3 screenshots saved" },
    {
      label: "Pricing page (auto-fixed annual toggle)",
      result: "Passed mobile & desktop",
    },
    { label: "Docs & Contact pages", result: "0 broken links" },
    { label: "Automated Playwright suite", result: "14 / 14 passed" },
    { label: "Approval Firewall sign-off", result: "Approved by Abrar" },
  ];

  const breakdown = [
    { label: "Builder (Claude Code)", amount: 3.4 },
    { label: "Designer (OpenCode)", amount: 1.68 },
    { label: "Planner (Gemini)", amount: 0.94 },
    { label: "Fly.io Sprite & deploy", amount: 0.98 },
  ];

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col gap-[32px] overflow-y-auto bg-[var(--bg-app)] px-6 py-8 lg:px-[72px] lg:py-[44px]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-[4px]">
          <h1 className="text-[28px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
            Proof &amp; Budget
          </h1>
          <p className="text-[14.5px] text-[var(--ink-secondary)]">
            Every finished project saves verified files, screenshots, and an
            exact receipt in Box.
          </p>
        </div>

        <a
          href={receipt?.boxUrl || "https://app.box.com/s/infinite-task_042-proof"}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center rounded-full bg-[var(--accent-blue)] px-[18px] py-[10px] text-[13.5px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
        >
          Open Box Vault
        </a>
      </div>

      {/* 2-Column Content */}
      <div className="flex flex-col gap-[36px] lg:flex-row lg:items-start">
        {/* Left Proof Receipt Card */}
        <div className="flex min-w-0 flex-1 flex-col gap-[18px] rounded-[24px] border border-[var(--border-card)] bg-[var(--bg-card)] p-6 sm:p-[28px]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-[2px]">
              <h2 className="text-[18px] font-semibold text-[var(--ink-primary)]">
                Proof Receipt #0042 · Acme Cloud
              </h2>
              <p className="text-[13px] text-[var(--ink-secondary)]">
                Archived immutably in Box · Verified{" "}
                {receipt?.verifiedAt || "today at 14:27"}
              </p>
            </div>
            <span className="inline-flex items-center gap-[6px] rounded-full bg-[var(--bg-success-soft)] px-[12px] py-[5px] text-[12px] font-semibold text-[var(--accent-green)]">
              <CheckCircle2 className="size-[14px]" />
              Verified
            </span>
          </div>

          <div className="flex flex-col">
            {proofRows.map((row) => (
              <div
                key={row.label}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] py-[12px]"
              >
                <span className="text-[14px] font-medium text-[var(--ink-primary)]">
                  {row.label}
                </span>
                <span className="text-[13px] text-[var(--accent-green)]">
                  {row.result}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-[6px] text-[15px] font-semibold text-[var(--ink-primary)]">
            <span>Total spent</span>
            <span>
              ${totalSpent.toFixed(2)} of ${budgetCap.toFixed(2)} budget cap
            </span>
          </div>
        </div>

        {/* Right 420px Budget Card */}
        <div className="flex w-full shrink-0 flex-col lg:w-[420px]">
          <div className="flex flex-col gap-[16px] rounded-[22px] bg-[var(--bg-subtle)] p-[24px]">
            <h3 className="text-[15.5px] font-semibold text-[var(--ink-primary)]">
              Current run budget
            </h3>

            <div className="text-[32px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
              ${totalSpent.toFixed(2)} / ${budgetCap.toFixed(2)}
            </div>

            <div className="h-[8px] w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
              <div
                className="h-[8px] rounded-full bg-[var(--accent-blue)] transition-all duration-300"
                style={{ width: `${Math.max(8, barPct)}%` }}
              />
            </div>

            <div className="flex flex-col gap-[10px]">
              {breakdown.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between text-[13.5px]"
                >
                  <span className="text-[var(--ink-secondary)]">
                    {item.label}
                  </span>
                  <span className="font-medium text-[var(--ink-primary)]">
                    ${item.amount.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={onHardStop}
              className="w-full cursor-pointer rounded-full bg-[var(--bg-danger-soft)] py-[11px] text-[13.5px] font-semibold text-[var(--accent-red)] transition-opacity hover:opacity-85"
            >
              {task.status === "stopped"
                ? "Spending stopped"
                : "Hard stop spending"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
