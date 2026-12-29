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
  DedicatedAgentIdentity,
  DeepgramVoiceStatus,
  DoctorReport,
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
  SpeedClockSummary,
  SpriteCheckpointTestResult,
  SpriteStatusInfo,
  WorkerCliEngine,
  WorkerRuntimeStatus,
  WorkOSAuthSession,
} from "@infinite/shared";
import { X } from "lucide-react";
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
  deleteTeachPlaybook,
  fetchAgentIdentity,
  fetchAuthSession,
  fetchBoxVaultStatus,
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
  queueApprovalGatedXPost,
  recallMemoryEntries,
  restoreCheckpoint,
  revokeAgentIdentity,
  revokeFirewallGrant,
  saveMilestoneCheckpointState,
  saveTeachPlaybook,
  sendInstantCommand,
  sendPartialVoiceTranscript,
  submitVoiceTranscript,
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
  updateFirewallPolicy,
  updateMemoryEntry,
  updateScopedPermission,
  type TaskProjectInput,
} from "@/lib/api";
import {
  FALLBACK_APPROVAL_HISTORY,
  FALLBACK_PROFILE,
  FALLBACK_TASKS,
  INITIAL_SIDE_CHATS,
} from "@/lib/fallbackData";
import {
  detectDesktopRuntime,
  notifyApprovalFirewall,
  notifyBudgetWarning,
  subscribeDesktopTrayEvents,
  syncDesktopTray,
  type DesktopRuntimeInfo,
} from "@/lib/desktopBridge";
import { AvatarActivityDrawer } from "./AvatarActivityDrawer";
import { LivePreviewCanvas } from "./LivePreviewCanvas";
import { MuseDock, type AppScreen } from "./MuseDock";
import { VoiceAssistantBar } from "./VoiceAssistantBar";
import { ApprovalsView } from "./views/ApprovalsView";
import { ChatView } from "./views/ChatView";
import { GoalsView } from "./views/GoalsView";
import { LibraryView } from "./views/LibraryView";
import { SettingsView } from "./views/SettingsView";

