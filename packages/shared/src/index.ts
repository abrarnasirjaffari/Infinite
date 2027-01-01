export type TaskStatus =
  | "planning"
  | "working"
  | "quality_fixing"
  | "awaiting_approval"
  | "completed"
  | "stopped";

export type RiskLevel = "low" | "medium" | "high";

export type RiskyActionType = "deploy" | "send" | "pay" | "delete" | "submit";

export type ExecutiveRole = "CEO" | "CTO" | "CFO" | "CMO";

export type ProjectMode = "chat" | "new" | "existing_github" | "existing_local";

export interface ProjectContext {
  mode: ProjectMode;
  repoUrl?: string;
  branch?: string;
  localPath?: string;
  detectedStack?: string[];
  detectedSummary?: string;
  conventions?: string[];
  autoSnapshotRequired: boolean;
}

export interface FastDecisionCheck {
  id: string;
  kind:
    | "scope_classify"
    | "risk_check"
    | "budget_check"
    | "approval_gate"
    | "quality_check";
  model: string;
  decision: "proceed" | "needs_approval" | "warn_budget" | "reject_fix";
  reason: string;
  latencyMs: number;
  estimatedCostUsd: number;
  checkedAt: string;
}

export type AgentSelectionMode = "auto" | "custom";

export type ThinkingEffort = "low" | "medium" | "high" | "xhigh" | "max";

export type CoreBrainProvider =
  | "gemini"
  | "anthropic"
  | "openai"
  | "moonshotai"
  | "deepseek"
  | "openrouter"
  | "groq"
  | "xai"
  | "mistral"
  | "togetherai"
  | "fireworks-ai"
  | "minimax"
  | "alibaba"
  | "zhipuai"
  | "ollama"
  | "custom"
  | (string & {});

export type ProviderWireProtocol =
  | "gemini"
  | "anthropic"
  | "openai-compatible";

export interface ProviderCatalogModel {
  id: string;
  name: string;
  reasoning?: boolean;
  toolCall?: boolean;
  contextLimit?: number;
  outputLimit?: number;
  costInputPer1M?: number;
  costOutputPer1M?: number;
}

export interface ProviderCatalogEntry {
  id: string;
  name: string;
  protocol: ProviderWireProtocol;
  baseUrl?: string;
  envVars: string[];
  featured?: boolean;
  models: ProviderCatalogModel[];
}

export interface CoreBrainConfig {
  provider: CoreBrainProvider;
  model: string;
  baseUrl?: string;
  thinkingEffort?: ThinkingEffort;
  apiKeyConfigured: boolean;
  apiKeyHint?: string;
  keysOutsideSprite: true;
  updatedAt: string;
}

export interface AgentAdapterConfig {
  engine: WorkerCliEngine;
  model: string;
  customModelId?: string;
  thinkingEffort: ThinkingEffort;
  detectedModels?: string[];
  lastDetectedAt?: string;
}

export interface RoleDefaultAssignment {
  engine: WorkerCliEngine;
  model?: string;
  thinkingEffort?: ThinkingEffort;
}

export interface AgentModelSettings {
  coreBrain: CoreBrainConfig;
  adapters: Record<WorkerCliEngine, AgentAdapterConfig>;
  roleDefaults: Record<ExecutiveRole, RoleDefaultAssignment>;
  updatedAt: string;
}

export interface WorkerFileDiff {
  path: string;
  status: "added" | "modified" | "deleted";
  additions: number;
  deletions: number;
  patchPreview?: string;
}

export interface WorkerProgressEvent {
  taskId: string;
  stepId: string;
  stepTitle: string;
  engine: WorkerCliEngine;
  model?: string;
  thinkingEffort?: ThinkingEffort;
  phase:
    | "starting"
    | "running"
    | "writing_files"
    | "committing"
    | "completed"
    | "failed";
  line?: string;
  filesTouched?: string[];
  diffs?: WorkerFileDiff[];
  timestamp: string;
}

export type TaskTimeWindowOption = "auto" | "1h" | "12h" | "48h" | "48h+";

export type TaskHorizonCategory = "quick" | "standard" | "long_horizon";

export interface TaskTimeBudget {
  windowMode: TaskTimeWindowOption;
  horizonCategory: TaskHorizonCategory;
  windowHours: number;
  estimatedTotalMinutes: number;
  extensionsCount: number;
  extendedHoursTotal: number;
  noHardTimeWall: boolean;
}

