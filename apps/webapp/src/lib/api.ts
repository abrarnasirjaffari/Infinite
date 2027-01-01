import type {
  AgentIdentityId,
  AgentModelSettings,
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
  CoreBrainConfig,
  CoreBrainProvider,
  ProviderCatalogEntry,
  DedicatedAgentIdentity,
  DeepgramVoiceStatus,
  DoctorReport,
  ExecutiveRole,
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
  RoleDefaultAssignment,
  ScopedPermissionRule,
  SpeedClockSummary,
  SpriteCheckpoint,
  SpriteCheckpointTestResult,
  SpriteStatusInfo,
  TaskAgentPreferences,
  TaskTimeBudget,
  TaskTimeWindowOption,
  TeachPlaybook,
  ThinkingEffort,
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

const DEFAULT_API_TIMEOUT_MS = 15_000;
const LONG_API_TIMEOUT_MS = 45_000;

async function apiFetch(
  pathOrUrl: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_API_TIMEOUT_MS
): Promise<Response> {
  const url = pathOrUrl.startsWith("http")
    ? pathOrUrl
    : `${API_URL}${pathOrUrl}`;
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      credentials: "include",
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new Error(
        `Control Plane API request timed out after ${Math.round(timeoutMs / 1000)}s.`
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

async function readJsonSafe<T = Record<string, unknown>>(
  res: Response
): Promise<T | null> {
  const text = await res.text().catch(() => "");
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function formatApiError(
  res: Response,
  data: { error?: unknown } | null,
  fallback: string
): Error {
  if (data && typeof data.error === "string" && data.error.trim()) {
    return new Error(data.error.trim());
  }
  if (res.status === 429) {
    return new Error("Too many requests — please wait a moment and try again.");
  }
  if (res.status === 502 || res.status === 503 || res.status === 504) {
    return new Error(
      `Control Plane temporarily unavailable (HTTP ${res.status}).`
    );
  }
  return new Error(`${fallback} (HTTP ${res.status})`);
}

async function requestJson<T>(
  path: string,
  init: RequestInit,
  fallbackError: string,
  timeoutMs = DEFAULT_API_TIMEOUT_MS
): Promise<T> {
  const res = await apiFetch(path, init, timeoutMs);
  const data = await readJsonSafe<T & { error?: unknown }>(res);
  if (!res.ok) {
    throw formatApiError(res, data, fallbackError);
  }
  if (data === null) {
    throw new Error(`${fallbackError} (invalid JSON response)`);
  }
  return data;
}

export async function fetchSpriteStatus(): Promise<SpriteStatusInfo> {
  return requestJson<SpriteStatusInfo>(
    "/api/sprite/status",
    { cache: "no-store" },
    "Failed to load Fly.io Sprite status"
  );
}

export async function createSpriteCheckpoint(
  comment: string,
  taskId?: string
): Promise<SpriteCheckpoint> {
  const data = await requestJson<{ checkpoint: SpriteCheckpoint }>(
    "/api/sprite/checkpoints",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ comment, taskId }),
    },
    "Failed to create Sprite checkpoint",
    LONG_API_TIMEOUT_MS
  );
  return data.checkpoint;
}

export async function testSpriteCheckpointRestore(): Promise<SpriteCheckpointTestResult> {
  return requestJson<SpriteCheckpointTestResult>(
    "/api/sprite/test-checkpoint",
    { method: "POST" },
    "Checkpoint & Restore test failed",
    LONG_API_TIMEOUT_MS
  );
}

export async function syncSpriteConnectors(): Promise<{
  mode: "live" | "local_fallback";
  synced: string[];
  skippedMissingEnv: string[];
}> {
  return requestJson(
    "/api/sprite/connectors/sync",
    { method: "POST" },
    "Failed to sync Sprites Connectors",
    LONG_API_TIMEOUT_MS
  );
}

export async function fetchAuthSession(): Promise<WorkOSAuthSession> {
  return requestJson<WorkOSAuthSession>(
    "/api/auth/session",
    { cache: "no-store" },
    "Failed to load WorkOS session"
  );
}

export async function getWorkOSLoginUrl(
  returnTo?: string,
  screenHint?: "sign-in" | "sign-up"
): Promise<string> {
  const qs = new URLSearchParams({ format: "json" });
  if (returnTo) qs.set("returnTo", returnTo);
  if (screenHint) qs.set("screenHint", screenHint);
  const data = await requestJson<{ url?: string; error?: string }>(
    `/api/auth/login?${qs.toString()}`,
    { cache: "no-store" },
    "WorkOS AuthKit is not configured yet"
  );
  if (!data.url) {
    throw new Error(data.error || "WorkOS AuthKit is not configured yet.");
  }
  return data.url;
}

export async function logoutWorkOSSession(): Promise<void> {
  await apiFetch("/api/auth/logout", { method: "POST" });
}

export async function updateScopedPermission(
  permissionId: string,
  mode: PermissionMode
): Promise<{ permissions: ScopedPermissionRule[]; version: number }> {
  const data = await requestJson<{
    permissions: ScopedPermissionRule[];
    version?: number;
  }>(
    `/api/auth/permissions/${encodeURIComponent(permissionId)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    },
    "Failed to update permission"
  );
  return {
    permissions: data.permissions,
    version: typeof data.version === "number" ? data.version : 0,
  };
}

export async function fetchAgentIdentity(): Promise<DedicatedAgentIdentity> {
  return requestJson<DedicatedAgentIdentity>(
    "/api/agent-identity",
    { cache: "no-store" },
    "Failed to load Dedicated Agent Identity"
  );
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
  const data = await requestJson<{ identity: DedicatedAgentIdentity }>(
    `/api/agent-identity/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    },
    "Failed to update agent identity"
  );
  return data.identity;
}

