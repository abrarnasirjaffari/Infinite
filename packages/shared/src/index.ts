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

export type ProjectMode = "new" | "existing_github" | "existing_local";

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

export interface PmBrainPlan {
  id: string;
  goalSummary: string;
  projectMode: ProjectMode;
  transport: "gemini_direct" | "sprite_connector" | "local_fallback";
  plannerModel: string;
  fastCheckModel: string;
  planningLatencyMs: number;
  firstStepDispatchedMs: number;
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
  transport: "gemini_direct" | "sprite_connector" | "local_fallback";
  primaryModel: string;
  advancedModel: string;
  fallbackModel: string;
  plannerModel: string;
  fastCheckModel: string;
  keysOutsideSprite: boolean;
  connectorName?: string;
  connectorGatewayUrl?: string;
  checkedAt: string;
}

export interface ChecklistItem {
  id: string;
  title: string;
  detail: string;
  status: "done" | "fixing" | "in_progress" | "waiting_approval" | "remaining";
  worker: string;
  executiveRole?: ExecutiveRole;
  estimatedCostUsd?: number;
  requiresApproval?: boolean;
  dispatchedAtMs?: number;
  updatedAt: string;
}

export interface SpecialistWorker {
  id: string;
  role: string;
  executiveRole?: ExecutiveRole;
  responsibility?: string;
  engine: "Gemini" | "OpenCode" | "Claude Code" | "Playwright";
  status: "idle" | "working" | "done" | "fixing";
  currentAction: string;
  costUsd: number;
  budgetUsd?: number;
}

export interface ApprovalRequest {
  id: string;
  taskId: string;
  type: RiskyActionType;
  risk: RiskLevel;
  title: string;
  plainSummary: string;
  commandPreview: string;
  targetUrl?: string;
  connectorName: string;
  snapshotId: string;
  estimatedCostUsd: number;
  channelsNotified: Array<"web" | "desktop" | "telegram" | "slack">;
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

export interface BoxProofReceipt {
  id: string;
  taskId: string;
  boxUrl: string;
  verifiedAt: string;
  totalSpentUsd: number;
  budgetCapUsd: number;
  checkpointsSaved: number;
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

export interface AgentTask {
  id: string;
  title: string;
  instruction: string;
  status: TaskStatus;
  statusHeadline: string;
  budgetCapUsd: number;
  spentUsd: number;
  spriteName: string;
  activeCheckpointId: string;
  previewUrl: string;
  projectContext?: ProjectContext;
  plan?: PmBrainPlan | null;
  workers: SpecialistWorker[];
  checklist: ChecklistItem[];
  pendingApproval: ApprovalRequest | null;
  approvalHistory: ApprovalRequest[];
  checkpoints: SpriteCheckpoint[];
  logs: SpriteLogEntry[];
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

export interface DedicatedAgentIdentity {
  accounts: AgentIdentityAccount[];
  lastUpdatedAt: string;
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
