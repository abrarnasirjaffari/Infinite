"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  AgentTask,
  ApprovalScope,
  BrainStatusInfo,
  ChatMessage,
  ChatMessageOption,
  ChatStreamDeltaEvent,
  InstantCommandAction,
  InstalledAgentPlatform,
  LocalProjectEntry,
  ProjectContext,
  ProjectMode,
  TaskAgentPreferences,
  TaskTimeWindowOption,
  ThinkingEffort,
  WorkerCliEngine,
  WorkerRuntimeStatus,
} from "@infinite/shared";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Cpu,
  ExternalLink,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  MessageSquare,
  Mic,
  MoreHorizontal,
  PanelRight,
  Pencil,
  Phone,
  PhoneOff,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search,
  Shield,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { AppLogoOrb } from "../AppLogoOrb";
import { MarkdownMessage } from "../MarkdownMessage";
import { RoleBadge } from "../RoleBadge";
import { TimeHorizonBar } from "../TimeHorizonBar";
import {
  getActiveEngineSnapshot,
  getExecutionModeMeta,
  isInfraWorkerLabel,
} from "@/lib/engineDisplay";
import { API_URL, type TaskProjectInput } from "@/lib/api";
import type { SideChatSummary } from "@/lib/fallbackData";

interface ChatViewProps {
  tasks: AgentTask[];
  selectedTask: AgentTask | null;
  brainStatus: BrainStatusInfo | null;
  workerStatus?: WorkerRuntimeStatus | null;
  localProjects: LocalProjectEntry[];
  onSelectTask: (taskId: string | null) => void;
  onStartGoal: (
    instruction: string,
    budgetCap: number,
    projectContext?: TaskProjectInput,
    idempotencyKey?: string,
    agentPreferences?: TaskAgentPreferences,
    timeWindow?: TaskTimeWindowOption
  ) => Promise<void>;
  onSendMessage: (
    taskId: string,
    message: string,
    idempotencyKey?: string
  ) => Promise<void>;
  onUpdateTaskMeta: (
    taskId: string,
    patch: {
      title?: string;
      pinned?: boolean;
      archived?: boolean;
      agentPreferences?: TaskAgentPreferences;
    }
  ) => Promise<void>;
  onSaveDefaultPlatforms?: (engines: WorkerCliEngine[]) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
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
  onExtendHorizon?: (taskId: string, hours?: number) => Promise<void>;
  onMintPrivateLaunchLink?: (
    engine: WorkerCliEngine
  ) => Promise<{
    signedLaunchPath: string;
    targetUrl: string;
    sshFallbackCommand: string;
  } | null>;
  onVoicePrompt: () => void;
  onLiveCall: () => void;
  voiceListening: boolean;
  liveCallActive: boolean;
  submitting: boolean;
  streamingMessage?: ChatStreamDeltaEvent | null;
}

const MAX_PROMPT_LENGTH = 4000;

// Strips null bytes, C0/C1 control chars, BiDi override/isolate spoofing controls,
// and zero-width filler chars while preserving ZWJ (\u200D) inside compound emoji.
const INVISIBLE_PROMPT_CHARS_RE =
  /[\u200B\u200C\u200E\u200F\u061C\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

function sanitizeComposerInput(raw: string): {
  value: string;
  strippedControl: boolean;
  truncated: boolean;
} {
  // Fast pre-slice before regex so a 50KB-5MB paste never blocks the UI thread
  const rawTooLong = raw.length > MAX_PROMPT_LENGTH;
  const preWindow = raw.length > MAX_PROMPT_LENGTH * 3
    ? raw.slice(0, MAX_PROMPT_LENGTH * 3)
    : raw;
  const withoutControls = preWindow
    .replace(INVISIBLE_PROMPT_CHARS_RE, "")
    .replace(/\u200D{2,}/g, "\u200D");
  const strippedControl = withoutControls.length !== preWindow.length;
  const truncated = rawTooLong || withoutControls.length > MAX_PROMPT_LENGTH;
  // Avoid splitting a UTF-16 surrogate pair (e.g. emoji) at the boundary
  let value =
    withoutControls.length > MAX_PROMPT_LENGTH
      ? withoutControls.slice(0, MAX_PROMPT_LENGTH)
      : withoutControls;
  if (value.length > 0) {
    const lastCode = value.charCodeAt(value.length - 1);
    if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
      value = value.slice(0, -1);
    }
  }
  return { value, strippedControl, truncated };
}

function cleanPromptText(raw: string): string {
  const cleaned = sanitizeComposerInput(raw)
    .value.replace(/^\u200D+|\u200D+$/g, "")
    .trim();
  if (!cleaned.replace(/\u200D/g, "").trim()) return "";
  return cleaned;
}

interface AgentStatusMeta {
  label:
    | "Idle"
    | "Planning"
    | "Working"
    | "Fixing"
    | "Approval"
    | "Paused"
    | "Stopped"
    | "Done"
    | "Live Call";
  detail: string;
  dotClass: string;
  pillClass: string;
  textClass: string;
  pulse?: boolean;
}

function getAgentStatusMeta(
  task: AgentTask | null,
  allTasks: AgentTask[],
  liveCallActive: boolean
): AgentStatusMeta {
  if (liveCallActive) {
    return {
      label: "Live Call",
      detail: "Voice session active",
      dotClass: "bg-[var(--accent-green)]",
      pillClass: "bg-[var(--accent-green)]/12 text-[var(--accent-green)]",
      textClass: "text-[var(--accent-green)]",
      pulse: true,
    };
  }

  // If no chat is open, surface any actively running background task; otherwise Idle
  const effectiveTask =
    task ||
    allTasks.find(
      (t) =>
        !t.paused &&
        (t.status === "working" ||
          t.status === "planning" ||
          t.status === "quality_fixing" ||
          t.status === "awaiting_approval")
    ) ||
    null;

  if (!effectiveTask) {
    return {
      label: "Idle",
      detail: "Ready for a new goal",
      dotClass: "bg-[var(--ink-secondary)]/55",
      pillClass: "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]",
      textClass: "text-[var(--ink-secondary)]",
    };
  }

  if (effectiveTask.status === "stopped") {
    return {
      label: "Stopped",
      detail: "Workers halted · spend frozen",
      dotClass: "bg-[var(--accent-red)]",
      pillClass: "bg-[var(--bg-danger-soft)] text-[var(--accent-red)]",
      textClass: "text-[var(--accent-red)]",
    };
  }

  if (effectiveTask.paused) {
    return {
      label: "Paused",
      detail: "Checkpoint saved · ready to resume",
      dotClass: "bg-amber-500",
      pillClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
      textClass: "text-amber-600 dark:text-amber-400",
    };
  }

  if (effectiveTask.status === "awaiting_approval") {
    return {
      label: "Approval",
      detail: "Waiting for your sign-off",
      dotClass: "bg-amber-500",
      pillClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
      textClass: "text-amber-600 dark:text-amber-400",
      pulse: true,
    };
  }

  if (effectiveTask.status === "planning") {
    return {
      label: "Planning",
      detail: "Streaming plan & roles...",
      dotClass: "bg-[var(--accent-blue)]",
      pillClass: "bg-[var(--accent-blue)]/12 text-[var(--accent-blue)]",
      textClass: "text-[var(--accent-blue)]",
      pulse: true,
    };
  }

  if (effectiveTask.status === "quality_fixing") {
    return {
      label: "Fixing",
      detail: "Quality Gate fixing defects...",
      dotClass: "bg-amber-500",
      pillClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
      textClass: "text-amber-600 dark:text-amber-400",
      pulse: true,
    };
  }

  if (effectiveTask.status === "completed") {
    if (effectiveTask.projectContext?.mode === "chat") {
      return {
        label: "Done",
        detail: "Direct Chat · no project workspace",
        dotClass: "bg-[var(--accent-green)]",
        pillClass: "bg-[var(--accent-green)]/12 text-[var(--accent-green)]",
        textClass: "text-[var(--accent-green)]",
      };
    }
    return {
      label: "Done",
      detail: "Completed · Proof saved",
      dotClass: "bg-[var(--accent-green)]",
      pillClass: "bg-[var(--accent-green)]/12 text-[var(--accent-green)]",
      textClass: "text-[var(--accent-green)]",
    };
  }

  return {
    label: "Working",
    detail: `Running on ${effectiveTask.spriteName || "Sprite"}...`,
    dotClass: "bg-[var(--accent-blue)]",
    pillClass: "bg-[var(--accent-blue)]/12 text-[var(--accent-blue)]",
    textClass: "text-[var(--accent-blue)]",
    pulse: true,
  };
}