export async function revokeAgentIdentity(
  id: AgentIdentityId
): Promise<DedicatedAgentIdentity> {
  const data = await requestJson<{ identity: DedicatedAgentIdentity }>(
    `/api/agent-identity/${encodeURIComponent(id)}/revoke`,
    { method: "POST" },
    "Failed to revoke agent identity"
  );
  return data.identity;
}

export async function testAgentMailOtpFilter(): Promise<DedicatedAgentIdentity> {
  const data = await requestJson<{ identity: DedicatedAgentIdentity }>(
    "/api/agent-identity/mail/ingest",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "security@github.com",
        subject: "Your login verification code 738291",
        body: "Use OTP code 738291 or reset password at https://github.com/password_reset?token=demo999 before editing the repo.",
      }),
    },
    "Failed to test OTP filter"
  );
  return data.identity;
}

export async function mintGithubBotToken(
  repository = "abrarnasirjaffari/Infinite"
): Promise<DedicatedAgentIdentity> {
  const data = await requestJson<{ identity: DedicatedAgentIdentity }>(
    "/api/agent-identity/github/mint-token",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repository }),
    },
    "Failed to mint 1h GitHub token"
  );
  return data.identity;
}

export async function queueApprovalGatedXPost(
  taskId: string,
  text?: string
): Promise<{ task: AgentTask; identity: DedicatedAgentIdentity }> {
  const data = await requestJson<{
    task: AgentTask;
    identity: DedicatedAgentIdentity;
  }>(
    "/api/agent-identity/x/draft-post",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ taskId, text }),
    },
    "Failed to queue X post"
  );
  return { task: data.task, identity: data.identity };
}

export async function fetchTasks(): Promise<AgentTask[]> {
  const data = await requestJson<{ tasks: AgentTask[] }>(
    "/api/tasks",
    { cache: "no-store" },
    "Failed to load tasks"
  );
  return Array.isArray(data.tasks) ? data.tasks : [];
}

