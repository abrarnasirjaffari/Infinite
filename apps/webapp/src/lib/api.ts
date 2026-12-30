import type {
  AgentIdentityId,
  AgentProfile,
  AgentTask,
  ApprovalScope,
  BoxProofReceipt,
  BoxVaultStatus,
  BrainStatusInfo,
  BugFixLesson,
  ChannelPairingCode,
  ChannelPlatform,
  ChannelStatusSummary,
  DedicatedAgentIdentity,
  DeepgramVoiceStatus,
  DoctorReport,
  FirewallStatusSummary,
  InstantCommandAction,
  InstantCommandResult,
  LocalProjectEntry,
  MemoryCategory,
  MemoryEntry,
  PermissionMode,
  PineconeMemoryStatus,
  PostHogTelemetrySummary,
  ProjectContext,
  ProjectMode,
  RiskyActionType,
  ScopedPermissionRule,
  SpeedClockSummary,
  SpriteCheckpoint,
  SpriteCheckpointTestResult,
  SpriteStatusInfo,
  TeachPlaybook,
  VoicePartialPrewarmResult,
  WorkerCliEngine,
  WorkerRuntimeStatus,
  WorkOSAuthSession,
} from "@infinite/shared";

export interface TaskProjectInput {
  mode: ProjectMode;
  repoUrl?: string;
  branch?: string;
  localPath?: string;
}

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export async function fetchSpriteStatus(): Promise<SpriteStatusInfo> {
  const res = await fetch(`${API_URL}/api/sprite/status`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load Fly.io Sprite status");
  return res.json();
}

export async function createSpriteCheckpoint(
  comment: string,
  taskId?: string
): Promise<SpriteCheckpoint> {
  const res = await fetch(`${API_URL}/api/sprite/checkpoints`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ comment, taskId }),
  });
  if (!res.ok) throw new Error("Failed to create Sprite checkpoint");
  const data = await res.json();
  return data.checkpoint;
}

export async function testSpriteCheckpointRestore(): Promise<SpriteCheckpointTestResult> {
  const res = await fetch(`${API_URL}/api/sprite/test-checkpoint`, {
    method: "POST",
    credentials: "include",
  });
  return res.json();
}