export interface TaskAgentPreferences {
  mode: AgentSelectionMode;
  selectedEngines: WorkerCliEngine[];
  primaryEngine?: WorkerCliEngine;
  model?: string;
  thinkingEffort?: ThinkingEffort;
  roleOverrides?: Partial<Record<ExecutiveRole, RoleDefaultAssignment>>;
}

export type BrainTransport =
  | "gemini_direct"
  | "anthropic_direct"
  | "openai_direct"
  | "openai_compatible_direct"
  | "sprite_connector"
  | "local_fallback";

export interface PmBrainPlan {
  id: string;
  goalSummary: string;
  projectMode: ProjectMode;
  transport: BrainTransport;
  plannerModel: string;
  fastCheckModel: string;
  planningLatencyMs: number;
  firstStepDispatchedMs: number;
  horizonCategory?: TaskHorizonCategory;
  estimatedTotalMinutes?: number;
  agentPreferences?: TaskAgentPreferences;
  budgetAllocation: {
    totalCapUsd: number;
    warningThresholdUsd: number;
    estimatedTotalUsd: number;
    byRole: Partial<Record<ExecutiveRole, number>>;
  };
  activeRoles: Array<{
    role: ExecutiveRole;
    title: string;
    responsibility: string;
    engine: SpecialistWorker["engine"];
    selectionReason?: string;
    budgetUsd: number;
  }>;
  riskFlags: Array<{
    action: RiskyActionType;
    reason: string;
    requiresApproval: boolean;
  }>;
  fastChecks: FastDecisionCheck[];
  qualityCriteria: string[];
  generatedAt: string;
}

export interface BrainStatusInfo {
  ready: boolean;
  transport: BrainTransport;
  primaryModel: string;
  advancedModel: string;
  fallbackModel: string;
  plannerModel: string;
  fastCheckModel: string;
  coreProvider?: CoreBrainProvider;
  coreModel?: string;
  coreBaseUrl?: string;
  coreThinkingEffort?: ThinkingEffort;
  apiKeyConfigured?: boolean;
  apiKeyHint?: string;
  keysOutsideSprite: boolean;
  connectorName?: string;
  connectorGatewayUrl?: string;
  checkedAt: string;
}

export type WorkerExecutionMode =
  | "live_cli"
  | "sprite_gemini_connector"
  | "sprite_shell"
  | "local_fallback";

export interface ActiveEngineInfo {
  engine: WorkerCliEngine;
  label: AgentPlatformDisplayName | string;
  model?: string;
  thinkingEffort?: ThinkingEffort;
  executionMode: WorkerExecutionMode | "routing";
  selectionReason?: string;
  fallbackFromNative?: boolean;
  stepId?: string;
  stepTitle?: string;
  updatedAt: string;
}

export interface ChecklistItem {
  id: string;
  title: string;
  detail: string;
  status: "done" | "fixing" | "in_progress" | "waiting_approval" | "remaining";
  worker: string;
  engine?: WorkerCliEngine;
  model?: string;
  thinkingEffort?: ThinkingEffort;
  selectionReason?: string;
  executionMode?: WorkerExecutionMode;
  fallbackFromNative?: boolean;
  executiveRole?: ExecutiveRole;
  estimatedCostUsd?: number;
  estimatedMinutes?: number;
  requiresApproval?: boolean;
  dependsOn?: string[];
  parallelGroup?: string;
  dispatchedAtMs?: number;
  updatedAt: string;
}

export type WorkerCliEngine =
  | "claude-code"
  | "opencode"
  | "codex"
  | "antigravity"
  | "cursor"
  | "openclaw"
  | "hermes"
  | "gemini";

export interface InstalledAgentPlatform {
  engine: WorkerCliEngine;
  brandId: string;
  label: string;
  shortTag: string;
  category: "coding" | "agentic_ide" | "assistant" | "memory" | "planner";
  strengths: string[];
  enabled: boolean;
  installedOnSprite: boolean;
  version?: string;
  serviceUrl?: string;
  defaultModel?: string;
  thinkingEffort?: ThinkingEffort;
  availableModels?: string[];
  authMode: "sprite_connector" | "oauth_or_connector" | "zero_key_gateway";
  keysOutsideSprite: true;
}

export interface WorkerCliAvailability {
  engine: WorkerCliEngine;
  label: string;
  binary: string;
  installed: boolean;
  enabled?: boolean;
  brandId?: string;
  shortTag?: string;
  strengths?: string[];
  version?: string;
  installCommand: string;
  serviceUrl?: string;
  authMode: "sprite_connector" | "oauth_or_connector" | "zero_key_gateway";
  keysOutsideSprite: true;
}

