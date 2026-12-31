"use client";

import { useState } from "react";
import type {
  AgentTask,
  BrainStatusInfo,
  BugFixLesson,
  DoctorReport,
  SpeedClockSummary,
  SpriteStatusInfo,
  ThinkingEffort,
  WorkerCliEngine,
  WorkerProgressEvent,
  WorkerRuntimeStatus,
} from "@infinite/shared";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  Lock,
  Plus,
  Shield,
  Cpu,
  Terminal,
  Trash2,
  Zap,
} from "lucide-react";
import { RoleBadge } from "../RoleBadge";
import { TimeHorizonBar } from "../TimeHorizonBar";
import { API_URL } from "@/lib/api";
import {
  getExecutionModeMeta,
  isInfraWorkerLabel,
} from "@/lib/engineDisplay";

interface GoalsViewProps {
  task: AgentTask | null;
  spriteStatus: SpriteStatusInfo | null;
  brainStatus: BrainStatusInfo | null;
  workerStatus: WorkerRuntimeStatus | null;
  workerProgress?: WorkerProgressEvent[];
  lessons: BugFixLesson[];
  speedClocks: SpeedClockSummary | null;
  doctorReport: DoctorReport | null;
  onOpenChat: () => void;
  onNewGoal: () => void;
  onSaveCheckpoint: () => Promise<void>;
  onRestoreCheckpoint: (checkpointId: string) => Promise<void>;
  onRecoverTask: () => Promise<void>;
  onExtendHorizon?: (taskId: string, hours?: number) => Promise<void>;
  onSwapStepAssignment?: (
    taskId: string,
    stepId: string,
    patch: {
      engine?: WorkerCliEngine;
      model?: string;
      thinkingEffort?: ThinkingEffort;
    }
  ) => Promise<void>;
  onSwapWorkerAssignment?: (
    taskId: string,
    workerId: string,
    patch: {
      engine?: WorkerCliEngine;
      model?: string;
      thinkingEffort?: ThinkingEffort;
    }
  ) => Promise<void>;
  onMintPrivateLaunchLink?: (
    engine: WorkerCliEngine
  ) => Promise<{
    signedLaunchPath: string;
    targetUrl: string;
    sshFallbackCommand: string;
  } | null>;
  onRunDoctor: () => Promise<void>;
  onSavePlaybook: (input: {
    name: string;
    description: string;
    triggers?: string[];
    preferredEngine?: WorkerCliEngine;
    markdown: string;
  }) => Promise<void>;
  onDeletePlaybook: (slug: string) => Promise<void>;
  onDeleteLesson: (id: string) => Promise<void>;
}

