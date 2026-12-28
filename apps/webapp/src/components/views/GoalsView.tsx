"use client";

import type {
  AgentTask,
  BrainStatusInfo,
  SpriteStatusInfo,
} from "@infinite/shared";
import { CheckCircle2, Clock, Plus, Shield, Sparkles, Zap } from "lucide-react";

interface GoalsViewProps {
  task: AgentTask;
  spriteStatus: SpriteStatusInfo | null;
  brainStatus: BrainStatusInfo | null;
  onOpenChat: () => void;
  onNewGoal: () => void;
  onSaveCheckpoint: () => Promise<void>;
  onRestoreCheckpoint: (checkpointId: string) => Promise<void>;
}

export function GoalsView({
  task,
  spriteStatus,
  brainStatus,
  onOpenChat,
  onNewGoal,
  onSaveCheckpoint,
  onRestoreCheckpoint,
}: GoalsViewProps) {
  const doneCount = task.checklist.filter((c) => c.status === "done").length;

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col gap-[32px] overflow-y-auto bg-[var(--bg-app)] px-6 py-8 lg:px-[72px] lg:py-[44px]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-[4px]">
          <h1 className="text-[28px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
            Goals
          </h1>
          <p className="text-[14.5px] text-[var(--ink-secondary)]">
            Everything Infinite is working on, in plain English.
          </p>
        </div>

        <button
          type="button"
          onClick={onNewGoal}
          className="inline-flex cursor-pointer items-center gap-[7px] rounded-full bg-[var(--accent-blue)] px-[18px] py-[10px] text-[13.5px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
        >
          <Plus className="size-[16px]" />
          New goal
        </button>
      </div>

      {/* Main 2-Column Split */}
      <div className="flex flex-col gap-[40px] lg:flex-row lg:items-start">
        {/* Left Checklist */}
        <div className="flex min-w-0 flex-1 flex-col gap-[14px]">
          <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-[14px]">
            <div className="flex flex-col gap-[4px]">
              <div className="flex flex-wrap items-center gap-[8px]">
                <h2 className="text-[18px] font-semibold text-[var(--ink-primary)]">
                  {task.title}
                </h2>
                <span className="rounded-full bg-[var(--bg-subtle)] px-[9px] py-[2px] text-[11px] font-medium text-[var(--ink-secondary)]">
                  {task.projectContext?.mode === "existing_github"
                    ? `GitHub · ${task.projectContext.repoUrl?.replace(/^https?:\/\/github\.com\//i, "") || "Existing Repo"}`
                    : task.projectContext?.mode === "existing_local"
                      ? `Local · ${task.projectContext.localPath || "Folder"}`
                      : "New Project"}
                </span>
              </div>
              <p className="text-[13px] text-[var(--ink-secondary)]">
                {doneCount} of {task.checklist.length} steps done · $
                {task.spentUsd.toFixed(2)} of ${task.budgetCapUsd.toFixed(2)}{" "}
                budget
                {task.plan
                  ? ` · 80% guard at $${task.plan.budgetAllocation.warningThresholdUsd.toFixed(2)}`
                  : ""}
              </p>
              {task.plan && (
                <div className="mt-[2px] flex flex-wrap items-center gap-[8px] text-[11.5px] text-[var(--ink-secondary)]">
                  <span className="inline-flex items-center gap-[4px] rounded-full bg-[var(--accent-blue)]/10 px-[8px] py-[2px] font-medium text-[var(--accent-blue)]">
                    <Sparkles className="size-[11px]" />
                    {task.plan.plannerModel}
                  </span>
                  <span className="inline-flex items-center gap-[4px] rounded-full bg-[var(--bg-subtle)] px-[8px] py-[2px] font-medium text-[var(--ink-primary)]">
                    <Zap className="size-[11px] text-[var(--accent-green)]" />
                    Step 1 in {task.plan.firstStepDispatchedMs}ms
                  </span>
                  <span>
                    {task.plan.transport === "sprite_connector"
                      ? "Zero-Key Sprite Connector"
                      : brainStatus?.ready
                        ? "Live Gemini Brain"
                        : task.plan.transport}
                  </span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onOpenChat}
              className="shrink-0 cursor-pointer rounded-full bg-[var(--bg-subtle)] px-[14px] py-[8px] text-[13px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
            >
              Open chat
            </button>
          </div>

          <div className="flex flex-col">
            {task.checklist.map((step) => {
              const isDone = step.status === "done";
              const isWaiting = step.status === "waiting_approval";
              const isRemaining =
                step.status === "remaining" || step.status === "in_progress";

              return (
                <div
                  key={step.id}
                  className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] py-[12px]"
                >
                  <div className="flex items-start gap-[12px]">
                    <div className="pt-[2px]">
                      {isDone ? (
                        <CheckCircle2 className="size-[17px] text-[var(--accent-green)]" />
                      ) : isWaiting ? (
                        <Shield className="size-[17px] text-[var(--accent-blue)]" />
                      ) : (
                        <Clock className="size-[17px] text-[var(--ink-secondary)]" />
                      )}
                    </div>
                    <div className="flex flex-col gap-[3px]">
                      <div className="flex flex-wrap items-center gap-[7px]">
                        <span
                          className={`text-[14.5px] ${
                            isWaiting
                              ? "font-semibold text-[var(--ink-primary)]"
                              : isRemaining
                                ? "font-medium text-[var(--ink-secondary)]"
                                : "font-medium text-[var(--ink-primary)]"
                          }`}
                        >
                          {step.title}
                        </span>
                        {step.executiveRole && (
                          <span className="rounded-full bg-[var(--bg-subtle)] px-[7px] py-[1px] text-[10.5px] font-semibold text-[var(--ink-primary)]">
                            {step.executiveRole}
                          </span>
                        )}
                        {typeof step.estimatedCostUsd === "number" && (
                          <span className="text-[11px] text-[var(--ink-secondary)]">
                            ~${step.estimatedCostUsd.toFixed(2)}
                          </span>
                        )}
                      </div>
                      <span className="text-[13px] text-[var(--ink-secondary)]">
                        {step.detail}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 text-[12px] font-medium ${
                      isWaiting
                        ? "text-[var(--accent-blue)]"
                        : "text-[var(--ink-secondary)]"
                    }`}
                  >
                    {isWaiting
                      ? "Waiting"
                      : step.updatedAt === "Queued"
                        ? "Next"
                        : step.updatedAt}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right 380px Undo Points + Active Team */}
        <div className="flex w-full shrink-0 flex-col gap-[24px] lg:w-[380px]">
          <div className="flex flex-col gap-[14px] rounded-[20px] bg-[var(--bg-subtle)] p-[22px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-[15.5px] font-semibold text-[var(--ink-primary)]">
                  Undo points (48h resilient)
                </h3>
                {spriteStatus?.mode === "live" && (
                  <span className="rounded-full bg-[var(--accent-green)]/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-green)]">
                    Live Sprite
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onSaveCheckpoint}
                className="shrink-0 cursor-pointer rounded-full bg-[var(--bg-card)] px-[11px] py-[5px] text-[11.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
              >
                + Checkpoint
              </button>
            </div>
            <p className="text-[13px] leading-[1.48] text-[var(--ink-secondary)]">
              Every step saves a restore point on{" "}
              <span className="font-medium text-[var(--ink-primary)]">
                {spriteStatus?.spriteName || task.spriteName}
              </span>{" "}
              so crashes auto-resume and mistakes undo in one click.
            </p>

            {(spriteStatus?.mode === "live" && spriteStatus.checkpoints.length > 0
              ? spriteStatus.checkpoints
              : task.checkpoints
            )
              .slice(0, 4)
              .map((ckpt) => (
              <div
                key={ckpt.id}
                className="flex items-center justify-between gap-3 rounded-[12px] bg-[var(--bg-card)] p-[12px]"
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    {ckpt.label}
                  </div>
                  <div className="truncate text-[11.5px] text-[var(--ink-secondary)]">
                    {ckpt.note} · {ckpt.createdAt}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRestoreCheckpoint(ckpt.id)}
                  className="shrink-0 cursor-pointer rounded-full bg-[var(--bg-subtle)] px-[12px] py-[6px] text-[12px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
                >
                  Restore
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-[10px] rounded-[20px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[22px]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15.5px] font-semibold text-[var(--ink-primary)]">
                Executive team (PM Brain)
              </h3>
              <span className="text-[11.5px] font-medium text-[var(--ink-secondary)]">
                {task.workers.length} roles
              </span>
            </div>
            {task.workers.map((worker) => (
              <div
                key={worker.id}
                className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] py-[7px] last:border-b-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-[6px]">
                    {worker.executiveRole && (
                      <span className="rounded-full bg-[var(--bg-subtle)] px-[7px] py-[1px] text-[10.5px] font-semibold text-[var(--ink-primary)]">
                        {worker.executiveRole}
                      </span>
                    )}
                    <span className="truncate text-[13px] font-medium text-[var(--ink-primary)]">
                      {worker.role.replace(/^(CEO|CTO|CFO|CMO)\s*·\s*/i, "")} ·{" "}
                      {worker.engine}
                    </span>
                  </div>
                  {worker.responsibility && (
                    <p className="mt-[2px] truncate text-[11.5px] text-[var(--ink-secondary)]">
                      {worker.responsibility}
                    </p>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-[12.5px] font-medium text-[var(--accent-green)]">
                    {worker.engine === "Playwright" && worker.status === "done"
                      ? "14/14"
                      : worker.status === "done"
                        ? "Done"
                        : worker.status}
                  </div>
                  {typeof worker.budgetUsd === "number" && (
                    <div className="text-[11px] text-[var(--ink-secondary)]">
                      ${worker.costUsd.toFixed(2)} / ${worker.budgetUsd.toFixed(2)}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