export interface StepOwnerLock {
  taskId: string;
  stepId: string;
  ownerWorkerId: string;
  ownerRole: ExecutiveRole;
  engine: WorkerCliEngine;
  acquiredAt: string;
  heartbeatAt: string;
  expiresAt: string;
  status: "locked" | "released" | "expired";
}

export interface TeachPlaybook {
  slug: string;
  name: string;
  description: string;
  triggers: string[];
  preferredEngine?: WorkerCliEngine;
  markdown: string;
  spritePath: string;
  builtIn?: boolean;
  updatedAt: string;
}

export type InstantCommandAction = "stop" | "pause" | "resume" | "undo" | "approve";

export interface InstantCommandResult {
  ok: boolean;
  action: InstantCommandAction;
  taskId: string;
  latencyMs: number;
  aiCostUsd: 0;
  summary: string;
  restoredCheckpointId?: string;
  releasedLocks: number;
}

export interface WorkerRunRecord {
  id: string;
  taskId: string;
  stepId: string;
  stepTitle: string;
  executiveRole: ExecutiveRole;
  engine: WorkerCliEngine;
  model?: string;
  thinkingEffort?: ThinkingEffort;
  executionMode: WorkerExecutionMode;
  fallbackFromNative?: boolean;
  workspaceDir: string;
  playbookUsed?: string;
  gitAuthor: string;
  exitCode: number;
  durationMs: number;
  stdoutPreview: string;
  filesTouched: string[];
  diffs?: WorkerFileDiff[];
  startedAt: string;
  finishedAt: string;
}

export type DetectedProjectStack =
  | "rust"
  | "node_ts"
  | "go"
  | "python"
  | "web_html"
  | "generic";

export interface StackCommandResult {
  stack: DetectedProjectStack;
  kind: "build" | "typecheck" | "test" | "lint" | "browser";
  command: string;
  exitCode: number;
  passed: boolean;
  durationMs: number;
  outputTail: string;
  errorSignature?: string;
}

export interface QualityCheckItem {
  id: string;
  label: string;
  category: "visual" | "functional" | "responsive" | "build" | "security";
  passed: boolean;
  evidence: string;
}

export interface QualityGateAttempt {
  attemptNumber: number;
  verdict: "passed" | "rejected_needs_fix";
  score: number;
  plannerRole: ExecutiveRole;
  doerEngine: WorkerCliEngine;
  proofCheckerModel: string;
  checks: QualityCheckItem[];
  defectsFound: string[];
  fixInstructions?: string;
  screenshotArtifact?: string;
  testLogSnippet: string;
  detectedStacks?: DetectedProjectStack[];
  commandResults?: StackCommandResult[];
  errorSignature?: string;
  escalatedToEngine?: WorkerCliEngine;
  fixCostUsd?: number;
  checkpointBeforeFixId?: string;
  lessonSavedId?: string;
  durationMs: number;
  checkedAt: string;
}

export interface BugFixLesson {
  id: string;
  title: string;
  defectPattern: string;
  fixApplied: string;
  tags: string[];
  taskId: string;
  storage: "pinecone" | "sprite_local";
  createdAt: string;
}

export type RecoveryDecision =
  | "auto_resumed"
  | "held_risky_action"
  | "budget_cap_locked"
  | "completed"
  | "idle";

export interface TaskBudgetLedger {
  taskId: string;
  budgetCapUsd: number;
  spentUsd: number;
  warningThresholdUsd: number;
  warning80Emitted: boolean;
  hardCapTripped: boolean;
  verifiedZeroActiveWorkers: boolean;
  entries: Array<{
    id: string;
    stepId: string;
    actor: string;
    amountUsd: number;
    recordedAt: string;
  }>;
  updatedAt: string;
}

export interface TaskResilienceState {
  taskId: string;
  startedAtIso: string;
  expiresAtIso: string;
  windowHours?: number;
  extensionsCount?: number;
  noHardTimeWall?: boolean;
  lastCheckpointId: string;
  lastPersistedAt: string;
  lastCompletedStepIndex: number;
  interruptedStepId?: string;
  interruptedStepTitle?: string;
  interruptedStepRisky?: boolean;
  recoveryCount: number;
  lastRecoveryDecision: RecoveryDecision;
  lastRecoveryNote?: string;
  persistedToLocalDisk: boolean;
  persistedToSpriteDisk: boolean;
  budgetLedger: TaskBudgetLedger;
}

