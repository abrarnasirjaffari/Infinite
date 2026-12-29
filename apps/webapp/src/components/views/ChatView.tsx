"use client";

import { useMemo, useState } from "react";
import type {
  AgentTask,
  ApprovalScope,
  BrainStatusInfo,
  InstantCommandAction,
  LocalProjectEntry,
  ProjectContext,
  ProjectMode,
} from "@infinite/shared";
import {
  AlertTriangle,
  ArrowUp,
  CheckCircle2,
  Clock,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  Layers,
  Mic,
  PanelRight,
  Plus,
  RotateCcw,
  Search,
  Shield,
  Square,
  Terminal,
  Zap,
} from "lucide-react";
import { AppLogoOrb } from "../AppLogoOrb";
import { RoleBadge } from "../RoleBadge";
import type { TaskProjectInput } from "@/lib/api";
import type { SideChatSummary } from "@/lib/fallbackData";

interface ChatViewProps {
  tasks: AgentTask[];
  sideChats: SideChatSummary[];
  selectedTask: AgentTask;
  brainStatus: BrainStatusInfo | null;
  localProjects: LocalProjectEntry[];
  onSelectTask: (taskId: string) => void;
  onStartGoal: (
    instruction: string,
    budgetCap: number,
    projectContext?: TaskProjectInput
  ) => Promise<void>;
  onInspectProject: (input: TaskProjectInput) => Promise<ProjectContext | null>;
  onDecideApproval: (
    decision: "approve" | "reject",
    via?: "web" | "voice",
    scope?: ApprovalScope
  ) => Promise<void>;
  onInstantCommand: (
    action: InstantCommandAction,
    source?: string
  ) => Promise<void>;
  onOpenPreview: () => void;
  onOpenBudget: () => void;
  onVoicePrompt: () => void;
  voiceListening: boolean;
  submitting: boolean;
}