export async function fetchProfile(): Promise<AgentProfile> {
  return requestJson<AgentProfile>(
    "/api/profile",
    { cache: "no-store" },
    "Failed to load profile"
  );
}

export async function fetchBrainStatus(): Promise<BrainStatusInfo> {
  return requestJson<BrainStatusInfo>(
    "/api/brain/status",
    { cache: "no-store" },
    "Failed to load Gemini PM Brain status"
  );
}

export async function inspectProjectContext(
  input: TaskProjectInput
): Promise<ProjectContext> {
  const data = await requestJson<{ projectContext: ProjectContext }>(
    "/api/brain/inspect-project",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Failed to inspect project",
    LONG_API_TIMEOUT_MS
  );
  return data.projectContext;
}

export async function createTask(
  instruction: string,
  budgetCapUsd: number,
  projectContext?: TaskProjectInput,
  idempotencyKey?: string,
  agentPreferences?: TaskAgentPreferences,
  timeWindow: TaskTimeWindowOption = "auto"
): Promise<AgentTask> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }
  const data = await requestJson<{ task: AgentTask }>(
    "/api/tasks",
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        instruction,
        budgetCapUsd,
        projectContext,
        agentPreferences,
        timeWindow,
      }),
    },
    "Failed to start task",
    LONG_API_TIMEOUT_MS
  );
  return data.task;
}

export interface TaskSpritePreviewData {
  ok: boolean;
  mode: "live" | "local_fallback";
  spriteName: string;
  html: string | null;
  htmlFile: string | null;
  desktopScreenshotUrl: string | null;
  mobileScreenshotUrl: string | null;
  screenshots: Array<{
    filename: string;
    viewport: "desktop" | "mobile" | "other";
    url: string;
  }>;
  files: string[];
}

export async function fetchTaskSpritePreview(
  taskId: string
): Promise<TaskSpritePreviewData> {
  return requestJson<TaskSpritePreviewData>(
    `/api/tasks/${encodeURIComponent(taskId)}/preview`,
    { cache: "no-store" },
    "Failed to load live Sprite preview"
  );
}

export async function extendTaskHorizon(
  taskId: string,
  hours = 24
): Promise<{
  ok: boolean;
  addedHours: number;
  windowHours: number;
  expiresAtIso: string;
  extensionsCount: number;
  timeBudget: TaskTimeBudget;
  task: AgentTask;
}> {
  return requestJson(
    `/api/tasks/${encodeURIComponent(taskId)}/extend-horizon`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hours }),
    },
    "Failed to extend task time horizon"
  );
}

export async function updateEnabledAgents(
  engines: WorkerCliEngine[]
): Promise<{ enabledEngines: WorkerCliEngine[] }> {
  return requestJson<{ enabledEngines: WorkerCliEngine[] }>(
    "/api/fly/agents/enabled",
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ engines }),
    },
    "Failed to update enabled agent platforms"
  );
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
  const data = await requestJson<{ task: AgentTask }>(
    `/api/tasks/${encodeURIComponent(taskId)}/message`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({ message }),
    },
    "Failed to send message",
    LONG_API_TIMEOUT_MS
  );
  return data.task;
}