export type MemoryCategory = "preference" | "task_context" | "bug_fix";

export interface MemoryEntry {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  tags: string[];
  taskId?: string;
  storage: "pinecone" | "sprite_local";
  score?: number;
  createdAt: string;
  updatedAt: string;
}

export interface PineconeMemoryStatus {
  connected: boolean;
  indexName: string;
  host?: string;
  dimension: number;
  metric: string;
  namespace: string;
  totalVectors: number;
  localEntryCount: number;
  embeddingModel: string;
  keysOutsideSprite: true;
  checkedAt: string;
  error?: string;
}

export interface SpeedClockSample {
  id: string;
  stage:
    | "fast_check"
    | "step1_dispatch"
    | "plan_total"
    | "zero_ai_command"
    | "worker_run"
    | "quality_gate";
  label: string;
  latencyMs: number;
  aiCostUsd: number;
  recordedAt: string;
}

export interface SpeedClockSummary {
  totalSamples: number;
  zeroAiCommandCount: number;
  avgFastCheckMs: number;
  avgStep1DispatchMs: number;
  avgZeroAiCommandMs: number;
  recentSamples: SpeedClockSample[];
}

export interface DoctorCheckItem {
  id: string;
  name: string;
  status: "pass" | "warn" | "fail";
  detail: string;
  durationMs: number;
}

export interface DoctorReport {
  ok: boolean;
  passedCount: number;
  warnCount: number;
  failCount: number;
  totalDurationMs: number;
  checks: DoctorCheckItem[];
  speedClocks: SpeedClockSummary;
  checkedAt: string;
}

export interface LocalProjectEntry {
  name: string;
  path: string;
  stackHints: string[];
  hasGit: boolean;
}

export interface BloodBrowserStatus {
  engine: "blood-browser";
  installed: boolean;
  spriteName: string;
  spriteMode: "live" | "local_fallback";
  binaryPath?: string;
  version?: string;
  sizeMb?: number;
  cdpReady: boolean;
  mcpReady: boolean;
  mcpCommand: string;
  installScriptPath: string;
  repoUrl: string;
  checkedAt: string;
  error?: string;
}

export interface BloodBrowserViewportResult {
  viewport: "desktop" | "mobile";
  width: number;
  height: number;
  screenshotRelPath: string;
  screenshotBytes: number;
  horizontalOverflowPx?: number;
  passed: boolean;
  durationMs: number;
}

export interface BloodBrowserInspectResult {
  ok: boolean;
  engine: "blood-browser";
  url: string;
  title?: string;
  markdownPreview?: string;
  linkCount?: number;
  interactiveCount?: number;
  viewports: BloodBrowserViewportResult[];
  durationMs: number;
  error?: string;
}

export type ChannelPlatform = "telegram" | "slack";

export interface ChannelPairingCode {
  code: string;
  channel: ChannelPlatform;
  createdAt: string;
  expiresAt: string;
  status: "pending" | "paired" | "expired";
  claimedBy?: string;
  claimedAt?: string;
}

export interface ChannelPairedTarget {
  id: string;
  channel: ChannelPlatform;
  chatId: string;
  label: string;
  pairedAt: string;
  pairedByCode: string;
  active: boolean;
}

export interface ChannelProgressMessage {
  taskId: string;
  channel: ChannelPlatform;
  chatId: string;
  messageId: string;
  editCount: number;
  lastText: string;
  liveDelivered: boolean;
  updatedAt: string;
}

export interface ChannelActivityEvent {
  id: string;
  channel: ChannelPlatform;
  direction: "outbound" | "inbound";
  kind:
    | "pairing"
    | "progress_create"
    | "progress_edit"
    | "approval_card"
    | "approval_callback"
    | "voice_note"
    | "command";
  summary: string;
  liveDelivered: boolean;
  timestamp: string;
}