function makeSubmitIdempotencyKey(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function isSafeHttpUrl(url: string | undefined): url is string {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.username || parsed.password) return false;
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

// Markdown rendering is handled by ../MarkdownMessage (XSS-safe React renderer)

const FALLBACK_PLATFORMS: InstalledAgentPlatform[] = [
  {
    engine: "claude-code",
    brandId: "claude",
    label: "Claude Code",
    shortTag: "Deep Coding",
    category: "coding",
    strengths: ["multi-file refactors", "backend APIs"],
    enabled: true,
    installedOnSprite: true,
    authMode: "oauth_or_connector",
    keysOutsideSprite: true,
  },
  {
    engine: "opencode",
    brandId: "opencode",
    label: "OpenCode",
    shortTag: "Fast UI & Code",
    category: "coding",
    strengths: ["frontend UI", "responsive CSS"],
    enabled: true,
    installedOnSprite: false,
    authMode: "sprite_connector",
    keysOutsideSprite: true,
  },
  {
    engine: "antigravity",
    brandId: "antigravity",
    label: "Antigravity",
    shortTag: "Agentic Workspace",
    category: "agentic_ide",
    strengths: ["agent-first builds", "browser QA"],
    enabled: true,
    installedOnSprite: true,
    authMode: "zero_key_gateway",
    keysOutsideSprite: true,
  },
  {
    engine: "codex",
    brandId: "codex",
    label: "Codex",
    shortTag: "Code & Tests",
    category: "coding",
    strengths: ["code generation", "tests"],
    enabled: true,
    installedOnSprite: true,
    authMode: "oauth_or_connector",
    keysOutsideSprite: true,
  },
  {
    engine: "cursor",
    brandId: "cursor",
    label: "Cursor",
    shortTag: "Fast Edits",
    category: "agentic_ide",
    strengths: ["scoped codebase edits"],
    enabled: false,
    installedOnSprite: false,
    authMode: "oauth_or_connector",
    keysOutsideSprite: true,
  },
  {
    engine: "openclaw",
    brandId: "openclaw",
    label: "OpenClaw",
    shortTag: "Channels & Ops",
    category: "assistant",
    strengths: ["Telegram & Slack ops"],
    enabled: true,
    installedOnSprite: false,
    authMode: "sprite_connector",
    keysOutsideSprite: true,
  },
  {
    engine: "hermes",
    brandId: "hermes",
    label: "Hermes Agent",
    shortTag: "Skills & Research",
    category: "memory",
    strengths: ["research briefs", "skills"],
    enabled: true,
    installedOnSprite: false,
    authMode: "sprite_connector",
    keysOutsideSprite: true,
  },
  {
    engine: "gemini",
    brandId: "gemini",
    label: "Gemini",
    shortTag: "Zero-Key Built-In",
    category: "planner",
    strengths: ["PM planning", "zero-key Sprite"],
    enabled: true,
    installedOnSprite: true,
    authMode: "zero_key_gateway",
    keysOutsideSprite: true,
  },
];

function formatEngineLabel(
  engine: WorkerCliEngine,
  platforms: InstalledAgentPlatform[]
): string {
  return platforms.find((p) => p.engine === engine)?.label || engine;
}

export function ChatView({
  tasks,
  selectedTask,
  brainStatus,
  workerStatus = null,
  localProjects,
  onSelectTask,
  onStartGoal,
  onSendMessage,
  onUpdateTaskMeta,
  onSaveDefaultPlatforms,
  onDeleteTask,
  onInspectProject,
  onDecideApproval,
  onInstantCommand,
  onOpenPreview,
  onOpenBudget,
  onExtendHorizon,
  onMintPrivateLaunchLink,
  onVoicePrompt,
  onLiveCall,
  voiceListening,
  liveCallActive,
  submitting,
  streamingMessage = null,
}: ChatViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [showInspector, setShowInspector] = useState(true);
  const [showDetails, setShowDetails] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openMenuChatId, setOpenMenuChatId] = useState<string | null>(null);
  const [confirmDeleteChatId, setConfirmDeleteChatId] = useState<string | null>(
    null
  );
  const [renamingChatId, setRenamingChatId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [promptNotice, setPromptNotice] = useState<string | null>(null);
  const [budgetCap, setBudgetCap] = useState<number>(
    selectedTask?.budgetCapUsd || 15
  );
  const [budgetDraft, setBudgetDraft] = useState<string>(
    String(selectedTask?.budgetCapUsd || 15)
  );
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [editingBudget, setEditingBudget] = useState(false);
  const [timeWindow, setTimeWindow] = useState<TaskTimeWindowOption>("auto");
  const [projectMode, setProjectMode] = useState<ProjectMode>("new");
  const [repoOrPath, setRepoOrPath] = useState("");
  const [projectError, setProjectError] = useState<string | null>(null);
  const [inspectedPreview, setInspectedPreview] =
    useState<ProjectContext | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [agentPickerOpen, setAgentPickerOpen] = useState(false);
  const [agentMode, setAgentMode] = useState<"auto" | "custom">("auto");
  const [selectedEngines, setSelectedEngines] = useState<WorkerCliEngine[]>([
    "claude-code",
    "opencode",
    "antigravity",
  ]);
  const [overrideModel, setOverrideModel] = useState<string>("");
  const [overrideEffort, setOverrideEffort] = useState<ThinkingEffort>("medium");
  const agentPickerRef = useRef<HTMLDivElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const submitLockRef = useRef(false);
  const lastSubmitAtRef = useRef(0);

  const availablePlatforms = useMemo<InstalledAgentPlatform[]>(() => {
    if (
      workerStatus?.installedPlatforms &&
      workerStatus.installedPlatforms.length > 0
    ) {
      return workerStatus.installedPlatforms;
    }
    return FALLBACK_PLATFORMS;
  }, [workerStatus]);

  useEffect(() => {
    if (!agentPickerOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (
        agentPickerRef.current &&
        !agentPickerRef.current.contains(e.target as Node)
      ) {
        setAgentPickerOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        setAgentPickerOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [agentPickerOpen]);

  const defaultEnabledEngines = useMemo<WorkerCliEngine[]>(() => {
    const enabled = availablePlatforms
      .filter((p) => p.enabled)
      .map((p) => p.engine);
    return enabled.length > 0
      ? enabled
      : ["claude-code", "opencode", "antigravity", "gemini"];
  }, [availablePlatforms]);

  // Active mode & selected engines: follows selectedTask per-conversation when open, or draft state on new chat
  const activeAgentMode: "auto" | "custom" = selectedTask
    ? selectedTask.agentPreferences?.mode === "custom" &&
      (selectedTask.agentPreferences.selectedEngines?.length ?? 0) > 0
      ? "custom"
      : "auto"
    : agentMode;

  const activeSelectedEngines: WorkerCliEngine[] = selectedTask
    ? activeAgentMode === "custom"
      ? selectedTask.agentPreferences!.selectedEngines
      : defaultEnabledEngines
    : agentMode === "custom"
      ? selectedEngines
      : defaultEnabledEngines;

  const activeModelOverride: string = selectedTask
    ? selectedTask.agentPreferences?.model || ""
    : overrideModel;
  const activeEffortOverride: ThinkingEffort = selectedTask
    ? selectedTask.agentPreferences?.thinkingEffort || "medium"
    : overrideEffort;

  const composerModelChoices = useMemo(() => {
    const primary = activeSelectedEngines[0];
    const plat = availablePlatforms.find((p) => p.engine === primary);
    const list = plat?.availableModels || [];
    return Array.from(
      new Set([
        ...(plat?.defaultModel ? [plat.defaultModel] : []),
        ...list,
      ])
    );
  }, [activeSelectedEngines, availablePlatforms]);

  function applyConversationAgentPrefs(next: TaskAgentPreferences) {
    const merged: TaskAgentPreferences = {
      ...next,
      ...(next.model !== undefined
        ? { model: next.model || undefined }
        : activeModelOverride
          ? { model: activeModelOverride }
          : {}),
      thinkingEffort: next.thinkingEffort || activeEffortOverride,
    };
    if (selectedTask) {
      void onUpdateTaskMeta(selectedTask.id, { agentPreferences: merged });
      return;
    }
    setAgentMode(merged.mode);
    if (merged.mode === "custom" && merged.selectedEngines.length > 0) {
      setSelectedEngines(merged.selectedEngines);
    }
    if (next.model !== undefined) setOverrideModel(next.model || "");
    if (next.thinkingEffort) setOverrideEffort(next.thinkingEffort);
  }

  function toggleCustomEngine(engine: WorkerCliEngine) {
    const base =
      activeAgentMode === "auto" ? [] : [...activeSelectedEngines];
    let nextEngines: WorkerCliEngine[];
    if (base.includes(engine)) {
      nextEngines = base.filter((e) => e !== engine);
      if (nextEngines.length === 0) {
        applyConversationAgentPrefs({
          mode: "auto",
          selectedEngines: defaultEnabledEngines,
        });
        return;
      }
    } else {
      nextEngines = [...base, engine];
    }
    applyConversationAgentPrefs({
      mode: "custom",
      selectedEngines: nextEngines,
      primaryEngine: nextEngines.length === 1 ? nextEngines[0] : undefined,
    });
  }

  function selectSingleEngine(engine: WorkerCliEngine) {
    applyConversationAgentPrefs({
      mode: "custom",
      selectedEngines: [engine],
      primaryEngine: engine,
    });
    setAgentPickerOpen(false);
  }

  function selectAllEngines() {
    const all = availablePlatforms.map((p) => p.engine);
    applyConversationAgentPrefs({
      mode: "custom",
      selectedEngines: all,
    });
  }

  const agentPillLabel =
    activeAgentMode === "auto"
      ? "Auto"
      : activeSelectedEngines.length === 1
        ? formatEngineLabel(activeSelectedEngines[0], availablePlatforms)
        : `${activeSelectedEngines.length} Agents`;

  const agentPillTitle =
    activeAgentMode === "auto"
      ? `Auto (one-time defaults: ${defaultEnabledEngines.map((e) => formatEngineLabel(e, availablePlatforms)).join(", ")})`
      : `This conversation uses: ${activeSelectedEngines.map((e) => formatEngineLabel(e, availablePlatforms)).join(", ")}`;

  const threadMessages = useMemo<ChatMessage[]>(() => {
    if (!selectedTask) return [];
    if (selectedTask.chatMessages && selectedTask.chatMessages.length > 0) {
      return selectedTask.chatMessages;
    }
    // Synthesize concise Muse-style bubbles for older tasks without chatMessages
    const msgs: ChatMessage[] = [
      {
        id: `${selectedTask.id}_u0`,
        role: "user",
        text: selectedTask.instruction,
        createdAt: selectedTask.createdAt,
      },
      {
        id: `${selectedTask.id}_a0`,
        role: "assistant",
        text:
          selectedTask.status === "completed"
            ? `Done. Published under **$${selectedTask.spentUsd.toFixed(2)}**.`
            : `On it. Running on **${selectedTask.spriteName}** (**$${selectedTask.budgetCapUsd.toFixed(0)}** cap).`,
        createdAt: selectedTask.createdAt,
      },
    ];
    if (selectedTask.pendingApproval) {
      const p = selectedTask.pendingApproval;
      const costStr = `$${p.estimatedCostUsd.toFixed(2)}`;
      msgs.push({
        id: `${selectedTask.id}_fw`,
        role: "assistant",
        text: `Ready. **${p.snapshotId}** saved.\n\n**${p.title}** (${costStr}) — go ahead?`,
        createdAt: selectedTask.createdAt,
        options: [
          {
            id: `opt_once_${p.id}`,
            label: `Approve once (${costStr})`,
            action: "approve_once",
          },
          ...(p.allowForTaskScope !== false &&
          p.type !== "delete" &&
          !p.costSpikeTriggered
            ? [
                {
                  id: `opt_task_${p.id}`,
                  label: "Approve for this task",
                  action: "approve_for_task" as const,
                },
              ]
            : []),
          {
            id: `opt_undo_${p.id}`,
            label: `Reject & undo to ${p.snapshotId}`,
            action: "reject_undo",
            danger: true,
          },
        ],
      });
    }
    return msgs;
  }, [selectedTask]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [threadMessages.length, streamingMessage?.text, selectedTask?.id]);

  useEffect(() => {
    if (selectedTask && Number.isFinite(selectedTask.budgetCapUsd)) {
      setBudgetCap(selectedTask.budgetCapUsd);
      setBudgetDraft(String(selectedTask.budgetCapUsd));
      setBudgetError(null);
    }
  }, [selectedTask?.id, selectedTask?.budgetCapUsd]);

  function commitBudgetDraft(): number | null {
    const trimmed = budgetDraft.trim();
    const parsed = Number(trimmed);
    if (!trimmed || !Number.isFinite(parsed) || parsed < 1 || parsed > 500) {
      setBudgetError("Budget cap must be a number between $1 and $500.");
      return null;
    }
    const rounded = Math.round(parsed * 100) / 100;
    setBudgetCap(rounded);
    setBudgetDraft(String(rounded));
    setBudgetError(null);
    setEditingBudget(false);
    return rounded;
  }

  async function handleInspectCurrentProject() {
    if (projectMode === "new" || projectMode === "chat" || inspecting) return;
    setInspecting(true);
    setProjectError(null);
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
      if (ctx) {
        setInspectedPreview(ctx);
        setProjectError(null);
      }
    } catch (err) {
      setInspectedPreview(null);
      setProjectError(
        err instanceof Error ? err.message : "Invalid project repository or path."
      );
    } finally {
      setInspecting(false);
    }
  }

  useEffect(() => {
    if (!openMenuChatId) return;
    function onDocPointerDown(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-chat-menu-root]")) return;
      setOpenMenuChatId(null);
      setConfirmDeleteChatId(null);
    }
    function onDocKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpenMenuChatId(null);
        setConfirmDeleteChatId(null);
      }
    }
    document.addEventListener("mousedown", onDocPointerDown);
    document.addEventListener("keydown", onDocKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocPointerDown);
      document.removeEventListener("keydown", onDocKeyDown);
    };
  }, [openMenuChatId]);

  async function handleCommitRename(taskId: string) {
    const cleaned = cleanPromptText(renameDraft).slice(0, 120);
    setRenamingChatId(null);
    setRenameDraft("");
    if (!cleaned) return;
    await onUpdateTaskMeta(taskId, { title: cleaned });
  }

  const { activeSideChats, archivedSideChats } = useMemo(() => {
    type ExtendedSideChat = SideChatSummary & {
      pinned: boolean;
      archived: boolean;
    };
    const dynamicChats: ExtendedSideChat[] = tasks.map((t) => ({
      id: t.id,
      title: t.title,
      subtitle:
        t.projectContext?.mode === "chat"
          ? t.status === "working"
            ? "Direct Chat · replying..."
            : `Direct Chat · ${Math.max(1, (t.chatMessages || []).length)} msgs`
          : t.status === "completed"
            ? `Done · $${t.spentUsd.toFixed(2)}`
            : t.status === "stopped"
              ? `Stopped · $${t.spentUsd.toFixed(2)}`
              : t.paused
                ? `Paused · $${t.spentUsd.toFixed(2)}`
                : t.status === "awaiting_approval"
                  ? `Approval · $${t.spentUsd.toFixed(2)}`
                  : t.status === "planning"
                    ? `Planning · $${t.spentUsd.toFixed(2)}`
                    : t.status === "quality_fixing"
                      ? `Fixing · $${t.spentUsd.toFixed(2)}`
                      : `Working · $${t.spentUsd.toFixed(2)}`,
      time: t.createdAt,
      taskId: t.id,
      pinned: Boolean(t.pinned),
      archived: Boolean(t.archived),
    }));

    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? dynamicChats.filter(
          (c) =>
            c.title.toLowerCase().includes(q) ||
            c.subtitle.toLowerCase().includes(q)
        )
      : dynamicChats;

    const active = filtered
      .filter((c) => !c.archived)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
    const archived = filtered.filter((c) => c.archived);
    return { activeSideChats: active, archivedSideChats: archived };
  }, [tasks, searchQuery]);

  function applyComposerText(raw: string) {
    const { value, strippedControl, truncated } = sanitizeComposerInput(raw);
    setPrompt(value);
    if (truncated && strippedControl) {
      setPromptNotice(
        `Trimmed to ${MAX_PROMPT_LENGTH.toLocaleString()} characters and removed hidden/control characters.`
      );
    } else if (truncated) {
      setPromptNotice(
        `Trimmed to the ${MAX_PROMPT_LENGTH.toLocaleString()}-character limit.`
      );
    } else if (strippedControl && raw.length > 0 && value.length === 0) {
      setPromptNotice("Removed invisible/control characters — enter a message to send.");
    } else if (promptNotice) {
      setPromptNotice(null);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const nowMs = Date.now();
    // Synchronous ref lock + brief cooldown prevents 10x Enter/Send spam before React re-renders
    if (submitLockRef.current || submitting || nowMs - lastSubmitAtRef.current < 350) {
      return;
    }

    const text = cleanPromptText(prompt);
    if (!text) {
      if (prompt.length > 0) setPrompt("");
      return;
    }

    submitLockRef.current = true;
    lastSubmitAtRef.current = nowMs;
    setPromptNotice(null);

    try {
      // Freefall-style instant zero-AI commands ($0.00 cost)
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

      setPrompt("");

      // Multi-turn reply inside the open conversation, or start a new goal if none selected
      if (selectedTask) {
        await onSendMessage(
          selectedTask.id,
          text,
          makeSubmitIdempotencyKey("msg")
        );
        return;
      }

      let effectiveBudgetCap = budgetCap;
      if (editingBudget) {
        const validated = commitBudgetDraft();
        if (validated === null) return;
        effectiveBudgetCap = validated;
      } else if (
        !Number.isFinite(effectiveBudgetCap) ||
        effectiveBudgetCap < 1 ||
        effectiveBudgetCap > 500
      ) {
        setBudgetError("Budget cap must be a number between $1 and $500.");
        return;
      }

      const projectContext: TaskProjectInput =
        projectMode === "chat"
          ? { mode: "chat" }
          : projectMode === "existing_github"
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

      const agentPreferences: TaskAgentPreferences =
        agentMode === "custom" && selectedEngines.length > 0
          ? {
              mode: "custom",
              selectedEngines,
              primaryEngine:
                selectedEngines.length === 1 ? selectedEngines[0] : undefined,
              ...(overrideModel.trim() ? { model: overrideModel.trim() } : {}),
              thinkingEffort: overrideEffort,
            }
          : {
              mode: "auto",
              selectedEngines: availablePlatforms
                .filter((p) => p.enabled)
                .map((p) => p.engine),
              ...(overrideModel.trim() ? { model: overrideModel.trim() } : {}),
              thinkingEffort: overrideEffort,
            };

      setAgentPickerOpen(false);
      await onStartGoal(
        text,
        effectiveBudgetCap,
        projectContext,
        makeSubmitIdempotencyKey("goal"),
        agentPreferences,
        timeWindow
      );
    } finally {
      submitLockRef.current = false;
    }
  }

  async function handleOptionClick(opt: ChatMessageOption) {
    if (submitting) return;
    if (opt.action === "approve_once") {
      await onDecideApproval("approve", "web", "once");
    } else if (opt.action === "approve_for_task") {
      await onDecideApproval("approve", "web", "for_task");
    } else if (opt.action === "reject_undo") {
      await onDecideApproval("reject", "web", "once");
    } else if (opt.action === "open_preview") {
      onOpenPreview();
    } else if (opt.action === "reply" && selectedTask && opt.replyText) {
      await onSendMessage(selectedTask.id, opt.replyText);
    }
  }

  function handleCopyMessage(msg: ChatMessage) {
    void navigator.clipboard?.writeText(msg.text.replace(/\*\*/g, "")).then(() => {
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId((cur) => (cur === msg.id ? null : cur)), 1500);
    });
  }

  const budgetPct = selectedTask
    ? Math.min(
        100,
        Math.round(
          (selectedTask.spentUsd / Math.max(0.01, selectedTask.budgetCapUsd)) *
            100
        )
      )
    : 0;
  const budgetWarning80 = Boolean(
    selectedTask &&
      (budgetPct >= 80 || selectedTask.resilience?.budgetLedger?.warning80Emitted)
  );
  const budgetHardStopped = Boolean(
    selectedTask &&
      (budgetPct >= 100 ||
        selectedTask.resilience?.budgetLedger?.hardCapTripped ||
        selectedTask.status === "stopped")
  );

  const activeSnapshot = selectedTask?.checkpoints[0]?.label || "None yet";

  const inspectorSteps = selectedTask
    ? selectedTask.checklist.slice(0, 6).map((item) => ({
        id: item.id,
        label: item.title,
        role: item.executiveRole,
        worker: item.worker,
        engine: item.engine,
        selectionReason: item.selectionReason,
        executionMode: item.executionMode,
        fallbackFromNative: item.fallbackFromNative,
        isInfra: isInfraWorkerLabel(item.worker) || Boolean(item.requiresApproval),
        state:
          item.status === "done"
            ? ("done" as const)
            : item.status === "waiting_approval"
              ? ("shield" as const)
              : ("clock" as const),
      }))
    : [];

  const activeEngineInfo = useMemo(
    () => getActiveEngineSnapshot(selectedTask),
    [selectedTask]
  );
  const activeModeMeta = useMemo(
    () =>
      activeEngineInfo
        ? getExecutionModeMeta(
            activeEngineInfo.executionMode,
            activeEngineInfo.fallbackFromNative
          )
        : null,
    [activeEngineInfo]
  );

  const latestQaScore = selectedTask?.qualityReports?.[0]?.finalScore;
  const roleCount = selectedTask?.plan?.activeRoles.length ?? 0;
  const agentStatus = useMemo(
    () => getAgentStatusMeta(selectedTask, tasks, liveCallActive),
    [selectedTask, tasks, liveCallActive]
  );

  return (
    <div className="flex h-full min-w-0 flex-1 overflow-hidden">
      {/* 240px/280px Chats Sidebar */}
      <section
        aria-label="Chats"
        className="hidden h-full w-[240px] shrink-0 flex-col gap-[14px] border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-[14px] md:flex lg:w-[280px] lg:p-[16px]"
      >
        <div className="flex items-center justify-between px-[4px]">
          <h1 className="text-[20px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
            Chats
          </h1>
          <button
            type="button"
            onClick={() => {
              onSelectTask(null);
              setShowDetails(false);
              const input = document.getElementById("infinite-composer-input");
              input?.focus();
            }}
            title="Start a new chat or goal"
            aria-label="New chat"
            className="inline-flex h-[32px] cursor-pointer items-center gap-[5px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[11px] text-[12px] font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-blue)]/50 hover:bg-[var(--bg-active-row)]"
          >
            <Plus className="size-[14px]" />
            New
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
          onClick={() => onSelectTask(tasks[0]?.id ?? null)}
          data-agent-status={agentStatus.label.toLowerCase()}
          className="flex w-full cursor-pointer items-center gap-[11px] rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-[10px] text-left transition-colors hover:border-[var(--accent-blue)]/40"
        >
          <AppLogoOrb size={38} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                Infinite
              </span>
              <span
                className={`inline-flex shrink-0 items-center gap-[5px] rounded-full px-[7px] py-[2px] text-[10.5px] font-semibold ${agentStatus.pillClass}`}
              >
                <span
                  className={`size-[6px] shrink-0 rounded-full ${agentStatus.dotClass} ${agentStatus.pulse ? "animate-pulse" : ""}`}
                  aria-hidden="true"
                />
                {agentStatus.label}
              </span>
            </div>
            <div className={`mt-[2px] truncate text-[12px] font-medium ${agentStatus.textClass}`}>
              {agentStatus.detail}
            </div>
          </div>
        </button>

        <div className="px-[6px] pt-[6px] text-[12px] font-medium text-[var(--ink-secondary)]">
          Conversations ({activeSideChats.length})
        </div>

        <div className="flex flex-1 flex-col gap-[6px] overflow-y-auto pb-[28px]">
          {activeSideChats.length === 0 && archivedSideChats.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-[var(--border-subtle)] px-[12px] py-[14px] text-[12px] leading-[1.45] text-[var(--ink-secondary)]">
              {searchQuery.trim()
                ? "No matching conversations."
                : "Fresh workspace — start a goal below to begin your first conversation."}
            </div>
          ) : (
            <>
              {activeSideChats.map((chat, idx) => {
                const isSelected = chat.taskId === selectedTask?.id;
                const isMenuOpen = openMenuChatId === chat.taskId;
                const isRenaming = renamingChatId === chat.taskId;
                const isConfirmingDelete = confirmDeleteChatId === chat.taskId;
                const openUpwards =
                  activeSideChats.length > 2 &&
                  idx >= activeSideChats.length - 2;

                return (
                  <div
                    key={chat.id}
                    data-chat-menu-root
                    className={`group/chat relative flex w-full flex-col gap-[3px] rounded-[12px] px-[12px] py-[10px] text-left transition-colors ${
                      isSelected
                        ? "bg-[var(--bg-active-row)]"
                        : "hover:bg-[var(--bg-active-row)]/50"
                    }`}
                  >
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleCommitRename(chat.taskId);
                        }}
                        className="flex items-center gap-[4px]"
                      >
                        <input
                          type="text"
                          value={renameDraft}
                          maxLength={120}
                          autoFocus
                          aria-label="Rename chat"
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              e.preventDefault();
                              e.stopPropagation();
                              setRenamingChatId(null);
                              setRenameDraft("");
                            }
                          }}
                          className="min-w-0 flex-1 rounded-[7px] border border-[var(--accent-blue)] bg-[var(--bg-card)] px-[8px] py-[3px] text-[13px] text-[var(--ink-primary)] focus:outline-none"
                        />
                        <button
                          type="submit"
                          title="Save name"
                          aria-label="Save chat name"
                          className="flex size-[24px] shrink-0 cursor-pointer items-center justify-center rounded-[6px] bg-[var(--accent-blue)] text-white hover:bg-[var(--accent-blue-hover)]"
                        >
                          <Check className="size-[13px]" />
                        </button>
                        <button
                          type="button"
                          title="Cancel rename"
                          aria-label="Cancel rename"
                          onClick={() => {
                            setRenamingChatId(null);
                            setRenameDraft("");
                          }}
                          className="flex size-[24px] shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                        >
                          <X className="size-[13px]" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex min-w-0 items-center justify-between gap-[6px]">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTask(chat.taskId);
                            setShowDetails(false);
                            setOpenMenuChatId(null);
                            setConfirmDeleteChatId(null);
                          }}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-[5px] text-left"
                        >
                          {chat.pinned && (
                            <Pin
                              className="size-[11.5px] shrink-0 text-[var(--accent-blue)]"
                              aria-label="Pinned"
                            />
                          )}
                          <span
                            dir="auto"
                            style={{ unicodeBidi: "plaintext" }}
                            className={`min-w-0 truncate text-[13.5px] text-[var(--ink-primary)] ${
                              isSelected ? "font-semibold" : "font-medium"
                            }`}
                          >
                            {chat.title}
                          </span>
                        </button>

                        <div className="flex shrink-0 items-center gap-[4px]">
                          <span className="text-[11px] text-[var(--ink-secondary)] group-hover/chat:hidden">
                            {chat.time}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteChatId(null);
                              setOpenMenuChatId((cur) =>
                                cur === chat.taskId ? null : chat.taskId
                              );
                            }}
                            title="Chat options"
                            aria-label={`Chat options for ${chat.title}`}
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            className={`flex size-[24px] cursor-pointer items-center justify-center rounded-[7px] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-card)] hover:text-[var(--ink-primary)] ${
                              isMenuOpen
                                ? "bg-[var(--bg-card)] text-[var(--ink-primary)] opacity-100"
                                : "opacity-65 group-hover/chat:opacity-100"
                            }`}
                          >
                            <MoreHorizontal className="size-[15px]" />
                          </button>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        onSelectTask(chat.taskId);
                        setShowDetails(false);
                        setOpenMenuChatId(null);
                        setConfirmDeleteChatId(null);
                      }}
                      className="w-full cursor-pointer truncate text-left text-[12px] text-[var(--ink-secondary)]"
                    >
                      {chat.subtitle}
                    </button>

                    {isMenuOpen && (
                      <div
                        role="menu"
                        aria-label="Chat actions"
                        className={`absolute right-[8px] z-30 w-[172px] rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-[5px] shadow-[var(--shadow-soft)] ${
                          openUpwards ? "bottom-full mb-[4px]" : "top-[38px]"
                        }`}
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuChatId(null);
                            void onUpdateTaskMeta(chat.taskId, {
                              pinned: !chat.pinned,
                            });
                          }}
                          className="flex w-full cursor-pointer items-center gap-[8px] rounded-[8px] px-[9px] py-[7px] text-left text-[12.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
                        >
                          {chat.pinned ? (
                            <>
                              <PinOff className="size-[13.5px] text-[var(--ink-secondary)]" />
                              Unpin chat
                            </>
                          ) : (
                            <>
                              <Pin className="size-[13.5px] text-[var(--ink-secondary)]" />
                              Pin chat
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuChatId(null);
                            setConfirmDeleteChatId(null);
                            setRenamingChatId(chat.taskId);
                            setRenameDraft(chat.title);
                          }}
                          className="flex w-full cursor-pointer items-center gap-[8px] rounded-[8px] px-[9px] py-[7px] text-left text-[12.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
                        >
                          <Pencil className="size-[13.5px] text-[var(--ink-secondary)]" />
                          Rename
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuChatId(null);
                            void onUpdateTaskMeta(chat.taskId, {
                              archived: true,
                            });
                          }}
                          className="flex w-full cursor-pointer items-center gap-[8px] rounded-[8px] px-[9px] py-[7px] text-left text-[12.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
                        >
                          <Archive className="size-[13.5px] text-[var(--ink-secondary)]" />
                          Archive
                        </button>

                        <div className="my-[4px] h-[1px] bg-[var(--border-subtle)]" />

                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-[4px] px-[4px] py-[3px]">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuChatId(null);
                                setConfirmDeleteChatId(null);
                                void onDeleteTask(chat.taskId);
                              }}
                              className="flex-1 cursor-pointer rounded-[7px] bg-[var(--accent-red)] px-[8px] py-[5px] text-[12px] font-semibold text-white transition-opacity hover:opacity-90"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteChatId(null)}
                              className="cursor-pointer rounded-[7px] border border-[var(--border-subtle)] px-[8px] py-[5px] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => setConfirmDeleteChatId(chat.taskId)}
                            className="flex w-full cursor-pointer items-center gap-[8px] rounded-[8px] px-[9px] py-[7px] text-left text-[12.5px] font-medium text-[var(--accent-red)] transition-colors hover:bg-[var(--bg-danger-soft)]"
                          >
                            <Trash2 className="size-[13.5px]" />
                            Delete
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {archivedSideChats.length > 0 && (
                <div className="mt-[8px] border-t border-[var(--border-subtle)] pt-[8px]">
                  <button
                    type="button"
                    onClick={() => setShowArchived((v) => !v)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-[8px] px-[8px] py-[5px] text-[12px] font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-active-row)]/50 hover:text-[var(--ink-primary)]"
                  >
                    <span className="inline-flex items-center gap-[6px]">
                      <Archive className="size-[12.5px]" />
                      Archived ({archivedSideChats.length})
                    </span>
                    {showArchived ? (
                      <ChevronUp className="size-[13px]" />
                    ) : (
                      <ChevronDown className="size-[13px]" />
                    )}
                  </button>

                  {showArchived && (
                    <div className="mt-[4px] flex flex-col gap-[4px]">
                      {archivedSideChats.map((chat) => {
                        const isSelected = chat.taskId === selectedTask?.id;
                        const isMenuOpen = openMenuChatId === chat.taskId;
                        const isConfirmingDelete =
                          confirmDeleteChatId === chat.taskId;
                        return (
                          <div
                            key={chat.id}
                            data-chat-menu-root
                            className={`group/chat relative flex w-full flex-col gap-[3px] rounded-[12px] px-[12px] py-[9px] text-left opacity-80 transition-colors ${
                              isSelected
                                ? "bg-[var(--bg-active-row)] opacity-100"
                                : "hover:bg-[var(--bg-active-row)]/50 hover:opacity-100"
                            }`}
                          >
                            <div className="flex min-w-0 items-center justify-between gap-[6px]">
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectTask(chat.taskId);
                                  setShowDetails(false);
                                  setOpenMenuChatId(null);
                                  setConfirmDeleteChatId(null);
                                }}
                                className="flex min-w-0 flex-1 cursor-pointer items-center text-left"
                              >
                                <span
                                  dir="auto"
                                  style={{ unicodeBidi: "plaintext" }}
                                  className="min-w-0 truncate text-[13px] font-medium text-[var(--ink-primary)]"
                                >
                                  {chat.title}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteChatId(null);
                                  setOpenMenuChatId((cur) =>
                                    cur === chat.taskId ? null : chat.taskId
                                  );
                                }}
                                title="Chat options"
                                aria-label={`Chat options for ${chat.title}`}
                                aria-haspopup="menu"
                                aria-expanded={isMenuOpen}
                                className="flex size-[24px] shrink-0 cursor-pointer items-center justify-center rounded-[7px] text-[var(--ink-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--ink-primary)]"
                              >
                                <MoreHorizontal className="size-[15px]" />
                              </button>
                            </div>
                            <span className="truncate text-[11.5px] text-[var(--ink-secondary)]">
                              {chat.subtitle}
                            </span>

                            {isMenuOpen && (
                              <div
                                role="menu"
                                aria-label="Archived chat actions"
                                className="absolute bottom-full right-[8px] z-30 mb-[4px] w-[172px] rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-[5px] shadow-[var(--shadow-soft)]"
                              >
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenMenuChatId(null);
                                    void onUpdateTaskMeta(chat.taskId, {
                                      archived: false,
                                    });
                                  }}
                                  className="flex w-full cursor-pointer items-center gap-[8px] rounded-[8px] px-[9px] py-[7px] text-left text-[12.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
                                >
                                  <ArchiveRestore className="size-[13.5px] text-[var(--ink-secondary)]" />
                                  Unarchive
                                </button>
                                <div className="my-[4px] h-[1px] bg-[var(--border-subtle)]" />
                                {isConfirmingDelete ? (
                                  <div className="flex items-center gap-[4px] px-[4px] py-[3px]">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuChatId(null);
                                        setConfirmDeleteChatId(null);
                                        void onDeleteTask(chat.taskId);
                                      }}
                                      className="flex-1 cursor-pointer rounded-[7px] bg-[var(--accent-red)] px-[8px] py-[5px] text-[12px] font-semibold text-white transition-opacity hover:opacity-90"
                                    >
                                      Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmDeleteChatId(null)
                                      }
                                      className="cursor-pointer rounded-[7px] border border-[var(--border-subtle)] px-[8px] py-[5px] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() =>
                                      setConfirmDeleteChatId(chat.taskId)
                                    }
                                    className="flex w-full cursor-pointer items-center gap-[8px] rounded-[8px] px-[9px] py-[7px] text-left text-[12.5px] font-medium text-[var(--accent-red)] transition-colors hover:bg-[var(--bg-danger-soft)]"
                                  >
                                    <Trash2 className="size-[13.5px]" />
                                    Delete
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Center Chat Stream (Muse-Style) */}
      <section className="flex h-full min-w-0 flex-1 flex-col bg-[var(--bg-app)]">
        {/* Top Chat Header */}
        <header className="flex h-[60px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 sm:h-[63px] sm:gap-3 sm:px-5 lg:px-[28px]">
          <div className="flex min-w-0 items-center gap-[10px] sm:gap-[11px]">
            <AppLogoOrb size={34} />
            <div className="min-w-0">
              <div className="text-[15px] font-semibold leading-tight text-[var(--ink-primary)]">
                Infinite
              </div>
              <div className="mt-[2px] flex items-center gap-[6px]">
                <span
                  className={`size-[7px] shrink-0 rounded-full ${agentStatus.dotClass} ${agentStatus.pulse ? "animate-pulse" : ""}`}
                  aria-hidden="true"
                />
                <span className="truncate text-[12px] text-[var(--ink-secondary)]">
                  {selectedTask?.statusHeadline || `${agentStatus.label} · ${agentStatus.detail}`}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-[6px] sm:gap-[8px]">
            {activeEngineInfo && (
              <div
                title={
                  [
                    `Using: ${activeEngineInfo.label}`,
                    activeModeMeta ? `Mode: ${activeModeMeta.label}` : "",
                    activeEngineInfo.selectionReason
                      ? `Why: ${activeEngineInfo.selectionReason}`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")
                }
                className="hidden max-w-[260px] items-center gap-[6px] truncate rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[10px] py-[4.5px] text-[11.5px] sm:inline-flex"
              >
                <span
                  className={`size-[6.5px] shrink-0 rounded-full ${activeModeMeta?.dotClass || "bg-[var(--accent-blue)]"}`}
                  aria-hidden="true"
                />
                <span className="truncate font-medium text-[var(--ink-primary)]">
                  Using: {activeEngineInfo.label}
                </span>
                {activeModeMeta && (
                  <span
                    className={`hidden shrink-0 rounded-full border px-[6px] py-[0.5px] text-[10px] font-medium md:inline-flex ${activeModeMeta.pillClass}`}
                  >
                    {activeModeMeta.shortLabel}
                  </span>
                )}
              </div>
            )}
            {(budgetWarning80 || budgetHardStopped) && (
              <button
                type="button"
                onClick={onOpenBudget}
                title="Open Proof & Budget cap controls"
                className={`inline-flex max-w-[120px] cursor-pointer items-center gap-[5px] truncate rounded-full px-[9px] py-[5px] text-[11px] font-semibold transition-opacity hover:opacity-85 sm:max-w-none sm:px-[10px] sm:text-[11.5px] ${
                  budgetHardStopped
                    ? "bg-[var(--bg-danger-soft)] text-[var(--accent-red)]"
                    : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                }`}
              >
                <AlertTriangle className="size-[13px] shrink-0" />
                <span className="truncate">
                  {budgetHardStopped
                    ? "100% Stopped"
                    : `80% (${budgetPct}%)`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onLiveCall}
              title={
                liveCallActive
                  ? "End live voice call with Infinite"
                  : "Live voice call with Infinite"
              }
              aria-label={
                liveCallActive
                  ? "End live voice call"
                  : "Start live voice call"
              }
              className={`flex size-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
                liveCallActive
                  ? "bg-[var(--accent-green)] text-white"
                  : "bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
              }`}
            >
              {liveCallActive ? (
                <PhoneOff className="size-[16px]" />
              ) : (
                <Phone className="size-[16px]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowInspector((v) => !v)}
              title="Toggle workspace inspector"
              aria-label="Toggle workspace inspector"
              className="hidden size-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)] xl:flex"
            >
              <PanelRight className="size-[16px]" />
            </button>
          </div>
        </header>

        {/* When Live Call is active, replace the chat section with a clean stage for the Live Call box */}
        {liveCallActive ? (
          <div
            id="infinite-live-call-stage"
            className="flex flex-1 flex-col items-center justify-center px-4 py-6"
          />
        ) : (
          <>
        {/* Scrollable Muse-Style Chat Thread */}
        <div className="flex flex-1 flex-col gap-[12px] overflow-y-auto px-3 py-[16px] sm:px-5 sm:py-[24px] lg:px-[44px]">
          {!selectedTask ? (
            <div className="mx-auto my-auto flex max-w-[440px] flex-col items-center gap-[14px] py-10 text-center">
              <AppLogoOrb size={52} />
              <h2 className="text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
                What should Infinite build or fix?
              </h2>
            </div>
          ) : (
            <div className="mx-auto flex w-full max-w-[740px] flex-col gap-[10px]">
              {threadMessages.map((msg) => {
                const isUser = msg.role === "user";
                const isApprovalMsg = Boolean(
                  msg.options?.some(
                    (o) =>
                      o.action === "approve_once" ||
                      o.action === "approve_for_task" ||
                      o.action === "reject_undo"
                  )
                );
                const approvalResolved =
                  isApprovalMsg && !selectedTask.pendingApproval;

                if (isUser) {
                  return (
                    <div key={msg.id} className="flex min-w-0 justify-end">
                      <div className="min-w-0 max-w-[78%] break-words [overflow-wrap:anywhere] rounded-[20px] rounded-br-[6px] bg-[var(--bg-user-bubble)] px-[16px] py-[10px] text-[14.5px] leading-[1.45] text-[var(--ink-bubble-user)] sm:max-w-[520px]">
                        {msg.source === "live_call" && (
                          <span className="mb-1 inline-flex items-center gap-1 rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] font-medium">
                            <Phone className="size-2.5" />
                            Live Call
                          </span>
                        )}
                        <div
                          dir="auto"
                          style={{ unicodeBidi: "plaintext" }}
                          className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]"
                        >
                          {msg.text}
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className="group flex min-w-0 flex-col items-start gap-[8px]"
                  >
                    <div className="flex min-w-0 max-w-[88%] items-end gap-[8px] sm:max-w-[580px]">
                      <div
                        dir="auto"
                        style={{ unicodeBidi: "plaintext" }}
                        className="min-w-0 w-full break-words [overflow-wrap:anywhere] rounded-[20px] rounded-bl-[6px] bg-[var(--bg-agent-bubble)] px-[16px] py-[12px] text-[14.5px] leading-[1.52] text-[var(--ink-bubble-agent)]"
                      >
                        {msg.source === "live_call" && (
                          <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-green)]">
                            <Phone className="size-2.5" />
                            Live Call
                          </div>
                        )}
                        <MarkdownMessage text={msg.text} />

                        {/* Muse-style stacked dashed-border choice rows inside the bubble */}
                        {msg.options && msg.options.length > 0 && !approvalResolved && (
                          <div className="mt-[12px] flex flex-col gap-[8px]">
                            {msg.options.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={submitting}
                                onClick={() => void handleOptionClick(opt)}
                                className={`w-full cursor-pointer rounded-[12px] border border-dashed px-[14px] py-[10px] text-left text-[13.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                                  opt.danger
                                    ? "border-[var(--border-dashed)] text-[var(--ink-bubble-agent)] hover:border-[var(--accent-red)] hover:text-[var(--accent-red)]"
                                    : "border-[var(--border-dashed)] text-[var(--ink-bubble-agent)] hover:border-[var(--accent-blue)] hover:bg-[var(--bg-active-row)]/50"
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Subtle Muse-style hover action icon */}
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg)}
                        title="Copy reply"
                        aria-label="Copy reply"
                        className="mb-[4px] shrink-0 cursor-pointer rounded-full p-[6px] text-[var(--ink-secondary)] opacity-0 transition-opacity hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] group-hover:opacity-100 focus:opacity-100"
                      >
                        {copiedId === msg.id ? (
                          <Check className="size-[14px] text-[var(--accent-green)]" />
                        ) : (
                          <Copy className="size-[14px]" />
                        )}
                      </button>
                    </div>

                    {/* Separate Muse-style single-line link bubble */}
                    {msg.link && (
                      <div className="max-w-[85%] rounded-[18px] rounded-bl-[6px] bg-[var(--bg-agent-bubble)] px-[16px] py-[10px] text-[14px] leading-[1.45] text-[var(--ink-bubble-agent)] sm:max-w-[540px]">
                        {msg.link.action === "open_preview" ? (
                          <button
                            type="button"
                            onClick={onOpenPreview}
                            className="cursor-pointer font-medium text-[var(--accent-blue)] hover:underline"
                          >
                            {msg.link.label}
                          </button>
                        ) : isSafeHttpUrl(msg.link.href) ? (
                          <a
                            href={msg.link.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-[var(--accent-blue)] hover:underline"
                          >
                            {msg.link.label}
                          </a>
                        ) : (
                          <span className="font-medium text-[var(--accent-blue)]">
                            {msg.link.label}
                          </span>
                        )}
                        {msg.link.suffix && (
                          <span className="text-[var(--ink-secondary)]">
                            {" "}
                            {msg.link.suffix}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Live Chat real-time streaming assistant bubble */}
              {streamingMessage &&
                streamingMessage.text.trim().length > 0 &&
                !threadMessages.some((m) => m.id === streamingMessage.messageId) && (
                  <div className="flex items-start">
                    <div className="max-w-[88%] break-words rounded-[20px] rounded-bl-[6px] bg-[var(--bg-agent-bubble)] px-[16px] py-[12px] text-[14.5px] leading-[1.52] text-[var(--ink-bubble-agent)] sm:max-w-[580px]">
                      <MarkdownMessage text={streamingMessage.text} isStreaming />
                      <span
                        className="ml-1 inline-block h-[14px] w-[2px] animate-pulse bg-[var(--accent-blue)] align-middle"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                )}

              {/* Subtle typing indicator while waiting for first streamed token */}
              {submitting &&
                !(streamingMessage && streamingMessage.text.trim().length > 0) && (
                  <div className="flex items-start">
                    <div className="inline-flex items-center gap-[5px] rounded-[18px] rounded-bl-[6px] bg-[var(--bg-agent-bubble)] px-[16px] py-[12px]">
                      <span className="size-[6px] animate-bounce rounded-full bg-[var(--ink-secondary)] [animation-delay:-0.2s]" />
                      <span className="size-[6px] animate-bounce rounded-full bg-[var(--ink-secondary)] [animation-delay:-0.1s]" />
                      <span className="size-[6px] animate-bounce rounded-full bg-[var(--ink-secondary)]" />
                    </div>
                  </div>
                )}

              {/* Compact collapsible technical run pill (keeps chat clean like Muse) */}
              {(roleCount > 0 ||
                typeof latestQaScore === "number" ||
                selectedTask.previewUrl) && (
                <div className="mt-[4px] flex flex-col items-start gap-[8px]">
                  <div className="flex flex-wrap items-center gap-[8px]">
                    <button
                      type="button"
                      onClick={() => setShowDetails((v) => !v)}
                      className="inline-flex cursor-pointer items-center gap-[6px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[12px] py-[5px] text-[12px] font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
                    >
                      <span>
                        {roleCount > 0 ? `${roleCount} roles` : "Sprite run"}
                        {typeof latestQaScore === "number"
                          ? ` · QA ${latestQaScore}/100`
                          : ""}
                        {` · $${selectedTask.spentUsd.toFixed(2)}`}
                      </span>
                      {showDetails ? (
                        <ChevronUp className="size-[13px]" />
                      ) : (
                        <ChevronDown className="size-[13px]" />
                      )}
                    </button>

                    {(selectedTask.previewUrl ||
                      (selectedTask.workerRuns &&
                        selectedTask.workerRuns.length > 0)) && (
                      <button
                        type="button"
                        onClick={onOpenPreview}
                        className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[12px] py-[5px] text-[12px] font-medium text-[var(--accent-blue)] transition-colors hover:bg-[var(--bg-subtle)]"
                      >
                        Preview
                      </button>
                    )}

                    {isSafeHttpUrl(selectedTask.publishedUrl) && (
                      <a
                        href={selectedTask.publishedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-success-soft)] px-[12px] py-[5px] text-[12px] font-semibold text-[var(--accent-green)] transition-opacity hover:opacity-85"
                      >
                        Open Live Site
                      </a>
                    )}
                  </div>

                  {showDetails && (
                    <div className="w-full max-w-[560px] rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-[14px] text-[12.5px] text-[var(--ink-secondary)]">
                      {selectedTask.plan && (
                        <div className="mb-[10px] flex flex-col gap-[6px]">
                          {selectedTask.plan.activeRoles.map((r) => {
                            const workerMatch = selectedTask.workers.find(
                              (w) => w.executiveRole === r.role
                            );
                            const modeMeta = getExecutionModeMeta(
                              workerMatch?.executionMode
                            );
                            return (
                              <div
                                key={r.role}
                                className="flex flex-col gap-[2px] rounded-[10px] bg-[var(--bg-subtle)] px-[9px] py-[6px] text-[11.5px]"
                              >
                                <div className="flex flex-wrap items-center gap-[6px]">
                                  <RoleBadge role={r.role} size="xs" />
                                  <span className="font-medium text-[var(--ink-primary)]">
                                    Using: {r.engine}
                                  </span>
                                  {modeMeta && (
                                    <span
                                      className={`rounded-full border px-[6px] py-[0.5px] text-[10px] font-medium ${modeMeta.pillClass}`}
                                    >
                                      {modeMeta.shortLabel}
                                    </span>
                                  )}
                                </div>
                                {r.selectionReason && (
                                  <span className="pl-[2px] text-[11px] text-[var(--ink-secondary)]">
                                    {r.selectionReason}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {selectedTask.logs.slice(-4).map((log) => (
                        <div
                          key={log.id}
                          className="truncate py-[2px] font-mono text-[11.5px]"
                        >
                          <span className="text-[var(--ink-primary)]">
                            [{log.actor}]
                          </span>{" "}
                          {log.message}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div ref={threadEndRef} />
            </div>
          )}
        </div>

        {/* Bottom Pill Composer + New / Existing Project Switcher */}
        <form
          noValidate
          onSubmit={handleSubmit}
          className="shrink-0 px-3 pb-[12px] pt-[6px] sm:px-5 sm:pb-[20px] sm:pt-[8px] lg:px-[44px]"
        >
          {!selectedTask && (
            <>
              <div className="mb-[8px] flex flex-wrap items-center gap-[6px] px-[4px]">
                {(
                  [
                    { id: "chat", label: "Chat", icon: MessageSquare },
                    { id: "new", label: "New project", icon: FolderPlus },
                    {
                      id: "existing_github",
                      label: "GitHub repo",
                      icon: FolderGit2,
                    },
                    {
                      id: "existing_local",
                      label: "Local folder",
                      icon: FolderOpen,
                    },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const active = projectMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setProjectMode(id);
                        setProjectError(null);
                        setInspectedPreview(null);
                      }}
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

                {projectMode !== "new" && projectMode !== "chat" && (
                  <>
                    <input
                      type="text"
                      value={repoOrPath}
                      onChange={(e) => {
                        setRepoOrPath(e.target.value);
                        setInspectedPreview(null);
                        if (projectError) setProjectError(null);
                      }}
                      placeholder={
                        projectMode === "existing_github"
                          ? "https://github.com/owner/repo"
                          : localProjects[0]?.path || "F:\\HackMas"
                      }
                      aria-label={
                        projectMode === "existing_github"
                          ? "GitHub repository URL"
                          : "Local project folder path"
                      }
                      className="w-full min-w-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[12px] py-[4px] text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:border-[var(--accent-blue)] focus:outline-none sm:w-auto sm:min-w-[190px] sm:flex-1"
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

              {projectMode !== "new" && projectMode !== "chat" && projectError && (
                <div
                  role="alert"
                  className="mb-[8px] flex items-center gap-2 rounded-[12px] border border-[var(--accent-red)]/35 bg-[var(--bg-danger-soft)] px-[12px] py-[7px] text-[12px] font-medium text-[var(--accent-red)]"
                >
                  <AlertTriangle className="size-[14px] shrink-0" />
                  <span className="min-w-0 break-words">{projectError}</span>
                </div>
              )}

              {projectMode !== "new" && projectMode !== "chat" && inspectedPreview && (
                <div className="mb-[8px] flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[12px] py-[6px] text-[11.5px]">
                  <span className="truncate text-[var(--ink-primary)]">
                    <strong>Stack:</strong>{" "}
                    {(inspectedPreview.detectedStack || [])
                      .slice(0, 4)
                      .join(", ")}
                    {inspectedPreview.branch
                      ? ` · branch ${inspectedPreview.branch}`
                      : ""}
                  </span>
                  <span className="shrink-0 font-medium text-[var(--accent-green)]">
                    Pre-edit Sprite snapshot armed
                  </span>
                </div>
              )}
            </>
          )}

          {budgetError && (
            <div
              role="alert"
              className="mb-[6px] flex items-center gap-1.5 px-[12px] text-[11.5px] font-medium text-[var(--accent-red)]"
            >
              <AlertTriangle className="size-[13px] shrink-0" />
              <span>{budgetError}</span>
            </div>
          )}

          {(promptNotice || prompt.length >= 3200) && (
            <div
              role="status"
              aria-live="polite"
              className="mb-[6px] flex items-center justify-between gap-2 px-[12px] text-[11.5px] text-[var(--ink-secondary)]"
            >
              <span className="truncate text-amber-600 dark:text-amber-400">
                {promptNotice || "Approaching prompt length limit."}
              </span>
              <span className="shrink-0 tabular-nums">
                {prompt.length.toLocaleString()} /{" "}
                {MAX_PROMPT_LENGTH.toLocaleString()}
              </span>
            </div>
          )}

          <div className="flex h-[52px] items-center justify-between gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-[8px] sm:h-[56px] sm:gap-3 sm:px-[12px]">
            <div className="flex min-w-0 flex-1 items-center gap-[8px] sm:gap-[12px]">
              <button
                type="button"
                onClick={() => {
                  onSelectTask(null);
                  setPrompt("");
                  setPromptNotice(null);
                  setShowDetails(false);
                  document.getElementById("infinite-composer-input")?.focus();
                }}
                title="New conversation"
                aria-label="New conversation"
                className="flex size-[36px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
              >
                <Plus className="size-[16px]" />
              </button>
              <textarea
                id="infinite-composer-input"
                rows={1}
                dir="auto"
                maxLength={MAX_PROMPT_LENGTH}
                value={prompt}
                onChange={(e) => applyComposerText(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData("text");
                  if (!pasted) return;
                  if (
                    pasted.length + prompt.length > MAX_PROMPT_LENGTH ||
                    INVISIBLE_PROMPT_CHARS_RE.test(pasted)
                  ) {
                    e.preventDefault();
                    INVISIBLE_PROMPT_CHARS_RE.lastIndex = 0;
                    const input = e.currentTarget;
                    const start = input.selectionStart ?? prompt.length;
                    const end = input.selectionEnd ?? prompt.length;
                    const nextRaw =
                      prompt.slice(0, start) + pasted + prompt.slice(end);
                    applyComposerText(nextRaw);
                  } else {
                    INVISIBLE_PROMPT_CHARS_RE.lastIndex = 0;
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    if (
                      !e.repeat &&
                      !submitLockRef.current &&
                      !submitting &&
                      cleanPromptText(prompt)
                    ) {
                      e.currentTarget.form?.requestSubmit();
                    }
                  }
                }}
                placeholder={
                  selectedTask
                    ? "Reply to Infinite..."
                    : projectMode === "chat"
                      ? "Ask Infinite anything — questions, ideas, research..."
                      : "Message Infinite..."
                }
                className="max-h-[120px] min-w-0 flex-1 resize-none bg-transparent py-[6px] text-[15px] leading-[1.4] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:outline-none"
              />
            </div>

            <div className="flex shrink-0 items-center gap-[6px] sm:gap-[8px]">
              <div ref={agentPickerRef} className="relative">
                <button
                  type="button"
                  id="chat-agent-platform-picker"
                  onClick={() => setAgentPickerOpen((v) => !v)}
                  title={agentPillTitle}
                  aria-haspopup="dialog"
                  aria-expanded={agentPickerOpen}
                  aria-label={`Agent platform: ${agentPillLabel}`}
                  className={`inline-flex cursor-pointer items-center gap-[5px] rounded-full border px-[10px] py-[6px] text-[12px] font-medium transition-colors ${
                    activeAgentMode === "custom"
                      ? "border-[var(--accent-blue)]/50 bg-[var(--accent-blue)]/10 text-[var(--accent-blue)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Cpu className="size-[13px] shrink-0" />
                  <span className="max-w-[96px] truncate">{agentPillLabel}</span>
                  <ChevronDown className="size-[12px] shrink-0 opacity-70" />
                </button>

                {agentPickerOpen && (
                  <div
                    role="dialog"
                    aria-label="Choose agent platforms for this conversation"
                    className="absolute bottom-full right-0 z-40 mb-[10px] w-[320px] max-w-[calc(100vw-2rem)] rounded-[18px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[12px] shadow-[var(--shadow-soft)]"
                  >
                    <div className="flex items-center justify-between gap-2 pb-[8px]">
                      <div>
                        <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                          {selectedTask
                            ? "Platforms for This Chat"
                            : "Agent Platforms"}
                        </div>
                        <div className="text-[11px] text-[var(--ink-secondary)]">
                          Pick 1, 2–3, all, or use Auto defaults
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          applyConversationAgentPrefs({
                            mode: "auto",
                            selectedEngines: defaultEnabledEngines,
                          });
                          setAgentPickerOpen(false);
                        }}
                        className={`cursor-pointer rounded-full px-[9px] py-[4px] text-[11px] font-semibold transition-colors ${
                          activeAgentMode === "auto"
                            ? "bg-[var(--accent-blue)] text-white"
                            : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        Auto
                      </button>
                    </div>

                    <div className="flex max-h-[268px] flex-col gap-[3px] overflow-y-auto border-t border-[var(--border-subtle)] pt-[8px]">
                      {availablePlatforms.map((plat) => {
                        const isChecked =
                          activeAgentMode === "custom"
                            ? activeSelectedEngines.includes(plat.engine)
                            : plat.enabled;
                        return (
                          <div
                            key={plat.engine}
                            className={`flex items-center justify-between gap-2 rounded-[10px] px-[8px] py-[6px] transition-colors ${
                              activeAgentMode === "custom" && isChecked
                                ? "bg-[var(--accent-blue)]/10"
                                : "hover:bg-[var(--bg-subtle)]"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleCustomEngine(plat.engine)}
                              className="flex min-w-0 flex-1 cursor-pointer items-center gap-[8px] text-left"
                            >
                              <span
                                className={`flex size-[16px] shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
                                  isChecked
                                    ? "border-[var(--accent-blue)] bg-[var(--accent-blue)] text-white"
                                    : "border-[var(--border-subtle)] bg-[var(--bg-card)] text-transparent"
                                }`}
                              >
                                <Check className="size-[11px]" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-[5px]">
                                  <span className="truncate text-[12.5px] font-medium text-[var(--ink-primary)]">
                                    {plat.label}
                                  </span>
                                  <span
                                    title={
                                      plat.installedOnSprite
                                        ? "Ready inside Fly.io Sprite"
                                        : "Zero-Key Sprite Connector ready"
                                    }
                                    className={`size-[6px] shrink-0 rounded-full ${
                                      plat.installedOnSprite
                                        ? "bg-[var(--accent-green)]"
                                        : "bg-[var(--accent-blue)]"
                                    }`}
                                  />
                                </div>
                                <div className="truncate text-[10.5px] text-[var(--ink-secondary)]">
                                  {plat.shortTag}
                                </div>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => selectSingleEngine(plat.engine)}
                              title={`Use only ${plat.label} for this conversation`}
                              className="shrink-0 cursor-pointer rounded-full border border-[var(--border-subtle)] px-[7px] py-[2px] text-[10.5px] font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-blue)] hover:text-[var(--accent-blue)]"
                            >
                              Only
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {/* Quick Model + Thinking Effort Override */}
                    <div className="mt-[8px] flex flex-col gap-[7px] border-t border-[var(--border-subtle)] pt-[8px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
                          Model override
                        </span>
                        <select
                          aria-label="Model override for this goal"
                          value={activeModelOverride}
                          onChange={(e) =>
                            applyConversationAgentPrefs({
                              mode: activeAgentMode,
                              selectedEngines: activeSelectedEngines,
                              model: e.target.value,
                              thinkingEffort: activeEffortOverride,
                            })
                          }
                          className="max-w-[170px] rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-[7px] py-[3px] text-[11px] text-[var(--ink-primary)] outline-none focus:border-[var(--accent-blue)]"
                        >
                          <option value="">Platform default</option>
                          {composerModelChoices.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
                          Thinking effort
                        </span>
                        <div className="inline-flex rounded-full bg-[var(--bg-subtle)] p-[2px]">
                          {(["low", "medium", "high"] as ThinkingEffort[]).map(
                            (eff) => (
                              <button
                                key={eff}
                                type="button"
                                onClick={() =>
                                  applyConversationAgentPrefs({
                                    mode: activeAgentMode,
                                    selectedEngines: activeSelectedEngines,
                                    model: activeModelOverride,
                                    thinkingEffort: eff,
                                  })
                                }
                                className={`cursor-pointer rounded-full px-[8px] py-[1.5px] text-[10.5px] font-medium capitalize transition-colors ${
                                  activeEffortOverride === eff
                                    ? "bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-xs"
                                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                                }`}
                              >
                                {eff}
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-[8px] flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-[8px]">
                      <button
                        type="button"
                        onClick={selectAllEngines}
                        className="cursor-pointer text-[11px] font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
                      >
                        Select all ({availablePlatforms.length})
                      </button>
                      {activeAgentMode === "custom" &&
                        onSaveDefaultPlatforms &&
                        activeSelectedEngines.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              void onSaveDefaultPlatforms(activeSelectedEngines);
                              setAgentPickerOpen(false);
                            }}
                            className="cursor-pointer rounded-full bg-[var(--bg-subtle)] px-[9px] py-[3px] text-[11px] font-semibold text-[var(--accent-blue)] transition-colors hover:bg-[var(--accent-blue)]/12"
                          >
                            Save as default
                          </button>
                        )}
                    </div>
                  </div>
                )}
              </div>

              {!selectedTask && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      if (editingBudget) {
                        commitBudgetDraft();
                      } else {
                        setBudgetDraft(String(budgetCap));
                        setBudgetError(null);
                        setEditingBudget(true);
                      }
                    }}
                    title="Edit hard budget cap ($1–$500)"
                    aria-label="Edit hard budget cap"
                    aria-expanded={editingBudget}
                    className={`inline-flex cursor-pointer items-center gap-[6px] rounded-full border bg-[var(--bg-card)] py-[4px] pl-[5px] pr-[11px] text-[12px] font-semibold transition-all ${
                      editingBudget
                        ? "border-[var(--accent-blue)] text-[var(--ink-primary)] ring-2 ring-[var(--accent-blue)]/15"
                        : "border-[var(--border-subtle)] text-[var(--ink-primary)] hover:border-[var(--accent-blue)]/50"
                    }`}
                  >
                    <img
                      src="/icons/budget-cap.png"
                      alt=""
                      aria-hidden="true"
                      className="size-[20px] shrink-0 rounded-full object-cover"
                    />
                    <span className="tabular-nums">${budgetCap}</span>
                    <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
                      cap
                    </span>
                  </button>

                  {editingBudget && (
                    <div
                      role="dialog"
                      aria-label="Set hard budget cap"
                      className="absolute bottom-[calc(100%+10px)] right-0 z-40 w-[284px] rounded-[20px] border border-[var(--border-card)] bg-[var(--bg-card)] p-4 shadow-[0_18px_48px_rgba(15,23,42,0.12)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <img
                            src="/icons/budget-cap.png"
                            alt=""
                            aria-hidden="true"
                            className="size-[26px] shrink-0 rounded-full object-cover"
                          />
                          <div>
                            <div className="text-[13px] font-semibold leading-tight text-[var(--ink-primary)]">
                              Hard Budget Cap
                            </div>
                            <div className="text-[11px] text-[var(--ink-secondary)]">
                              Auto-pauses at 100% spend
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setBudgetDraft(String(budgetCap));
                            setBudgetError(null);
                            setEditingBudget(false);
                          }}
                          aria-label="Close budget cap"
                          className="flex size-6 cursor-pointer items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>

                      {/* Type exact amount */}
                      <div className="mt-3.5 flex items-center gap-1.5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 focus-within:border-[var(--accent-blue)]">
                        <span className="text-[15px] font-semibold text-[var(--ink-secondary)]">
                          $
                        </span>
                        <input
                          id="chat-budget-cap-input"
                          type="number"
                          min={1}
                          max={500}
                          step={1}
                          aria-label="Hard budget cap in USD"
                          value={budgetDraft}
                          onChange={(e) => {
                            const val = e.target.value;
                            setBudgetDraft(val);
                            const n = Number(val);
                            if (Number.isFinite(n) && n >= 1 && n <= 500) {
                              setBudgetCap(Math.round(n));
                            }
                            if (budgetError) setBudgetError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              commitBudgetDraft();
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              e.stopPropagation();
                              setBudgetDraft(String(budgetCap));
                              setBudgetError(null);
                              setEditingBudget(false);
                            }
                          }}
                          className="min-w-0 flex-1 bg-transparent text-[16px] font-semibold tabular-nums text-[var(--ink-primary)] focus:outline-none"
                        />
                        <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
                          USD
                        </span>
                      </div>

                      {/* Interactive Drag Slider */}
                      <div className="mt-3.5">
                        <input
                          id="chat-budget-cap-slider"
                          type="range"
                          min={1}
                          max={100}
                          step={1}
                          aria-label="Drag to adjust budget cap"
                          value={Math.min(100, Math.max(1, budgetCap))}
                          onChange={(e) => {
                            const nextVal = Number(e.target.value);
                            setBudgetCap(nextVal);
                            setBudgetDraft(String(nextVal));
                            if (budgetError) setBudgetError(null);
                          }}
                          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[var(--bg-subtle)] accent-[var(--accent-blue)]"
                        />
                        <div className="mt-1 flex items-center justify-between text-[10.5px] font-medium tabular-nums text-[var(--ink-secondary)]">
                          <span>$1</span>
                          <span>$25</span>
                          <span>$50</span>
                          <span>$100+</span>
                        </div>
                      </div>

                      {/* Quick Presets + Confirm */}
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          {[5, 15, 50, 100].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => {
                                setBudgetCap(preset);
                                setBudgetDraft(String(preset));
                                setBudgetError(null);
                              }}
                              className={`cursor-pointer rounded-full px-2 py-1 text-[11px] font-medium tabular-nums transition-colors ${
                                budgetCap === preset
                                  ? "bg-[var(--accent-blue)]/12 text-[var(--accent-blue)]"
                                  : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                              }`}
                            >
                              ${preset}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => commitBudgetDraft()}
                          className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-3 py-1 text-[11.5px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {!selectedTask && (
                <select
                  aria-label="Time window"
                  value={timeWindow}
                  onChange={(e) =>
                    setTimeWindow(e.target.value as TaskTimeWindowOption)
                  }
                  title="Smart Time Window (Auto, 1h, 12h, 48h, or 48h+)"
                  className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[10px] py-[6px] text-[12px] font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] focus:border-[var(--accent-blue)] focus:outline-none"
                >
                  <option value="auto">Auto time</option>
                  <option value="1h">1h</option>
                  <option value="12h">12h</option>
                  <option value="48h">48h</option>
                  <option value="48h+">48h+</option>
                </select>
              )}

              <button
                type="button"
                onClick={onVoicePrompt}
                title="Voice input (Deepgram)"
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
                disabled={submitting || !cleanPromptText(prompt)}
                title="Send message"
                aria-label="Send goal"
                className="flex size-[36px] cursor-pointer items-center justify-center rounded-full bg-[var(--accent-blue)] text-white transition-colors hover:bg-[var(--accent-blue-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ArrowUp className="size-[17px]" />
              </button>
            </div>
          </div>
          <div className="mt-1.5 flex items-center justify-between px-3 text-[11px] text-[var(--ink-secondary)]/85">
            <span>Enter to send · Shift+Enter for new line</span>
            {selectedTask ? (
              <button
                type="button"
                onClick={() => {
                  onSelectTask(null);
                  setShowDetails(false);
                  document.getElementById("infinite-composer-input")?.focus();
                }}
                className="cursor-pointer font-medium text-[var(--accent-blue)] hover:underline"
              >
                + Switch to New Chat
              </button>
            ) : activeSideChats.length > 0 ? (
              <span>
                {activeSideChats.length} past conversation
                {activeSideChats.length === 1 ? "" : "s"}
              </span>
            ) : null}
          </div>
        </form>
          </>
        )}
      </section>

      {/* Collapsible 320px Right Inspector */}
      {showInspector && (
        <aside
          aria-label="Workspace inspector"
          className="hidden h-full w-[320px] shrink-0 flex-col gap-[22px] overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-app)] p-[24px] xl:flex"
        >
          {/* Budget */}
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
                ${(selectedTask?.spentUsd ?? 0).toFixed(2)} / $
                {selectedTask?.budgetCapUsd ?? budgetCap}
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
                style={{
                  width: `${selectedTask ? Math.max(8, budgetPct) : 0}%`,
                }}
              />
            </div>
            {selectedTask && budgetWarning80 && (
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

          {/* Live Elapsed vs. Time Window & +24h Horizon Extend */}
          {selectedTask && (
            <TimeHorizonBar
              task={selectedTask}
              compact
              onExtendHorizon={onExtendHorizon}
            />
          )}

          {/* Active Engine (Live Transparency) */}
          {activeEngineInfo && (
            <div className="flex flex-col gap-[6px] rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[13px] py-[11px]">
              <div className="flex items-center justify-between gap-[8px]">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-secondary)]">
                  Active Engine
                </span>
                {activeModeMeta && (
                  <span
                    className={`inline-flex items-center gap-[4px] rounded-full border px-[7px] py-[1px] text-[10px] font-medium ${activeModeMeta.pillClass}`}
                  >
                    <span
                      className={`size-[5px] rounded-full ${activeModeMeta.dotClass}`}
                      aria-hidden="true"
                    />
                    {activeModeMeta.shortLabel}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-[8px]">
                <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                  Using: {activeEngineInfo.label}
                </div>
                {onMintPrivateLaunchLink && activeEngineInfo.engine && (
                  <button
                    type="button"
                    onClick={async () => {
                      const link = await onMintPrivateLaunchLink(
                        activeEngineInfo.engine as WorkerCliEngine
                      );
                      if (link?.signedLaunchPath) {
                        window.open(
                          `${API_URL}${link.signedLaunchPath}`,
                          "_blank",
                          "noopener,noreferrer"
                        );
                      }
                    }}
                    title={`Open private ${activeEngineInfo.label} workspace on Sprite`}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-[4px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-[8px] py-[2px] text-[10.5px] font-medium text-[var(--accent-blue)] transition-colors hover:border-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/10"
                  >
                    <ExternalLink className="size-[10px]" />
                    Open
                  </button>
                )}
              </div>
              {activeEngineInfo.selectionReason && (
                <p className="text-[11.5px] leading-[1.4] text-[var(--ink-secondary)]">
                  {activeEngineInfo.selectionReason}
                </p>
              )}
              {activeModeMeta?.isFallback && (
                <span className="text-[10.5px] text-[var(--ink-secondary)]">
                  {activeEngineInfo.fallbackFromNative
                    ? "Native CLI unavailable/unauthenticated in VM — running via Zero-Key Sprite Connector."
                    : activeModeMeta.label}
                </span>
              )}
            </div>
          )}

          {/* Progress */}
          <div className="flex flex-col gap-[12px]">
            <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
              Progress
            </span>
            {inspectorSteps.length === 0 ? (
              <span className="text-[12.5px] text-[var(--ink-secondary)]">
                Start a goal to track live steps and role assignments.
              </span>
            ) : (
              inspectorSteps.map((step) => {
                const modeMeta = getExecutionModeMeta(
                  step.executionMode,
                  step.fallbackFromNative
                );
                return (
                  <div
                    key={step.id}
                    className="flex flex-col gap-[4px] border-b border-[var(--border-subtle)]/60 pb-[9px] last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-[8px]">
                      <div className="flex min-w-0 items-center gap-[9px]">
                        {step.state === "done" ? (
                          <CheckCircle2 className="size-[15px] shrink-0 text-[var(--accent-green)]" />
                        ) : step.state === "shield" ? (
                          <Shield className="size-[15px] shrink-0 text-[var(--accent-blue)]" />
                        ) : (
                          <Clock className="size-[15px] shrink-0 text-[var(--ink-secondary)]" />
                        )}
                        <span
                          className={`truncate text-[13px] ${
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

                    {!step.isInfra && step.worker && (
                      <div className="flex flex-col gap-[2px] pl-[24px]">
                        <div className="flex flex-wrap items-center gap-[5px]">
                          <span className="inline-flex items-center rounded-full bg-[var(--bg-subtle)] px-[7px] py-[1px] text-[10.5px] font-medium text-[var(--ink-primary)]">
                            Using: {step.worker}
                          </span>
                          {modeMeta && (
                            <span
                              className={`inline-flex items-center rounded-full border px-[6px] py-[0.5px] text-[10px] font-medium ${modeMeta.pillClass}`}
                            >
                              {modeMeta.shortLabel}
                            </span>
                          )}
                        </div>
                        {step.selectionReason && (
                          <span className="text-[11px] leading-[1.35] text-[var(--ink-secondary)]">
                            {step.selectionReason}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Workspace */}
          <div className="flex flex-col gap-[8px]">
            <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
              Workspace
            </span>
            {[
              [
                "Platforms",
                selectedTask?.agentPreferences?.mode === "custom" &&
                selectedTask.agentPreferences.selectedEngines.length > 0
                  ? selectedTask.agentPreferences.selectedEngines
                      .map((e) => formatEngineLabel(e, availablePlatforms))
                      .join(" · ")
                  : selectedTask
                    ? "Auto (PM Brain)"
                    : agentPillLabel,
              ],
              [
                "PM Brain",
                selectedTask?.plan?.plannerModel ||
                  brainStatus?.primaryModel ||
                  "gemini-helium",
              ],
              [
                "Advanced / Fallback",
                `${brainStatus?.advancedModel || "gemini-4-neon"} / ${brainStatus?.fallbackModel || "gemini-4-hydrogen"}`,
              ],
              ["Computer", selectedTask?.spriteName || "Fly.io Sprite"],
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
                disabled={!selectedTask}
                onClick={() =>
                  onInstantCommand(
                    selectedTask?.paused ? "resume" : "pause",
                    "inspector"
                  )
                }
                className="cursor-pointer rounded-full bg-[var(--bg-subtle)] py-[8px] text-[12.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {selectedTask?.paused ? "Resume" : "Pause"}
              </button>
              <button
                type="button"
                disabled={!selectedTask}
                onClick={() => onInstantCommand("undo", "inspector")}
                className="inline-flex cursor-pointer items-center justify-center gap-[4px] rounded-full bg-[var(--bg-subtle)] py-[8px] text-[12.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <RotateCcw className="size-[12px]" />
                Undo
              </button>
              <button
                type="button"
                disabled={!selectedTask}
                onClick={() => onInstantCommand("stop", "inspector")}
                className="inline-flex cursor-pointer items-center justify-center gap-[4px] rounded-full bg-[var(--bg-subtle)] py-[8px] text-[12.5px] font-medium text-[var(--accent-red)] transition-colors hover:bg-[var(--bg-active-row)] disabled:cursor-not-allowed disabled:opacity-45"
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