export async function updateTaskMeta(
  taskId: string,
  patch: {
    title?: string;
    pinned?: boolean;
    archived?: boolean;
    agentPreferences?: TaskAgentPreferences;
  }
): Promise<AgentTask> {
  const data = await requestJson<{ task: AgentTask }>(
    `/api/tasks/${encodeURIComponent(taskId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    },
    "Failed to update chat"
  );
  return data.task;
}

export async function deleteTask(taskId: string): Promise<void> {
  await requestJson(
    `/api/tasks/${encodeURIComponent(taskId)}`,
    { method: "DELETE" },
    "Failed to delete chat"
  );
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
  const data = await requestJson<{
    task: AgentTask;
    firewall?: FirewallStatusSummary;
  }>(
    `/api/tasks/${encodeURIComponent(taskId)}/approval`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decision,
        via,
        scope: options?.scope || "once",
        confirmToken: options?.confirmToken,
        commandHash: options?.commandHash,
        commandPreview: options?.commandPreview,
      }),
    },
    "Failed to submit approval",
    LONG_API_TIMEOUT_MS
  );
  return { task: data.task, firewall: data.firewall };
}

export async function fetchFirewallStatus(): Promise<FirewallStatusSummary> {
  return requestJson<FirewallStatusSummary>(
    "/api/firewall/status",
    { cache: "no-store" },
    "Failed to load Approval Firewall status"
  );
}

export async function updateFirewallPolicy(
  type: RiskyActionType,
  enabled: boolean
): Promise<FirewallStatusSummary> {
  const data = await requestJson<{ firewall: FirewallStatusSummary }>(
    `/api/firewall/policies/${encodeURIComponent(type)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    },
    "Failed to update Firewall policy"
  );
  return data.firewall;
}

export async function revokeFirewallGrant(
  taskId: string,
  grantId?: string
): Promise<FirewallStatusSummary> {
  const qs = grantId ? `?grantId=${encodeURIComponent(grantId)}` : "";
  const data = await requestJson<{ firewall: FirewallStatusSummary }>(
    `/api/firewall/grants/${encodeURIComponent(taskId)}${qs}`,
    { method: "DELETE" },
    "Failed to revoke Firewall task grant"
  );
  return data.firewall;
}

export async function fetchChannelStatus(): Promise<ChannelStatusSummary> {
  return requestJson<ChannelStatusSummary>(
    "/api/channels/status",
    { cache: "no-store" },
    "Failed to load Telegram & Slack status"
  );
}

export async function toggleChannelAdapter(
  channel: ChannelPlatform,
  enabled: boolean
): Promise<ChannelStatusSummary> {
  const data = await requestJson<{ channels: ChannelStatusSummary }>(
    `/api/channels/${encodeURIComponent(channel)}/toggle`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    },
    "Failed to toggle channel"
  );
  return data.channels;
}

export async function createChannelPairingCode(
  channel: ChannelPlatform
): Promise<{ pairing: ChannelPairingCode; channels: ChannelStatusSummary }> {
  return requestJson(
    "/api/channels/pair/create",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel }),
    },
    "Failed to create pairing code"
  );
}

export async function claimChannelPairingCode(input: {
  channel: ChannelPlatform;
  code: string;
  chatId: string;
  label?: string;
}): Promise<ChannelStatusSummary> {
  const data = await requestJson<{ channels: ChannelStatusSummary }>(
    "/api/channels/pair/claim",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Failed to claim pairing code"
  );
  return data.channels;
}

export async function unpairChannelTarget(
  targetId: string
): Promise<ChannelStatusSummary> {
  const data = await requestJson<{ channels: ChannelStatusSummary }>(
    `/api/channels/paired/${encodeURIComponent(targetId)}`,
    { method: "DELETE" },
    "Failed to unpair channel target"
  );
  return data.channels;
}

export async function testDispatchChannelCards(
  taskId?: string
): Promise<ChannelStatusSummary> {
  const data = await requestJson<{ channels: ChannelStatusSummary }>(
    "/api/channels/test-dispatch",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ taskId }),
    },
    "Channel dispatch failed"
  );
  return data.channels;
}

export async function restoreCheckpoint(
  taskId: string,
  checkpointId: string
): Promise<AgentTask> {
  const data = await requestJson<{ task: AgentTask }>(
    `/api/tasks/${encodeURIComponent(taskId)}/restore`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checkpointId }),
    },
    "Failed to restore snapshot",
    LONG_API_TIMEOUT_MS
  );
  return data.task;
}

export async function fetchWorkerStatus(): Promise<WorkerRuntimeStatus> {
  return requestJson<WorkerRuntimeStatus>(
    "/api/workers/status",
    { cache: "no-store" },
    "Failed to load Sprite worker status"
  );
}