const MAX_PLAYBOOK_NAME_CHARS = 80;
const MAX_PLAYBOOK_MARKDOWN_BYTES = 16 * 1024;
const INVISIBLE_PLAYBOOK_CHARS_RE =
  /[\u200B-\u200F\u061C\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const DANGEROUS_PLAYBOOK_NAME_RE = /(?:\.\.|[/\\~\0`$;|<>]|^\.)/;
const SAFE_PLAYBOOK_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;

function computePlaybookSlug(raw: string): string {
  return raw
    .replace(INVISIBLE_PLAYBOOK_CHARS_RE, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
}

function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

export function GoalsView({
  task,
  spriteStatus,
  brainStatus,
  workerStatus,
  workerProgress = [],
  lessons,
  speedClocks,
  doctorReport,
  onOpenChat,
  onNewGoal,
  onSaveCheckpoint,
  onRestoreCheckpoint,
  onRecoverTask,
  onExtendHorizon,
  onSwapStepAssignment,
  onSwapWorkerAssignment,
  onMintPrivateLaunchLink,
  onRunDoctor,
  onSavePlaybook,
  onDeletePlaybook,
  onDeleteLesson,
}: GoalsViewProps) {
  const [teachingOpen, setTeachingOpen] = useState(false);
  const [pbName, setPbName] = useState("");
  const [pbTriggers, setPbTriggers] = useState("");
  const [pbMarkdown, setPbMarkdown] = useState("");
  const [pbError, setPbError] = useState<string | null>(null);
  const [savingPb, setSavingPb] = useState(false);
  const [runningDoctor, setRunningDoctor] = useState(false);
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [editingWorkerId, setEditingWorkerId] = useState<string | null>(null);
  const [expandedDiffKey, setExpandedDiffKey] = useState<string | null>(null);
  const [openingEngine, setOpeningEngine] = useState<WorkerCliEngine | null>(null);
  const platformsList = workerStatus?.installedPlatforms || [];

  async function handleOpenLiveWorkspace(engine: WorkerCliEngine) {
    if (!onMintPrivateLaunchLink || openingEngine) return;
    setOpeningEngine(engine);
    try {
      const link = await onMintPrivateLaunchLink(engine);
      if (link?.signedLaunchPath) {
        window.open(`${API_URL}${link.signedLaunchPath}`, "_blank", "noopener,noreferrer");
      }
    } finally {
      setOpeningEngine(null);
    }
  }

  const pbMarkdownBytes = utf8ByteLength(pbMarkdown);

  async function handleRunDoctorClick() {
    setRunningDoctor(true);
    try {
      await onRunDoctor();
    } finally {
      setRunningDoctor(false);
    }
  }

  async function handleCreatePlaybook(e: React.FormEvent) {
    e.preventDefault();
    if (savingPb) return;

    const cleanName = pbName.replace(INVISIBLE_PLAYBOOK_CHARS_RE, "").trim();
    const cleanMarkdown = pbMarkdown.replace(INVISIBLE_PLAYBOOK_CHARS_RE, "").trim();

    if (!cleanName || cleanName.length < 2) {
      setPbError("Playbook name is required (at least 2 visible characters).");
      return;
    }
    if (cleanName.length > MAX_PLAYBOOK_NAME_CHARS) {
      setPbError(`Playbook name cannot exceed ${MAX_PLAYBOOK_NAME_CHARS} characters.`);
      return;
    }
    if (DANGEROUS_PLAYBOOK_NAME_RE.test(cleanName)) {
      setPbError(
        "Playbook name cannot contain path traversal or shell characters (../, /, \\, ~, $, ;, |, <, >)."
      );
      return;
    }
    const slug = computePlaybookSlug(cleanName);
    if (!slug || !SAFE_PLAYBOOK_SLUG_RE.test(slug)) {
      setPbError("Playbook name must include alphanumeric characters (2–48 slug chars).");
      return;
    }
    const existing = (workerStatus?.playbooks || []).find(
      (p) =>
        p.slug === slug ||
        p.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (existing) {
      setPbError(
        existing.builtIn
          ? `Cannot overwrite protected built-in playbook "${existing.slug}". Choose a different name.`
          : `A playbook named "${existing.name}" (${existing.slug}) already exists. Choose a unique name.`
      );
      return;
    }
    if (!cleanMarkdown) {
      setPbError("Playbook SKILL.md body cannot be empty.");
      return;
    }
    const bodyBytes = utf8ByteLength(cleanMarkdown + "\n");
    if (bodyBytes > MAX_PLAYBOOK_MARKDOWN_BYTES) {
      setPbError(
        `Playbook SKILL.md body exceeds the 16 KB limit (${bodyBytes.toLocaleString()} bytes).`
      );
      return;
    }

    setPbError(null);
    setSavingPb(true);
    try {
      await onSavePlaybook({
        name: cleanName,
        description: cleanName,
        triggers: pbTriggers
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        markdown: cleanMarkdown,
      });
      setPbName("");
      setPbTriggers("");
      setPbMarkdown("");
      setPbError(null);
      setTeachingOpen(false);
    } catch (err) {
      setPbError(
        err instanceof Error ? err.message : "Failed to save SKILL.md playbook."
      );
    } finally {
      setSavingPb(false);
    }
  }
  const doneCount = task
    ? task.checklist.filter((c) => c.status === "done").length
    : 0;
  const budgetPct = task
    ? Math.min(
        100,
        Math.round((task.spentUsd / Math.max(0.01, task.budgetCapUsd)) * 100)
      )
    : 0;
  const warning80 = Boolean(
    task &&
      (budgetPct >= 80 || task.resilience?.budgetLedger?.warning80Emitted)
  );

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col gap-[24px] overflow-y-auto bg-[var(--bg-app)] px-4 py-5 sm:gap-[32px] sm:px-6 sm:py-8 lg:px-[72px] lg:py-[44px]">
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
          {!task ? (
            <div className="flex flex-col items-start gap-[12px] rounded-[22px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[28px]">
              <h2 className="text-[18px] font-semibold text-[var(--ink-primary)]">
                No active goals yet
              </h2>
              <p className="max-w-[520px] text-[14px] leading-[1.55] text-[var(--ink-secondary)]">
                Start your first goal in Chat — Gemini PM Brain will plan the
                steps, assign CEO/CTO/CFO/CMO workers on your Fly.io Sprite, and
                save 48-hour undo checkpoints automatically.
              </p>
              <button
                type="button"
                onClick={onNewGoal}
                className="inline-flex cursor-pointer items-center gap-[7px] rounded-full bg-[var(--accent-blue)] px-[18px] py-[10px] text-[13.5px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
              >
                <Plus className="size-[16px]" />
                Start your first goal
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-[14px]">
                <div className="flex flex-col gap-[4px]">
                  <div className="flex flex-wrap items-center gap-[8px]">
                    <h2 className="text-[18px] font-semibold text-[var(--ink-primary)]">
                      {task.title}
                    </h2>
                    <span className="rounded-full bg-[var(--bg-subtle)] px-[9px] py-[2px] text-[11px] font-medium text-[var(--ink-secondary)]">
                      {task.projectContext?.mode === "chat"
                        ? "Direct Chat"
                        : task.projectContext?.mode === "existing_github"
                          ? `GitHub · ${task.projectContext.repoUrl?.replace(/^https?:\/\/github\.com\//i, "") || "Existing Repo"}`
                          : task.projectContext?.mode === "existing_local"
                            ? `Local · ${task.projectContext.localPath || "Folder"}`
                            : "New Project"}
                    </span>
                  </div>
                  <p className="flex flex-wrap items-center gap-[6px] text-[13px] text-[var(--ink-secondary)]">
                    <span>
                      {doneCount} of {task.checklist.length} steps done · $
                      {task.spentUsd.toFixed(2)} of $
                      {task.budgetCapUsd.toFixed(2)} budget
                    </span>
                    {warning80 ? (
                      <span className="inline-flex items-center gap-[4px] rounded-full bg-amber-500/15 px-[8px] py-[1px] text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        <AlertTriangle className="size-[11px]" />
                        {budgetPct >= 100
                          ? "100% Hard Stop"
                          : `80% Warning (${budgetPct}%)`}
                      </span>
                    ) : (
                      task.plan && (
                        <span>
                          · 80% guard at $
                          {task.plan.budgetAllocation.warningThresholdUsd.toFixed(
                            2
                          )}
                        </span>
                      )
                    )}
                  </p>
                  {task.plan && (
                    <div className="mt-[2px] flex flex-wrap items-center gap-[8px] text-[11.5px] text-[var(--ink-secondary)]">
                      <span className="inline-flex items-center gap-[4px] rounded-full bg-[var(--accent-blue)]/10 px-[8px] py-[2px] font-medium text-[var(--accent-blue)]">
                        <Cpu className="size-[11px]" />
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

              <TimeHorizonBar task={task} onExtendHorizon={onExtendHorizon} />

              <div className="flex flex-col">
                {task.checklist.map((step) => {
                  const isDone = step.status === "done";
                  const isWaiting = step.status === "waiting_approval";
                  const isRemaining =
                    step.status === "remaining" ||
                    step.status === "in_progress";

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
                              <RoleBadge role={step.executiveRole} size="xs" />
                            )}
                            {typeof step.estimatedCostUsd === "number" && (
                              <span className="text-[11px] text-[var(--ink-secondary)]">
                                ~${step.estimatedCostUsd.toFixed(2)}
                              </span>
                            )}
                            {typeof step.estimatedMinutes === "number" && (
                              <span className="text-[11px] text-[var(--ink-secondary)]">
                                · ~{step.estimatedMinutes}m
                              </span>
                            )}
                          </div>
                          <span className="text-[13px] text-[var(--ink-secondary)]">
                            {step.detail}
                          </span>
                          {!isInfraWorkerLabel(step.worker) &&
                            !step.requiresApproval &&
                            step.worker && (() => {
                              const modeMeta = getExecutionModeMeta(
                                step.executionMode,
                                step.fallbackFromNative
                              );
                              return (
                                <div className="mt-[2px] flex flex-col gap-[6px]">
                                  <div className="flex flex-wrap items-center gap-[6px]">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingStepId((cur) =>
                                          cur === step.id ? null : step.id
                                        )
                                      }
                                      title="Click to swap platform, model, or thinking effort live"
                                      className="inline-flex cursor-pointer items-center gap-[4px] rounded-full bg-[var(--bg-subtle)] px-[8px] py-[1.5px] text-[11px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--accent-blue)]/12 hover:text-[var(--accent-blue)]"
                                    >
                                      Using: {step.worker}
                                      {step.model ? ` · ${step.model}` : ""}
                                      {step.thinkingEffort ? ` (${step.thinkingEffort})` : ""}
                                    </button>
                                    {onMintPrivateLaunchLink && step.engine && (
                                      <button
                                        type="button"
                                        disabled={openingEngine === step.engine}
                                        onClick={() =>
                                          void handleOpenLiveWorkspace(
                                            step.engine as WorkerCliEngine
                                          )
                                        }
                                        title={`Open private ${step.worker} workspace on Sprite`}
                                        className="inline-flex cursor-pointer items-center gap-[4px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[8px] py-[1.5px] text-[11px] font-medium text-[var(--accent-blue)] transition-colors hover:border-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/8 disabled:opacity-50"
                                      >
                                        <ExternalLink className="size-[10.5px]" />
                                        {openingEngine === step.engine
                                          ? "Opening…"
                                          : `Open ${step.worker}`}
                                      </button>
                                    )}
                                    {modeMeta && (
                                      <span
                                        className={`inline-flex items-center gap-[4px] rounded-full border px-[7px] py-[1px] text-[10.5px] font-medium ${modeMeta.pillClass}`}
                                      >
                                        <span
                                          className={`size-[5px] rounded-full ${modeMeta.dotClass}`}
                                          aria-hidden="true"
                                        />
                                        {modeMeta.shortLabel}
                                      </span>
                                    )}
                                    {step.selectionReason && (
                                      <span className="text-[11.5px] text-[var(--ink-secondary)]">
                                        — {step.selectionReason}
                                      </span>
                                    )}
                                  </div>

                                  {editingStepId === step.id &&
                                    onSwapStepAssignment && (
                                      <div className="flex flex-wrap items-center gap-[6px] rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-[8px]">
                                        <select
                                          aria-label="Swap ticket platform"
                                          value={step.engine || "claude-code"}
                                          onChange={(e) => {
                                            const eng = e.target.value as WorkerCliEngine;
                                            const p = platformsList.find((x) => x.engine === eng);
                                            void onSwapStepAssignment(task.id, step.id, {
                                              engine: eng,
                                              model: p?.defaultModel,
                                            });
                                          }}
                                          className="rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-[7px] py-[4px] text-[11.5px] text-[var(--ink-primary)]"
                                        >
                                          {platformsList.map((p) => (
                                            <option key={p.engine} value={p.engine}>
                                              {p.label}
                                            </option>
                                          ))}
                                        </select>
                                        <select
                                          aria-label="Swap ticket model"
                                          value={step.model || ""}
                                          onChange={(e) =>
                                            void onSwapStepAssignment(task.id, step.id, {
                                              model: e.target.value,
                                            })
                                          }
                                          className="rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-[7px] py-[4px] text-[11.5px] text-[var(--ink-primary)]"
                                        >
                                          <option value="">Default model</option>
                                          {(
                                            platformsList.find(
                                              (p) => p.engine === (step.engine || "claude-code")
                                            )?.availableModels || []
                                          ).map((m) => (
                                            <option key={m} value={m}>
                                              {m}
                                            </option>
                                          ))}
                                        </select>
                                        <select
                                          aria-label="Swap ticket thinking effort"
                                          value={step.thinkingEffort || "medium"}
                                          onChange={(e) =>
                                            void onSwapStepAssignment(task.id, step.id, {
                                              thinkingEffort: e.target.value as ThinkingEffort,
                                            })
                                          }
                                          className="rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-[7px] py-[4px] text-[11.5px] capitalize text-[var(--ink-primary)]"
                                        >
                                          <option value="low">Low</option>
                                          <option value="medium">Medium</option>
                                          <option value="high">High</option>
                                        </select>
                                        <button
                                          type="button"
                                          onClick={() => setEditingStepId(null)}
                                          className="cursor-pointer rounded-full bg-[var(--bg-subtle)] px-[8px] py-[3px] text-[11px] font-medium text-[var(--ink-secondary)]"
                                        >
                                          Done
                                        </button>
                                      </div>
                                    )}
                                </div>
                              );
                            })()}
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

              {/* Live Streaming Worker Progress & Multi-File Diffs */}
              {(workerProgress.length > 0 || (task.workerRuns && task.workerRuns.length > 0)) && (
                <div className="mt-[10px] flex flex-col gap-[12px] rounded-[18px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[16px]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-[7px]">
                      <Activity className="size-[15px] text-[var(--accent-blue)]" />
                      <h3 className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
                        Live Worker Progress &amp; File Diffs
                      </h3>
                    </div>
                    <span className="text-[11.5px] text-[var(--ink-secondary)]">
                      {task.workerRuns?.length || 0} run(s)
                    </span>
                  </div>

                  {workerProgress.length > 0 && (
                    <div className="flex flex-col gap-[4px] rounded-[12px] bg-[var(--bg-subtle)] p-[10px] font-mono text-[11.5px]">
                      {workerProgress.slice(0, 4).map((ev, i) => (
                        <div
                          key={`${ev.stepId}_${ev.phase}_${i}`}
                          className="flex items-start justify-between gap-2 text-[var(--ink-primary)]"
                        >
                          <span className="truncate">
                            <span className="font-semibold text-[var(--accent-blue)]">
                              [{ev.engine}{ev.model ? `:${ev.model}` : ""}]
                            </span>{" "}
                            {ev.line || `${ev.phase} — ${ev.stepTitle}`}
                          </span>
                          <span className="shrink-0 text-[10.5px] text-[var(--ink-secondary)]">
                            {ev.phase}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {(task.workerRuns || []).slice(0, 4).map((run) => (
                    <div
                      key={run.id}
                      className="flex flex-col gap-[6px] rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-app)] p-[12px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                        <div className="flex flex-wrap items-center gap-[6px]">
                          <span className="font-semibold text-[var(--ink-primary)]">
                            {run.stepTitle}
                          </span>
                          <span className="rounded-full bg-[var(--bg-subtle)] px-[7px] py-[1px] text-[10.5px] text-[var(--ink-secondary)]">
                            {run.engine}
                            {run.model ? ` · ${run.model}` : ""}
                          </span>
                        </div>
                        <span className="text-[11px] text-[var(--ink-secondary)]">
                          {run.filesTouched.length} file(s) · {run.durationMs}ms
                        </span>
                      </div>

                      {run.diffs && run.diffs.length > 0 ? (
                        <div className="flex flex-col gap-[4px]">
                          {run.diffs.map((d) => {
                            const diffKey = `${run.id}:${d.path}`;
                            const isExpanded = expandedDiffKey === diffKey;
                            return (
                              <div key={diffKey} className="flex flex-col gap-[4px]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedDiffKey(isExpanded ? null : diffKey)
                                  }
                                  className="flex cursor-pointer items-center justify-between gap-2 rounded-[8px] bg-[var(--bg-subtle)] px-[8px] py-[4px] text-left font-mono text-[11.5px] hover:bg-[var(--bg-active-row)]"
                                >
                                  <span className="truncate text-[var(--ink-primary)]">
                                    {d.path}
                                  </span>
                                  <span className="flex shrink-0 items-center gap-[6px]">
                                    <span className="text-[var(--accent-green)]">
                                      +{d.additions}
                                    </span>
                                    <span className="text-[var(--accent-red)]">
                                      -{d.deletions}
                                    </span>
                                  </span>
                                </button>
                                {isExpanded && d.patchPreview && (
                                  <pre className="max-h-[180px] overflow-auto rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-[8px] font-mono text-[10.5px] leading-[1.45] text-[var(--ink-secondary)]">
                                    {d.patchPreview}
                                  </pre>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-[5px]">
                          {run.filesTouched.map((f) => (
                            <span
                              key={f}
                              className="rounded-[6px] bg-[var(--bg-subtle)] px-[7px] py-[2px] font-mono text-[11px] text-[var(--ink-secondary)]"
                            >
                              {f}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Right 380px Undo Points + Active Team */}
        <div className="flex w-full shrink-0 flex-col gap-[24px] lg:w-[380px]">
          <div className="flex flex-col gap-[14px] rounded-[20px] bg-[var(--bg-subtle)] p-[18px] sm:p-[22px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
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
              <div className="flex items-center gap-[6px]">
                <button
                  type="button"
                  disabled={!task}
                  onClick={onRecoverTask}
                  title="Run NOCA safe crash recovery / auto-resume"
                  className="shrink-0 cursor-pointer rounded-full bg-[var(--bg-card)] px-[10px] py-[5px] text-[11.5px] font-medium text-[var(--accent-blue)] transition-colors hover:bg-[var(--bg-active-row)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Auto-Resume
                </button>
                <button
                  type="button"
                  disabled={!task}
                  onClick={onSaveCheckpoint}
                  className="shrink-0 cursor-pointer rounded-full bg-[var(--bg-card)] px-[11px] py-[5px] text-[11.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  + Checkpoint
                </button>
              </div>
            </div>
            <p className="text-[13px] leading-[1.48] text-[var(--ink-secondary)]">
              Every step saves a restore point + pause-proof budget ledger on{" "}
              <span className="font-medium text-[var(--ink-primary)]">
                {spriteStatus?.spriteName || task?.spriteName || "Fly.io Sprite"}
              </span>{" "}
              so safe steps auto-resume while risky actions stay held.
            </p>
            {task?.resilience && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-[var(--bg-card)] px-[11px] py-[7px] text-[11.5px]">
                <span className="text-[var(--ink-secondary)]">
                  48h Ledger:{" "}
                  <strong className="font-medium text-[var(--ink-primary)]">
                    ${task.resilience.budgetLedger.spentUsd.toFixed(2)} / $
                    {task.resilience.budgetLedger.budgetCapUsd.toFixed(2)}
                  </strong>
                  {task.resilience.recoveryCount > 0
                    ? ` · ${task.resilience.recoveryCount} recovery`
                    : ""}
                </span>
                <span className="font-medium text-[var(--accent-green)]">
                  {task.resilience.persistedToSpriteDisk
                    ? "Sprite + Disk Synced"
                    : "Disk Persisted"}
                </span>
              </div>
            )}

            {(spriteStatus?.mode === "live" && spriteStatus.checkpoints.length > 0
              ? spriteStatus.checkpoints
              : task?.checkpoints ?? []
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
                  disabled={!task}
                  onClick={() => onRestoreCheckpoint(ckpt.id)}
                  className="shrink-0 cursor-pointer rounded-full bg-[var(--bg-subtle)] px-[12px] py-[6px] text-[12px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)] disabled:cursor-not-allowed disabled:opacity-50"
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
                {task?.workers.length ?? 0} roles
              </span>
            </div>
            {!task || task.workers.length === 0 ? (
              <p className="text-[12.5px] text-[var(--ink-secondary)]">
                CEO, CTO, CFO &amp; CMO roles will be assigned automatically
                when you start a goal.
              </p>
            ) : (
              task.workers.map((worker) => (
                <div
                  key={worker.id}
                  className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] py-[7px] last:border-b-0"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-[6px]">
                      {worker.executiveRole && (
                        <RoleBadge role={worker.executiveRole} size="xs" />
                      )}
                      <span className="truncate text-[13px] font-medium text-[var(--ink-primary)]">
                        {worker.role.replace(/^(CEO|CTO|CFO|CMO)\s*·\s*/i, "")}{" "}
                        · {worker.engine}
                        {worker.model ? ` (${worker.model})` : ""}
                      </span>
                      {onSwapWorkerAssignment && task && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingWorkerId((cur) =>
                              cur === worker.id ? null : worker.id
                            )
                          }
                          className="cursor-pointer rounded-full bg-[var(--bg-subtle)] px-[7px] py-[1px] text-[10px] font-medium text-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/12"
                        >
                          Swap
                        </button>
                      )}
                      {(() => {
                        const modeMeta = getExecutionModeMeta(
                          worker.executionMode
                        );
                        return modeMeta ? (
                          <span
                            className={`inline-flex items-center rounded-full border px-[6px] py-[0.5px] text-[10px] font-medium ${modeMeta.pillClass}`}
                          >
                            {modeMeta.shortLabel}
                          </span>
                        ) : null;
                      })()}
                    </div>
                    {editingWorkerId === worker.id &&
                      onSwapWorkerAssignment &&
                      task && (
                        <div className="mt-[6px] flex flex-wrap items-center gap-[5px]">
                          <select
                            aria-label="Swap worker platform"
                            defaultValue=""
                            onChange={(e) => {
                              if (!e.target.value) return;
                              const eng = e.target.value as WorkerCliEngine;
                              const p = platformsList.find((x) => x.engine === eng);
                              void onSwapWorkerAssignment(task.id, worker.id, {
                                engine: eng,
                                model: p?.defaultModel,
                              });
                              setEditingWorkerId(null);
                            }}
                            className="rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-[6px] py-[3px] text-[11px] text-[var(--ink-primary)]"
                          >
                            <option value="">Swap platform…</option>
                            {platformsList.map((p) => (
                              <option key={p.engine} value={p.engine}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="Swap worker effort"
                            value={worker.thinkingEffort || "medium"}
                            onChange={(e) =>
                              void onSwapWorkerAssignment(task.id, worker.id, {
                                thinkingEffort: e.target.value as ThinkingEffort,
                              })
                            }
                            className="rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-[6px] py-[3px] text-[11px] capitalize text-[var(--ink-primary)]"
                          >
                            <option value="low">Low</option>
                            <option value="medium">Medium</option>
                            <option value="high">High</option>
                          </select>
                        </div>
                      )}
                    {worker.selectionReason && (
                      <p className="mt-[2px] text-[11px] text-[var(--accent-blue)]">
                        {worker.selectionReason}
                      </p>
                    )}
                    {worker.responsibility && (
                      <p className="mt-[2px] truncate text-[11.5px] text-[var(--ink-secondary)]">
                        {worker.responsibility}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-[12.5px] font-medium text-[var(--accent-green)]">
                      {worker.status === "done" ? "Done" : worker.status}
                    </div>
                    {typeof worker.budgetUsd === "number" && (
                      <div className="text-[11px] text-[var(--ink-secondary)]">
                        ${worker.costUsd.toFixed(2)} / $
                        {worker.budgetUsd.toFixed(2)}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Sprite Worker CLIs & Teach Mode SKILL.md Playbooks */}
          <div className="flex flex-col gap-[12px] rounded-[20px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[22px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-[7px]">
                <Terminal className="size-[15px] text-[var(--accent-blue)]" />
                <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                  Sprite Worker CLIs
                </h3>
              </div>
              <span className="inline-flex items-center gap-[4px] rounded-full bg-[var(--bg-subtle)] px-[8px] py-[2px] text-[11px] font-medium text-[var(--ink-secondary)]">
                <Lock className="size-[10.5px]" />
                {workerStatus?.activeLocks.length ?? 0} step locks
              </span>
            </div>

            <div className="flex flex-wrap gap-[6px]">
              {(
                workerStatus?.clis || [
                  { engine: "claude-code", label: "Claude Code", installed: true, enabled: true },
                  { engine: "opencode", label: "OpenCode", installed: false, enabled: true },
                  { engine: "antigravity", label: "Antigravity", installed: true, enabled: true },
                  { engine: "codex", label: "Codex", installed: true, enabled: true },
                  { engine: "cursor", label: "Cursor", installed: false, enabled: false },
                  { engine: "openclaw", label: "OpenClaw", installed: false, enabled: true },
                  { engine: "hermes", label: "Hermes Agent", installed: false, enabled: true },
                  { engine: "gemini", label: "Gemini", installed: true, enabled: true },
                ]
              ).map((cli) => (
                <span
                  key={cli.engine}
                  title={
                    cli.installed
                      ? `${cli.label} installed inside Sprite`
                      : `${cli.label} ready via Zero-Key Sprite Connector`
                  }
                  className={`inline-flex items-center gap-[5px] rounded-full border px-[10px] py-[4px] text-[11.5px] ${
                    cli.enabled === false
                      ? "border-[var(--border-subtle)] bg-transparent text-[var(--ink-secondary)] opacity-70"
                      : "border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
                  }`}
                >
                  <span
                    className={`size-[6px] rounded-full ${
                      cli.installed
                        ? "bg-[var(--accent-green)]"
                        : cli.enabled === false
                          ? "bg-[var(--ink-secondary)]/40"
                          : "bg-[var(--accent-blue)]"
                    }`}
                  />
                  {cli.label}
                </span>
              ))}
            </div>

            <div className="flex items-center justify-between text-[11.5px] text-[var(--ink-secondary)]">
              <span>
                Git Bot:{" "}
                <strong className="font-medium text-[var(--ink-primary)]">
                  {workerStatus?.gitBotIdentity.handle || "infinite[bot]"}
                </strong>
              </span>
              <span>0 raw keys in Sprite</span>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-[10px]">
              <div className="mb-[8px] flex items-center justify-between gap-2">
                <div className="flex items-center gap-[6px] text-[13px] font-semibold text-[var(--ink-primary)]">
                  <BookOpen className="size-[13.5px] text-[var(--accent-blue)]" />
                  <span>Teach Mode (SKILL.md)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setTeachingOpen((v) => !v)}
                  className="cursor-pointer rounded-full bg-[var(--bg-subtle)] px-[10px] py-[4px] text-[11.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
                >
                  {teachingOpen ? "Close" : "+ Teach"}
                </button>
              </div>

              {teachingOpen && (
                <form
                  noValidate
                  onSubmit={handleCreatePlaybook}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      setTeachingOpen(false);
                      setPbError(null);
                    }
                  }}
                  className="mb-[10px] flex flex-col gap-[8px] rounded-[12px] bg-[var(--bg-subtle)] p-[12px]"
                >
                  <input
                    type="text"
                    aria-label="Playbook name"
                    value={pbName}
                    onChange={(e) => {
                      setPbName(e.target.value);
                      if (pbError) setPbError(null);
                    }}
                    placeholder="Playbook name (e.g. Deploy Next.js PR)"
                    className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[10px] py-[6px] text-[12px] text-[var(--ink-primary)] focus:border-[var(--accent-blue)] focus:outline-none"
                  />
                  <input
                    type="text"
                    aria-label="Playbook keywords"
                    value={pbTriggers}
                    onChange={(e) => setPbTriggers(e.target.value)}
                    placeholder="Keywords (comma separated: deploy, nextjs, pr)"
                    className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[10px] py-[6px] text-[12px] text-[var(--ink-primary)] focus:border-[var(--accent-blue)] focus:outline-none"
                  />
                  <textarea
                    rows={3}
                    aria-label="Playbook SKILL.md body"
                    value={pbMarkdown}
                    onChange={(e) => {
                      setPbMarkdown(e.target.value);
                      if (pbError) setPbError(null);
                    }}
                    placeholder="Steps in SKILL.md format..."
                    className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[10px] py-[6px] text-[12px] text-[var(--ink-primary)] focus:border-[var(--accent-blue)] focus:outline-none"
                  />
                  <div className="flex items-center justify-between text-[10.5px] text-[var(--ink-secondary)]">
                    <span>Safe slug · synced to Sprite</span>
                    <span
                      className={`tabular-nums ${
                        pbMarkdownBytes > MAX_PLAYBOOK_MARKDOWN_BYTES
                          ? "font-semibold text-[var(--accent-red)]"
                          : ""
                      }`}
                    >
                      {pbMarkdownBytes.toLocaleString()} /{" "}
                      {MAX_PLAYBOOK_MARKDOWN_BYTES.toLocaleString()} bytes
                    </span>
                  </div>
                  {pbError && (
                    <div
                      role="alert"
                      className="flex items-start gap-1.5 rounded-[8px] border border-[var(--accent-red)]/35 bg-[var(--bg-danger-soft)] px-[9px] py-[6px] text-[11.5px] font-medium text-[var(--accent-red)]"
                    >
                      <AlertTriangle className="mt-[1px] size-[13px] shrink-0" />
                      <span className="min-w-0 break-words">{pbError}</span>
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={savingPb}
                    className="cursor-pointer rounded-full bg-[var(--accent-blue)] py-[7px] text-[12px] font-semibold text-white hover:bg-[var(--accent-blue-hover)] disabled:opacity-50"
                  >
                    {savingPb ? "Syncing to Sprite..." : "Save SKILL.md to Sprite"}
                  </button>
                </form>
              )}

              <div className="flex max-h-[260px] flex-col gap-[6px] overflow-y-auto">
                {(workerStatus?.playbooks || []).map((pb) => (
                  <div
                    key={pb.slug}
                    className="flex items-center justify-between gap-2 rounded-[10px] bg-[var(--bg-subtle)] px-[10px] py-[7px]"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[12px] font-medium text-[var(--ink-primary)]">
                        {pb.name}
                      </div>
                      <div className="truncate text-[10.5px] text-[var(--ink-secondary)]">
                        {pb.slug}/SKILL.md
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-[5px]">
                      {pb.preferredEngine && (
                        <span className="rounded-full bg-[var(--bg-card)] px-[7px] py-[1px] text-[10px] font-medium text-[var(--ink-secondary)]">
                          {pb.preferredEngine}
                        </span>
                      )}
                      {!pb.builtIn && (
                        <button
                          type="button"
                          onClick={() => onDeletePlaybook(pb.slug)}
                          title="Delete custom playbook"
                          aria-label={`Delete playbook ${pb.name}`}
                          className="cursor-pointer rounded-full p-[3px] text-[var(--ink-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--accent-red)]"
                        >
                          <Trash2 className="size-[11.5px]" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Freefall Speed Clocks & infinite doctor */}
            <div className="border-t border-[var(--border-subtle)] pt-[10px]">
              <div className="mb-[8px] flex items-center justify-between gap-2">
                <div className="flex items-center gap-[6px] text-[13px] font-semibold text-[var(--ink-primary)]">
                  <Activity className="size-[13.5px] text-[var(--accent-green)]" />
                  <span>Speed Clocks &amp; Doctor</span>
                </div>
                <button
                  type="button"
                  onClick={handleRunDoctorClick}
                  disabled={runningDoctor}
                  className="cursor-pointer rounded-full bg-[var(--bg-subtle)] px-[10px] py-[4px] text-[11.5px] font-medium text-[var(--accent-blue)] hover:bg-[var(--bg-active-row)] disabled:opacity-50"
                >
                  {runningDoctor ? "Checking..." : "infinite doctor"}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-[6px] text-center">
                <div className="rounded-[10px] bg-[var(--bg-subtle)] px-[6px] py-[7px]">
                  <div className="text-[12px] font-semibold text-[var(--ink-primary)]">
                    {speedClocks && speedClocks.avgZeroAiCommandMs > 0
                      ? `${speedClocks.avgZeroAiCommandMs}ms`
                      : "—"}
                  </div>
                  <div className="text-[10px] text-[var(--ink-secondary)]">
                    $0 Cmds
                  </div>
                </div>
                <div className="rounded-[10px] bg-[var(--bg-subtle)] px-[6px] py-[7px]">
                  <div className="text-[12px] font-semibold text-[var(--ink-primary)]">
                    {speedClocks && speedClocks.avgFastCheckMs > 0
                      ? `${speedClocks.avgFastCheckMs}ms`
                      : "—"}
                  </div>
                  <div className="text-[10px] text-[var(--ink-secondary)]">
                    Fast Check
                  </div>
                </div>
                <div className="rounded-[10px] bg-[var(--bg-subtle)] px-[6px] py-[7px]">
                  <div className="text-[12px] font-semibold text-[var(--ink-primary)]">
                    {speedClocks && speedClocks.avgStep1DispatchMs > 0
                      ? `${speedClocks.avgStep1DispatchMs}ms`
                      : "—"}
                  </div>
                  <div className="text-[10px] text-[var(--ink-secondary)]">
                    Step 1 Stream
                  </div>
                </div>
              </div>
              {doctorReport && (
                <div className="mt-[8px] flex items-center justify-between rounded-[10px] bg-[var(--bg-subtle)] px-[10px] py-[6px] text-[11.5px]">
                  <span className="font-medium text-[var(--accent-green)]">
                    {doctorReport.passedCount}/{doctorReport.checks.length} checks passed
                  </span>
                  <span className="text-[var(--ink-secondary)]">
                    {doctorReport.totalDurationMs}ms
                  </span>
                </div>
              )}
            </div>

            {/* Hermes Self-Saving Bug-Fix Lessons */}
            <div className="border-t border-[var(--border-subtle)] pt-[10px]">
              <div className="mb-[8px] flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  Bug-Fix Lessons (Hermes)
                </span>
                <span className="text-[11px] text-[var(--ink-secondary)]">
                  {lessons.length} saved
                </span>
              </div>
              <div className="flex flex-col gap-[6px]">
                {(lessons.length > 0
                  ? lessons
                  : task?.qualityReports?.[0]?.lessonsSaved || []
                ).length === 0 ? (
                  <p className="text-[12px] text-[var(--ink-secondary)]">
                    No bug-fix lessons saved yet. Quality Gate saves lessons
                    automatically after catching and fixing defects.
                  </p>
                ) : (
                  (lessons.length > 0
                    ? lessons
                    : task?.qualityReports?.[0]?.lessonsSaved || []
                  )
                    .slice(0, 3)
                    .map((lesson) => (
                      <div
                        key={lesson.id}
                        className="flex items-start justify-between gap-2 rounded-[10px] bg-[var(--bg-subtle)] px-[10px] py-[7px]"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-[12px] font-medium text-[var(--ink-primary)]">
                            {lesson.title}
                          </div>
                          <div className="truncate text-[10.5px] text-[var(--ink-secondary)]">
                            {lesson.storage === "pinecone"
                              ? "Pinecone vector memory"
                              : "Sprite persistent memory"}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteLesson(lesson.id)}
                          title="Remove lesson"
                          aria-label={`Remove lesson ${lesson.title}`}
                          className="shrink-0 cursor-pointer rounded-full p-[4px] text-[var(--ink-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--accent-red)]"
                        >
                          <Trash2 className="size-[12px]" />
                        </button>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