export function ChatView({
  tasks,
  sideChats,
  selectedTask,
  brainStatus,
  localProjects,
  onSelectTask,
  onStartGoal,
  onInspectProject,
  onDecideApproval,
  onInstantCommand,
  onOpenPreview,
  onOpenBudget,
  onVoicePrompt,
  voiceListening,
  submitting,
}: ChatViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [showInspector, setShowInspector] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [budgetCap, setBudgetCap] = useState<number>(selectedTask.budgetCapUsd || 15);
  const [editingBudget, setEditingBudget] = useState(false);
  const [projectMode, setProjectMode] = useState<ProjectMode>("new");
  const [repoOrPath, setRepoOrPath] = useState("");
  const [inspectedPreview, setInspectedPreview] =
    useState<ProjectContext | null>(null);
  const [inspecting, setInspecting] = useState(false);

  async function handleInspectCurrentProject() {
    if (projectMode === "new" || inspecting) return;
    setInspecting(true);
    try {
      const target =
        projectMode === "existing_github"
          ? {
              mode: "existing_github" as const,
              repoUrl:
                repoOrPath.trim() ||
                "https://github.com/abrarnasirjaffari/Infinite",
            }
          : {
              mode: "existing_local" as const,
              localPath:
                repoOrPath.trim() || localProjects[0]?.path || "F:\\HackMas",
            };
      const ctx = await onInspectProject(target);
      if (ctx) setInspectedPreview(ctx);
    } finally {
      setInspecting(false);
    }
  }

  const combinedSideChats = useMemo(() => {
    const dynamicChats: SideChatSummary[] = tasks.map((t) => ({
      id: t.id,
      title: t.title === "Startup website like Stripe" ? "Startup website" : t.title,
      subtitle:
        t.status === "completed"
          ? `Published · $${t.spentUsd.toFixed(2)}`
          : t.status === "awaiting_approval"
            ? `Ready to publish · $${t.spentUsd.toFixed(2)}`
            : t.status === "stopped"
              ? `Paused · $${t.spentUsd.toFixed(2)}`
              : `Working · $${t.spentUsd.toFixed(2)}`,
      time: t.createdAt === "Today, 14:21" ? "2m" : t.createdAt,
      taskId: t.id,
    }));

    const existingIds = new Set(dynamicChats.map((c) => c.taskId));
    const extras = sideChats.filter((s) => !s.taskId || !existingIds.has(s.taskId));
    const merged = [...dynamicChats, ...extras];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return merged;
    return merged.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.subtitle.toLowerCase().includes(q)
    );
  }, [tasks, sideChats, searchQuery]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim() || submitting) return;
    const text = prompt.trim();

    // Freefall-style instant zero-AI commands (~25ms, $0.00 cost) right from Chat
    const cmdLower = text.toLowerCase();
    const instantMap: Record<string, InstantCommandAction> = {
      stop: "stop",
      "/stop": "stop",
      abort: "stop",
      pause: "pause",
      "/pause": "pause",
      resume: "resume",
      "/resume": "resume",
      undo: "undo",
      "/undo": "undo",
      rollback: "undo",
      "/approve": "approve",
    };
    if (instantMap[cmdLower]) {
      setPrompt("");
      await onInstantCommand(instantMap[cmdLower], "chat-command");
      return;
    }

    const projectContext: TaskProjectInput =
      projectMode === "existing_github"
        ? {
            mode: "existing_github",
            repoUrl:
              repoOrPath.trim() ||
              "https://github.com/abrarnasirjaffari/Infinite",
          }
        : projectMode === "existing_local"
          ? {
              mode: "existing_local",
              localPath: repoOrPath.trim() || "F:\\HackMas",
            }
          : { mode: "new" };
    setPrompt("");
    await onStartGoal(text, budgetCap, projectContext);
  }

  const budgetPct = Math.min(
    100,
    Math.round((selectedTask.spentUsd / Math.max(0.01, selectedTask.budgetCapUsd)) * 100)
  );
  const budgetWarning80 =
    budgetPct >= 80 || Boolean(selectedTask.resilience?.budgetLedger?.warning80Emitted);
  const budgetHardStopped =
    budgetPct >= 100 ||
    Boolean(selectedTask.resilience?.budgetLedger?.hardCapTripped) ||
    selectedTask.status === "stopped";

  const activeSnapshot =
    selectedTask.checkpoints[0]?.label || "Snapshot #14";

  // Condensed right inspector list with executive role badges
  const inspectorSteps =
    selectedTask.id === "task_042"
      ? [
          {
            label: "Plan 4 pages",
            role: "CEO" as const,
            state: "done" as const,
          },
          {
            label: "Build Home, Docs & Contact",
            role: "CMO" as const,
            state: "done" as const,
          },
          {
            label: "Fix Pricing mobile layout",
            role: "CTO" as const,
            state: "done" as const,
          },
          {
            label: "Approve live publish",
            role: "CFO" as const,
            state:
              selectedTask.status === "completed"
                ? ("done" as const)
                : ("shield" as const),
          },
          {
            label: "Save receipt in Box",
            role: "CEO" as const,
            state:
              selectedTask.status === "completed"
                ? ("done" as const)
                : ("clock" as const),
          },
        ]
      : selectedTask.checklist.slice(0, 6).map((item) => ({
          label: item.title,
          role: item.executiveRole,
          state:
            item.status === "done"
              ? ("done" as const)
              : item.status === "waiting_approval"
                ? ("shield" as const)
                : ("clock" as const),
        }));

  return (
    <div className="flex h-full min-w-0 flex-1 overflow-hidden">
      {/* 280px Chats Sidebar */}
      <section
        aria-label="Chats"
        className="hidden h-full w-[280px] shrink-0 flex-col gap-[14px] border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-[16px] md:flex"
      >
        <div className="flex items-center justify-between px-[4px]">
          <h1 className="text-[20px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
            Chats
          </h1>
          <button
            type="button"
            onClick={() => {
              const input = document.getElementById("infinite-composer-input");
              input?.focus();
            }}
            title="New goal"
            aria-label="New goal"
            className="flex size-[34px] cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
          >
            <Plus className="size-[16px]" />
          </button>
        </div>

        <label className="flex h-[36px] items-center gap-[8px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[13px]">
          <Search className="size-[15px] shrink-0 text-[var(--ink-secondary)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search"
            className="w-full bg-transparent text-[13.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:outline-none"
          />
        </label>

        {/* Pinned Infinite Agent Card */}
        <button
          type="button"
          onClick={() => onSelectTask(tasks[0]?.id || "task_042")}
          className="flex w-full cursor-pointer items-center gap-[11px] rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-[10px] text-left transition-colors hover:border-[var(--accent-blue)]/40"
        >
          <AppLogoOrb size={38} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                Infinite
              </span>
              <span
                className="size-[8px] shrink-0 rounded-full bg-[var(--accent-blue)]"
                aria-hidden="true"
              />
            </div>
            <div className="truncate text-[12px] font-medium text-[var(--accent-blue)]">
              {selectedTask.status === "completed"
                ? "Published · Proof saved"
                : selectedTask.status === "stopped"
                  ? "Paused on Fly.io Sprite"
                  : "Ready to publish your site"}
            </div>
          </div>
        </button>

        <div className="px-[6px] pt-[6px] text-[12px] font-medium text-[var(--ink-secondary)]">
          Side chats
        </div>

        <div className="flex flex-1 flex-col gap-[6px] overflow-y-auto">
          {combinedSideChats.map((chat) => {
            const isSelected = chat.taskId === selectedTask.id;
            return (
              <button
                key={chat.id}
                type="button"
                onClick={() => {
                  if (chat.taskId) onSelectTask(chat.taskId);
                }}
                className={`flex w-full cursor-pointer flex-col gap-[3px] rounded-[12px] px-[12px] py-[10px] text-left transition-colors ${
                  isSelected
                    ? "bg-[var(--bg-active-row)]"
                    : "hover:bg-[var(--bg-active-row)]/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`truncate text-[13.5px] text-[var(--ink-primary)] ${
                      isSelected ? "font-semibold" : "font-medium"
                    }`}
                  >
                    {chat.title}
                  </span>
                  <span className="shrink-0 text-[11px] text-[var(--ink-secondary)]">
                    {chat.time}
                  </span>
                </div>
                <span className="truncate text-[12px] text-[var(--ink-secondary)]">
                  {chat.subtitle}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Center Chat Stream */}
      <section className="flex h-full min-w-0 flex-1 flex-col bg-[var(--bg-app)]">
        {/* Top Chat Header */}
        <header className="flex h-[63px] shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-app)] px-5 lg:px-[28px]">
          <div className="flex items-center gap-[11px]">
            <AppLogoOrb size={34} />
            <div>
              <div className="text-[15px] font-semibold leading-tight text-[var(--ink-primary)]">
                Infinite
              </div>
              <div className="mt-[2px] flex items-center gap-[6px]">
                <span
                  className="size-[7px] rounded-full bg-[var(--accent-blue)]"
                  aria-hidden="true"
                />
                <span className="text-[12px] text-[var(--ink-secondary)]">
                  {selectedTask.statusHeadline || "Waiting for your approval"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-[8px]">
            {(budgetWarning80 || budgetHardStopped) && (
              <button
                type="button"
                onClick={onOpenBudget}
                title="Open Proof & Budget cap controls"
                className={`inline-flex cursor-pointer items-center gap-[5px] rounded-full px-[10px] py-[5px] text-[11.5px] font-semibold transition-opacity hover:opacity-85 ${
                  budgetHardStopped
                    ? "bg-[var(--bg-danger-soft)] text-[var(--accent-red)]"
                    : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                }`}
              >
                <AlertTriangle className="size-[13px]" />
                {budgetHardStopped
                  ? "100% Cap Stopped"
                  : `80% Budget (${budgetPct}%)`}
              </button>
            )}
            <button
              type="button"
              onClick={onVoicePrompt}
              title="Voice input (Deepgram)"
              aria-label="Voice input"
              className={`flex size-[34px] cursor-pointer items-center justify-center rounded-full transition-colors ${
                voiceListening
                  ? "bg-[var(--accent-blue)] text-white"
                  : "bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
              }`}
            >
              <Mic className="size-[16px]" />
            </button>
            <button
              type="button"
              onClick={() => setShowInspector((v) => !v)}
              title="Toggle workspace inspector"
              aria-label="Toggle workspace inspector"
              className="flex size-[34px] cursor-pointer items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
            >
              <PanelRight className="size-[16px]" />
            </button>
          </div>
        </header>

        {/* Scrollable Chat Thread */}
        <div className="flex flex-1 flex-col gap-[16px] overflow-y-auto px-5 py-[26px] lg:px-[44px]">
          {/* User Instruction Bubble */}
          <div className="flex justify-end">
            <div className="max-w-[456px] rounded-[22px] rounded-br-[6px] bg-[var(--bg-user-bubble)] px-[18px] py-[12px] text-[14.5px] leading-[1.48] text-[var(--ink-bubble-user)]">
              {selectedTask.instruction}
            </div>
          </div>

          {/* Agent Updates */}
          <div className="max-w-[484px] rounded-[22px] rounded-bl-[6px] bg-[var(--bg-agent-bubble)] px-[18px] py-[12px] text-[14.5px] leading-[1.48] text-[var(--ink-bubble-agent)]">
            {selectedTask.id === "task_042"
              ? "On it. I'll plan all four pages, build them on your workspace computer, and test both phone and desktop layouts before asking to publish."
              : `Started on ${selectedTask.spriteName} with a hard $${selectedTask.budgetCapUsd.toFixed(2)} budget cap. Saving restore checkpoints after every milestone.`}
          </div>

          <div className="max-w-[484px] rounded-[22px] rounded-bl-[6px] bg-[var(--bg-agent-bubble)] px-[18px] py-[12px] text-[14.5px] leading-[1.48] text-[var(--ink-bubble-agent)]">
            {selectedTask.id === "task_042"
              ? "The first Pricing draft missed the annual toggle and looked cramped on phones, so I rebuilt it. Everything passes cleanly now."
              : selectedTask.logs[selectedTask.logs.length - 1]?.message ||
                "Running automated checks and preparing preview."}
          </div>

          {/* Gemini PM Brain Plan Card (Executive Team + Flash-Lite Fast Check + Streaming Speed) */}
          {selectedTask.plan && (
            <div
              className="flex flex-col gap-[12px] rounded-[20px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[16px]"
              style={{ boxShadow: "var(--shadow-soft)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-[8px]">
                  <Layers className="size-[15px] text-[var(--accent-blue)]" />
                  <span className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                    Gemini PM Brain Plan
                  </span>
                  <span className="rounded-full bg-[var(--bg-subtle)] px-[9px] py-[2px] text-[11px] font-medium text-[var(--ink-secondary)]">
                    {selectedTask.projectContext?.mode === "existing_github"
                      ? "Existing GitHub Repo"
                      : selectedTask.projectContext?.mode === "existing_local"
                        ? "Existing Local Folder"
                        : "New Project"}
                  </span>
                </div>
                <div className="flex items-center gap-[8px] text-[11.5px] text-[var(--ink-secondary)]">
                  <span className="inline-flex items-center gap-[4px] rounded-full bg-[var(--accent-blue)]/10 px-[8px] py-[2px] font-medium text-[var(--accent-blue)]">
                    <Zap className="size-[11px]" />
                    Step 1 in {selectedTask.plan.firstStepDispatchedMs}ms
                  </span>
                  <span>
                    {selectedTask.plan.transport === "sprite_connector"
                      ? "Zero-Key Sprite Connector"
                      : selectedTask.plan.plannerModel}
                  </span>
                </div>
              </div>

              <p className="text-[13px] leading-[1.45] text-[var(--ink-secondary)]">
                {selectedTask.plan.goalSummary}
              </p>

              {/* Dynamic CEO / CTO / CFO / CMO Team Pills */}
              <div className="flex flex-wrap gap-[8px]">
                {selectedTask.plan.activeRoles.map((r) => (
                  <div
                    key={r.role}
                    title={r.responsibility}
                    className="flex items-center gap-[6px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] py-[4px] pl-[5px] pr-[11px] text-[12px]"
                  >
                    <RoleBadge role={r.role} size="xs" />
                    <span className="text-[var(--ink-secondary)]">
                      {r.engine} · ${r.budgetUsd.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Latest Flash-Lite Fast Decision Check */}
              {selectedTask.plan.fastChecks.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-[10px] text-[12px]">
                  <span className="text-[var(--ink-secondary)]">
                    <span className="font-medium text-[var(--ink-primary)]">
                      Helium Fast Check:
                    </span>{" "}
                    {
                      selectedTask.plan.fastChecks[
                        selectedTask.plan.fastChecks.length - 1
                      ].reason
                    }
                  </span>
                  <span className="shrink-0 font-medium text-[var(--accent-green)]">
                    {
                      selectedTask.plan.fastChecks[
                        selectedTask.plan.fastChecks.length - 1
                      ].latencyMs
                    }
                    ms
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Latest Live Sprite Worker Run Card */}
          {selectedTask.workerRuns && selectedTask.workerRuns.length > 0 && (
            <div className="flex flex-col gap-[8px] rounded-[18px] border border-[var(--border-card)] bg-[var(--bg-subtle)] p-[14px]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <div className="flex items-center gap-[6px] font-semibold text-[var(--ink-primary)]">
                  <Terminal className="size-[14px] text-[var(--accent-blue)]" />
                  <span>
                    Sprite Worker ({selectedTask.workerRuns[0].executiveRole} ·{" "}
                    {selectedTask.workerRuns[0].engine})
                  </span>
                  {selectedTask.workerRuns[0].playbookUsed && (
                    <span className="rounded-full bg-[var(--bg-card)] px-[8px] py-[1px] text-[11px] font-medium text-[var(--accent-blue)]">
                      SKILL.md: {selectedTask.workerRuns[0].playbookUsed}
                    </span>
                  )}
                </div>
                <span className="text-[11.5px] text-[var(--ink-secondary)]">
                  {selectedTask.workerRuns[0].durationMs}ms ·{" "}
                  {selectedTask.workerRuns[0].gitAuthor.split(" ")[0]}
                </span>
              </div>
              <p className="line-clamp-2 text-[12.5px] text-[var(--ink-secondary)]">
                {selectedTask.workerRuns[0].stdoutPreview}
              </p>
              <div className="flex flex-wrap items-center gap-[6px] text-[11px] text-[var(--ink-secondary)]">
                <span>Files:</span>
                {selectedTask.workerRuns[0].filesTouched.map((f) => (
                  <span
                    key={f}
                    className="rounded-md bg-[var(--bg-card)] px-[7px] py-[2px] font-mono text-[10.5px] text-[var(--ink-primary)]"
                  >
                    {f}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* NOCA 3-Role Quality Gate Report Card */}
          {selectedTask.qualityReports &&
            selectedTask.qualityReports.length > 0 && (() => {
              const report = selectedTask.qualityReports[0];
              const hadReject = report.attempts.some(
                (a) => a.verdict === "rejected_needs_fix"
              );
              return (
                <div className="flex flex-col gap-[10px] rounded-[18px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[16px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-[7px]">
                      <CheckCircle2
                        className={`size-[15px] ${
                          report.status === "passed"
                            ? "text-[var(--accent-green)]"
                            : "text-[var(--accent-red)]"
                        }`}
                      />
                      <span className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                        Quality Gate (NOCA 3-Role Loop)
                      </span>
                      <span className="rounded-full bg-[var(--bg-subtle)] px-[8px] py-[2px] text-[11px] font-medium text-[var(--ink-secondary)]">
                        {hadReject
                          ? `Rejected -> Auto-Fixed -> ${report.finalScore}/100`
                          : `Passed ${report.finalScore}/100`}
                      </span>
                    </div>
                    <span className="text-[11.5px] text-[var(--ink-secondary)]">
                      Proof Checker:{" "}
                      {report.attempts[report.attempts.length - 1]
                        ?.proofCheckerModel || "gemini-4-neon"}
                    </span>
                  </div>

                  <div className="flex flex-col gap-[6px]">
                    {report.attempts.map((att) => (
                      <div
                        key={att.attemptNumber}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-[var(--bg-subtle)] px-[11px] py-[7px] text-[12px]"
                      >
                        <div className="flex min-w-0 items-center gap-[8px]">
                          <span
                            className={`rounded-full px-[7px] py-[1px] text-[10.5px] font-semibold ${
                              att.verdict === "passed"
                                ? "bg-[var(--accent-green)]/15 text-[var(--accent-green)]"
                                : "bg-[var(--accent-red)]/15 text-[var(--accent-red)]"
                            }`}
                          >
                            #{att.attemptNumber}{" "}
                            {att.verdict === "passed" ? "Passed" : "Rejected"}
                          </span>
                          <span className="truncate text-[var(--ink-primary)]">
                            {att.defectsFound.length > 0
                              ? att.defectsFound[0]
                              : att.testLogSnippet.split("\n")[0]}
                          </span>
                        </div>
                        <span className="shrink-0 font-medium text-[var(--ink-secondary)]">
                          {att.score}/100
                        </span>
                      </div>
                    ))}
                  </div>

                  {report.lessonsSaved.length > 0 && (
                    <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-[8px] text-[11.5px]">
                      <span className="truncate text-[var(--ink-secondary)]">
                        <strong className="font-medium text-[var(--ink-primary)]">
                          Hermes Lesson Saved:
                        </strong>{" "}
                        {report.lessonsSaved[0].title}
                      </span>
                      <span className="shrink-0 rounded-full bg-[var(--accent-blue)]/10 px-[8px] py-[1px] text-[10.5px] font-medium text-[var(--accent-blue)]">
                        {report.lessonsSaved[0].storage === "pinecone"
                          ? "Pinecone"
                          : "Sprite Memory"}
                      </span>
                    </div>
                  )}
                </div>
              );
            })()}

          {/* Acme Cloud Preview Artifact Card */}
          <div
            className="flex items-center justify-between gap-4 rounded-[20px] border border-[var(--border-card)] bg-[var(--bg-card)] py-[14px] pl-[14px] pr-[18px]"
            style={{ boxShadow: "var(--shadow-soft)" }}
          >
            <div className="flex min-w-0 items-center gap-[14px]">
              <div className="flex h-[64px] w-[98px] shrink-0 flex-col gap-[6px] rounded-[12px] border border-[#e2e4e8] bg-white p-[10px]">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-semibold text-[#111112]">
                    Acme
                  </span>
                  <span className="text-[7.5px] font-medium text-[#0064d4]">
                    Annual
                  </span>
                </div>
                <div className="flex gap-[4px]">
                  {["$0", "$39", "Pro"].map((tier) => (
                    <span
                      key={tier}
                      className="flex-1 rounded-[4px] bg-[#f3f4f5] py-[4px] text-center text-[8px] font-semibold text-[#111112]"
                    >
                      {tier}
                    </span>
                  ))}
                </div>
              </div>

              <div className="min-w-0">
                <div className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
                  Acme Cloud
                </div>
                <div className="truncate text-[12.5px] text-[var(--ink-secondary)]">
                  Home, Pricing, Docs &amp; Contact · Verified on mobile &amp;
                  desktop
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenPreview}
              className="shrink-0 cursor-pointer rounded-full bg-[var(--bg-subtle)] px-[16px] py-[9px] text-[13px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
            >
              Preview
            </button>
          </div>

          {/* Approval Firewall Card (or Completed Receipt Banner) */}
          {selectedTask.pendingApproval ? (
            <div
              className="flex flex-col gap-[14px] rounded-[22px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[20px]"
              style={{ boxShadow: "var(--shadow-card)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-[8px]">
                  <Shield className="size-[17px] text-[var(--accent-blue)]" />
                  <span className="text-[15.5px] font-semibold text-[var(--ink-primary)]">
                    {selectedTask.pendingApproval.targetUrl
                      ? `Publish to ${selectedTask.pendingApproval.targetUrl.replace(/^https?:\/\//, "")}?`
                      : `${selectedTask.pendingApproval.title}?`}
                  </span>
                </div>
                <span className="text-[12px] font-medium text-[var(--accent-blue)]">
                  {activeSnapshot} saved
                </span>
              </div>

              <div className="flex flex-col gap-[6px] border-y border-[var(--border-subtle)] py-[10px] text-[12.5px]">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[var(--ink-secondary)]">Cost</span>
                  <span className="font-medium text-[var(--ink-primary)]">
                    ${selectedTask.pendingApproval.estimatedCostUsd.toFixed(2)}{" "}
                    ($
                    {(
                      selectedTask.spentUsd +
                      selectedTask.pendingApproval.estimatedCostUsd
                    ).toFixed(2)}{" "}
                    of ${selectedTask.budgetCapUsd.toFixed(2)} budget)
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[var(--ink-secondary)]">Safety</span>
                  <span className="font-medium text-[var(--ink-primary)]">
                    {selectedTask.pendingApproval.commandHash
                      ? `${selectedTask.pendingApproval.commandHash.slice(0, 15)} · 1-time token · 1-click undo`
                      : "Keys stay outside computer · 1-click undo"}
                  </span>
                </div>
                {selectedTask.pendingApproval.costSpikeTriggered && (
                  <div className="flex items-center justify-between gap-4 text-[var(--accent-red)]">
                    <span>Cost-Spike Guard</span>
                    <span className="font-semibold">
                      +{selectedTask.pendingApproval.costSpikePct}% above
                      baseline (&gt;20% hold)
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[var(--ink-secondary)]">Receipt</span>
                  <span className="font-medium text-[var(--ink-primary)]">
                    Archived automatically to Box
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-[10px]">
                <button
                  type="button"
                  onClick={() => onDecideApproval("approve", "web", "once")}
                  className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-[20px] py-[10px] text-[13.5px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
                >
                  Approve Once
                </button>
                {selectedTask.pendingApproval.allowForTaskScope !== false &&
                  selectedTask.pendingApproval.type !== "delete" &&
                  !selectedTask.pendingApproval.costSpikeTriggered && (
                    <button
                      type="button"
                      onClick={() =>
                        onDecideApproval("approve", "web", "for_task")
                      }
                      className="cursor-pointer rounded-full border border-[var(--border-card)] bg-[var(--bg-subtle)] px-[16px] py-[10px] text-[13.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
                    >
                      Approve for Task
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => onDecideApproval("reject", "web", "once")}
                  className="cursor-pointer rounded-full bg-[var(--bg-subtle)] px-[18px] py-[10px] text-[13.5px] font-medium text-[var(--accent-red)] transition-colors hover:bg-[var(--bg-active-row)]"
                >
                  Undo
                </button>
                <button
                  type="button"
                  onClick={() => onDecideApproval("approve", "voice", "once")}
                  className="inline-flex cursor-pointer items-center gap-[6px] rounded-full bg-[var(--bg-subtle)] px-[16px] py-[10px] text-[13.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
                >
                  <Mic className="size-[15px]" />
                  Voice
                </button>
              </div>
            </div>
          ) : selectedTask.status === "completed" ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[18px]">
              <div className="flex items-center gap-[10px]">
                <CheckCircle2 className="size-[19px] text-[var(--accent-green)]" />
                <div>
                  <div className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
                    Published &amp; verified — Proof Receipt archived in Box
                  </div>
                  <div className="text-[12.5px] text-[var(--ink-secondary)]">
                    Total spent ${selectedTask.spentUsd.toFixed(2)} of $
                    {selectedTask.budgetCapUsd.toFixed(2)} budget cap
                  </div>
                </div>
              </div>
              <a
                href={
                  selectedTask.proofReceipt?.boxUrl ||
                  "https://app.box.com/s/infinite-task_042-proof"
                }
                target="_blank"
                rel="noreferrer"
                className="rounded-full bg-[var(--accent-blue)] px-[16px] py-[8px] text-[13px] font-semibold text-white hover:bg-[var(--accent-blue-hover)]"
              >
                Open Box Vault
              </a>
            </div>
          ) : null}
        </div>

        {/* Muse-Style Clickable Starter Ideas Strip */}
        <div className="shrink-0 px-5 pt-[6px] lg:px-[44px]">
          <div className="flex flex-wrap items-center gap-[6px]">
            <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
              Ideas:
            </span>
            {[
              {
                label: "Startup site like Stripe ($15)",
                mode: "new" as ProjectMode,
                budget: 15,
                prompt:
                  "Create my startup website like Stripe — Home, Pricing with annual toggle, Docs, and Contact. Verify mobile & desktop with Blood Browser and ask before publishing.",
              },
              {
                label: "Fix GitHub bug & Draft PR ($8)",
                mode: "existing_github" as ProjectMode,
                budget: 8,
                repo: "https://github.com/abrarnasirjaffari/Infinite",
                prompt:
                  "Inspect my existing repo, fix mobile spacing issues, run Blood Browser QA checks, and open a Draft PR as infinite[bot].",
              },
              {
                label: "Competitor pricing brief ($6)",
                mode: "new" as ProjectMode,
                budget: 6,
                prompt:
                  "Use Blood Browser to research top 3 cloud sandbox competitors, build a clean pricing comparison report, and archive Proof Receipt in Box.",
              },
              {
                label: "Audit local app QA ($10)",
                mode: "existing_local" as ProjectMode,
                budget: 10,
                prompt:
                  "Audit my local project for responsive layout bugs, console errors, and leaked secrets, then fix and verify.",
              },
            ].map((idea) => (
              <button
                key={idea.label}
                type="button"
                onClick={() => {
                  setProjectMode(idea.mode);
                  setBudgetCap(idea.budget);
                  if (idea.repo) setRepoOrPath(idea.repo);
                  setPrompt(idea.prompt);
                  setTimeout(() => {
                    document.getElementById("infinite-composer-input")?.focus();
                  }, 30);
                }}
                className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[10px] py-[4px] text-[11.5px] font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-blue)] hover:text-[var(--ink-primary)]"
              >
                {idea.label}
              </button>
            ))}
          </div>
        </div>

        {/* Bottom Pill Composer + New / Existing Project Switcher */}
        <form
          onSubmit={handleSubmit}
          className="shrink-0 px-5 pb-[20px] pt-[6px] lg:px-[44px]"
        >
          <div className="mb-[8px] flex flex-wrap items-center gap-[6px] px-[4px]">
            {(
              [
                { id: "new", label: "New project", icon: FolderPlus },
                { id: "existing_github", label: "GitHub repo", icon: FolderGit2 },
                { id: "existing_local", label: "Local folder", icon: FolderOpen },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = projectMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setProjectMode(id)}
                  className={`inline-flex cursor-pointer items-center gap-[5px] rounded-full px-[11px] py-[4px] text-[12px] font-medium transition-colors ${
                    active
                      ? "bg-[var(--ink-primary)] text-[var(--bg-app)]"
                      : "border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Icon className="size-[12.5px]" />
                  {label}
                </button>
              );
            })}

            {projectMode !== "new" && (
              <>
                <input
                  type="text"
                  value={repoOrPath}
                  onChange={(e) => {
                    setRepoOrPath(e.target.value);
                    setInspectedPreview(null);
                  }}
                  placeholder={
                    projectMode === "existing_github"
                      ? "https://github.com/abrarnasirjaffari/Infinite"
                      : localProjects[0]?.path || "F:\\HackMas"
                  }
                  aria-label={
                    projectMode === "existing_github"
                      ? "GitHub repository URL"
                      : "Local project folder path"
                  }
                  className="min-w-[190px] flex-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[12px] py-[4px] text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:border-[var(--accent-blue)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleInspectCurrentProject}
                  disabled={inspecting}
                  className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[10px] py-[4px] text-[11.5px] font-medium text-[var(--accent-blue)] hover:bg-[var(--bg-active-row)] disabled:opacity-50"
                >
                  {inspecting ? "Inspecting..." : "Inspect"}
                </button>
              </>
            )}
          </div>

          {/* Quick-pick Local Folders or Inspected Stack Preview */}
          {projectMode === "existing_local" && localProjects.length > 0 && (
            <div className="mb-[8px] flex flex-wrap items-center gap-[5px] px-[4px]">
              {localProjects.slice(0, 5).map((entry) => (
                <button
                  key={entry.path}
                  type="button"
                  onClick={() => {
                    setRepoOrPath(entry.path);
                    setInspectedPreview(null);
                  }}
                  className={`cursor-pointer rounded-full border px-[9px] py-[2px] text-[11px] transition-colors ${
                    repoOrPath === entry.path
                      ? "border-[var(--accent-blue)] bg-[var(--accent-blue)]/10 font-medium text-[var(--accent-blue)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {entry.name} · {entry.stackHints[0]}
                </button>
              ))}
            </div>
          )}

          {projectMode !== "new" && inspectedPreview && (
            <div className="mb-[8px] flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[12px] py-[6px] text-[11.5px]">
              <span className="truncate text-[var(--ink-primary)]">
                <strong>Stack:</strong>{" "}
                {(inspectedPreview.detectedStack || []).slice(0, 4).join(", ")}
                {inspectedPreview.branch
                  ? ` · branch ${inspectedPreview.branch}`
                  : ""}
              </span>
              <span className="shrink-0 font-medium text-[var(--accent-green)]">
                Pre-edit Sprite snapshot armed
              </span>
            </div>
          )}

          <div className="flex h-[58px] items-center justify-between gap-3 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-[12px]">
            <div className="flex min-w-0 flex-1 items-center gap-[12px]">
              <button
                type="button"
                onClick={() =>
                  setPrompt(
                    "Compare pricing across our top 12 competitors, write a 1-page summary PDF, and ask me before posting to #launches."
                  )
                }
                title="Insert example goal"
                className="flex size-[36px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
              >
                <Plus className="size-[16px]" />
              </button>
              <input
                id="infinite-composer-input"
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Message Infinite..."
                className="min-w-0 flex-1 bg-transparent text-[15px] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:outline-none"
              />
            </div>

            <div className="flex shrink-0 items-center gap-[8px]">
              {editingBudget ? (
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={budgetCap}
                  onChange={(e) => setBudgetCap(Number(e.target.value) || 15)}
                  onBlur={() => setEditingBudget(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setEditingBudget(false);
                  }}
                  autoFocus
                  className="w-[62px] rounded-full border border-[var(--accent-blue)] bg-[var(--bg-card)] px-[10px] py-[5px] text-center text-[12px] font-medium text-[var(--ink-primary)] focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingBudget(true)}
                  title="Edit hard budget cap"
                  className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[11px] py-[6px] text-[12px] font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
                >
                  ${budgetCap}
                </button>
              )}

              <button
                type="button"
                onClick={onVoicePrompt}
                title="Speak your goal (Deepgram)"
                aria-label="Speak your goal"
                className={`flex size-[36px] cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] transition-colors ${
                  voiceListening
                    ? "bg-[var(--accent-blue)] text-white"
                    : "bg-[var(--bg-card)] text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
                }`}
              >
                <Mic className="size-[16px]" />
              </button>

              <button
                type="submit"
                disabled={submitting || !prompt.trim()}
                title="Send goal"
                aria-label="Send goal"
                className="flex size-[36px] cursor-pointer items-center justify-center rounded-full bg-[var(--accent-blue)] text-white transition-colors hover:bg-[var(--accent-blue-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ArrowUp className="size-[17px]" />
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Collapsible 320px Right Inspector */}
      {showInspector && (
        <aside
          aria-label="Workspace inspector"
          className="hidden h-full w-[320px] shrink-0 flex-col gap-[24px] border-l border-[var(--border-subtle)] bg-[var(--bg-app)] p-[24px] xl:flex"
        >
          {/* Budget (with 80% Warning & 100% Hard Stop) */}
          <div className="flex flex-col gap-[10px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-[6px]">
                <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                  Budget
                </span>
                {budgetHardStopped ? (
                  <span className="rounded-full bg-[var(--bg-danger-soft)] px-[7px] py-[1px] text-[10px] font-semibold text-[var(--accent-red)]">
                    100% Stopped
                  </span>
                ) : budgetWarning80 ? (
                  <span className="inline-flex items-center gap-[3px] rounded-full bg-amber-500/15 px-[7px] py-[1px] text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="size-[10px]" />
                    80% Alert
                  </span>
                ) : null}
              </div>
              <span className="text-[13px] font-medium text-[var(--ink-secondary)]">
                ${selectedTask.spentUsd.toFixed(2)} / $
                {selectedTask.budgetCapUsd}
              </span>
            </div>
            <div className="h-[6px] w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                className={`h-[6px] rounded-full transition-all duration-300 ${
                  budgetHardStopped
                    ? "bg-[var(--accent-red)]"
                    : budgetWarning80
                      ? "bg-amber-500"
                      : "bg-[var(--accent-blue)]"
                }`}
                style={{ width: `${Math.max(8, budgetPct)}%` }}
              />
            </div>
            {budgetWarning80 && (
              <div
                className={`flex items-center justify-between gap-2 rounded-[10px] px-[10px] py-[6px] text-[11px] ${
                  budgetHardStopped
                    ? "bg-[var(--bg-danger-soft)] text-[var(--accent-red)]"
                    : "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                }`}
              >
                <span className="font-medium">
                  {budgetHardStopped
                    ? "Hard cap reached · 0 active workers"
                    : `${budgetPct}% used · hard stop at $${selectedTask.budgetCapUsd}`}
                </span>
                <button
                  type="button"
                  onClick={onOpenBudget}
                  className="shrink-0 cursor-pointer font-semibold underline"
                >
                  Adjust
                </button>
              </div>
            )}
          </div>

          {/* Progress */}
          <div className="flex flex-col gap-[12px]">
            <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
              Progress
            </span>
            {inspectorSteps.map((step) => (
              <div key={step.label} className="flex items-center justify-between gap-[8px]">
                <div className="flex min-w-0 items-center gap-[10px]">
                  {step.state === "done" ? (
                    <CheckCircle2 className="size-[16px] shrink-0 text-[var(--accent-green)]" />
                  ) : step.state === "shield" ? (
                    <Shield className="size-[16px] shrink-0 text-[var(--accent-blue)]" />
                  ) : (
                    <Clock className="size-[16px] shrink-0 text-[var(--ink-secondary)]" />
                  )}
                  <span
                    className={`truncate text-[13.5px] ${
                      step.state === "shield"
                        ? "font-semibold text-[var(--ink-primary)]"
                        : step.state === "clock"
                          ? "text-[var(--ink-secondary)]"
                          : "text-[var(--ink-primary)]"
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
                {step.role && <RoleBadge role={step.role} size="xs" />}
              </div>
            ))}
          </div>

          {/* Workspace */}
          <div className="flex flex-col gap-[8px]">
            <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
              Workspace
            </span>
            {[
              [
                "PM Brain",
                selectedTask.plan?.plannerModel ||
                  brainStatus?.primaryModel ||
                  "gemini-helium",
              ],
              [
                "Advanced / Fallback",
                `${brainStatus?.advancedModel || "gemini-4-neon"} / ${brainStatus?.fallbackModel || "gemini-4-hydrogen"}`,
              ],
              ["Computer", selectedTask.spriteName || "Fly.io Sprite"],
              ["Restore point", activeSnapshot],
              ["Proof vault", "Box"],
            ].map(([label, val]) => (
              <div
                key={label}
                className="flex items-center justify-between py-[3px] text-[13px]"
              >
                <span className="text-[var(--ink-secondary)]">{label}</span>
                <span className="font-medium text-[var(--ink-primary)]">
                  {val}
                </span>
              </div>
            ))}
          </div>

          {/* Instant Zero-AI Controls ($0 · Esc Esc) */}
          <div className="flex flex-col gap-[8px]">
            <div className="flex items-center justify-between text-[11.5px] text-[var(--ink-secondary)]">
              <span className="font-medium">Instant controls ($0 AI)</span>
              <span>Esc Esc to stop</span>
            </div>
            <div className="grid grid-cols-3 gap-[6px]">
              <button
                type="button"
                onClick={() =>
                  onInstantCommand(
                    selectedTask.paused ? "resume" : "pause",
                    "inspector"
                  )
                }
                className="cursor-pointer rounded-full bg-[var(--bg-subtle)] py-[8px] text-[12.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
              >
                {selectedTask.paused ? "Resume" : "Pause"}
              </button>
              <button
                type="button"
                onClick={() => onInstantCommand("undo", "inspector")}
                className="inline-flex cursor-pointer items-center justify-center gap-[4px] rounded-full bg-[var(--bg-subtle)] py-[8px] text-[12.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
              >
                <RotateCcw className="size-[12px]" />
                Undo
              </button>
              <button
                type="button"
                onClick={() => onInstantCommand("stop", "inspector")}
                className="inline-flex cursor-pointer items-center justify-center gap-[4px] rounded-full bg-[var(--bg-subtle)] py-[8px] text-[12.5px] font-medium text-[var(--accent-red)] transition-colors hover:bg-[var(--bg-active-row)]"
              >
                <Square className="size-[11px]" />
                Stop
              </button>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