export async function fetchMemoryStatus(): Promise<PineconeMemoryStatus> {
  return requestJson<PineconeMemoryStatus>(
    "/api/memory/status",
    { cache: "no-store" },
    "Failed to load Pinecone memory status"
  );
}

export async function fetchMemories(): Promise<MemoryEntry[]> {
  const data = await requestJson<{ memories: MemoryEntry[] }>(
    "/api/memory",
    { cache: "no-store" },
    "Failed to load memories"
  );
  return Array.isArray(data.memories) ? data.memories : [];
}

export async function createMemoryEntry(input: {
  category: MemoryCategory;
  title: string;
  content: string;
  tags?: string[];
}): Promise<{ memory: MemoryEntry; memories: MemoryEntry[] }> {
  return requestJson(
    "/api/memory",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Failed to save memory"
  );
}

export async function updateMemoryEntry(
  id: string,
  patch: { title?: string; content?: string; category?: MemoryCategory }
): Promise<MemoryEntry[]> {
  const data = await requestJson<{ memories: MemoryEntry[] }>(
    `/api/memory/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    },
    "Failed to update memory"
  );
  return Array.isArray(data.memories) ? data.memories : [];
}

export async function deleteMemoryEntry(id: string): Promise<MemoryEntry[]> {
  const data = await requestJson<{ memories: MemoryEntry[] }>(
    `/api/memory/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    "Failed to delete memory"
  );
  return Array.isArray(data.memories) ? data.memories : [];
}

export async function recallMemoryEntries(
  query: string,
  category?: MemoryCategory
): Promise<MemoryEntry[]> {
  const data = await requestJson<{ matches: MemoryEntry[] }>(
    "/api/memory/recall",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, category, topK: 6 }),
    },
    "Semantic recall failed"
  );
  return Array.isArray(data.matches) ? data.matches : [];
}

export async function fetchDoctorReport(): Promise<DoctorReport> {
  return requestJson<DoctorReport>(
    "/api/doctor",
    { cache: "no-store" },
    "Failed to run infinite doctor",
    LONG_API_TIMEOUT_MS
  );
}

export async function fetchSpeedMetrics(): Promise<SpeedClockSummary> {
  return requestJson<SpeedClockSummary>(
    "/api/speed/metrics",
    { cache: "no-store" },
    "Failed to load speed clocks"
  );
}

export async function browseLocalProjectFolders(
  dir?: string
): Promise<{ baseDir: string; projects: LocalProjectEntry[] }> {
  const qs = dir ? `?dir=${encodeURIComponent(dir)}` : "";
  return requestJson(
    `/api/projects/local-browse${qs}`,
    { cache: "no-store" },
    "Failed to browse local folders"
  );
}

export async function deleteTeachPlaybook(
  slug: string
): Promise<TeachPlaybook[]> {
  const data = await requestJson<{ playbooks: TeachPlaybook[] }>(
    `/api/playbooks/${encodeURIComponent(slug)}`,
    { method: "DELETE" },
    "Failed to delete playbook"
  );
  return Array.isArray(data.playbooks) ? data.playbooks : [];
}

export async function saveTeachPlaybook(input: {
  name: string;
  description: string;
  triggers?: string[];
  preferredEngine?: WorkerCliEngine;
  markdown: string;
}): Promise<{
  playbook: TeachPlaybook;
  syncedToSprite: boolean;
  playbooks: TeachPlaybook[];
}> {
  return requestJson(
    "/api/playbooks",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Failed to save SKILL.md playbook",
    LONG_API_TIMEOUT_MS
  );
}

export async function fetchBugFixLessons(): Promise<BugFixLesson[]> {
  const data = await requestJson<{ lessons: BugFixLesson[] }>(
    "/api/lessons",
    { cache: "no-store" },
    "Failed to load Hermes bug-fix lessons"
  );
  return Array.isArray(data.lessons) ? data.lessons : [];
}