export interface ChannelStatusSummary {
  telegram: {
    configured: boolean;
    enabled: boolean;
    mode: "live_bot_api" | "pairing_sandbox";
    botHandle: string;
    defaultChatId?: string;
    pairedCount: number;
    webhookPath: string;
  };
  slack: {
    configured: boolean;
    enabled: boolean;
    mode: "live_web_api" | "pairing_sandbox";
    channelName: string;
    defaultChannelId?: string;
    signingSecretConfigured: boolean;
    pairedCount: number;
    eventsPath: string;
    interactionsPath: string;
  };
  deepgramVoiceNotesReady: boolean;
  activePairingCodes: ChannelPairingCode[];
  pairedTargets: ChannelPairedTarget[];
  progressMessages: ChannelProgressMessage[];
  recentEvents: ChannelActivityEvent[];
  checkedAt: string;
}

export interface WatchdogEventRecord {
  id: string;
  taskId: string;
  eventType:
    | "tick"
    | "stalled_detected"
    | "task_woken"
    | "risky_held"
    | "budget_stopped"
    | "locks_reaped";
  detail: string;
  createdAt: string;
}

export interface WatchdogStatusSummary {
  running: boolean;
  intervalSec: number;
  stallThresholdSec: number;
  tickCount: number;
  stalledWakesCount: number;
  locksReapedCount: number;
  lastTickAt?: string;
  recentEvents: WatchdogEventRecord[];
}

export interface ResilienceStatusSummary {
  storageBackend?: "sqlite" | "json";
  dbPath?: string;
  storageDir: string;
  spriteStateDir: string;
  heartbeatIntervalSec: number;
  maxHorizonHours: 48;
  persistedTaskCount: number;
  recoverableTasks: Array<{
    taskId: string;
    title: string;
    decision: RecoveryDecision;
    lastCheckpointId: string;
    spentUsd: number;
    budgetCapUsd: number;
    note: string;
  }>;
  watchdog?: WatchdogStatusSummary;
  checkedAt: string;
}

export interface QualityGateReport {
  id: string;
  taskId: string;
  stepId: string;
  stepTitle: string;
  status:
    | "passed"
    | "failed_max_retries"
    | "stopped_budget_cap"
    | "paused_stuck_loop";
  maxAttempts: number;
  attempts: QualityGateAttempt[];
  detectedStacks?: DetectedProjectStack[];
  escalationsCount?: number;
  stuckLoopDetected?: boolean;
  stuckErrorSignature?: string;
  totalFixCostUsd?: number;
  lessonsSaved: BugFixLesson[];
  lessonsRecalled: BugFixLesson[];
  finalScore: number;
  totalDurationMs: number;
  completedAt: string;
}

export interface WorkerRuntimeStatus {
  spriteName: string;
  spriteMode: "live" | "local_fallback";
  gitBotIdentity: {
    handle: string;
    email: string;
    tokenTtlMinutes: number;
    zeroRawKeysInSprite: true;
  };
  clis: WorkerCliAvailability[];
  installedPlatforms?: InstalledAgentPlatform[];
  enabledEngines?: WorkerCliEngine[];
  modelSettings?: AgentModelSettings;
  activeLocks: StepOwnerLock[];
  playbooks: TeachPlaybook[];
  recentRuns: WorkerRunRecord[];
  checkedAt: string;
}

export type AgentPlatformDisplayName =
  | "Gemini"
  | "OpenCode"
  | "Claude Code"
  | "Codex"
  | "Antigravity"
  | "Cursor"
  | "OpenClaw"
  | "Hermes Agent"
  | "Playwright";

export interface SpecialistWorker {
  id: string;
  role: string;
  executiveRole?: ExecutiveRole;
  responsibility?: string;
  engine: AgentPlatformDisplayName;
  model?: string;
  thinkingEffort?: ThinkingEffort;
  selectionReason?: string;
  executionMode?: WorkerExecutionMode;
  status: "idle" | "working" | "done" | "fixing";
  currentAction: string;
  costUsd: number;
  budgetUsd?: number;
}

export type ApprovalScope = "once" | "for_task";

export type FirewallHoldReason =
  | "policy_ask_first"
  | "cost_spike"
  | "existing_repo_edit"
  | "live_deploy"
  | "destructive_blocked"
  | "crash_recovery_hold";

export interface FirewallActionCard {
  approvalId: string;
  taskId: string;
  title: string;
  summary: string;
  commandPreview: string;
  commandHash: string;
  confirmToken: string;
  snapshotId: string;
  estimatedCostUsd: number;
  costSpikePct?: number;
  channels: Array<"web" | "desktop" | "telegram" | "slack">;
  actions: Array<{
    id: "approve_once" | "approve_for_task" | "reject_undo";
    label: string;
    callbackPayload: string;
    disabled?: boolean;
  }>;
  dispatchedAt: string;
}

