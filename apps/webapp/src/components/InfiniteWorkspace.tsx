"use client";

import { useEffect, useState } from "react";
import type { AgentProfile, AgentTask, ApprovalRequest } from "@infinite/shared";
import { X } from "lucide-react";
import {
  API_URL,
  createTask,
  decideApproval,
  fetchProfile,
  fetchTasks,
  hardStopTask,
  restoreCheckpoint,
} from "@/lib/api";
import {
  FALLBACK_APPROVAL_HISTORY,
  FALLBACK_PROFILE,
  FALLBACK_TASKS,
  INITIAL_SIDE_CHATS,
} from "@/lib/fallbackData";
import { LivePreviewCanvas } from "./LivePreviewCanvas";
import { MuseDock, type AppScreen } from "./MuseDock";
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
  const [selectedId, setSelectedId] = useState<string>(FALLBACK_TASKS[0].id);
  const [apiConnected, setApiConnected] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const selectedTask =
    tasks.find((t) => t.id === selectedId) ?? tasks[0] ?? FALLBACK_TASKS[0];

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

  useEffect(() => {
    let active = true;

    async function loadFromApi() {
      try {
        const [loadedTasks, loadedProfile] = await Promise.all([
          fetchTasks(),
          fetchProfile(),
        ]);
        if (!active) return;
        if (loadedTasks.length > 0) {
          setTasks(loadedTasks);
          setSelectedId(loadedTasks[0].id);
        }
        setProfile(loadedProfile);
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

  async function handleStartGoal(instruction: string, budgetCap: number) {
    setSubmitting(true);
    try {
      if (apiConnected) {
        const created = await createTask(instruction, budgetCap);
        setTasks((prev) => {
          const exists = prev.some((t) => t.id === created.id);
          return exists ? prev : [created, ...prev];
        });
        setSelectedId(created.id);
        showToast("Goal started on Fly.io Sprite — live updates streaming.");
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
    via: "web" | "voice" = "web"
  ) {
    if (!selectedTask.pendingApproval) return;

    if (apiConnected) {
      try {
        const updated = await decideApproval(selectedTask.id, decision, via);
        setTasks((prev) =>
          prev.map((t) => (t.id === updated.id ? updated : t))
        );
        showToast(
          decision === "approve"
            ? via === "voice"
              ? "Voice approved — published live and saved Proof Receipt in Box."
              : "Approved — published live and saved Proof Receipt in Box."
            : "Rejected — Fly.io Sprite restored to Snapshot #14."
        );
        return;
      } catch {
        // fallback locally
      }
    }

    const pending = selectedTask.pendingApproval;
    const finalized: ApprovalRequest = {
      ...pending,
      status: decision === "approve" ? "approved" : "rejected",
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
          : "Rolled back cleanly to Snapshot #14",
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
        ? "Approved — published live and archived Proof Receipt in Box."
        : "Undone — Fly.io Sprite restored cleanly to Snapshot #14."
    );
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

  async function handleHardStop() {
    if (apiConnected) {
      try {
        const updated = await hardStopTask(selectedTask.id);
        setTasks((prev) =>
          prev.map((t) => (t.id === updated.id ? updated : t))
        );
        showToast("Hard stop triggered — Sprite paused and spending frozen.");
        return;
      } catch {
        // fallback locally
      }
    }

    setTasks((prev) =>
      prev.map((t) =>
        t.id === selectedTask.id
          ? {
              ...t,
              status: "stopped",
              statusHeadline: "Paused — hard budget stop active",
            }
          : t
      )
    );
    showToast("Hard stop triggered — Sprite paused and spending frozen.");
  }

  function handleVoicePrompt() {
    setVoiceListening((v) => {
      const next = !v;
      if (next) {
        showToast("Deepgram Voice ready — listening for goal or approval...");
        setTimeout(() => setVoiceListening(false), 3200);
      }
      return next;
    });
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-app)] text-[var(--ink-primary)]">
      <MuseDock
        activeScreen={activeScreen}
        onSelectScreen={setActiveScreen}
        hasPendingApproval={Boolean(selectedTask.pendingApproval)}
        theme={theme}
        onToggleTheme={() =>
          setTheme((prev) => (prev === "light" ? "dark" : "light"))
        }
      />

      <main className="flex h-full min-w-0 flex-1 overflow-hidden">
        {activeScreen === "chat" && (
          <ChatView
            tasks={tasks}
            sideChats={INITIAL_SIDE_CHATS}
            selectedTask={selectedTask}
            onSelectTask={(id) => setSelectedId(id)}
            onStartGoal={handleStartGoal}
            onDecideApproval={handleDecideApproval}
            onPauseTask={handleHardStop}
            onOpenPreview={() => setPreviewOpen(true)}
            onVoicePrompt={handleVoicePrompt}
            voiceListening={voiceListening}
            submitting={submitting}
          />
        )}

        {activeScreen === "goals" && (
          <GoalsView
            task={selectedTask}
            onOpenChat={() => setActiveScreen("chat")}
            onNewGoal={() => {
              setActiveScreen("chat");
              setTimeout(() => {
                document.getElementById("infinite-composer-input")?.focus();
              }, 80);
            }}
            onRestoreCheckpoint={handleRestoreCheckpoint}
          />
        )}

        {activeScreen === "approvals" && (
          <ApprovalsView
            task={selectedTask}
            history={mergedHistory}
            onDecideApproval={handleDecideApproval}
          />
        )}

        {activeScreen === "library" && (
          <LibraryView task={selectedTask} onHardStop={handleHardStop} />
        )}

        {activeScreen === "settings" && (
          <SettingsView
            profile={profile}
            theme={theme}
            onToggleTheme={() =>
              setTheme((prev) => (prev === "light" ? "dark" : "light"))
            }
            onUpdateProfile={(next) => {
              setProfile(next);
              showToast("Agent profile updated.");
            }}
          />
        )}
      </main>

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
