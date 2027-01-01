import type {
  AgentProfile,
  AgentTask,
  ProjectContext,
  TaskAgentPreferences,
  TaskTimeWindowOption,
} from "@infinite/shared";
import { resolveTimeBudgetForTask } from "./resilience/stateStore.js";
import {
  canScopeInheritServerEnv,
  getCurrentUserScope,
  getCurrentUserScopeContext,
  type UserScopeContext,
} from "./workers/modelConfig.js";
import { spriteRuntime } from "./sprites/service.js";

const now = () =>
  new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

export const profile: AgentProfile = {
  name: "Infinite",
  email: process.env.AGENTMAIL_ADDRESS || "infinite@agentmail.to",
  domain: process.env.INFINITE_DOMAIN || "infinite.local",
  authProvider: "WorkOS",
  channels: {
    telegram: { connected: false, handle: "Not paired" },
    slack: { connected: false, channel: "Not paired" },
    desktopTray: { connected: false, platform: "Desktop App" },
  },
  connectors: [
    {
      name: "Fly.io Deploy",
      scope: "Production deploy",
      requiresApproval: true,
      keysOutsideSprite: true,
    },
    {
      name: "Box Proof Vault",
      scope: "Archive receipts & screenshots",
      requiresApproval: false,
      keysOutsideSprite: true,
    },
    {
      name: "Pinecone Memory",
      scope: "48h task recall",
      requiresApproval: false,
      keysOutsideSprite: true,
    },
    {
      name: "Deepgram Voice",
      scope: "Voice instructions & approval",
      requiresApproval: false,
      keysOutsideSprite: true,
    },
    {
      name: "WorkOS Auth",
      scope: "Identity & scoped permissions",
      requiresApproval: false,
      keysOutsideSprite: true,
    },
    {
      name: "PostHog",
      scope: "Quality & speed metrics",
      requiresApproval: false,
      keysOutsideSprite: true,
    },
  ],
};

// Starts 100% fresh — zero pre-seeded demo tasks or fake chats.
export const tasks: AgentTask[] = [];

export function getTaskOwnerScope(task: AgentTask): string {
  const raw = typeof task.ownerScope === "string" ? task.ownerScope.trim() : "";
  return raw || "default";
}

export function isTaskOwnedByScope(
  task: AgentTask,
  ctx: UserScopeContext = getCurrentUserScopeContext()
): boolean {
  if (ctx.scopeId === "anonymous") return false;
  const taskScope = getTaskOwnerScope(task);
  if (taskScope === ctx.scopeId) return true;
  if (taskScope === "default" && canScopeInheritServerEnv(ctx)) return true;
  return false;
}

export function getTasksForCurrentScope(): AgentTask[] {
  const ctx = getCurrentUserScopeContext();
  return tasks.filter((t) => isTaskOwnedByScope(t, ctx));
}

export function findOwnedTask(id: string | null | undefined): AgentTask | undefined {
  if (!id) return undefined;
  const ctx = getCurrentUserScopeContext();
  return tasks.find((t) => t.id === id && isTaskOwnedByScope(t, ctx));
}

export function findOwnedTaskIndex(id: string | null | undefined): number {
  if (!id) return -1;
  const ctx = getCurrentUserScopeContext();
  return tasks.findIndex((t) => t.id === id && isTaskOwnedByScope(t, ctx));
}