export interface FirewallPolicyToggle {
  type: RiskyActionType;
  title: string;
  subtitle: string;
  enabled: boolean;
  permissionTool: string;
}

export interface FirewallTaskGrant {
  id: string;
  taskId: string;
  actionType: RiskyActionType;
  connectorName: string;
  grantedBy: string;
  grantedVia: "web" | "desktop" | "telegram" | "slack" | "voice";
  grantedAt: string;
  usesCount: number;
}

export interface FirewallAuditEvent {
  id: string;
  taskId: string;
  approvalId?: string;
  actionType: RiskyActionType;
  outcome:
    | "held"
    | "approved_once"
    | "approved_for_task"
    | "auto_allowed_by_grant"
    | "rejected_rolled_back"
    | "blocked_policy"
    | "blocked_replay"
    | "blocked_tamper"
    | "blocked_expired"
    | "cost_spike_hold";
  commandPreview: string;
  commandHash?: string;
  snapshotId?: string;
  actor: string;
  detail: string;
  recordedAt: string;
}

export interface FirewallStatusSummary {
  active: true;
  costSpikeThresholdPct: number;
  policies: FirewallPolicyToggle[];
  pendingCount: number;
  activeGrants: FirewallTaskGrant[];
  stats: {
    totalIntercepted: number;
    approvedCount: number;
    rejectedCount: number;
    costSpikeHolds: number;
    replayBlocks: number;
    tamperBlocks: number;
    policyBlocks: number;
  };
  recentAudit: FirewallAuditEvent[];
  checkedAt: string;
}

export interface ApprovalRequest {
  id: string;
  taskId: string;
  type: RiskyActionType;
  risk: RiskLevel;
  title: string;
  plainSummary: string;
  commandPreview: string;
  commandHash?: string;
  confirmToken?: string;
  tokenConsumed?: boolean;
  expiresAt?: string;
  baselineCostUsd?: number;
  costSpikePct?: number;
  costSpikeTriggered?: boolean;
  holdReason?: FirewallHoldReason;
  allowForTaskScope?: boolean;
  approvalScope?: ApprovalScope;
  targetUrl?: string;
  publishedUrl?: string;
  connectorName: string;
  snapshotId: string;
  estimatedCostUsd: number;
  channelsNotified: Array<"web" | "desktop" | "telegram" | "slack">;
  channelCard?: FirewallActionCard;
  status: "pending" | "approved" | "rejected";
  decidedBy?: string;
  decidedVia?: "web" | "desktop" | "telegram" | "slack" | "voice";
  decidedAt?: string;
}

export interface SpriteCheckpoint {
  id: string;
  label: string;
  note: string;
  createdAt: string;
  canRestore: boolean;
  source?: "fly_sprite" | "local";
}

export interface SpriteConnectorStatus {
  id?: string;
  name: string;
  provider: string;
  baseApiUrl: string;
  gatewayUrl: string;
  scope: string;
  requiresApproval: boolean;
  autoSnapshotBeforeCall: boolean;
  keysOutsideSprite: true;
  status: "connected" | "configured_needs_secret" | "unregistered";
  allowedEndpoints?: string[];
  blockedEndpoints?: string[];
}

export interface SpriteStatusInfo {
  mode: "live" | "local_fallback";
  spriteName: string;
  spriteId?: string;
  organization?: string;
  backend: "sprites_2" | "sprites_1" | "local";
  status: string;
  url?: string;
  labels: string[];
  currentCheckpointId?: string;
  gatewayBaseUrl: string;
  egressPolicyMode: "deny-by-default" | "unrestricted";
  networkPolicyRuleCount: number;
  checkpoints: SpriteCheckpoint[];
  connectors: SpriteConnectorStatus[];
  zeroRawKeysVerified: boolean;
  checkedAt: string;
  error?: string;
}

export interface SpriteCheckpointTestStep {
  name: string;
  passed: boolean;
  detail: string;
  durationMs: number;
}

export interface SpriteCheckpointTestResult {
  passed: boolean;
  mode: "live" | "local_fallback";
  spriteName: string;
  backend: "sprites_2" | "sprites_1" | "local";
  checkpointId?: string;
  zeroRawKeysVerified: boolean;
  leakedEnvVars: string[];
  durationMs: number;
  steps: SpriteCheckpointTestStep[];
  error?: string;
}