export async function deleteLesson(id: string): Promise<BugFixLesson[]> {
  const data = await requestJson<{ lessons: BugFixLesson[] }>(
    `/api/lessons/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    "Failed to delete lesson"
  );
  return Array.isArray(data.lessons) ? data.lessons : [];
}

export async function triggerTaskRecovery(
  taskId: string,
  options?: { restoreSpriteCheckpoint?: boolean }
): Promise<{
  analysis: { decision: string; reason: string; resumeStepIndex: number };
  restoredLiveCheckpoint: boolean;
  task: AgentTask;
}> {
  return requestJson(
    `/api/tasks/${encodeURIComponent(taskId)}/recover`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options || {}),
    },
    "Failed to run crash recovery",
    LONG_API_TIMEOUT_MS
  );
}

export async function saveMilestoneCheckpointState(
  taskId: string,
  comment?: string
): Promise<{ checkpoint: SpriteCheckpoint; task: AgentTask }> {
  return requestJson(
    `/api/tasks/${encodeURIComponent(taskId)}/checkpoint-state`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ comment }),
    },
    "Failed to save 48h checkpoint",
    LONG_API_TIMEOUT_MS
  );
}

export async function sendInstantCommand(
  taskId: string,
  action: InstantCommandAction,
  source = "web"
): Promise<{ result: InstantCommandResult; task: AgentTask }> {
  return requestJson(
    `/api/tasks/${encodeURIComponent(taskId)}/command`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, source }),
    },
    "Instant command failed"
  );
}

export async function hardStopTask(taskId: string): Promise<AgentTask> {
  const data = await requestJson<{ task: AgentTask }>(
    `/api/budget/${encodeURIComponent(taskId)}/emergency-stop`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reason: "User triggered 100% emergency budget stop",
      }),
    },
    "Failed to stop task"
  );
  return data.task;
}

export async function fetchBoxVaultStatus(): Promise<BoxVaultStatus> {
  return requestJson<BoxVaultStatus>(
    "/api/proof/status",
    { cache: "no-store" },
    "Failed to load Box Proof Vault status"
  );
}

export async function refreshBoxToken(payload: {
  token?: string;
  mode?: "developer_token" | "ccg_refresh";
  persistEnv?: boolean;
}): Promise<{
  ok: boolean;
  persistedToEnv?: boolean;
  status: BoxVaultStatus;
  error?: string;
}> {
  return requestJson(
    "/api/proof/box-token",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    "Failed to refresh Box token"
  );
}

export async function archiveProofBundle(
  taskId: string
): Promise<{
  receipt: BoxProofReceipt;
  task: AgentTask;
  boxStatus: BoxVaultStatus;
}> {
  return requestJson(
    `/api/proof/archive/${encodeURIComponent(taskId)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    },
    "Failed to archive proof bundle",
    LONG_API_TIMEOUT_MS
  );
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
  return requestJson(
    `/api/budget/${encodeURIComponent(taskId)}/cap`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ budgetCapUsd }),
    },
    "Failed to update budget cap"
  );
}

export async function fetchVoiceStatus(): Promise<DeepgramVoiceStatus> {
  return requestJson<DeepgramVoiceStatus>(
    "/api/voice/status",
    { cache: "no-store" },
    "Failed to load Deepgram Voice status"
  );
}

export async function sendPartialVoiceTranscript(
  partialText: string
): Promise<VoicePartialPrewarmResult> {
  return requestJson<VoicePartialPrewarmResult>(
    "/api/voice/partial",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ partialText }),
    },
    "Partial transcript pre-warm failed"
  );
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
  return requestJson(
    "/api/voice/transcribe",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Voice transcription failed",
    LONG_API_TIMEOUT_MS
  );
}

export async function fetchTelemetryStatus(): Promise<PostHogTelemetrySummary> {
  return requestJson<PostHogTelemetrySummary>(
    "/api/telemetry/status",
    { cache: "no-store" },
    "Failed to load PostHog telemetry status"
  );
}