export async function syncSpriteConnectors(): Promise<{
  mode: "live" | "local_fallback";
  synced: string[];
  skippedMissingEnv: string[];
}> {
  const res = await fetch(`${API_URL}/api/sprite/connectors/sync`, {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to sync Sprites Connectors");
  return res.json();
}

export async function fetchAuthSession(): Promise<WorkOSAuthSession> {
  const res = await fetch(`${API_URL}/api/auth/session`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load WorkOS session");
  return res.json();
}

export async function getWorkOSLoginUrl(returnTo?: string): Promise<string> {
  const qs = new URLSearchParams({ format: "json" });
  if (returnTo) qs.set("returnTo", returnTo);
  const res = await fetch(`${API_URL}/api/auth/login?${qs.toString()}`, {
    cache: "no-store",
    credentials: "include",
  });
  const data = await res.json();
  if (!res.ok || !data.url) {
    throw new Error(data.error || "WorkOS AuthKit is not configured yet.");
  }
  return data.url;
}

export async function logoutWorkOSSession(): Promise<void> {
  await fetch(`${API_URL}/api/auth/logout`, {
    method: "POST",
    credentials: "include",
  });
}

export async function updateScopedPermission(
  permissionId: string,
  mode: PermissionMode
): Promise<{ permissions: ScopedPermissionRule[]; version: number }> {
  const res = await fetch(
    `${API_URL}/api/auth/permissions/${encodeURIComponent(permissionId)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ mode }),
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to update permission");
  return {
    permissions: data.permissions,
    version: typeof data.version === "number" ? data.version : 0,
  };
}

export async function fetchAgentIdentity(): Promise<DedicatedAgentIdentity> {
  const res = await fetch(`${API_URL}/api/agent-identity`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load Dedicated Agent Identity");
  return res.json();
}

export async function updateAgentIdentity(
  id: AgentIdentityId,
  patch: {
    handle?: string;
    mode?: PermissionMode;
    status?: "connected" | "paused" | "setup_required";
    filterOtpEmails?: boolean;
  }
): Promise<DedicatedAgentIdentity> {
  const res = await fetch(`${API_URL}/api/agent-identity/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to update agent identity");
  return data.identity;
}

export async function revokeAgentIdentity(
  id: AgentIdentityId
): Promise<DedicatedAgentIdentity> {
  const res = await fetch(`${API_URL}/api/agent-identity/${id}/revoke`, {
    method: "POST",
    credentials: "include",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to revoke agent identity");
  return data.identity;
}

export async function testAgentMailOtpFilter(): Promise<DedicatedAgentIdentity> {
  const res = await fetch(`${API_URL}/api/agent-identity/mail/ingest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({
      from: "security@github.com",
      subject: "Your login verification code 738291",
      body: "Use OTP code 738291 or reset password at https://github.com/password_reset?token=demo999 before editing the repo.",
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to test OTP filter");
  return data.identity;
}

export async function mintGithubBotToken(
  repository = "abrarnasirjaffari/Infinite"
): Promise<DedicatedAgentIdentity> {
  const res = await fetch(`${API_URL}/api/agent-identity/github/mint-token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ repository }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to mint 1h GitHub token");
  return data.identity;
}

export async function queueApprovalGatedXPost(
  taskId: string,
  text?: string
): Promise<{ task: AgentTask; identity: DedicatedAgentIdentity }> {
  const res = await fetch(`${API_URL}/api/agent-identity/x/draft-post`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ taskId, text }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to queue X post");
  return { task: data.task, identity: data.identity };
}

export async function fetchTasks(): Promise<AgentTask[]> {
  const res = await fetch(`${API_URL}/api/tasks`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load tasks");
  const data = await res.json();
  return data.tasks;
}

export async function fetchProfile(): Promise<AgentProfile> {
  const res = await fetch(`${API_URL}/api/profile`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load profile");
  return res.json();
}

export async function fetchBrainStatus(): Promise<BrainStatusInfo> {
  const res = await fetch(`${API_URL}/api/brain/status`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load Gemini PM Brain status");
  return res.json();
}

export async function inspectProjectContext(
  input: TaskProjectInput
): Promise<ProjectContext> {
  const res = await fetch(`${API_URL}/api/brain/inspect-project`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || "Failed to inspect project");
  }
  return data.projectContext;
}

export async function createTask(
  instruction: string,
  budgetCapUsd: number,
  projectContext?: TaskProjectInput,
  idempotencyKey?: string
): Promise<AgentTask> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }
  const res = await fetch(`${API_URL}/api/tasks`, {
    method: "POST",
    headers,
    credentials: "include",
    body: JSON.stringify({ instruction, budgetCapUsd, projectContext }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || "Failed to start task");
  }
  const data = await res.json();
  return data.task;
}

export async function sendTaskChatMessage(
  taskId: string,
  message: string,
  idempotencyKey?: string
): Promise<AgentTask> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }
  const res = await fetch(`${API_URL}/api/tasks/${encodeURIComponent(taskId)}/message`, {
    method: "POST",
    headers,
    credentials: "include",
    body: JSON.stringify({ message }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || "Failed to send message");
  }
  return data.task;
}

export async function updateTaskMeta(
  taskId: string,
  patch: { title?: string; pinned?: boolean; archived?: boolean }
): Promise<AgentTask> {
  const res = await fetch(`${API_URL}/api/tasks/${encodeURIComponent(taskId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(patch),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || "Failed to update chat");
  }
  return data.task;
}

export async function deleteTask(taskId: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/tasks/${encodeURIComponent(taskId)}`, {
    method: "DELETE",
    credentials: "include",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || "Failed to delete chat");
  }
}

export async function decideApproval(
  taskId: string,
  decision: "approve" | "reject",
  via: "web" | "voice" = "web",
  options?: {
    scope?: ApprovalScope;
    confirmToken?: string;
    commandHash?: string;
    commandPreview?: string;
  }
): Promise<{ task: AgentTask; firewall?: FirewallStatusSummary }> {
  const res = await fetch(`${API_URL}/api/tasks/${taskId}/approval`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({
      decision,
      via,
      scope: options?.scope || "once",
      confirmToken: options?.confirmToken,
      commandHash: options?.commandHash,
      commandPreview: options?.commandPreview,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || "Failed to submit approval");
  }
  return { task: data.task, firewall: data.firewall };
}

export async function fetchFirewallStatus(): Promise<FirewallStatusSummary> {
  const res = await fetch(`${API_URL}/api/firewall/status`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load Approval Firewall status");
  return res.json();
}

export async function updateFirewallPolicy(
  type: RiskyActionType,
  enabled: boolean
): Promise<FirewallStatusSummary> {
  const res = await fetch(`${API_URL}/api/firewall/policies/${type}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ enabled }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || "Failed to update Firewall policy");
  }
  return data.firewall;
}

export async function revokeFirewallGrant(
  taskId: string,
  grantId?: string
): Promise<FirewallStatusSummary> {
  const qs = grantId ? `?grantId=${encodeURIComponent(grantId)}` : "";
  const res = await fetch(
    `${API_URL}/api/firewall/grants/${encodeURIComponent(taskId)}${qs}`,
    {
      method: "DELETE",
      credentials: "include",
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || "Failed to revoke Firewall task grant");
  }
  return data.firewall;
}

export async function fetchChannelStatus(): Promise<ChannelStatusSummary> {
  const res = await fetch(`${API_URL}/api/channels/status`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load Telegram & Slack status");
  return res.json();
}

export async function toggleChannelAdapter(
  channel: ChannelPlatform,
  enabled: boolean
): Promise<ChannelStatusSummary> {
  const res = await fetch(`${API_URL}/api/channels/${channel}/toggle`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ enabled }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to toggle channel");
  return data.channels;
}

export async function createChannelPairingCode(
  channel: ChannelPlatform
): Promise<{ pairing: ChannelPairingCode; channels: ChannelStatusSummary }> {
  const res = await fetch(`${API_URL}/api/channels/pair/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ channel }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to create pairing code");
  return data;
}

export async function claimChannelPairingCode(input: {
  channel: ChannelPlatform;
  code: string;
  chatId: string;
  label?: string;
}): Promise<ChannelStatusSummary> {
  const res = await fetch(`${API_URL}/api/channels/pair/claim`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(input),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to claim pairing code");
  return data.channels;
}

export async function unpairChannelTarget(
  targetId: string
): Promise<ChannelStatusSummary> {
  const res = await fetch(
    `${API_URL}/api/channels/paired/${encodeURIComponent(targetId)}`,
    {
      method: "DELETE",
      credentials: "include",
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to unpair channel target");
  return data.channels;
}

export async function testDispatchChannelCards(
  taskId?: string
): Promise<ChannelStatusSummary> {
  const res = await fetch(`${API_URL}/api/channels/test-dispatch`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ taskId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Channel dispatch failed");
  return data.channels;
}

export async function restoreCheckpoint(
  taskId: string,
  checkpointId: string
): Promise<AgentTask> {
  const res = await fetch(`${API_URL}/api/tasks/${taskId}/restore`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ checkpointId }),
  });
  if (!res.ok) throw new Error("Failed to restore snapshot");
  const data = await res.json();
  return data.task;
}

export async function fetchWorkerStatus(): Promise<WorkerRuntimeStatus> {
  const res = await fetch(`${API_URL}/api/workers/status`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load Sprite worker status");
  return res.json();
}

export async function fetchMemoryStatus(): Promise<PineconeMemoryStatus> {
  const res = await fetch(`${API_URL}/api/memory/status`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load Pinecone memory status");
  return res.json();
}

export async function fetchMemories(): Promise<MemoryEntry[]> {
  const res = await fetch(`${API_URL}/api/memory`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load memories");
  const data = await res.json();
  return data.memories;
}

export async function createMemoryEntry(input: {
  category: MemoryCategory;
  title: string;
  content: string;
  tags?: string[];
}): Promise<{ memory: MemoryEntry; memories: MemoryEntry[] }> {
  const res = await fetch(`${API_URL}/api/memory`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(input),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to save memory");
  return data;
}

export async function updateMemoryEntry(
  id: string,
  patch: { title?: string; content?: string; category?: MemoryCategory }
): Promise<MemoryEntry[]> {
  const res = await fetch(`${API_URL}/api/memory/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to update memory");
  return data.memories;
}

export async function deleteMemoryEntry(id: string): Promise<MemoryEntry[]> {
  const res = await fetch(`${API_URL}/api/memory/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to delete memory");
  return data.memories;
}

export async function recallMemoryEntries(
  query: string,
  category?: MemoryCategory
): Promise<MemoryEntry[]> {
  const res = await fetch(`${API_URL}/api/memory/recall`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ query, category, topK: 6 }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Semantic recall failed");
  return data.matches;
}

export async function fetchDoctorReport(): Promise<DoctorReport> {
  const res = await fetch(`${API_URL}/api/doctor`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to run infinite doctor");
  return res.json();
}

export async function fetchSpeedMetrics(): Promise<SpeedClockSummary> {
  const res = await fetch(`${API_URL}/api/speed/metrics`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load speed clocks");
  return res.json();
}

export async function browseLocalProjectFolders(
  dir?: string
): Promise<{ baseDir: string; projects: LocalProjectEntry[] }> {
  const qs = dir ? `?dir=${encodeURIComponent(dir)}` : "";
  const res = await fetch(`${API_URL}/api/projects/local-browse${qs}`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to browse local folders");
  return res.json();
}

export async function deleteTeachPlaybook(
  slug: string
): Promise<TeachPlaybook[]> {
  const res = await fetch(`${API_URL}/api/playbooks/${encodeURIComponent(slug)}`, {
    method: "DELETE",
    credentials: "include",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to delete playbook");
  return data.playbooks;
}

export async function saveTeachPlaybook(input: {
  name: string;
  description: string;
  triggers?: string[];
  preferredEngine?: WorkerCliEngine;
  markdown: string;
}): Promise<{ playbook: TeachPlaybook; syncedToSprite: boolean; playbooks: TeachPlaybook[] }> {
  const res = await fetch(`${API_URL}/api/playbooks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(input),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to save SKILL.md playbook");
  return data;
}

export async function fetchBugFixLessons(): Promise<BugFixLesson[]> {
  const res = await fetch(`${API_URL}/api/lessons`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load Hermes bug-fix lessons");
  const data = await res.json();
  return data.lessons;
}

export async function deleteLesson(id: string): Promise<BugFixLesson[]> {
  const res = await fetch(`${API_URL}/api/lessons/${id}`, {
    method: "DELETE",
    credentials: "include",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to delete lesson");
  return data.lessons;
}

export async function triggerTaskRecovery(
  taskId: string,
  options?: { restoreSpriteCheckpoint?: boolean }
): Promise<{
  analysis: { decision: string; reason: string; resumeStepIndex: number };
  restoredLiveCheckpoint: boolean;
  task: AgentTask;
}> {
  const res = await fetch(`${API_URL}/api/tasks/${taskId}/recover`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(options || {}),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to run crash recovery");
  return data;
}

export async function saveMilestoneCheckpointState(
  taskId: string,
  comment?: string
): Promise<{ checkpoint: SpriteCheckpoint; task: AgentTask }> {
  const res = await fetch(`${API_URL}/api/tasks/${taskId}/checkpoint-state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ comment }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to save 48h checkpoint");
  return data;
}

export async function sendInstantCommand(
  taskId: string,
  action: InstantCommandAction,
  source = "web"
): Promise<{ result: InstantCommandResult; task: AgentTask }> {
  const res = await fetch(`${API_URL}/api/tasks/${taskId}/command`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ action, source }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Instant command failed");
  return data;
}

export async function hardStopTask(taskId: string): Promise<AgentTask> {
  const res = await fetch(`${API_URL}/api/budget/${encodeURIComponent(taskId)}/emergency-stop`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ reason: "User triggered 100% emergency budget stop" }),
  });
  if (!res.ok) throw new Error("Failed to stop task");
  const data = await res.json();
  return data.task;
}

export async function fetchBoxVaultStatus(): Promise<BoxVaultStatus> {
  const res = await fetch(`${API_URL}/api/proof/status`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load Box Proof Vault status");
  return res.json();
}

export async function archiveProofBundle(
  taskId: string
): Promise<{ receipt: BoxProofReceipt; task: AgentTask; boxStatus: BoxVaultStatus }> {
  const res = await fetch(
    `${API_URL}/api/proof/archive/${encodeURIComponent(taskId)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({}),
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to archive proof bundle");
  return data;
}

export async function updateBudgetCap(
  taskId: string,
  budgetCapUsd: number
): Promise<{
  task: AgentTask;
  budget: {
    budgetCapUsd: number;
    spentUsd: number;
    percentUsed: number;
    warning80Active: boolean;
    hardCapTripped: boolean;
    verifiedZeroActiveWorkers: boolean;
  };
}> {
  const res = await fetch(
    `${API_URL}/api/budget/${encodeURIComponent(taskId)}/cap`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ budgetCapUsd }),
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to update budget cap");
  return data;
}

export async function fetchVoiceStatus(): Promise<DeepgramVoiceStatus> {
  const res = await fetch(`${API_URL}/api/voice/status`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load Deepgram Voice status");
  return res.json();
}

export async function sendPartialVoiceTranscript(
  partialText: string
): Promise<VoicePartialPrewarmResult> {
  const res = await fetch(`${API_URL}/api/voice/partial`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ partialText }),
  });
  if (!res.ok) throw new Error("Partial transcript pre-warm failed");
  return res.json();
}

export async function submitVoiceTranscript(input: {
  taskId?: string;
  transcript: string;
  audioBase64?: string;
  mimeType?: string;
  confirmToken?: string;
}): Promise<{
  ok: boolean;
  intent: string;
  message: string;
  task?: AgentTask;
  voiceStatus?: DeepgramVoiceStatus;
}> {
  const res = await fetch(`${API_URL}/api/voice/transcribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(input),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Voice transcription failed");
  return data;
}

export async function fetchTelemetryStatus(): Promise<PostHogTelemetrySummary> {
  const res = await fetch(`${API_URL}/api/telemetry/status`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load PostHog telemetry status");
  return res.json();
}

export async function trackTelemetryEvent(
  event: string,
  properties?: Record<string, string | number | boolean>
): Promise<PostHogTelemetrySummary | null> {
  const res = await fetch(`${API_URL}/api/telemetry/track`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ event, properties }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.telemetry || null;
}