export interface ProofArtifactItem {
  name: string;
  kind: "build" | "screenshot_desktop" | "screenshot_mobile" | "test_log" | "audit_log" | "manifest";
  contentType: string;
  sizeBytes: number;
  sha256: string;
  storage: "box_live" | "local_vault";
  boxFileId?: string;
  downloadPath: string;
}

export interface BoxVaultStatus {
  configured: boolean;
  mode: "box_live" | "local_signed_vault";
  authMode?:
    | "sprite_oauth_connector"
    | "ccg_auto_refresh"
    | "developer_token"
    | "unconfigured";
  tokenHealth?: "healthy" | "expiring_soon" | "expired" | "unconfigured";
  ccgConfigured?: boolean;
  tokenUpdatedAt?: string;
  estimatedExpiresAt?: string;
  expiresInMinutes?: number;
  accountName?: string;
  accountLogin?: string;
  rootFolderId: string;
  localVaultDir: string;
  archivedBundleCount: number;
  keysOutsideSprite: true;
  checkedAt: string;
  error?: string;
}

export interface BoxProofReceipt {
  id: string;
  taskId: string;
  boxUrl: string;
  publishedUrl?: string;
  deploymentId?: string;
  boxFolderId?: string;
  storage?: "box_live" | "local_signed_vault";
  bundleHash?: string;
  secretsScrubbed?: boolean;
  verifiedAt: string;
  totalSpentUsd: number;
  budgetCapUsd: number;
  checkpointsSaved: number;
  artifacts?: ProofArtifactItem[];
  items: Array<{
    label: string;
    result: string;
    passed: boolean;
  }>;
}

export interface SpriteLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  level: "info" | "warn" | "success" | "firewall";
  message: string;
}

export interface ChatMessageOption {
  id: string;
  label: string;
  action:
    | "approve_once"
    | "approve_for_task"
    | "reject_undo"
    | "open_preview"
    | "open_box"
    | "reply";
  replyText?: string;
  danger?: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  source?: "chat" | "live_call";
  reaction?: string;
  link?: {
    label: string;
    href?: string;
    action?: "open_preview" | "open_box";
    suffix?: string;
  };
  options?: ChatMessageOption[];
}

export interface ChatStreamDeltaEvent {
  taskId: string;
  messageId: string;
  delta?: string;
  text: string;
  done?: boolean;
}

export interface AgentTask {
  id: string;
  ownerScope?: string;
  title: string;
  instruction: string;
  status: TaskStatus;
  statusHeadline: string;
  budgetCapUsd: number;
  spentUsd: number;
  spriteName: string;
  activeCheckpointId: string;
  previewUrl: string;
  publishedUrl?: string;
  publishedAt?: string;
  deploymentId?: string;
  projectContext?: ProjectContext;
  agentPreferences?: TaskAgentPreferences;
  timeWindow?: TaskTimeWindowOption;
  timeBudget?: TaskTimeBudget;
  activeEngine?: ActiveEngineInfo | null;
  plan?: PmBrainPlan | null;
  paused?: boolean;
  pinned?: boolean;
  archived?: boolean;
  activeLocks?: StepOwnerLock[];
  workerRuns?: WorkerRunRecord[];
  qualityReports?: QualityGateReport[];
  resilience?: TaskResilienceState;
  workers: SpecialistWorker[];
  checklist: ChecklistItem[];
  pendingApproval: ApprovalRequest | null;
  approvalHistory: ApprovalRequest[];
  checkpoints: SpriteCheckpoint[];
  logs: SpriteLogEntry[];
  chatMessages?: ChatMessage[];
  proofReceipt: BoxProofReceipt | null;
  createdAt: string;
}

export type PermissionMode = "allowed" | "ask_first" | "off";

export type WorkOSRole = "owner" | "operator" | "viewer";

export interface ScopedPermissionRule {
  id: string;
  tool: string;
  label: string;
  description: string;
  risk: RiskLevel;
  mode: PermissionMode;
  requiresRole: WorkOSRole;
}

export interface WorkOSUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: WorkOSRole;
  organizationId?: string;
  profilePictureUrl?: string;
}

export interface WorkOSAuthSession {
  authenticated: boolean;
  workosConfigured: boolean;
  mode: "workos_live" | "local_dev";
  user: WorkOSUser | null;
  permissions: ScopedPermissionRule[];
  redirectUri: string;
}

export type AgentIdentityId = "agentmail" | "github_bot" | "x_social";