export async function trackTelemetryEvent(
  event: string,
  properties?: Record<string, string | number | boolean>
): Promise<PostHogTelemetrySummary | null> {
  try {
    const res = await apiFetch("/api/telemetry/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event, properties }),
    });
    if (!res.ok) return null;
    const data = await readJsonSafe<{ telemetry?: PostHogTelemetrySummary }>(
      res
    );
    return data?.telemetry || null;
  } catch {
    return null;
  }
}

// === Phase 2: Core Brain Config, Per-Agent Models, Sprite Auto-Detect & Live Swaps ===

export async function fetchBrainProviders(
  refresh = false
): Promise<{
  providers: ProviderCatalogEntry[];
  totalProviders: number;
  source: "models.dev" | "cache" | "builtin";
  fetchedAt: string;
}> {
  const qs = refresh ? "?refresh=1" : "";
  return requestJson(
    `/api/brain/providers${qs}`,
    { method: "GET" },
    "Failed to fetch OpenCode models.dev provider catalog"
  );
}

export async function saveCoreBrainConfig(input: {
  provider?: CoreBrainProvider;
  model?: string;
  baseUrl?: string;
  thinkingEffort?: ThinkingEffort;
  apiKey?: string;
}): Promise<{
  coreBrain: CoreBrainConfig;
  brainStatus: BrainStatusInfo;
  modelSettings: AgentModelSettings;
}> {
  return requestJson(
    "/api/brain/config",
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Failed to save Core Brain model configuration"
  );
}

export async function saveAgentAdapterConfig(input: {
  engine?: WorkerCliEngine;
  model?: string;
  customModelId?: string;
  thinkingEffort?: ThinkingEffort;
  roleDefaults?: Partial<Record<ExecutiveRole, RoleDefaultAssignment>>;
}): Promise<{
  modelSettings: AgentModelSettings;
  workers: WorkerRuntimeStatus;
}> {
  return requestJson(
    "/api/workers/config",
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Failed to save agent model configuration"
  );
}

export async function detectSpriteModels(engine: WorkerCliEngine): Promise<{
  engine: WorkerCliEngine;
  models: string[];
  source: "sprite_cli" | "gemini_api" | "curated";
  detectedAt: string;
  modelSettings?: AgentModelSettings;
}> {
  return requestJson(
    `/api/workers/models?engine=${encodeURIComponent(engine)}`,
    { cache: "no-store" },
    `Failed to auto-detect models for ${engine}`,
    LONG_API_TIMEOUT_MS
  );
}

export async function mintPrivateAgentLaunchLink(
  engine: WorkerCliEngine
): Promise<{
  engine: WorkerCliEngine;
  spriteName: string;
  targetUrl: string;
  signedLaunchPath: string;
  expiresAt: string;
  ownerOnly: true;
  sshFallbackCommand: string;
}> {
  return requestJson(
    "/api/workers/launch-link",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ engine }),
    },
    `Failed to mint private launch link for ${engine}`
  );
}

export async function swapTaskStepAssignment(
  taskId: string,
  stepId: string,
  patch: {
    engine?: WorkerCliEngine;
    model?: string;
    thinkingEffort?: ThinkingEffort;
  }
): Promise<{ task: AgentTask }> {
  return requestJson(
    `/api/tasks/${encodeURIComponent(taskId)}/steps/${encodeURIComponent(stepId)}/assignment`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    },
    "Failed to swap ticket assignment"
  );
}

export async function swapTaskWorkerAssignment(
  taskId: string,
  workerId: string,
  patch: {
    engine?: WorkerCliEngine;
    model?: string;
    thinkingEffort?: ThinkingEffort;
  }
): Promise<{ task: AgentTask }> {
  return requestJson(
    `/api/tasks/${encodeURIComponent(taskId)}/workers/${encodeURIComponent(workerId)}/assignment`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    },
    "Failed to swap role assignment"
  );
}
