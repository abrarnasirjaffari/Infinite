"use client";

import { useEffect, useRef, useState } from "react";
import type {
  AgentIdentityId,
  AgentProfile,
  AgentTask,
  ApprovalRequest,
  ApprovalScope,
  BoxVaultStatus,
  BrainStatusInfo,
  BugFixLesson,
  ChannelPlatform,
  ChannelStatusSummary,
  ChatStreamDeltaEvent,
  CoreBrainProvider,
  DedicatedAgentIdentity,
  DeepgramVoiceStatus,
  DoctorReport,
  ExecutiveRole,
  FirewallStatusSummary,
  InstantCommandAction,
  LocalProjectEntry,
  MemoryCategory,
  MemoryEntry,
  PermissionMode,
  PineconeMemoryStatus,
  PostHogTelemetrySummary,
  ProjectContext,
  RiskyActionType,
  RoleDefaultAssignment,
  ScopedPermissionRule,
  SpeedClockSummary,
  SpriteCheckpointTestResult,
  SpriteStatusInfo,
  TaskAgentPreferences,
  TaskTimeWindowOption,
  ThinkingEffort,
  WorkerCliEngine,
  WorkerProgressEvent,
  WorkerRuntimeStatus,
  WorkOSAuthSession,
} from "@infinite/shared";
import { AlertTriangle, RefreshCw, X } from "lucide-react";
import {
  API_URL,
  archiveProofBundle,
  browseLocalProjectFolders,
  claimChannelPairingCode,
  createChannelPairingCode,
  createMemoryEntry,
  createTask,
  decideApproval,
  deleteLesson,
  deleteMemoryEntry,
  deleteTask,
  deleteTeachPlaybook,
  detectSpriteModels,
  extendTaskHorizon,
  fetchAgentIdentity,
  fetchAuthSession,
  fetchBoxVaultStatus,
  refreshBoxToken,
  fetchBrainStatus,
  fetchBugFixLessons,
  fetchChannelStatus,
  fetchDoctorReport,
  fetchFirewallStatus,
  fetchMemories,
  fetchMemoryStatus,
  fetchProfile,
  fetchSpeedMetrics,
  fetchSpriteStatus,
  fetchTasks,
  fetchTelemetryStatus,
  fetchVoiceStatus,
  fetchWorkerStatus,
  getWorkOSLoginUrl,
  hardStopTask,
  inspectProjectContext,
  logoutWorkOSSession,
  mintGithubBotToken,
  mintPrivateAgentLaunchLink,
  queueApprovalGatedXPost,
  recallMemoryEntries,
  restoreCheckpoint,
  revokeAgentIdentity,
  revokeFirewallGrant,
  saveAgentAdapterConfig,
  saveCoreBrainConfig,
  saveMilestoneCheckpointState,
  saveTeachPlaybook,
  sendInstantCommand,
  sendPartialVoiceTranscript,
  sendTaskChatMessage,
  submitVoiceTranscript,
  swapTaskStepAssignment,
  swapTaskWorkerAssignment,
  syncSpriteConnectors,
  testAgentMailOtpFilter,
  testDispatchChannelCards,
  testSpriteCheckpointRestore,
  toggleChannelAdapter,
  trackTelemetryEvent,
  triggerTaskRecovery,
  unpairChannelTarget,
  updateAgentIdentity,
  updateBudgetCap,
  updateEnabledAgents,
  updateFirewallPolicy,
  updateMemoryEntry,
  updateScopedPermission,
  updateTaskMeta,
  type TaskProjectInput,
} from "@/lib/api";
import { EMPTY_PROFILE } from "@/lib/fallbackData";
import {
  detectDesktopRuntime,
  notifyApprovalFirewall,
  notifyBudgetWarning,
  subscribeDesktopTrayEvents,
  syncDesktopTray,
  type DesktopRuntimeInfo,
} from "@/lib/desktopBridge";
import { AvatarActivityDrawer } from "./AvatarActivityDrawer";
import { AppLogoOrb } from "./AppLogoOrb";
import { WorkOSLoginGate } from "./WorkOSLoginGate";
import { LivePreviewCanvas } from "./LivePreviewCanvas";
import { MuseDock, type AppScreen } from "./MuseDock";
import { VoiceAssistantBar } from "./VoiceAssistantBar";
import { AgentsModelsView } from "./views/AgentsModelsView";
import { ApprovalsView } from "./views/ApprovalsView";
import { ChatView } from "./views/ChatView";
import { GoalsView } from "./views/GoalsView";
import { LibraryView } from "./views/LibraryView";
import { SettingsView } from "./views/SettingsView";

const SAFE_TASK_ID_RE = /^[A-Za-z0-9._-]{1,128}$/;
const VALID_SCREENS: ReadonlySet<AppScreen> = new Set([
  "chat",
  "goals",
  "agents",
  "approvals",
  "library",
  "settings",
]);
const STREAM_STALE_TIMEOUT_MS = 30_000;

function isValidAppScreen(value: unknown): value is AppScreen {
  return typeof value === "string" && VALID_SCREENS.has(value as AppScreen);
}

function isSafeRedirectHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isValidTaskPayload(value: unknown): value is AgentTask {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    SAFE_TASK_ID_RE.test(candidate.id) &&
    typeof candidate.title === "string" &&
    Array.isArray(candidate.checklist) &&
    Array.isArray(candidate.checkpoints) &&
    Array.isArray(candidate.logs)
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function InfiniteWorkspace() {
  const [activeScreen, setActiveScreen] = useState<AppScreen>("chat");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [profile, setProfile] = useState<AgentProfile>(EMPTY_PROFILE);
  const [spriteStatus, setSpriteStatus] = useState<SpriteStatusInfo | null>(
    null
  );
  const [brainStatus, setBrainStatus] = useState<BrainStatusInfo | null>(null);
  const [workerStatus, setWorkerStatus] = useState<WorkerRuntimeStatus | null>(
    null
  );
  const [workerProgress, setWorkerProgress] = useState<WorkerProgressEvent[]>(
    []
  );
  const [lessons, setLessons] = useState<BugFixLesson[]>([]);
  const [memories, setMemories] = useState<MemoryEntry[]>([]);
  const [memoryStatus, setMemoryStatus] = useState<PineconeMemoryStatus | null>(
    null
  );
  const [localProjects, setLocalProjects] = useState<LocalProjectEntry[]>([]);
  const [speedClocks, setSpeedClocks] = useState<SpeedClockSummary | null>(
    null
  );
  const [doctorReport, setDoctorReport] = useState<DoctorReport | null>(null);
  const [firewallStatus, setFirewallStatus] =
    useState<FirewallStatusSummary | null>(null);
  const [channelStatus, setChannelStatus] =
    useState<ChannelStatusSummary | null>(null);
  const [boxStatus, setBoxStatus] = useState<BoxVaultStatus | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<DeepgramVoiceStatus | null>(
    null
  );
  const [voicePanelMode, setVoicePanelMode] = useState<
    "goal" | "approval" | "live_call"
  >("goal");
  const [telemetry, setTelemetry] = useState<PostHogTelemetrySummary | null>(
    null
  );
  const [avatarDrawerOpen, setAvatarDrawerOpen] = useState(false);
  const [desktopRuntime, setDesktopRuntime] =
    useState<DesktopRuntimeInfo | null>(null);
  const lastEscPressRef = useRef<number>(0);
  const lastEscStopFiredRef = useRef<number>(0);
  const lastAlertedApprovalIdRef = useRef<string | null>(null);
  const lastBudgetAlertPctRef = useRef<number>(0);
  const permDesiredRef = useRef<Map<string, PermissionMode>>(new Map());
  const permInFlightRef = useRef<Set<string>>(new Set());
  const permVersionRef = useRef<number>(0);
  const [authSession, setAuthSession] = useState<WorkOSAuthSession | null>(
    null
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [authRedirecting, setAuthRedirecting] = useState(false);
  const [agentIdentity, setAgentIdentity] =
    useState<DedicatedAgentIdentity | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const hydrateSeqRef = useRef(0);
  const wsReconnectNowRef = useRef<(() => void) | null>(null);
  const streamWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [apiConnected, setApiConnected] = useState(false);
  const [initialLoadDone, setInitialLoadDone] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [setupGuideDismissed, setSetupGuideDismissed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem("infinite.setupGuideDismissed") === "1";
    } catch {
      return false;
    }
  });
  const [submitting, setSubmitting] = useState(false);
  const [streamingMessage, setStreamingMessage] =
    useState<ChatStreamDeltaEvent | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const selectedTask: AgentTask | null = selectedId
    ? tasks.find((t) => t.id === selectedId) ?? null
    : null;

  const selectedBudgetPct = selectedTask
    ? Math.min(
        100,
        Math.round(
          (selectedTask.spentUsd / Math.max(0.01, selectedTask.budgetCapUsd)) *
            100
        )
      )
    : 0;
  const selectedBudgetWarning80 = Boolean(
    selectedTask &&
      (selectedBudgetPct >= 80 ||
        selectedTask.resilience?.budgetLedger?.warning80Emitted)
  );
  const selectedBudgetHardStopped = Boolean(
    selectedTask &&
      (selectedBudgetPct >= 100 ||
        selectedTask.resilience?.budgetLedger?.hardCapTripped ||
        selectedTask.status === "stopped")
  );

  // Aggregate real approval history across live tasks (deduplicated by ID, zero fake history)
  const rawMergedHistory: ApprovalRequest[] = selectedTask
    ? selectedTask.approvalHistory
    : tasks.flatMap((t) => t.approvalHistory);
  const seenApprovalIds = new Set<string>();
  const mergedHistory: ApprovalRequest[] = rawMergedHistory.filter((item) => {
    if (!item?.id || seenApprovalIds.has(item.id)) return false;
    seenApprovalIds.add(item.id);
    return true;
  });

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000);
  }

  function applyTheme(next: "light" | "dark") {
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    document.documentElement.style.colorScheme = next;
    try {
      window.localStorage.setItem("infinite:theme", next);
    } catch {
      // ignore storage errors
    }
  }

  function handleToggleTheme() {
    setTheme((prev) => {
      const next = prev === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", next);
      document.documentElement.style.colorScheme = next;
      try {
        window.localStorage.setItem("infinite:theme", next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  // Restore persisted theme from localStorage on mount & sync across tabs
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("infinite:theme");
      if (saved === "dark" || saved === "light") {
        setTheme(saved);
        document.documentElement.setAttribute("data-theme", saved);
        document.documentElement.style.colorScheme = saved;
      } else {
        document.documentElement.setAttribute("data-theme", "light");
        document.documentElement.style.colorScheme = "light";
      }
    } catch {
      document.documentElement.setAttribute("data-theme", "light");
    }

    function onStorage(ev: StorageEvent) {
      if (ev.key === "infinite:theme" && (ev.newValue === "dark" || ev.newValue === "light")) {
        applyTheme(ev.newValue);
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  function selectScreen(next: AppScreen, pushHistory = true) {
    if (!isValidAppScreen(next)) return;
    setActiveScreen(next);
    if (pushHistory && typeof window !== "undefined") {
      try {
        const currentState = window.history.state as { infiniteScreen?: string } | null;
        if (currentState?.infiniteScreen !== next) {
          window.history.pushState({ infiniteScreen: next }, "", window.location.pathname);
        }
      } catch {
        // ignore history API restrictions
      }
    }
  }

  // Restore last active screen across F5 refresh, handle ?auth_error safely, and sync browser Back/Forward
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const rawAuthError = params.get("auth_error");
      const rawAuthOk = params.get("auth");
      if (rawAuthError) {
        const safeErr = rawAuthError
          .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\uFEFF]/g, "")
          .trim()
          .slice(0, 120);
        if (safeErr) {
          setAuthError(safeErr);
          showToast(`Sign-in error: ${safeErr}`);
        }
        window.history.replaceState(
          window.history.state,
          "",
          window.location.pathname
        );
      } else if (rawAuthOk === "workos_ok") {
        setAuthError(null);
        showToast("Signed in with WorkOS.");
        window.history.replaceState(
          window.history.state,
          "",
          window.location.pathname
        );
      }
    } catch {
      // ignore URL parsing errors
    }

    try {
      const savedScreen = window.sessionStorage.getItem("infinite:activeScreen");
      if (isValidAppScreen(savedScreen)) {
        setActiveScreen(savedScreen);
        window.history.replaceState(
          { infiniteScreen: savedScreen },
          "",
          window.location.pathname
        );
      } else {
        if (savedScreen !== null) {
          window.sessionStorage.removeItem("infinite:activeScreen");
        }
        window.history.replaceState(
          { infiniteScreen: "chat" },
          "",
          window.location.pathname
        );
      }
    } catch {
      // ignore storage errors
    }

    function onPopState(ev: PopStateEvent) {
      const state = ev.state as { infiniteScreen?: unknown } | null;
      if (isValidAppScreen(state?.infiniteScreen)) {
        setActiveScreen(state.infiniteScreen);
      }
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    try {
      window.sessionStorage.setItem("infinite:activeScreen", activeScreen);
    } catch {
      // ignore storage errors
    }
  }, [activeScreen]);

  useEffect(() => {
    try {
      if (selectedId) {
        window.sessionStorage.setItem("infinite:selectedTaskId", selectedId);
      } else if (initialLoadDone) {
        window.sessionStorage.removeItem("infinite:selectedTaskId");
      }
    } catch {
      // ignore storage errors
    }
  }, [selectedId, initialLoadDone]);

  // Detect Tauri v2 Desktop shell & subscribe to system tray menu events
  useEffect(() => {
    let unsub: (() => void) | null = null;
    void detectDesktopRuntime().then((info) => setDesktopRuntime(info));
    void subscribeDesktopTrayEvents({
      onNavigate: (screen) => {
        if (isValidAppScreen(screen)) {
          selectScreen(screen);
        }
      },
      onEmergencyStop: () => {
        void handleInstantCommand("stop", "desktop-tray");
      },
    }).then((fn) => {
      unsub = fn;
    });
    return () => {
      unsub?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync Tauri v2 System Tray & fire native OS alerts on Approval Firewall / 80% Budget
  useEffect(() => {
    const pendingCount = tasks.filter((t) => Boolean(t.pendingApproval)).length;
    void syncDesktopTray({
      statusLabel:
        selectedTask?.statusHeadline ||
        selectedTask?.title ||
        (apiConnected ? "Ready" : "Offline"),
      pendingApprovals: pendingCount,
      budgetPct: selectedBudgetPct,
    });

    if (
      selectedTask?.pendingApproval &&
      lastAlertedApprovalIdRef.current !== selectedTask.pendingApproval.id
    ) {
      if (apiConnected) {
        void notifyApprovalFirewall({
          title: selectedTask.pendingApproval.title,
          body: `${selectedTask.pendingApproval.snapshotId} armed · ${selectedTask.pendingApproval.plainSummary}`,
          taskId: selectedTask.id,
          estimatedCostUsd: selectedTask.pendingApproval.estimatedCostUsd,
        });
      }
      lastAlertedApprovalIdRef.current = selectedTask.pendingApproval.id;
    }

    if (selectedTask && selectedBudgetPct >= 100 && lastBudgetAlertPctRef.current < 100) {
      lastBudgetAlertPctRef.current = 100;
      void notifyBudgetWarning({
        spentUsd: selectedTask.spentUsd,
        budgetCapUsd: selectedTask.budgetCapUsd,
        pct: 100,
      });
    } else if (
      selectedTask &&
      selectedBudgetPct >= 80 &&
      lastBudgetAlertPctRef.current < 80
    ) {
      lastBudgetAlertPctRef.current = 80;
      void notifyBudgetWarning({
        spentUsd: selectedTask.spentUsd,
        budgetCapUsd: selectedTask.budgetCapUsd,
        pct: selectedBudgetPct,
      });
    } else if (selectedBudgetPct < 80) {
      lastBudgetAlertPctRef.current = 0;
    }
  }, [tasks, selectedTask, selectedBudgetPct, apiConnected]);

  async function hydrateFromApi(silent = false): Promise<boolean> {
    const seq = ++hydrateSeqRef.current;
    try {
      const loadedAuth = await fetchAuthSession();
      if (seq !== hydrateSeqRef.current) return false;
      setAuthSession(loadedAuth);

      // Mandatory WorkOS login gate: do not hydrate private workspace data until signed in
      if (loadedAuth.workosConfigured && !loadedAuth.authenticated) {
        setApiConnected(true);
        setInitialLoadDone(true);
        return true;
      }

      const [
        loadedTasks,
        loadedProfile,
        loadedSprite,
        loadedBrain,
        loadedWorkers,
        loadedLessons,
        loadedMemories,
        loadedMemoryStatus,
        loadedLocalProjects,
        loadedSpeed,
        loadedIdentity,
        loadedFirewall,
        loadedChannels,
        loadedBox,
        loadedVoice,
        loadedTelemetry,
      ] = await Promise.all([
        fetchTasks(),
        fetchProfile(),
        fetchSpriteStatus().catch(() => null),
        fetchBrainStatus().catch(() => null),
        fetchWorkerStatus().catch(() => null),
        fetchBugFixLessons().catch(() => []),
        fetchMemories().catch(() => []),
        fetchMemoryStatus().catch(() => null),
        browseLocalProjectFolders().catch(() => null),
        fetchSpeedMetrics().catch(() => null),
        fetchAgentIdentity().catch(() => null),
        fetchFirewallStatus().catch(() => null),
        fetchChannelStatus().catch(() => null),
        fetchBoxVaultStatus().catch(() => null),
        fetchVoiceStatus().catch(() => null),
        fetchTelemetryStatus().catch(() => null),
      ]);
      if (seq !== hydrateSeqRef.current) return false;
      setTasks(loadedTasks);
      setSelectedId((cur) => {
        if (cur && loadedTasks.some((t) => t.id === cur)) return cur;
        try {
          const savedId = window.sessionStorage.getItem("infinite:selectedTaskId");
          if (
            savedId &&
            SAFE_TASK_ID_RE.test(savedId) &&
            loadedTasks.some((t) => t.id === savedId)
          ) {
            return savedId;
          }
          if (savedId && !SAFE_TASK_ID_RE.test(savedId)) {
            window.sessionStorage.removeItem("infinite:selectedTaskId");
          }
        } catch {
          // ignore storage errors
        }
        const firstActive = loadedTasks.find((t) => !t.archived);
        return firstActive?.id ?? loadedTasks[0]?.id ?? null;
      });
      setProfile(loadedProfile);
      setSpriteStatus(loadedSprite);
      setBrainStatus(loadedBrain);
      setWorkerStatus(loadedWorkers);
      setLessons(loadedLessons);
      setMemories(loadedMemories);
      setMemoryStatus(loadedMemoryStatus);
      setLocalProjects(loadedLocalProjects?.projects ?? []);
      setSpeedClocks(loadedSpeed);
      setAuthSession(loadedAuth);
      setAgentIdentity(loadedIdentity);
      setFirewallStatus(loadedFirewall);
      setChannelStatus(loadedChannels);
      setBoxStatus(loadedBox);
      setVoiceStatus(loadedVoice);
      setTelemetry(loadedTelemetry);
      setApiConnected(true);
      setInitialLoadDone(true);
      return true;
    } catch {
      setApiConnected(false);
      setInitialLoadDone(true);
      if (!silent) {
        showToast("Control Plane API offline — start `pnpm dev:api` to connect.");
      }
      return false;
    }
  }

  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    void hydrateFromApi(true);

    const wsUrl = API_URL.replace(/^http/, "ws") + "/ws";

    function clearStreamWatchdog() {
      if (streamWatchdogRef.current) {
        clearTimeout(streamWatchdogRef.current);
        streamWatchdogRef.current = null;
      }
    }

    function armStreamWatchdog(messageId: string) {
      clearStreamWatchdog();
      streamWatchdogRef.current = setTimeout(() => {
        setStreamingMessage((cur) =>
          cur && cur.messageId === messageId ? null : cur
        );
      }, STREAM_STALE_TIMEOUT_MS);
    }

    function scheduleReconnect() {
      if (!active) return;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      const baseDelay = Math.min(15_000, 1000 * Math.pow(2, attempt));
      const jitter = Math.round(baseDelay * (0.8 + Math.random() * 0.4));
      attempt = Math.min(attempt + 1, 5);
      reconnectTimer = setTimeout(connectWs, jitter);
    }

    function connectWs() {
      if (!active) return;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (ws) {
        const stale = ws;
        ws = null;
        stale.onopen = null;
        stale.onclose = null;
        stale.onerror = null;
        stale.onmessage = null;
        try {
          stale.close();
        } catch {
          // ignore close errors
        }
      }

      try {
        const socket = new WebSocket(wsUrl);
        ws = socket;
        socket.onopen = () => {
          if (!active || ws !== socket) return;
          const wasReconnect = attempt > 0;
          attempt = 0;
          if (wasReconnect) {
            void hydrateFromApi(true);
          } else {
            // Re-verify API health if initial HTTP hydration failed
            setApiConnected((cur) => cur);
          }
        };
        socket.onclose = () => {
          if (!active || ws !== socket) return;
          ws = null;
          clearStreamWatchdog();
          setStreamingMessage(null);
          setApiConnected(false);
          scheduleReconnect();
        };
        socket.onerror = () => {
          // onclose handles reconnect cleanly
        };
        socket.onmessage = (ev) => {
          if (!active || ws !== socket) return;
          try {
            const msg = JSON.parse(String(ev.data ?? ""));
            if (!isPlainRecord(msg) || typeof msg.event !== "string") return;

            if (msg.event === "task:update" || msg.event === "task:created") {
              if (!isValidTaskPayload(msg.payload)) return;
              const incoming = msg.payload;
              setTasks((prev) => {
                const exists = prev.some((t) => t.id === incoming.id);
                return exists
                  ? prev.map((t) => (t.id === incoming.id ? incoming : t))
                  : [incoming, ...prev];
              });
              setStreamingMessage((cur) => {
                if (!cur || cur.taskId !== incoming.id) return cur;
                const finalized = incoming.chatMessages?.some(
                  (m) => m.id === cur.messageId
                );
                if (finalized) {
                  clearStreamWatchdog();
                  return null;
                }
                return cur;
              });
            } else if (msg.event === "task:deleted") {
              const deletedId = isPlainRecord(msg.payload) &&
                typeof msg.payload.taskId === "string"
                ? msg.payload.taskId
                : undefined;
              if (deletedId) {
                setTasks((prev) => prev.filter((t) => t.id !== deletedId));
                setSelectedId((cur) => (cur === deletedId ? null : cur));
                setStreamingMessage((cur) => {
                  if (cur && cur.taskId === deletedId) {
                    clearStreamWatchdog();
                    return null;
                  }
                  return cur;
                });
              }
            } else if (
              msg.event === "chat:stream_start" ||
              msg.event === "chat:stream_delta"
            ) {
              if (!isPlainRecord(msg.payload)) return;
              const taskId = msg.payload.taskId;
              const messageId = msg.payload.messageId;
              const text = msg.payload.text;
              if (
                typeof taskId === "string" &&
                typeof messageId === "string" &&
                typeof text === "string"
              ) {
                const delta: ChatStreamDeltaEvent = {
                  taskId,
                  messageId,
                  text,
                  delta: typeof msg.payload.delta === "string" ? msg.payload.delta : "",
                  done: Boolean(msg.payload.done),
                };
                setStreamingMessage(delta);
                armStreamWatchdog(messageId);
              }
            } else if (msg.event === "chat:stream_done") {
              const doneMessageId =
                isPlainRecord(msg.payload) && typeof msg.payload.messageId === "string"
                  ? msg.payload.messageId
                  : null;
              setStreamingMessage((cur) => {
                if (!cur) return null;
                if (!doneMessageId || cur.messageId === doneMessageId) {
                  clearStreamWatchdog();
                  return null;
                }
                return cur;
              });
            } else if (msg.event === "proof:status") {
              if (isPlainRecord(msg.payload)) {
                setBoxStatus(msg.payload as unknown as BoxVaultStatus);
              }
            } else if (msg.event === "auth:permissions") {
              const incomingList: ScopedPermissionRule[] | null = Array.isArray(
                msg.payload
              )
                ? (msg.payload as ScopedPermissionRule[])
                : isPlainRecord(msg.payload) && Array.isArray(msg.payload.permissions)
                  ? (msg.payload.permissions as ScopedPermissionRule[])
                  : null;
              const incomingVersion: number =
                isPlainRecord(msg.payload) && typeof msg.payload.version === "number"
                  ? msg.payload.version
                  : 0;
              if (incomingList) {
                if (
                  incomingVersion > 0 &&
                  incomingVersion < permVersionRef.current
                ) {
                  return;
                }
                if (incomingVersion > permVersionRef.current) {
                  permVersionRef.current = incomingVersion;
                }
                // Preserve any permission IDs that still have a local queued/in-flight flip
                setAuthSession((prev) => {
                  if (!prev) return prev;
                  const merged = incomingList.map((rule) => {
                    const queuedMode = permDesiredRef.current.get(rule.id);
                    if (queuedMode) return { ...rule, mode: queuedMode };
                    if (permInFlightRef.current.has(rule.id)) {
                      const localRule = prev.permissions.find(
                        (p) => p.id === rule.id
                      );
                      return localRule ? { ...rule, mode: localRule.mode } : rule;
                    }
                    return rule;
                  });
                  return { ...prev, permissions: merged };
                });
              }
            } else if (msg.event === "agent:identity") {
              if (isPlainRecord(msg.payload) && Array.isArray(msg.payload.identities)) {
                setAgentIdentity(msg.payload as unknown as DedicatedAgentIdentity);
              }
            } else if (msg.event === "playbooks:update") {
              if (Array.isArray(msg.payload)) {
                setWorkerStatus((prev) =>
                  prev ? { ...prev, playbooks: msg.payload as WorkerRuntimeStatus["playbooks"] } : prev
                );
              }
            } else if (msg.event === "lessons:update") {
              if (Array.isArray(msg.payload)) {
                setLessons(msg.payload as BugFixLesson[]);
              }
            } else if (msg.event === "memory:update") {
              if (Array.isArray(msg.payload)) {
                setMemories(msg.payload as MemoryEntry[]);
              }
            } else if (msg.event === "firewall:update") {
              if (isPlainRecord(msg.payload) && Array.isArray(msg.payload.policies)) {
                setFirewallStatus(msg.payload as unknown as FirewallStatusSummary);
              }
            } else if (msg.event === "channels:update") {
              if (isPlainRecord(msg.payload) && Array.isArray(msg.payload.pairedTargets)) {
                setChannelStatus(msg.payload as unknown as ChannelStatusSummary);
              }
            } else if (msg.event === "voice:update") {
              if (isPlainRecord(msg.payload)) {
                setVoiceStatus(msg.payload as unknown as DeepgramVoiceStatus);
              }
            } else if (msg.event === "telemetry:update") {
              if (isPlainRecord(msg.payload)) {
                setTelemetry(msg.payload as unknown as PostHogTelemetrySummary);
              }
            } else if (msg.event === "workers:update") {
              if (isPlainRecord(msg.payload) && Array.isArray(msg.payload.clis)) {
                setWorkerStatus(msg.payload as unknown as WorkerRuntimeStatus);
              }
            } else if (msg.event === "worker:progress") {
              if (
                isPlainRecord(msg.payload) &&
                typeof msg.payload.taskId === "string"
              ) {
                const ev = msg.payload as unknown as WorkerProgressEvent;
                setWorkerProgress((prev) => [ev, ...prev].slice(0, 24));
              }
            } else if (msg.event === "worker:run") {
              if (isPlainRecord(msg.payload) && typeof msg.payload.id === "string") {
                setWorkerStatus((prev) =>
                  prev
                    ? {
                        ...prev,
                        recentRuns: [
                          msg.payload as unknown as WorkerRuntimeStatus["recentRuns"][number],
                          ...(Array.isArray(prev.recentRuns) ? prev.recentRuns : []),
                        ].slice(0, 15),
                      }
                    : prev
                );
              }
            }
          } catch {
            // ignore malformed messages safely
          }
        };
      } catch {
        setApiConnected(false);
        scheduleReconnect();
      }
    }

    wsReconnectNowRef.current = () => {
      attempt = 0;
      connectWs();
    };

    function onBrowserOnline() {
      if (!active) return;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        attempt = 0;
        connectWs();
      }
      void hydrateFromApi(true);
    }

    window.addEventListener("online", onBrowserOnline);
    connectWs();

    return () => {
      active = false;
      wsReconnectNowRef.current = null;
      window.removeEventListener("online", onBrowserOnline);
      clearStreamWatchdog();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) {
        ws.onopen = null;
        ws.onclose = null;
        ws.onerror = null;
        ws.onmessage = null;
        ws.close();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleReconnectClick() {
    setReconnecting(true);
    try {
      const ok = await hydrateFromApi(false);
      if (ok) {
        wsReconnectNowRef.current?.();
        showToast("Reconnected to Control Plane API.");
      }
    } finally {
      setReconnecting(false);
    }
  }

  // Sync agents selected during Website Onboarding (?agents=claude,opencode,antigravity,...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const rawAgents = params.get("agents");
    if (!rawAgents) return;
    const brandMap: Record<string, WorkerCliEngine> = {
      claude: "claude-code",
      "claude-code": "claude-code",
      opencode: "opencode",
      codex: "codex",
      antigravity: "antigravity",
      cursor: "cursor",
      openclaw: "openclaw",
      hermes: "hermes",
      gemini: "gemini",
    };
    const mapped = Array.from(
      new Set(
        rawAgents
          .split(",")
          .map((s) => brandMap[s.trim().toLowerCase()])
          .filter((e): e is WorkerCliEngine => Boolean(e))
      )
    );
    params.delete("agents");
    const qs = params.toString();
    window.history.replaceState(
      {},
      "",
      `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`
    );
    if (mapped.length > 0) {
      if (!mapped.includes("gemini")) mapped.push("gemini");
      void updateEnabledAgents(mapped)
        .then(() => fetchWorkerStatus())
        .then((ws) => setWorkerStatus(ws))
        .catch(() => undefined);
    }
  }, []);

  const submitInFlightRef = useRef(false);

  async function handleStartGoal(
    instruction: string,
    budgetCap: number,
    projectContext?: TaskProjectInput,
    idempotencyKey?: string,
    agentPreferences?: TaskAgentPreferences,
    timeWindow: TaskTimeWindowOption = "auto"
  ) {
    if (!apiConnected) {
      showToast("Control Plane API is offline — start `pnpm dev:api` first.");
      return;
    }
    if (submitInFlightRef.current) return;
    submitInFlightRef.current = true;
    setSubmitting(true);
    try {
      const key =
        idempotencyKey ||
        `goal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const created = await createTask(
        instruction,
        budgetCap,
        projectContext,
        key,
        agentPreferences,
        timeWindow
      );
      setTasks((prev) => {
        const exists = prev.some((t) => t.id === created.id);
        return exists ? prev : [created, ...prev];
      });
      setSelectedId(created.id);
      const customNote =
        agentPreferences?.mode === "custom" &&
        agentPreferences.selectedEngines.length > 0
          ? ` using ${agentPreferences.selectedEngines.join(", ")}`
          : "";
      showToast(
        projectContext?.mode === "chat"
          ? "Direct Chat started — Infinite is replying..."
          : projectContext?.mode === "existing_github" ||
              projectContext?.mode === "existing_local"
            ? `Gemini PM Brain inspecting existing project & streaming plan${customNote}...`
            : `Gemini PM Brain planning & streaming Step 1${customNote}...`
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : "Failed to start goal — check Control Plane API."
      );
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleSendChatMessage(
    taskId: string,
    message: string,
    idempotencyKey?: string
  ) {
    if (!apiConnected) {
      showToast("Control Plane API is offline — start `pnpm dev:api` first.");
      return;
    }
    if (submitInFlightRef.current) return;
    submitInFlightRef.current = true;
    setSubmitting(true);
    try {
      const key =
        idempotencyKey ||
        `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const updated = await sendTaskChatMessage(taskId, message, key);
      setTasks((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t))
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to send message."
      );
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleUpdateTaskMeta(
    taskId: string,
    patch: {
      title?: string;
      pinned?: boolean;
      archived?: boolean;
      agentPreferences?: TaskAgentPreferences;
    }
  ) {
    if (!apiConnected) {
      showToast("Control Plane API is offline — cannot update chat.");
      return;
    }
    try {
      const updated = await updateTaskMeta(taskId, patch);
      setTasks((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t))
      );
      if (patch.title !== undefined) {
        showToast("Chat renamed.");
      } else if (patch.pinned !== undefined) {
        showToast(patch.pinned ? "Chat pinned to top." : "Chat unpinned.");
      } else if (patch.archived !== undefined) {
        if (patch.archived && selectedId === taskId) {
          setSelectedId(null);
        }
        showToast(patch.archived ? "Chat archived." : "Chat restored from archive.");
      } else if (patch.agentPreferences !== undefined) {
        const desc =
          patch.agentPreferences.mode === "custom"
            ? patch.agentPreferences.selectedEngines.join(", ")
            : "Auto (default platforms)";
        showToast(`Conversation platforms updated: ${desc}`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update chat.");
    }
  }

  async function handleUpdateEnabledEngines(engines: WorkerCliEngine[]) {
    if (!apiConnected) {
      showToast("Control Plane API is offline — cannot save default platforms.");
      return;
    }
    try {
      await updateEnabledAgents(engines);
      const refreshed = await fetchWorkerStatus();
      setWorkerStatus(refreshed);
      showToast(
        `Saved ${engines.length} default platform${engines.length === 1 ? "" : "s"} for all new chats.`
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : "Failed to save default agent platforms."
      );
    }
  }

  async function handleDeleteTask(taskId: string) {
    if (!apiConnected) {
      showToast("Control Plane API is offline — cannot delete chat.");
      return;
    }
    try {
      await deleteTask(taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      setSelectedId((cur) => (cur === taskId ? null : cur));
      setStreamingMessage((cur) => (cur && cur.taskId === taskId ? null : cur));
      showToast("Chat deleted.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete chat.");
    }
  }

  async function handleDecideApproval(
    decision: "approve" | "reject",
    via: "web" | "voice" = "web",
    scope: ApprovalScope = "once"
  ) {
    if (!selectedTask?.pendingApproval) return;
    if (!apiConnected) {
      showToast("Control Plane API is offline — cannot submit approval.");
      return;
    }
    const pending = selectedTask.pendingApproval;

    try {
      const { task: updated, firewall } = await decideApproval(
        selectedTask.id,
        decision,
        via,
        {
          scope,
          confirmToken: pending.confirmToken,
          commandHash: pending.commandHash,
          commandPreview: pending.commandPreview,
        }
      );
      setTasks((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t))
      );
      if (firewall) setFirewallStatus(firewall);
      showToast(
        decision === "approve"
          ? via === "voice"
            ? `Voice approved (${scope === "for_task" ? "for task" : "once"}) — published live and saved Proof Receipt in Box.`
            : scope === "for_task"
              ? "Approved for task — one-time token consumed & grant saved."
              : "Approved once — one-time token consumed & Proof Receipt saved in Box."
          : `Rejected — Fly.io Sprite restored to ${pending.snapshotId}.`
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : "Approval Firewall rejected request."
      );
    }
  }

  async function handleToggleFirewallPolicy(
    type: RiskyActionType,
    enabled: boolean
  ) {
    if (!apiConnected) {
      showToast("Control Plane API is offline — cannot update Firewall policy.");
      return;
    }
    try {
      const updated = await updateFirewallPolicy(type, enabled);
      setFirewallStatus(updated);
      showToast(
        `Approval Firewall "${type}" guard ${enabled ? "armed" : "relaxed"}.`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to update Firewall policy."
      );
    }
  }

  async function handleRevokeFirewallGrant(taskId: string, grantId?: string) {
    if (!apiConnected) return;
    try {
      const updated = await revokeFirewallGrant(taskId, grantId);
      setFirewallStatus(updated);
      showToast("Revoked task-scoped Firewall grant.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to revoke Firewall grant."
      );
    }
  }

  async function handleToggleChannel(
    channel: ChannelPlatform,
    enabled: boolean
  ) {
    if (!apiConnected) return;
    try {
      const updated = await toggleChannelAdapter(channel, enabled);
      setChannelStatus(updated);
      showToast(`${channel === "telegram" ? "Telegram" : "Slack"} ${enabled ? "enabled" : "muted"}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to toggle channel.");
    }
  }

  async function handleCreatePairingCode(channel: ChannelPlatform) {
    if (!apiConnected) {
      showToast("Start Control Plane API (pnpm dev:api) to generate pairing codes.");
      return;
    }
    try {
      const res = await createChannelPairingCode(channel);
      setChannelStatus(res.channels);
      showToast(`Pairing code ${res.pairing.code} ready — send "/pair ${res.pairing.code}" in ${channel}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to generate pairing code.");
    }
  }

  async function handleClaimPairingCode(input: {
    channel: ChannelPlatform;
    code: string;
    chatId: string;
    label?: string;
  }) {
    if (!apiConnected) return;
    try {
      const updated = await claimChannelPairingCode(input);
      setChannelStatus(updated);
      showToast(`Paired ${input.label || input.chatId} (${input.channel}).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Pairing code invalid or expired.");
    }
  }

  async function handleUnpairChannelTarget(targetId: string) {
    if (!apiConnected) return;
    try {
      const updated = await unpairChannelTarget(targetId);
      setChannelStatus(updated);
      showToast("Unpaired channel target.");
    } catch {
      showToast("Failed to unpair channel target.");
    }
  }

  async function handleTestChannelDispatch() {
    if (!apiConnected) return;
    if (!selectedTask) {
      showToast("Start a goal first to dispatch a live channel progress card.");
      return;
    }
    try {
      const updated = await testDispatchChannelCards(selectedTask.id);
      setChannelStatus(updated);
      showToast("Updated live progress message & dispatched 1-tap Approval card.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Test dispatch failed.");
    }
  }

  async function handleSaveCheckpoint() {
    if (!selectedTask) return;
    if (!apiConnected) {
      showToast("Control Plane API is offline — cannot save checkpoint.");
      return;
    }
    try {
      const { checkpoint, task: updatedTask } =
        await saveMilestoneCheckpointState(
          selectedTask.id,
          `48h milestone checkpoint for "${selectedTask.title}"`
        );
      setTasks((prev) =>
        prev.map((t) => (t.id === updatedTask.id ? updatedTask : t))
      );
      const refreshed = await fetchSpriteStatus().catch(() => null);
      if (refreshed) setSpriteStatus(refreshed);
      showToast(
        `Saved 48h state + Fly.io Sprite checkpoint ${checkpoint.id}.`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to save Sprite checkpoint."
      );
    }
  }

  async function handleSyncConnectors() {
    if (!apiConnected) {
      showToast("Start the Control Plane API (pnpm dev:api) to sync Connectors.");
      return;
    }
    try {
      const res = await syncSpriteConnectors();
      const refreshed = await fetchSpriteStatus().catch(() => null);
      if (refreshed) setSpriteStatus(refreshed);
      showToast(
        res.mode === "live"
          ? `Synced ${res.synced.length} Fly.io Sprites Connectors.`
          : "Add SPRITES_TOKEN in .env to sync live Connectors."
      );
    } catch {
      showToast("Failed to sync Fly.io Sprites Connectors.");
    }
  }

  async function handleTestCheckpointRestore(): Promise<SpriteCheckpointTestResult | null> {
    if (!apiConnected) {
      showToast("Start the Control Plane API (pnpm dev:api) to run live tests.");
      return null;
    }
    try {
      const result = await testSpriteCheckpointRestore();
      const refreshed = await fetchSpriteStatus().catch(() => null);
      if (refreshed) setSpriteStatus(refreshed);
      showToast(
        result.passed
          ? `Native Checkpoint & Restore verified (${result.checkpointId})!`
          : result.error || "Checkpoint test needs SPRITES_TOKEN in .env."
      );
      return result;
    } catch {
      showToast("Checkpoint & Restore test failed.");
      return null;
    }
  }

  async function handleWorkOSLogin(screenHint?: "sign-in" | "sign-up") {
    setAuthRedirecting(true);
    setAuthError(null);
    try {
      const url = await getWorkOSLoginUrl(window.location.origin, screenHint);
      if (!isSafeRedirectHttpUrl(url)) {
        throw new Error("Blocked unsafe WorkOS redirect URL.");
      }
      window.location.href = url;
    } catch (err) {
      setAuthRedirecting(false);
      const msg =
        err instanceof Error
          ? err.message
          : "Add WORKOS_API_KEY & WORKOS_CLIENT_ID in .env to enable live WorkOS AuthKit.";
      setAuthError(msg);
      showToast(msg);
    }
  }

  async function handleWorkOSLogout() {
    try {
      await logoutWorkOSSession();
      const refreshed = await fetchAuthSession().catch(() => null);
      if (refreshed) setAuthSession(refreshed);
      showToast("Signed out of WorkOS session.");
    } catch {
      showToast("Failed to sign out.");
    }
  }

  async function handleChangePermission(
    permissionId: string,
    mode: PermissionMode
  ) {
    if (!apiConnected) {
      showToast("Control Plane API is offline — cannot update permissions.");
      return;
    }

    // Record latest desired mode and apply optimistic UI immediately
    permDesiredRef.current.set(permissionId, mode);
    setAuthSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        permissions: prev.permissions.map((p) =>
          p.id === permissionId ? { ...p, mode } : p
        ),
      };
    });

    // Coalesce rapid flips per permissionId: if a flush is already running, it will send the latest mode next
    if (permInFlightRef.current.has(permissionId)) {
      return;
    }
    permInFlightRef.current.add(permissionId);

    try {
      while (permDesiredRef.current.has(permissionId)) {
        const targetMode = permDesiredRef.current.get(permissionId)!;
        permDesiredRef.current.delete(permissionId);

        const { permissions, version } = await updateScopedPermission(
          permissionId,
          targetMode
        );
        if (version >= permVersionRef.current) {
          permVersionRef.current = version;
        }
        // Only apply authoritative server snapshot while preserving any still-queued local intents
        setAuthSession((prev) => {
          const merged = permissions.map((rule) => {
            const queued = permDesiredRef.current.get(rule.id);
            if (queued) return { ...rule, mode: queued };
            if (rule.id !== permissionId && permInFlightRef.current.has(rule.id)) {
              const localRule = prev?.permissions.find((p) => p.id === rule.id);
              return localRule ? { ...rule, mode: localRule.mode } : rule;
            }
            return rule;
          });
          if (prev) return { ...prev, permissions: merged };
          return {
            authenticated: false,
            workosConfigured: false,
            mode: "local_dev",
            user: null,
            permissions: merged,
            redirectUri: "",
          };
        });
        if (!permDesiredRef.current.has(permissionId)) {
          showToast(`Permission updated to "${targetMode.replace("_", " ")}".`);
        }
      }
    } catch (err) {
      permDesiredRef.current.delete(permissionId);
      // Re-sync with authoritative WorkOS RBAC backend on failure
      const refreshed = await fetchAuthSession().catch(() => null);
      if (refreshed) setAuthSession(refreshed);
      showToast(
        err instanceof Error ? err.message : "Failed to update permission."
      );
    } finally {
      permInFlightRef.current.delete(permissionId);
    }
  }

  async function handleUpdateAgentIdentity(
    id: AgentIdentityId,
    patch: {
      handle?: string;
      mode?: PermissionMode;
      status?: "connected" | "paused" | "setup_required";
      filterOtpEmails?: boolean;
    }
  ) {
    try {
      const identity = await updateAgentIdentity(id, patch);
      setAgentIdentity(identity);
      showToast("Dedicated Agent Identity updated.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to update agent identity."
      );
    }
  }

  async function handleRevokeAgentIdentity(id: AgentIdentityId) {
    try {
      const identity = await revokeAgentIdentity(id);
      setAgentIdentity(identity);
      showToast("Agent identity paused & active tokens revoked in 1 click.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to revoke agent identity."
      );
    }
  }

  async function handleTestOtpFilter() {
    if (!apiConnected) return;
    try {
      const identity = await testAgentMailOtpFilter();
      setAgentIdentity(identity);
      showToast("AgentMail auto-filtered OTP code & password-reset link.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to test OTP filter."
      );
    }
  }

  async function handleMintGithubToken() {
    if (!apiConnected) return;
    try {
      const identity = await mintGithubBotToken("abrarnasirjaffari/Infinite");
      setAgentIdentity(identity);
      showToast("Minted 1-hour repo-scoped infinite[bot] token (0 keys in Sprite).");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to mint GitHub bot token."
      );
    }
  }

  async function handleQueueXPost() {
    if (!apiConnected) return;
    if (!selectedTask) {
      showToast("Start a goal first to queue an Approval-Gated X post.");
      return;
    }
    try {
      const res = await queueApprovalGatedXPost(selectedTask.id);
      setAgentIdentity(res.identity);
      setTasks((prev) =>
        prev.map((t) => (t.id === res.task.id ? res.task : t))
      );
      showToast("X launch post paused at Approval Firewall for your preview.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to queue X post."
      );
    }
  }

  async function handleRestoreCheckpoint(checkpointId: string) {
    if (!selectedTask) return;
    if (!apiConnected) {
      showToast("Control Plane API is offline — cannot restore Sprite snapshot.");
      return;
    }
    try {
      const updated = await restoreCheckpoint(selectedTask.id, checkpointId);
      setTasks((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t))
      );
      showToast(`Fly.io Sprite restored to ${checkpointId}.`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to restore Sprite snapshot."
      );
    }
  }

  async function handleInstantCommand(
    action: InstantCommandAction,
    source = "web"
  ) {
    const targetTask =
      selectedTask ??
      (action === "stop"
        ? tasks.find(
            (t) =>
              t.status !== "stopped" &&
              t.status !== "completed"
          ) ?? tasks[0] ?? null
        : null);

    if (!targetTask) {
      showToast("No active task to control.");
      return;
    }
    if (action === "approve") {
      await handleDecideApproval("approve", "web");
      return;
    }
    if (!apiConnected) {
      showToast("Control Plane API is offline — start `pnpm dev:api` first.");
      return;
    }
    try {
      const { result, task } = await sendInstantCommand(
        targetTask.id,
        action,
        source
      );
      setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)));
      showToast(
        `[${action.toUpperCase()} · ${result.latencyMs}ms · $0] ${result.summary}`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : `Failed to run ${action} command.`
      );
    }
  }

  async function handleSavePlaybook(input: {
    name: string;
    description: string;
    triggers?: string[];
    preferredEngine?: WorkerCliEngine;
    markdown: string;
  }) {
    if (!apiConnected) {
      const msg =
        "Start Control Plane API (pnpm dev:api) to sync SKILL.md to Sprite.";
      showToast(msg);
      throw new Error(msg);
    }
    try {
      const saved = await saveTeachPlaybook(input);
      setWorkerStatus((prev) =>
        prev ? { ...prev, playbooks: saved.playbooks } : prev
      );
      showToast(
        saved.syncedToSprite
          ? `Saved "${saved.playbook.name}" SKILL.md directly to Fly.io Sprite.`
          : `Saved "${saved.playbook.name}" playbook.`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to save SKILL.md playbook.";
      showToast(msg);
      throw new Error(msg);
    }
  }

  async function handleInspectProject(
    input: TaskProjectInput
  ): Promise<ProjectContext | null> {
    if (!apiConnected) {
      throw new Error("Control Plane API is offline — start `pnpm dev:api` first.");
    }
    try {
      const ctx = await inspectProjectContext(input);
      showToast(
        `Inspected ${ctx.repoUrl || ctx.localPath} (${(ctx.detectedStack || []).slice(0, 3).join(", ")})`
      );
      return ctx;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to inspect existing project.";
      showToast(message);
      throw new Error(message);
    }
  }

  async function handleRunDoctor() {
    if (!apiConnected) {
      showToast("Start Control Plane API (pnpm dev:api) to run infinite doctor.");
      return;
    }
    try {
      const report = await fetchDoctorReport();
      setDoctorReport(report);
      setSpeedClocks(report.speedClocks);
      showToast(
        `infinite doctor: ${report.passedCount}/${report.checks.length} passed (${report.totalDurationMs}ms).`
      );
    } catch {
      showToast("infinite doctor check failed.");
    }
  }

  async function handleDeletePlaybook(slug: string) {
    if (!apiConnected) return;
    try {
      const playbooks = await deleteTeachPlaybook(slug);
      setWorkerStatus((prev) => (prev ? { ...prev, playbooks } : prev));
      showToast("Deleted custom SKILL.md playbook.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to delete playbook."
      );
    }
  }

  async function handleRecoverTask() {
    if (!selectedTask) return;
    if (!apiConnected) {
      showToast("Start Control Plane API (pnpm dev:api) to run 48h crash recovery.");
      return;
    }
    try {
      const res = await triggerTaskRecovery(selectedTask.id);
      setTasks((prev) =>
        prev.map((t) => (t.id === res.task.id ? res.task : t))
      );
      showToast(
        `[48h Recovery · ${res.analysis.decision}] ${res.analysis.reason}`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "48h crash recovery check failed."
      );
    }
  }

  async function handleCreateMemory(input: {
    category: MemoryCategory;
    title: string;
    content: string;
    tags?: string[];
  }) {
    if (!apiConnected) {
      const msg = "Control Plane API is offline — cannot save memory.";
      showToast(msg);
      throw new Error(msg);
    }
    try {
      const res = await createMemoryEntry(input);
      setMemories(res.memories);
      const st = await fetchMemoryStatus().catch(() => null);
      if (st) setMemoryStatus(st);
      showToast(
        res.memory.storage === "pinecone"
          ? "Saved & indexed memory in Pinecone."
          : "Saved memory locally."
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save memory.";
      showToast(msg);
      throw new Error(msg);
    }
  }

  async function handleUpdateMemory(
    id: string,
    patch: { title?: string; content?: string; category?: MemoryCategory }
  ) {
    if (!apiConnected) {
      const msg = "Control Plane API is offline — cannot update memory.";
      showToast(msg);
      throw new Error(msg);
    }
    try {
      const updated = await updateMemoryEntry(id, patch);
      setMemories(updated);
      showToast("Updated memory in Pinecone.");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to update memory.";
      showToast(msg);
      throw new Error(msg);
    }
  }

  async function handleDeleteMemory(id: string) {
    if (!apiConnected) {
      showToast("Control Plane API is offline — cannot delete memory.");
      return;
    }
    try {
      const updated = await deleteMemoryEntry(id);
      setMemories(updated);
      const st = await fetchMemoryStatus().catch(() => null);
      if (st) setMemoryStatus(st);
      showToast("Deleted memory from Pinecone.");
    } catch {
      showToast("Failed to delete memory.");
    }
  }

  async function handleRecallMemory(
    query: string,
    category?: MemoryCategory
  ): Promise<MemoryEntry[]> {
    if (!apiConnected) return [];
    try {
      return await recallMemoryEntries(query, category);
    } catch {
      return [];
    }
  }

  async function handleDeleteLesson(id: string) {
    if (!apiConnected) {
      showToast("Control Plane API is offline — cannot delete lesson.");
      return;
    }
    try {
      const updated = await deleteLesson(id);
      setLessons(updated);
      showToast("Removed bug-fix lesson from memory.");
    } catch {
      showToast("Failed to delete lesson.");
    }
  }

  // Keep latest overlay & stop handler refs so the stable Escape listener never drops rapid presses
  const escapeStateRef = useRef({
    previewOpen,
    avatarDrawerOpen,
    voiceListening,
    triggerEmergencyStop: () => {
      void handleInstantCommand("stop", "esc-esc");
    },
  });
  escapeStateRef.current = {
    previewOpen,
    avatarDrawerOpen,
    voiceListening,
    triggerEmergencyStop: () => {
      void handleInstantCommand("stop", "esc-esc");
    },
  };

  // Single-Esc closes topmost drawer/modal/input; rapid Double-Esc (Esc Esc) triggers $0 Emergency Stop
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      // Ignore held-down Escape key repeat so holding Esc never triggers Emergency Stop
      if (e.repeat) return;

      // If a child drawer/menu/inline editor already handled this single Esc, do NOT arm Emergency Stop
      if (e.defaultPrevented) {
        lastEscPressRef.current = 0;
        return;
      }

      const cur = escapeStateRef.current;

      // 1. Single Esc closes topmost workspace modal/drawer without arming Emergency Stop
      if (cur.previewOpen) {
        e.preventDefault();
        setPreviewOpen(false);
        lastEscPressRef.current = 0;
        return;
      }
      if (cur.avatarDrawerOpen) {
        e.preventDefault();
        setAvatarDrawerOpen(false);
        lastEscPressRef.current = 0;
        return;
      }
      if (cur.voiceListening) {
        e.preventDefault();
        setVoiceListening(false);
        lastEscPressRef.current = 0;
        return;
      }

      const now = Date.now();
      const active = document.activeElement as HTMLElement | null;
      const inEditable = Boolean(
        active &&
          (active.tagName === "INPUT" ||
            active.tagName === "TEXTAREA" ||
            active.tagName === "SELECT" ||
            active.isContentEditable)
      );

      // 2. Single Esc inside an input blurs/exits it cleanly (and arms 450ms window so rapid Esc Esc still stops)
      if (inEditable) {
        active?.blur();
        lastEscPressRef.current = now;
        return;
      }

      // 3. Rapid Double-Esc (within 450ms) triggers instant $0 Emergency Stop reliably
      if (now - lastEscPressRef.current < 450) {
        lastEscPressRef.current = 0;
        if (now - lastEscStopFiredRef.current < 600) return;
        lastEscStopFiredRef.current = now;
        e.preventDefault();
        cur.triggerEmergencyStop();
      } else {
        lastEscPressRef.current = now;
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function handleRefreshBoxToken(payload: {
    token?: string;
    mode?: "developer_token" | "ccg_refresh";
    persistEnv?: boolean;
  }): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await refreshBoxToken(payload);
      if (res.status) setBoxStatus(res.status);
      if (res.ok) {
        showToast("Box Proof Vault token verified & refreshed.");
      }
      return { ok: res.ok, error: res.error };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to refresh Box token.";
      return { ok: false, error: msg };
    }
  }

  async function handleHardStop() {
    if (!selectedTask) return;
    if (!apiConnected) {
      showToast("Control Plane API is offline — cannot run emergency stop.");
      return;
    }
    try {
      const updated = await hardStopTask(selectedTask.id);
      setTasks((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t))
      );
      showToast(
        "100% Emergency Stop — spend frozen & verified 0 active workers."
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Emergency stop request failed."
      );
    }
  }

  async function handleArchiveProofBundle() {
    if (!selectedTask) return;
    if (!apiConnected) {
      showToast("Start Control Plane API (pnpm dev:api) to archive Proof Bundles.");
      return;
    }
    try {
      const res = await archiveProofBundle(selectedTask.id);
      setTasks((prev) =>
        prev.map((t) => (t.id === res.task.id ? res.task : t))
      );
      setBoxStatus(res.boxStatus);
      showToast(
        `Archived immutable Proof Receipt (${res.receipt.artifacts?.length || 0} artifacts · ${res.receipt.bundleHash?.slice(0, 15) || "signed"}).`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to archive proof bundle."
      );
    }
  }

  async function handleExtendHorizon(taskId: string, hours = 24) {
    if (!apiConnected) {
      showToast("Control Plane API is offline — start `pnpm dev:api` first.");
      return;
    }
    try {
      const res = await extendTaskHorizon(taskId, hours);
      setTasks((prev) =>
        prev.map((t) => (t.id === res.task.id ? res.task : t))
      );
      showToast(
        `Extended time horizon by +${res.addedHours}h (total ${res.windowHours}h+).`
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : "Failed to extend task time horizon."
      );
    }
  }

  async function handleUpdateBudgetCap(nextCapUsd: number) {
    if (!selectedTask || !apiConnected) return;
    try {
      const res = await updateBudgetCap(selectedTask.id, nextCapUsd);
      setTasks((prev) =>
        prev.map((t) => (t.id === res.task.id ? res.task : t))
      );
      showToast(
        res.budget.hardCapTripped
          ? `Hard budget cap ($${res.budget.budgetCapUsd.toFixed(2)}) reached — verified 0 active workers.`
          : res.budget.warning80Active
            ? `Budget cap updated to $${res.budget.budgetCapUsd.toFixed(2)} (80% warning active).`
            : `Budget cap updated to $${res.budget.budgetCapUsd.toFixed(2)}.`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to update budget cap."
      );
    }
  }

  function handleVoicePrompt() {
    if (voiceListening && voicePanelMode !== "live_call") {
      setVoiceListening(false);
      return;
    }
    setVoicePanelMode(selectedTask?.pendingApproval ? "approval" : "goal");
    setVoiceListening(true);
  }

  function handleLiveCall() {
    if (voiceListening && voicePanelMode === "live_call") {
      setVoiceListening(false);
      return;
    }
    setVoicePanelMode("live_call");
    setVoiceListening(true);
  }

  async function handleVoicePartial(partialText: string) {
    if (!apiConnected) return null;
    try {
      return await sendPartialVoiceTranscript(partialText);
    } catch {
      return null;
    }
  }

  async function handleVoiceSubmit(input: {
    transcript: string;
    audioBase64?: string;
    mimeType?: string;
  }) {
    if (!apiConnected) {
      showToast("Control Plane API is offline — start `pnpm dev:api` to use Deepgram Voice.");
      return;
    }
    try {
      const res = await submitVoiceTranscript({
        taskId: selectedTask?.id,
        transcript: input.transcript,
        audioBase64: input.audioBase64,
        mimeType: input.mimeType,
        confirmToken: selectedTask?.pendingApproval?.confirmToken,
      });
      if (res.voiceStatus) setVoiceStatus(res.voiceStatus);
      if (res.task) {
        setTasks((prev) => {
          const exists = prev.some((t) => t.id === res.task!.id);
          return exists
            ? prev.map((t) => (t.id === res.task!.id ? res.task! : t))
            : [res.task!, ...prev];
        });
        setSelectedId(res.task.id);
      }
      showToast(res.message || "Deepgram Voice action completed.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Deepgram Voice request failed."
      );
    }
  }

  async function handleSaveCoreBrain(input: {
    provider: CoreBrainProvider;
    model: string;
    baseUrl?: string;
    thinkingEffort?: ThinkingEffort;
    apiKey?: string;
  }) {
    try {
      const res = await saveCoreBrainConfig(input);
      setBrainStatus(res.brainStatus);
      setWorkerStatus((prev) =>
        prev ? { ...prev, modelSettings: res.modelSettings } : prev
      );
      showToast(
        `Core Brain saved: ${res.coreBrain.provider} · ${res.coreBrain.model} (stored outside Sprite).`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to save Core Brain config."
      );
    }
  }

  async function handleSaveAdapterConfig(input: {
    engine?: WorkerCliEngine;
    model?: string;
    customModelId?: string;
    thinkingEffort?: ThinkingEffort;
    roleDefaults?: Partial<Record<ExecutiveRole, RoleDefaultAssignment>>;
  }) {
    try {
      const res = await saveAgentAdapterConfig(input);
      setWorkerStatus(res.workers);
      showToast(
        input.engine
          ? `Updated ${input.engine} model & thinking effort.`
          : "Updated executive role defaults."
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to update model settings."
      );
    }
  }

  async function handleDetectModels(engine: WorkerCliEngine) {
    try {
      const res = await detectSpriteModels(engine);
      if (res.modelSettings) {
        setWorkerStatus((prev) =>
          prev ? { ...prev, modelSettings: res.modelSettings } : prev
        );
      }
      showToast(
        `Detected ${res.models.length} models for ${engine} (${res.source}).`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : `Model detection failed for ${engine}.`
      );
    }
  }

  async function handleMintPrivateLaunchLink(engine: WorkerCliEngine) {
    try {
      const link = await mintPrivateAgentLaunchLink(engine);
      showToast(`Opened private owner-only ${engine} link (expires in 15m).`);
      return link;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to mint private Sprite link."
      );
      return null;
    }
  }

  async function handleSwapStepAssignment(
    taskId: string,
    stepId: string,
    patch: {
      engine?: WorkerCliEngine;
      model?: string;
      thinkingEffort?: ThinkingEffort;
    }
  ) {
    try {
      const res = await swapTaskStepAssignment(taskId, stepId, patch);
      setTasks((prev) =>
        prev.map((t) => (t.id === res.task.id ? res.task : t))
      );
      showToast("Updated ticket platform/model live.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to swap ticket assignment."
      );
    }
  }

  async function handleSwapWorkerAssignment(
    taskId: string,
    workerId: string,
    patch: {
      engine?: WorkerCliEngine;
      model?: string;
      thinkingEffort?: ThinkingEffort;
    }
  ) {
    try {
      const res = await swapTaskWorkerAssignment(taskId, workerId, patch);
      setTasks((prev) =>
        prev.map((t) => (t.id === res.task.id ? res.task : t))
      );
      showToast("Updated role assignment live.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to swap role assignment."
      );
    }
  }

  async function handleTestDesktopAlert() {
    const pending = selectedTask?.pendingApproval;
    const channel = await notifyApprovalFirewall({
      title: pending?.title || "Test Approval Firewall Alert",
      body: pending
        ? `${pending.snapshotId} armed · ${pending.plainSummary}`
        : "0 raw keys inside Fly.io Sprite · Native OS Approval Firewall alerts verified.",
      taskId: selectedTask?.id,
      estimatedCostUsd: pending?.estimatedCostUsd,
    });
    showToast(
      channel === "tauri"
        ? "Sent native OS Approval Firewall alert via Tauri v2 tray."
        : channel === "web"
          ? "Sent OS browser notification (Tauri v2 tray active in Desktop App)."
          : "Enable browser notifications or launch `pnpm dev:desktop` for Tauri v2 OS alerts."
    );
  }

  if (!initialLoadDone) {
    return (
      <div className="flex h-[100dvh] w-full flex-col items-center justify-center gap-3 bg-[var(--bg-app)] text-[var(--ink-primary)]">
        <AppLogoOrb size={52} />
        <p className="text-[13px] font-medium text-[var(--ink-secondary)]">
          Connecting to Infinite...
        </p>
      </div>
    );
  }

  if (authSession?.workosConfigured && !authSession.authenticated) {
    return (
      <WorkOSLoginGate
        onSignIn={(hint) => void handleWorkOSLogin(hint)}
        signingIn={authRedirecting}
        authError={authError}
        onDismissError={() => setAuthError(null)}
      />
    );
  }

  return (
    <div className="flex h-[100dvh] w-full flex-col-reverse overflow-hidden bg-[var(--bg-app)] text-[var(--ink-primary)] sm:flex-row">
      <MuseDock
        activeScreen={activeScreen}
        onSelectScreen={(screen) => selectScreen(screen)}
        hasPendingApproval={tasks.some((t) => Boolean(t.pendingApproval))}
        budgetWarning80={selectedBudgetWarning80}
        budgetHardStopped={selectedBudgetHardStopped}
        desktopRuntime={desktopRuntime}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenAvatarDrawer={() => {
          setAvatarDrawerOpen(true);
          if (apiConnected) {
            void trackTelemetryEvent("infinite_avatar_drawer_opened", {
              screen: activeScreen,
            }).then((t) => {
              if (t) setTelemetry(t);
            });
          }
        }}
        userInitials={
          authSession?.user
            ? `${authSession.user.firstName?.[0] || ""}${authSession.user.lastName?.[0] || ""}`.toUpperCase() ||
              undefined
            : undefined
        }
        workosLive={Boolean(
          authSession?.mode === "workos_live" && authSession?.authenticated
        )}
      />

      <main className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        {/* Honest Control Plane Disconnected Banner (zero silent fallback fakes) */}
        {initialLoadDone && !apiConnected && (
          <div
            role="alert"
            className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/12 px-5 py-2 text-[12.5px] text-amber-800 dark:text-amber-200"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                <strong>Control Plane API disconnected</strong> ({API_URL}). Start{" "}
                <code className="rounded bg-black/10 px-1.5 py-0.5 font-mono text-[11.5px]">
                  pnpm dev:api
                </code>{" "}
                to run real goals, Approval Firewall, and Fly.io Sprites.
              </span>
            </div>
            <button
              type="button"
              disabled={reconnecting}
              onClick={() => void handleReconnectClick()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-amber-600 px-3 py-1 text-[11.5px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              <RefreshCw
                className={`size-3 ${reconnecting ? "animate-spin" : ""}`}
              />
              {reconnecting ? "Reconnecting..." : "Reconnect"}
            </button>
          </div>
        )}

        {/* Dismissible First-Run Setup Guide for direct WebApp visitors */}
        {initialLoadDone &&
          apiConnected &&
          !setupGuideDismissed &&
          (!brainStatus?.ready || spriteStatus?.mode !== "live") && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-black/8 bg-black/[0.025] px-5 py-2.5 text-[12.5px] text-neutral-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-neutral-200">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-semibold text-neutral-900 dark:text-white">
                  Quick Setup:
                </span>
                <button
                  type="button"
                  onClick={() => selectScreen("agents")}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-white px-2.5 py-0.5 text-[11.5px] font-medium text-neutral-800 hover:bg-neutral-50 dark:border-white/15 dark:bg-white/10 dark:text-neutral-100"
                >
                  <span
                    className={`size-1.5 rounded-full ${
                      brainStatus?.ready ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                  />
                  {brainStatus?.ready
                    ? "1. AI Model Ready"
                    : "1. Connect AI Model & Key →"}
                </button>
                <button
                  type="button"
                  onClick={() => selectScreen("settings")}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-white px-2.5 py-0.5 text-[11.5px] font-medium text-neutral-800 hover:bg-neutral-50 dark:border-white/15 dark:bg-white/10 dark:text-neutral-100"
                >
                  <span
                    className={`size-1.5 rounded-full ${
                      spriteStatus?.mode === "live"
                        ? "bg-emerald-500"
                        : "bg-amber-500"
                    }`}
                  />
                  {spriteStatus?.mode === "live"
                    ? "2. Fly.io Sprite Live"
                    : "2. Connect Fly.io Sprite →"}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSetupGuideDismissed(true);
                  try {
                    window.localStorage.setItem(
                      "infinite.setupGuideDismissed",
                      "1"
                    );
                  } catch {
                    // ignore storage errors
                  }
                }}
                className="cursor-pointer rounded-full px-2 py-0.5 text-[11.5px] text-neutral-500 hover:bg-black/5 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-white/10 dark:hover:text-white"
                aria-label="Dismiss quick setup guide"
              >
                Dismiss
              </button>
            </div>
          )}

        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {activeScreen === "chat" && (
          <ChatView
            tasks={tasks}
            selectedTask={selectedTask}
            brainStatus={brainStatus}
            workerStatus={workerStatus}
            localProjects={localProjects}
            onSelectTask={(id) => setSelectedId(id)}
            onStartGoal={handleStartGoal}
            onSendMessage={handleSendChatMessage}
            onUpdateTaskMeta={handleUpdateTaskMeta}
            onSaveDefaultPlatforms={handleUpdateEnabledEngines}
            onDeleteTask={handleDeleteTask}
            onInspectProject={handleInspectProject}
            onDecideApproval={handleDecideApproval}
            onInstantCommand={handleInstantCommand}
            onOpenPreview={() => {
              if (selectedTask) setPreviewOpen(true);
            }}
            onOpenBudget={() => selectScreen("library")}
            onExtendHorizon={handleExtendHorizon}
            onMintPrivateLaunchLink={handleMintPrivateLaunchLink}
            onVoicePrompt={handleVoicePrompt}
            onLiveCall={handleLiveCall}
            voiceListening={voiceListening && voicePanelMode !== "live_call"}
            liveCallActive={voiceListening && voicePanelMode === "live_call"}
            submitting={submitting}
            streamingMessage={
              selectedTask && streamingMessage?.taskId === selectedTask.id
                ? streamingMessage
                : null
            }
          />
        )}

        {activeScreen === "goals" && (
          <GoalsView
            task={selectedTask}
            spriteStatus={spriteStatus}
            brainStatus={brainStatus}
            workerStatus={workerStatus}
            workerProgress={
              selectedTask
                ? workerProgress.filter((ev) => ev.taskId === selectedTask.id)
                : []
            }
            lessons={lessons}
            speedClocks={speedClocks}
            doctorReport={doctorReport}
            onOpenChat={() => selectScreen("chat")}
            onNewGoal={() => {
              selectScreen("chat");
              setTimeout(() => {
                document.getElementById("infinite-composer-input")?.focus();
              }, 80);
            }}
            onSaveCheckpoint={handleSaveCheckpoint}
            onRestoreCheckpoint={handleRestoreCheckpoint}
            onRecoverTask={handleRecoverTask}
            onExtendHorizon={handleExtendHorizon}
            onSwapStepAssignment={handleSwapStepAssignment}
            onSwapWorkerAssignment={handleSwapWorkerAssignment}
            onMintPrivateLaunchLink={handleMintPrivateLaunchLink}
            onRunDoctor={handleRunDoctor}
            onSavePlaybook={handleSavePlaybook}
            onDeletePlaybook={handleDeletePlaybook}
            onDeleteLesson={handleDeleteLesson}
          />
        )}

        {activeScreen === "agents" && (
          <AgentsModelsView
            brainStatus={brainStatus}
            workerStatus={workerStatus}
            onSaveCoreBrain={handleSaveCoreBrain}
            onUpdateEnabledEngines={handleUpdateEnabledEngines}
            onSaveAdapterConfig={handleSaveAdapterConfig}
            onDetectModels={handleDetectModels}
            onMintPrivateLaunchLink={handleMintPrivateLaunchLink}
          />
        )}

        {activeScreen === "approvals" && (
          <ApprovalsView
            task={selectedTask}
            history={mergedHistory}
            firewallStatus={firewallStatus}
            authSession={authSession}
            onWorkOSLogin={handleWorkOSLogin}
            onDecideApproval={handleDecideApproval}
            onTogglePolicy={handleToggleFirewallPolicy}
            onRevokeGrant={handleRevokeFirewallGrant}
            onOpenVoiceApproval={() => {
              setVoicePanelMode("approval");
              setVoiceListening(true);
            }}
          />
        )}

        {activeScreen === "library" && (
          <LibraryView
            task={selectedTask}
            memories={memories}
            memoryStatus={memoryStatus}
            boxStatus={boxStatus}
            onRefreshBoxToken={handleRefreshBoxToken}
            onHardStop={handleHardStop}
            onArchiveProofBundle={handleArchiveProofBundle}
            onUpdateBudgetCap={handleUpdateBudgetCap}
            onCreateMemory={handleCreateMemory}
            onUpdateMemory={handleUpdateMemory}
            onDeleteMemory={handleDeleteMemory}
            onRecallMemory={handleRecallMemory}
          />
        )}

        {activeScreen === "settings" && (
          <SettingsView
            profile={profile}
            spriteStatus={spriteStatus}
            boxStatus={boxStatus}
            onRefreshBoxToken={handleRefreshBoxToken}
            workerStatus={workerStatus}
            authSession={authSession}
            agentIdentity={agentIdentity}
            channelStatus={channelStatus}
            desktopRuntime={desktopRuntime}
            theme={theme}
            onToggleTheme={handleToggleTheme}
            onUpdateEnabledEngines={handleUpdateEnabledEngines}
            onUpdateProfile={(next) => {
              setProfile(next);
              showToast("Agent profile updated.");
            }}
            onSyncConnectors={handleSyncConnectors}
            onTestCheckpointRestore={handleTestCheckpointRestore}
            onWorkOSLogin={handleWorkOSLogin}
            onWorkOSLogout={handleWorkOSLogout}
            onChangePermission={handleChangePermission}
            onUpdateAgentIdentity={handleUpdateAgentIdentity}
            onRevokeAgentIdentity={handleRevokeAgentIdentity}
            onTestOtpFilter={handleTestOtpFilter}
            onMintGithubToken={handleMintGithubToken}
            onQueueXPost={handleQueueXPost}
            onToggleChannel={handleToggleChannel}
            onCreatePairingCode={handleCreatePairingCode}
            onClaimPairingCode={handleClaimPairingCode}
            onUnpairChannelTarget={handleUnpairChannelTarget}
            onTestChannelDispatch={handleTestChannelDispatch}
            onTestDesktopAlert={handleTestDesktopAlert}
          />
        )}
        </div>
      </main>

      {/* Muse-Style Tap-Avatar Activity, Permissions & PostHog Metrics Drawer */}
      <AvatarActivityDrawer
        open={avatarDrawerOpen}
        onClose={() => setAvatarDrawerOpen(false)}
        authSession={authSession}
        agentIdentity={agentIdentity}
        telemetry={telemetry}
        selectedTask={selectedTask}
        onChangePermission={handleChangePermission}
        onToggleOtpFilter={(enabled) =>
          handleUpdateAgentIdentity("agentmail", { filterOtpEmails: enabled })
        }
        onOpenSettings={() => selectScreen("settings")}
        onOpenLibrary={() => selectScreen("library")}
      />

      {/* Interactive Deepgram Voice Agent Live Call & Voice Approval Panel */}
      <VoiceAssistantBar
        open={voiceListening}
        mode={voicePanelMode}
        selectedTaskId={selectedTask?.id ?? null}
        apiConnected={apiConnected}
        hasPendingApproval={Boolean(selectedTask?.pendingApproval)}
        voiceStatus={voiceStatus}
        onClose={() => setVoiceListening(false)}
        onSelectTaskFromCall={(taskId) => setSelectedId(taskId)}
        onPartialTranscript={handleVoicePartial}
        onSubmitVoice={handleVoiceSubmit}
      />

      {/* Interactive Workspace Deliverable Preview Modal */}
      {previewOpen && selectedTask && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedTask.title} Live Preview`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-4"
          onClick={() => setPreviewOpen(false)}
        >
          <div
            className="relative max-h-[88dvh] w-full max-w-4xl overflow-y-auto rounded-[20px] border border-[var(--border-card)] bg-[var(--bg-card)] p-4 text-[var(--ink-primary)] shadow-2xl sm:rounded-[24px] sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-[16px] font-semibold text-[var(--ink-primary)] sm:text-[17px]">
                  {selectedTask.title} — Live Sprite Preview
                </h2>
                <p className="truncate text-[12px] text-[var(--ink-secondary)] sm:text-[12.5px]">
                  {selectedTask.qualityReports?.[0]
                    ? `NOCA Quality Gate: ${selectedTask.qualityReports[0].status} (${selectedTask.qualityReports[0].finalScore}/100)`
                    : `${selectedTask.spriteName} · ${selectedTask.checkpoints.length} snapshots`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close preview"
                className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
              >
                <X className="size-4" />
              </button>
            </div>
            <LivePreviewCanvas
              task={selectedTask}
              onRestore={handleRestoreCheckpoint}
            />
          </div>
        </div>
      )}

      {/* Subtle Toast Feedback (sits above composer & mobile dock, never overlaps input) */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-[72px] left-3 right-3 z-50 truncate rounded-full border border-[var(--border-subtle)] bg-[var(--ink-primary)] px-4 py-2 text-[12.5px] font-medium text-[var(--bg-app)] shadow-lg sm:bottom-[86px] sm:left-auto sm:right-5 sm:max-w-[380px]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