export interface AgentIdentityAccount {
  id: AgentIdentityId;
  label: string;
  provider: string;
  handle: string;
  status: "connected" | "paused" | "setup_required";
  mode: PermissionMode;
  zeroKeysInSprite: true;
  scopeSummary: string;
  guardrailNote: string;
  filterOtpEmails?: boolean;
  tokenTtlMinutes?: number;
  lastRevokedAt?: string;
}

export interface AgentMailMessage {
  id: string;
  from: string;
  to: string;
  subject: string;
  sanitizedBody: string;
  otpRedacted: boolean;
  redactedCount: number;
  receivedAt: string;
  source: "agentmail_live" | "sandbox";
}

export interface GithubBotScopedLease {
  id: string;
  botHandle: string;
  repository: string;
  permissions: string[];
  tokenPrefix: string;
  ttlMinutes: number;
  issuedAt: string;
  expiresAt: string;
  revoked: boolean;
  selfMergeBlocked: true;
  zeroKeysInSprite: true;
  mode: "github_app_live" | "scoped_sandbox";
}

export interface XSocialDraftPost {
  id: string;
  handle: string;
  text: string;
  charCount: number;
  approvalId?: string;
  status: "held_for_approval" | "published" | "blocked_revoked";
  createdAt: string;
}

export interface DedicatedAgentIdentity {
  accounts: AgentIdentityAccount[];
  inbox?: AgentMailMessage[];
  activeGithubLeases?: GithubBotScopedLease[];
  recentXDrafts?: XSocialDraftPost[];
  lastUpdatedAt: string;
}

export type VoiceCommandIntent =
  | "approve_once"
  | "approve_for_task"
  | "reject_undo"
  | "instant_command"
  | "new_goal";

export interface VoiceTranscriptEvent {
  id: string;
  source: "web_mic" | "telegram_voice" | "slack_voice";
  provider: "deepgram_nova3" | "browser_speech_fallback";
  transcript: string;
  intent: VoiceCommandIntent;
  extractedBudgetUsd?: number;
  confidence: number;
  latencyMs: number;
  taskId?: string;
  recordedAt: string;
}

export interface VoicePartialPrewarmResult {
  partialText: string;
  detectedIntent: VoiceCommandIntent;
  extractedBudgetUsd?: number;
  prewarmedMemoryCount: number;
  prewarmedTitles: string[];
  latencyMs: number;
}

export interface LiveCallTranscriptTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
}

export interface LiveCallToolEvent {
  id: string;
  name: string;
  ok: boolean;
  summary: string;
  timestamp: string;
}

export type LiveCallAgentPhase =
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "fallback"
  | "error";

export interface DeepgramVoiceStatus {
  configured: boolean;
  mode: "deepgram_nova3_live" | "browser_speech_hybrid";
  model: "nova-3";
  voiceAgentReady: boolean;
  voiceAgentEndpoint: "wss://agent.deepgram.com/v1/agent/converse";
  voiceAgentSttModel: "flux-general-en";
  voiceAgentTtsModel: "flux-kit-en";
  voiceAgentThinkModel: "gemini-3.8-flash";
  activeLiveCallCount: number;
  streamingPartialReady: true;
  telegramVoiceNotesReady: true;
  keysOutsideSprite: true;
  connectorName: "infinite-deepgram-voice";
  recentEvents: VoiceTranscriptEvent[];
  checkedAt: string;
}

export interface PostHogEventRecord {
  id: string;
  event: string;
  distinctId: string;
  properties: Record<string, string | number | boolean | undefined>;
  deliveredLive: boolean;
  recordedAt: string;
}

export interface PostHogTelemetrySummary {
  configured: boolean;
  mode: "posthog_live" | "local_telemetry";
  host: string;
  totalEvents: number;
  liveDeliveredCount: number;
  kpis: {
    avgBuildSpeedMs: number;
    avgFixLoopCount: number;
    avgApprovalLatencyMs: number;
    taskSuccessRatePct: number;
    qualityPassCount: number;
    approvalCount: number;
  };
  recentEvents: PostHogEventRecord[];
  checkedAt: string;
}

export interface AgentProfile {
  name: string;
  email: string;
  domain: string;
  authProvider: "WorkOS";
  channels: {
    telegram: { connected: boolean; handle: string };
    slack: { connected: boolean; channel: string };
    desktopTray: { connected: boolean; platform: string };
  };
  connectors: Array<{
    name: string;
    scope: string;
    requiresApproval: boolean;
    keysOutsideSprite: true;
  }>;
}
