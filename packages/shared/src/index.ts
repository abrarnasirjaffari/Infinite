export type TaskStatus =
  | "planning"
  | "working"
  | "quality_fixing"
  | "awaiting_approval"
  | "completed"
  | "stopped";

export type RiskLevel = "low" | "medium" | "high";

export type RiskyActionType = "deploy" | "send" | "pay" | "delete" | "submit";

export interface ChecklistItem {
  id: string;
  title: string;
  detail: string;
  status: "done" | "fixing" | "in_progress" | "waiting_approval" | "remaining";
  worker: string;
  updatedAt: string;
}

export interface SpecialistWorker {
  id: string;
  role: string;
  engine: "Gemini" | "OpenCode" | "Claude Code" | "Playwright";
  status: "idle" | "working" | "done" | "fixing";
  currentAction: string;
  costUsd: number;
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
  workers: SpecialistWorker[];
  checklist: ChecklistItem[];
  pendingApproval: ApprovalRequest | null;
  approvalHistory: ApprovalRequest[];
  checkpoints: SpriteCheckpoint[];
  logs: SpriteLogEntry[];
  proofReceipt: BoxProofReceipt | null;
  createdAt: string;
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