export function createNewTask(
  instruction: string,
  budgetCapUsd: number,
  initialProjectContext?: ProjectContext,
  agentPreferences?: TaskAgentPreferences,
  timeWindow: TaskTimeWindowOption = "auto"
): AgentTask {
  const id = `task_${Date.now().toString(36).slice(-4)}${Math.floor(10 + Math.random() * 90)}`;
  const cleanInstruction = instruction.trim();
  const shortTitle =
    cleanInstruction.slice(0, 44) +
    (cleanInstruction.length > 44 ? "..." : "");
  const isStandaloneChat = initialProjectContext?.mode === "chat";
  const modeLabel = isStandaloneChat
    ? "direct chat (no workspace)"
    : initialProjectContext?.mode === "existing_github"
      ? `existing GitHub repo (${initialProjectContext.repoUrl || "connecting"})`
      : initialProjectContext?.mode === "existing_local"
        ? "existing local folder"
        : "new Fly.io Sprite workspace";
  const safeBudgetCap = Math.max(
    1,
    Math.min(Number.isFinite(budgetCapUsd) ? budgetCapUsd : 15, 500)
  );
  const spriteName = spriteRuntime.spriteName;

  const task: AgentTask = {
    id,
    ownerScope: getCurrentUserScope(),
    title: shortTitle,
    instruction: cleanInstruction,
    status: isStandaloneChat ? "working" : "planning",
    statusHeadline: isStandaloneChat
      ? "Direct Chat · replying..."
      : "Gemini PM Brain running fast triage & streaming plan...",
    budgetCapUsd: safeBudgetCap,
    spentUsd: isStandaloneChat ? 0 : 0.01,
    spriteName,
    activeCheckpointId: isStandaloneChat ? "" : "ckpt_001",
    previewUrl: "",
    projectContext: initialProjectContext ?? {
      mode: "new",
      autoSnapshotRequired: false,
    },
    agentPreferences,
    timeWindow,
    timeBudget: resolveTimeBudgetForTask({
      windowMode: timeWindow,
      horizonCategory: isStandaloneChat ? "quick" : undefined,
      estimatedTotalMinutes: isStandaloneChat ? 1 : undefined,
    }),
    plan: null,
    workers: isStandaloneChat
      ? []
      : [
          {
            id: "w_ceo_1",
            role: "CEO · PM Brain",
            executiveRole: "CEO",
            responsibility:
              "Running Gemini PM Brain planner & streaming Step 1",
            engine: "Gemini",
            status: "working",
            currentAction:
              "Streaming checklist & allocating CEO/CTO/CFO/CMO roles",
            costUsd: 0.01,
          },
          {
            id: "w_cfo_2",
            role: "CFO · Fast Guard",
            executiveRole: "CFO",
            responsibility:
              "Fast decision checks, 80% budget warning & Firewall",
            engine: "Gemini",
            status: "working",
            currentAction: "Running intake risk & budget triage",
            costUsd: 0,
          },
        ],
    checklist: isStandaloneChat
      ? []
      : [
          {
            id: "c_init",
            title: "Running Gemini triage & PM Brain planner",
            detail: `Inspecting ${modeLabel} and streaming checklist steps...`,
            status: "in_progress",
            worker: "Gemini",
            executiveRole: "CEO",
            estimatedCostUsd: 0.02,
            updatedAt: now(),
          },
        ],
    pendingApproval: null,
    approvalHistory: [],
    checkpoints: isStandaloneChat
      ? []
      : [
          {
            id: "ckpt_001",
            label: "Snapshot #1",
            note: "Fresh Sprite workspace initialized",
            createdAt: now(),
            canRestore: true,
          },
        ],
    logs: [
      {
        id: `l_${Date.now()}`,
        timestamp: now(),
        actor: isStandaloneChat ? "Direct Chat" : "PM Brain",
        level: "info",
        message: isStandaloneChat
          ? `Started standalone chat "${shortTitle}" (no project workspace)`
          : `Started "${shortTitle}" (${modeLabel}) · hard budget cap $${safeBudgetCap.toFixed(2)}`,
      },
    ],
    chatMessages: isStandaloneChat
      ? [
          {
            id: `msg_u_${Date.now()}`,
            role: "user",
            text: cleanInstruction,
            createdAt: now(),
          },
        ]
      : [
          {
            id: `msg_u_${Date.now()}`,
            role: "user",
            text: cleanInstruction,
            createdAt: now(),
          },
          {
            id: `msg_a_${Date.now() + 1}`,
            role: "assistant",
            text: `On it. Planning under **$${safeBudgetCap.toFixed(0)}** on **${spriteName}**.`,
            createdAt: now(),
          },
        ],
    proofReceipt: null,
    createdAt: "Just now",
  };
  tasks.unshift(task);
  return task;
}