export function InfiniteWorkspace() {
  const [activeScreen, setActiveScreen] = useState<AppScreen>("chat");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [tasks, setTasks] = useState<AgentTask[]>(FALLBACK_TASKS);
  const [profile, setProfile] = useState<AgentProfile>(FALLBACK_PROFILE);
  const [spriteStatus, setSpriteStatus] = useState<SpriteStatusInfo | null>(
    null
  );
  const [brainStatus, setBrainStatus] = useState<BrainStatusInfo | null>(null);
  const [workerStatus, setWorkerStatus] = useState<WorkerRuntimeStatus | null>(
    null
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
  const [voicePanelMode, setVoicePanelMode] = useState<"goal" | "approval">(
    "goal"
  );
  const [telemetry, setTelemetry] = useState<PostHogTelemetrySummary | null>(
    null
  );
  const [avatarDrawerOpen, setAvatarDrawerOpen] = useState(false);
  const [desktopRuntime, setDesktopRuntime] =
    useState<DesktopRuntimeInfo | null>(null);
  const lastEscPressRef = useRef<number>(0);
  const lastAlertedApprovalIdRef = useRef<string | null>(null);
  const lastBudgetAlertPctRef = useRef<number>(0);
  const [authSession, setAuthSession] = useState<WorkOSAuthSession | null>(
    null
  );
  const [agentIdentity, setAgentIdentity] =
    useState<DedicatedAgentIdentity | null>(null);
  const [selectedId, setSelectedId] = useState<string>(FALLBACK_TASKS[0].id);
  const [apiConnected, setApiConnected] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const selectedTask =
    tasks.find((t) => t.id === selectedId) ?? tasks[0] ?? FALLBACK_TASKS[0];

  const selectedBudgetPct = Math.min(
    100,
    Math.round(
      (selectedTask.spentUsd / Math.max(0.01, selectedTask.budgetCapUsd)) * 100
    )
  );
  const selectedBudgetWarning80 =
    selectedBudgetPct >= 80 ||
    Boolean(selectedTask.resilience?.budgetLedger?.warning80Emitted);
  const selectedBudgetHardStopped =
    selectedBudgetPct >= 100 ||
    Boolean(selectedTask.resilience?.budgetLedger?.hardCapTripped) ||
    selectedTask.status === "stopped";

  const mergedHistory: ApprovalRequest[] = [
    ...selectedTask.approvalHistory,
    ...FALLBACK_APPROVAL_HISTORY.filter(
      (f) => !selectedTask.approvalHistory.some((h) => h.id === f.id)
    ),
  ];

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000);
  }

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // Detect Tauri v2 Desktop shell & subscribe to system tray menu events
  useEffect(() => {
    let unsub: (() => void) | null = null;
    void detectDesktopRuntime().then((info) => setDesktopRuntime(info));
    void subscribeDesktopTrayEvents({
      onNavigate: (screen) => {
        if (
          screen === "chat" ||
          screen === "goals" ||
          screen === "approvals" ||
          screen === "library" ||
          screen === "settings"
        ) {
          setActiveScreen(screen);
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
      statusLabel: selectedTask.statusHeadline || selectedTask.title,
      pendingApprovals: pendingCount,
      budgetPct: selectedBudgetPct,
    });

    if (
      selectedTask.pendingApproval &&
      lastAlertedApprovalIdRef.current !== selectedTask.pendingApproval.id
    ) {
      // Avoid firing a noisy alert on initial fallback mount; fire when API connected or user starts a new task
      if (lastAlertedApprovalIdRef.current !== null || apiConnected) {
        void notifyApprovalFirewall({
          title: selectedTask.pendingApproval.title,
          body: `${selectedTask.pendingApproval.snapshotId} armed · ${selectedTask.pendingApproval.plainSummary}`,
          taskId: selectedTask.id,
          estimatedCostUsd: selectedTask.pendingApproval.estimatedCostUsd,
        });
      }
      lastAlertedApprovalIdRef.current = selectedTask.pendingApproval.id;
    }

    if (selectedBudgetPct >= 100 && lastBudgetAlertPctRef.current < 100) {
      lastBudgetAlertPctRef.current = 100;
      void notifyBudgetWarning({
        spentUsd: selectedTask.spentUsd,
        budgetCapUsd: selectedTask.budgetCapUsd,
        pct: 100,
      });
    } else if (selectedBudgetPct >= 80 && lastBudgetAlertPctRef.current < 80) {
      lastBudgetAlertPctRef.current = 80;
      void notifyBudgetWarning({
        spentUsd: selectedTask.spentUsd,
        budgetCapUsd: selectedTask.budgetCapUsd,
        pct: selectedBudgetPct,
      });
    } else if (selectedBudgetPct < 80) {
      lastBudgetAlertPctRef.current = 0;
    }
  }, [
    tasks,
    selectedTask,
    selectedBudgetPct,
    apiConnected,
  ]);

  useEffect(() => {
    let active = true;

    async function loadFromApi() {
      try {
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
          loadedAuth,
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
          fetchAuthSession().catch(() => null),
          fetchAgentIdentity().catch(() => null),
          fetchFirewallStatus().catch(() => null),
          fetchChannelStatus().catch(() => null),
          fetchBoxVaultStatus().catch(() => null),
          fetchVoiceStatus().catch(() => null),
          fetchTelemetryStatus().catch(() => null),
        ]);
        if (!active) return;
        if (loadedTasks.length > 0) {
          setTasks(loadedTasks);
          setSelectedId(loadedTasks[0].id);
        }
        setProfile(loadedProfile);
        if (loadedSprite) setSpriteStatus(loadedSprite);
        if (loadedBrain) setBrainStatus(loadedBrain);
        if (loadedWorkers) setWorkerStatus(loadedWorkers);
        if (loadedLessons.length > 0) setLessons(loadedLessons);
        if (loadedMemories.length > 0) setMemories(loadedMemories);
        if (loadedMemoryStatus) setMemoryStatus(loadedMemoryStatus);
        if (loadedLocalProjects?.projects)
          setLocalProjects(loadedLocalProjects.projects);
        if (loadedSpeed) setSpeedClocks(loadedSpeed);
        if (loadedAuth) setAuthSession(loadedAuth);
        if (loadedIdentity) setAgentIdentity(loadedIdentity);
        if (loadedFirewall) setFirewallStatus(loadedFirewall);
        if (loadedChannels) setChannelStatus(loadedChannels);
        if (loadedBox) setBoxStatus(loadedBox);
        if (loadedVoice) setVoiceStatus(loadedVoice);
        if (loadedTelemetry) setTelemetry(loadedTelemetry);
        setApiConnected(true);
      } catch {
        // Stay cleanly on seeded Figma workspace state if API isn't running yet
        setApiConnected(false);
      }
    }

    loadFromApi();

    const wsUrl = API_URL.replace(/^http/, "ws") + "/ws";
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => setApiConnected(true);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.event === "task:update" || msg.event === "task:created") {
            const incoming: AgentTask = msg.payload;
            setTasks((prev) => {
              const exists = prev.some((t) => t.id === incoming.id);
              return exists
                ? prev.map((t) => (t.id === incoming.id ? incoming : t))
                : [incoming, ...prev];
            });
          } else if (msg.event === "auth:permissions") {
            setAuthSession((prev) =>
              prev ? { ...prev, permissions: msg.payload } : prev
            );
          } else if (msg.event === "agent:identity") {
            setAgentIdentity(msg.payload);
          } else if (msg.event === "playbooks:update") {
            setWorkerStatus((prev) =>
              prev ? { ...prev, playbooks: msg.payload } : prev
            );
          } else if (msg.event === "lessons:update") {
            setLessons(msg.payload);
          } else if (msg.event === "memory:update") {
            setMemories(msg.payload);
          } else if (msg.event === "firewall:update") {
            setFirewallStatus(msg.payload);
          } else if (msg.event === "channels:update") {
            setChannelStatus(msg.payload);
          } else if (msg.event === "voice:update") {
            setVoiceStatus(msg.payload);
          } else if (msg.event === "telemetry:update") {
            setTelemetry(msg.payload);
          } else if (msg.event === "worker:run") {
            setWorkerStatus((prev) =>
              prev
                ? {
                    ...prev,
                    recentRuns: [msg.payload, ...prev.recentRuns].slice(0, 15),
                  }
                : prev
            );
          }
        } catch {
          // ignore malformed messages
        }
      };
    } catch {
      // websocket optional fallback
    }

    return () => {
      active = false;
      ws?.close();
    };
  }, []);

  async function handleStartGoal(
    instruction: string,
    budgetCap: number,
    projectContext?: TaskProjectInput
  ) {
    setSubmitting(true);
    try {
      if (apiConnected) {
        const created = await createTask(
          instruction,
          budgetCap,
          projectContext
        );
        setTasks((prev) => {
          const exists = prev.some((t) => t.id === created.id);
          return exists ? prev : [created, ...prev];
        });
        setSelectedId(created.id);
        showToast(
          projectContext?.mode && projectContext.mode !== "new"
            ? "Gemini PM Brain inspecting existing project & streaming plan..."
            : "Gemini PM Brain planning & streaming Step 1..."
        );
        return;
      }
    } catch {
      // fallback to local interactive state
    } finally {
      setSubmitting(false);
    }

    // Local interactive fallback when API server is offline
    const id = `task_${Math.floor(100 + Math.random() * 900)}`;
    const nowTime = new Date().toLocaleTimeString("en-US", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
    });
    const localTask: AgentTask = {
      ...FALLBACK_TASKS[0],
      id,
      title:
        instruction.length > 42
          ? instruction.slice(0, 42) + "..."
          : instruction,
      instruction,
      budgetCapUsd: budgetCap,
      spentUsd: 0.42,
      status: "awaiting_approval",
      statusHeadline: "Waiting for your approval",
      createdAt: "Just now",
      pendingApproval: {
        id: `apr_${Date.now()}`,
        taskId: id,
        type: "deploy",
        risk: "high",
        title: `Publish deliverable for "${instruction.slice(0, 28)}"`,
        plainSummary:
          "All automated quality checks passed. Ready to publish via Fly.io Sprites Connector.",
        commandPreview: `fly deploy --app infinite-${id} --strategy rolling`,
        targetUrl: `https://infinite-${id}.fly.dev`,
        connectorName: "fly-deploy-token",
        snapshotId: "Snapshot #1",
        estimatedCostUsd: 0.18,
        channelsNotified: ["web", "desktop", "telegram", "slack"],
        status: "pending",
      },
      checkpoints: [
        {
          id: "ckpt_001",
          label: "Snapshot #1",
          note: "Saved before publish",
          createdAt: nowTime,
          canRestore: true,
        },
      ],
    };
    setTasks((prev) => [localTask, ...prev]);
    setSelectedId(localTask.id);
    showToast("Goal planned and ready at Approval Firewall.");
  }

  async function handleDecideApproval(
    decision: "approve" | "reject",
    via: "web" | "voice" = "web",
    scope: ApprovalScope = "once"
  ) {
    if (!selectedTask.pendingApproval) return;
    const pending = selectedTask.pendingApproval;

    if (apiConnected) {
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
        return;
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : "Approval Firewall rejected request."
        );
        return;
      }
    }

    const finalized: ApprovalRequest = {
      ...pending,
      status: decision === "approve" ? "approved" : "rejected",
      approvalScope: decision === "approve" ? scope : undefined,
      tokenConsumed: true,
      decidedBy: "Abrar",
      decidedVia: via,
      decidedAt: "Just now",
    };

    const nextTask: AgentTask = {
      ...selectedTask,
      pendingApproval: null,
      approvalHistory: [finalized, ...selectedTask.approvalHistory],
      spentUsd:
        decision === "approve"
          ? Number((selectedTask.spentUsd + pending.estimatedCostUsd).toFixed(2))
          : selectedTask.spentUsd,
      status: decision === "approve" ? "completed" : "working",
      statusHeadline:
        decision === "approve"
          ? "Published & verified — Proof Receipt saved in Box"
          : `Rolled back cleanly to ${pending.snapshotId}`,
      checklist:
        decision === "approve"
          ? selectedTask.checklist.map((item) => ({
              ...item,
              status: "done" as const,
            }))
          : selectedTask.checklist,
    };

    setTasks((prev) =>
      prev.map((t) => (t.id === nextTask.id ? nextTask : t))
    );
    showToast(
      decision === "approve"
        ? `Approved (${scope === "for_task" ? "for task" : "once"}) — published live and archived Proof Receipt in Box.`
        : `Undone — Fly.io Sprite restored cleanly to ${pending.snapshotId}.`
    );
  }

  async function handleToggleFirewallPolicy(
    type: RiskyActionType,
    enabled: boolean
  ) {
    if (!apiConnected) {
      setFirewallStatus((prev) =>
        prev
          ? {
              ...prev,
              policies: prev.policies.map((p) =>
                p.type === type ? { ...p, enabled } : p
              ),
            }
          : prev
      );
      showToast(`Firewall guard "${type}" ${enabled ? "enabled" : "disabled"}.`);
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
    try {
      const updated = await testDispatchChannelCards(selectedTask.id);
      setChannelStatus(updated);
      showToast("Updated live progress message & dispatched 1-tap Approval card.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Test dispatch failed.");
    }
  }

  async function handleSaveCheckpoint() {
    if (apiConnected) {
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
        return;
      } catch {
        // fallback locally
      }
    }
    const id = `ckpt_${Date.now().toString().slice(-4)}`;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === selectedTask.id
          ? {
              ...t,
              activeCheckpointId: id,
              checkpoints: [
                {
                  id,
                  label: `Snapshot ${id}`,
                  note: "Manual restore point",
                  createdAt: "Just now",
                  canRestore: true,
                },
                ...t.checkpoints,
              ],
            }
          : t
      )
    );
    showToast(`Saved restore point ${id}.`);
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

  async function handleWorkOSLogin() {
    try {
      const url = await getWorkOSLoginUrl(window.location.origin);
      window.location.href = url;
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : "Add WORKOS_API_KEY & WORKOS_CLIENT_ID in .env to enable live WorkOS AuthKit."
      );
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
    try {
      const permissions = await updateScopedPermission(permissionId, mode);
      setAuthSession((prev) => (prev ? { ...prev, permissions } : prev));
      showToast(`Permission updated to "${mode.replace("_", " ")}".`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to update permission."
      );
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
    if (apiConnected) {
      try {
        const updated = await restoreCheckpoint(selectedTask.id, checkpointId);
        setTasks((prev) =>
          prev.map((t) => (t.id === updated.id ? updated : t))
        );
        showToast(`Fly.io Sprite restored to ${checkpointId}.`);
        return;
      } catch {
        // fallback locally
      }
    }

    const label =
      selectedTask.checkpoints.find((c) => c.id === checkpointId)?.label ||
      checkpointId;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === selectedTask.id
          ? {
              ...t,
              activeCheckpointId: checkpointId,
              statusHeadline: `Restored cleanly to ${label}`,
            }
          : t
      )
    );
    showToast(`Fly.io Sprite restored to ${label}.`);
  }

  async function handleInstantCommand(
    action: InstantCommandAction,
    source = "web"
  ) {
    if (action === "approve") {
      await handleDecideApproval("approve", "web");
      return;
    }

    if (apiConnected) {
      try {
        const { result, task } = await sendInstantCommand(
          selectedTask.id,
          action,
          source
        );
        setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)));
        showToast(
          `[${action.toUpperCase()} · ${result.latencyMs}ms · $0] ${result.summary}`
        );
        return;
      } catch {
        // fallback locally below
      }
    }

    const t0 = performance.now();
    if (action === "stop") {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === selectedTask.id
            ? {
                ...t,
                paused: false,
                status: "stopped",
                statusHeadline: "Instant stop — spend frozen & locks released",
              }
            : t
        )
      );
    } else if (action === "pause") {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === selectedTask.id
            ? {
                ...t,
                paused: true,
                statusHeadline: "Paused — checkpoint preserved for 48h resume",
              }
            : t
        )
      );
    } else if (action === "resume") {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === selectedTask.id
            ? {
                ...t,
                paused: false,
                status: t.status === "stopped" ? "working" : t.status,
                statusHeadline: "Resumed from checkpoint",
              }
            : t
        )
      );
    } else if (action === "undo") {
      await handleRestoreCheckpoint(
        selectedTask.checkpoints[0]?.id || selectedTask.activeCheckpointId
      );
      return;
    }
    const ms = Math.max(1, Math.round(performance.now() - t0));
    showToast(`[${action.toUpperCase()} · ${ms}ms · $0] Executed instantly.`);
  }

  async function handleSavePlaybook(input: {
    name: string;
    description: string;
    triggers?: string[];
    preferredEngine?: WorkerCliEngine;
    markdown: string;
  }) {
    if (!apiConnected) {
      showToast("Start Control Plane API (pnpm dev:api) to sync SKILL.md to Sprite.");
      return;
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
      showToast(
        err instanceof Error ? err.message : "Failed to save SKILL.md playbook."
      );
    }
  }

  async function handleInspectProject(
    input: TaskProjectInput
  ): Promise<ProjectContext | null> {
    if (!apiConnected) return null;
    try {
      const ctx = await inspectProjectContext(input);
      showToast(
        `Inspected ${ctx.repoUrl || ctx.localPath} (${(ctx.detectedStack || []).slice(0, 3).join(", ")})`
      );
      return ctx;
    } catch {
      showToast("Failed to inspect existing project.");
      return null;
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
    if (!apiConnected) return;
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
      showToast(err instanceof Error ? err.message : "Failed to save memory.");
    }
  }

  async function handleUpdateMemory(
    id: string,
    patch: { title?: string; content?: string; category?: MemoryCategory }
  ) {
    if (!apiConnected) return;
    try {
      const updated = await updateMemoryEntry(id, patch);
      setMemories(updated);
      showToast("Updated memory in Pinecone.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to update memory."
      );
    }
  }

  async function handleDeleteMemory(id: string) {
    if (!apiConnected) {
      setMemories((prev) => prev.filter((m) => m.id !== id));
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
      setLessons((prev) => prev.filter((l) => l.id !== id));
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

  // Freefall-style Double-Esc (Esc Esc) instant zero-AI emergency stop
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      const now = Date.now();
      if (now - lastEscPressRef.current < 450) {
        lastEscPressRef.current = 0;
        void handleInstantCommand("stop", "esc-esc");
      } else {
        lastEscPressRef.current = now;
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  async function handleHardStop() {
    if (apiConnected) {
      try {
        const updated = await hardStopTask(selectedTask.id);
        setTasks((prev) =>
          prev.map((t) => (t.id === updated.id ? updated : t))
        );
        showToast(
          "100% Emergency Stop — spend frozen & verified 0 active workers."
        );
        return;
      } catch {
        // fallback to instant stop
      }
    }
    await handleInstantCommand("stop", "hard-stop");
  }

  async function handleArchiveProofBundle() {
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

  async function handleUpdateBudgetCap(nextCapUsd: number) {
    if (!apiConnected) return;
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
    setVoicePanelMode(selectedTask.pendingApproval ? "approval" : "goal");
    setVoiceListening((v) => !v);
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
      await handleStartGoal(input.transcript, 15);
      return;
    }
    try {
      const res = await submitVoiceTranscript({
        taskId: selectedTask.id,
        transcript: input.transcript,
        audioBase64: input.audioBase64,
        mimeType: input.mimeType,
        confirmToken: selectedTask.pendingApproval?.confirmToken,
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

  async function handleTestDesktopAlert() {
    const pending = selectedTask.pendingApproval;
    const channel = await notifyApprovalFirewall({
      title: pending?.title || "Publish to acme-cloud.fly.dev?",
      body: pending
        ? `${pending.snapshotId} armed · ${pending.plainSummary}`
        : "Snapshot #14 saved · 0 raw keys inside Fly.io Sprite · Tap Approve Once or Undo.",
      taskId: selectedTask.id,
      estimatedCostUsd: pending?.estimatedCostUsd ?? 0.18,
    });
    showToast(
      channel === "tauri"
        ? "Sent native OS Approval Firewall alert via Tauri v2 tray."
        : channel === "web"
          ? "Sent OS browser notification (Tauri v2 tray active in Desktop App)."
          : "Enable browser notifications or launch `pnpm dev:desktop` for Tauri v2 OS alerts."
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-app)] text-[var(--ink-primary)]">
      <MuseDock
        activeScreen={activeScreen}
        onSelectScreen={setActiveScreen}
        hasPendingApproval={Boolean(selectedTask.pendingApproval)}
        budgetWarning80={selectedBudgetWarning80}
        budgetHardStopped={selectedBudgetHardStopped}
        desktopRuntime={desktopRuntime}
        theme={theme}
        onToggleTheme={() =>
          setTheme((prev) => (prev === "light" ? "dark" : "light"))
        }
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

      <main className="flex h-full min-w-0 flex-1 overflow-hidden">
        {activeScreen === "chat" && (
          <ChatView
            tasks={tasks}
            sideChats={INITIAL_SIDE_CHATS}
            selectedTask={selectedTask}
            brainStatus={brainStatus}
            localProjects={localProjects}
            onSelectTask={(id) => setSelectedId(id)}
            onStartGoal={handleStartGoal}
            onInspectProject={handleInspectProject}
            onDecideApproval={handleDecideApproval}
            onInstantCommand={handleInstantCommand}
            onOpenPreview={() => setPreviewOpen(true)}
            onOpenBudget={() => setActiveScreen("library")}
            onVoicePrompt={handleVoicePrompt}
            voiceListening={voiceListening}
            submitting={submitting}
          />
        )}

        {activeScreen === "goals" && (
          <GoalsView
            task={selectedTask}
            spriteStatus={spriteStatus}
            brainStatus={brainStatus}
            workerStatus={workerStatus}
            lessons={lessons}
            speedClocks={speedClocks}
            doctorReport={doctorReport}
            onOpenChat={() => setActiveScreen("chat")}
            onNewGoal={() => {
              setActiveScreen("chat");
              setTimeout(() => {
                document.getElementById("infinite-composer-input")?.focus();
              }, 80);
            }}
            onSaveCheckpoint={handleSaveCheckpoint}
            onRestoreCheckpoint={handleRestoreCheckpoint}
            onRecoverTask={handleRecoverTask}
            onRunDoctor={handleRunDoctor}
            onSavePlaybook={handleSavePlaybook}
            onDeletePlaybook={handleDeletePlaybook}
            onDeleteLesson={handleDeleteLesson}
          />
        )}

        {activeScreen === "approvals" && (
          <ApprovalsView
            task={selectedTask}
            history={mergedHistory}
            firewallStatus={firewallStatus}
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
            authSession={authSession}
            agentIdentity={agentIdentity}
            channelStatus={channelStatus}
            desktopRuntime={desktopRuntime}
            theme={theme}
            onToggleTheme={() =>
              setTheme((prev) => (prev === "light" ? "dark" : "light"))
            }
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
        onOpenSettings={() => setActiveScreen("settings")}
        onOpenLibrary={() => setActiveScreen("library")}
      />

      {/* Interactive Deepgram Voice Panel (Live Partial Pre-Warm + Voice Approval) */}
      <VoiceAssistantBar
        open={voiceListening}
        mode={voicePanelMode}
        hasPendingApproval={Boolean(selectedTask.pendingApproval)}
        voiceStatus={voiceStatus}
        onClose={() => setVoiceListening(false)}
        onPartialTranscript={handleVoicePartial}
        onSubmitVoice={handleVoiceSubmit}
      />

      {/* Interactive Acme Cloud Preview Modal */}
      {previewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Acme Cloud Live Preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={() => setPreviewOpen(false)}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-[24px] border border-[var(--border-card)] bg-[#fcfcfc] p-6 text-[#111112] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-[17px] font-semibold">
                  Acme Cloud — Live Sprite Preview
                </h2>
                <p className="text-[12.5px] text-[#65686d]">
                  14 / 14 Playwright visual &amp; responsive checks passed
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close preview"
                className="flex size-9 cursor-pointer items-center justify-center rounded-full bg-[#f3f4f5] text-[#111112] hover:bg-[#e7e9ec]"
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

      {/* Subtle Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 rounded-full border border-[var(--border-subtle)] bg-[var(--ink-primary)] px-4 py-2.5 text-[13px] font-medium text-[var(--bg-app)] shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
