import type { AgentProfile, AgentTask, ApprovalRequest } from "@infinite/shared";

const now = () =>
  new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

export const profile: AgentProfile = {
  name: "Infinite",
  email: "agent@infinite.dev",
  domain: "acme-cloud.fly.dev",
  authProvider: "WorkOS",
  channels: {
    telegram: { connected: true, handle: "@InfiniteAgentBot" },
    slack: { connected: true, channel: "#launches" },
    desktopTray: { connected: true, platform: "Desktop App" },
  },
  connectors: [
    { name: "Fly.io Deploy", scope: "Production deploy", requiresApproval: true, keysOutsideSprite: true },
    { name: "Box Proof Vault", scope: "Archive receipts & screenshots", requiresApproval: false, keysOutsideSprite: true },
    { name: "Pinecone Memory", scope: "48h task recall", requiresApproval: false, keysOutsideSprite: true },
    { name: "Deepgram Voice", scope: "Voice instructions & approval", requiresApproval: false, keysOutsideSprite: true },
    { name: "WorkOS Auth", scope: "Identity & scoped permissions", requiresApproval: false, keysOutsideSprite: true },
    { name: "PostHog", scope: "Quality & speed metrics", requiresApproval: false, keysOutsideSprite: true },
  ],
};

const initialApproval: ApprovalRequest = {
  id: "apr_014",
  taskId: "task_042",
  type: "deploy",
  risk: "high",
  title: "Publish your website to acme-cloud.fly.dev",
  plainSummary:
    "All 4 pages passed visual and automated checks. Ready to publish your finished website live to Fly.io.",
  commandPreview: "fly deploy --app acme-cloud --strategy rolling",
  targetUrl: "https://acme-cloud.fly.dev",
  connectorName: "fly-deploy-token",
  snapshotId: "ckpt_014",
  estimatedCostUsd: 0.18,
  channelsNotified: ["web", "desktop", "telegram", "slack"],
  status: "pending",
};

export const tasks: AgentTask[] = [
  {
    id: "task_042",
    title: "Startup website like Stripe",
    instruction:
      "Create my startup website like Stripe — Home, Pricing with annual toggle, Docs, and Contact. Check everything on mobile and desktop, then ask me before publishing.",
    status: "awaiting_approval",
    statusHeadline: "Ready to publish — waiting for your approval",
    budgetCapUsd: 15,
    spentUsd: 6.82,
    spriteName: "fly-sprite-01",
    activeCheckpointId: "ckpt_014",
    previewUrl: "https://acme-cloud.fly.dev/pricing",
    workers: [
      { id: "w1", role: "Lead Planner", engine: "Gemini", status: "done", currentAction: "Verified all 4 pages against goal", costUsd: 0.94 },
      { id: "w2", role: "Designer", engine: "OpenCode", status: "done", currentAction: "Layout, typography & responsive grid", costUsd: 1.68 },
      { id: "w3", role: "Builder", engine: "Claude Code", status: "done", currentAction: "Rebuilt Pricing page with annual toggle", costUsd: 3.4 },
      { id: "w4", role: "Verifier", engine: "Playwright", status: "done", currentAction: "14 / 14 visual & link checks passed", costUsd: 0.8 },
    ],
    checklist: [
      { id: "c1", title: "Plan pages & recall style preferences", detail: "Mapped Home, Pricing, Docs & Contact with 3 saved memory lessons.", status: "done", worker: "Gemini", updatedAt: "14:22" },
      { id: "c2", title: "Build Homepage & navigation", detail: "Responsive hero, clear value prop, and fast navigation.", status: "done", worker: "OpenCode", updatedAt: "14:23" },
      { id: "c3", title: "Fix Pricing page (Quality Gate catch)", detail: "First draft missed the annual toggle and overflowed on phones. Automatically rebuilt and verified.", status: "done", worker: "Claude Code", updatedAt: "14:25" },
      { id: "c4", title: "Build Docs & Contact pages", detail: "Clean documentation layout and verified contact form.", status: "done", worker: "OpenCode", updatedAt: "14:25" },
      { id: "c5", title: "Run visual & automated checks", detail: "14 / 14 checks passed across mobile and desktop viewports.", status: "done", worker: "Playwright", updatedAt: "14:26" },
      { id: "c6", title: "Publish live to Fly.io", detail: "Paused at Approval Firewall. Snapshot saved so you can undo in 1 click.", status: "waiting_approval", worker: "Approval Firewall", updatedAt: "14:26" },
      { id: "c7", title: "Save verified Proof Receipt in Box", detail: "Uploads final files, screenshots, test logs & spend summary.", status: "remaining", worker: "Box Vault", updatedAt: "Queued" },
    ],
    pendingApproval: initialApproval,
    approvalHistory: [
      {
        id: "apr_011",
        taskId: "task_042",
        type: "submit",
        risk: "low",
        title: "Create Box folder for proof archive",
        plainSummary: "Created a dedicated Box folder to store final screenshots and receipts.",
        commandPreview: "box folders:create /infinite/task_042",
        connectorName: "box-proof-vault",
        snapshotId: "ckpt_011",
        estimatedCostUsd: 0.0,
        channelsNotified: ["web"],
        status: "approved",
        decidedBy: "Abrar",
        decidedVia: "web",
        decidedAt: "14:21",
      },
    ],
    checkpoints: [
      { id: "ckpt_014", label: "Snapshot #14", note: "Auto-saved right before publishing live", createdAt: "14:26", canRestore: true },
      { id: "ckpt_013", label: "Snapshot #13", note: "Pricing page fixed and verified (14/14 checks)", createdAt: "14:25", canRestore: true },
      { id: "ckpt_012", label: "Snapshot #12", note: "Homepage & Docs built", createdAt: "14:23", canRestore: true },
      { id: "ckpt_011", label: "Snapshot #11", note: "Project initialized on Fly.io Sprite", createdAt: "14:21", canRestore: true },
    ],
    logs: [
      { id: "l1", timestamp: "14:22:08", actor: "Planner", level: "info", message: "Planned 4 pages (Home, Pricing, Docs, Contact) · budget cap $15.00" },
      { id: "l2", timestamp: "14:24:19", actor: "Quality Gate", level: "warn", message: "Rejected Pricing draft — missing annual billing toggle and mobile fit" },
      { id: "l3", timestamp: "14:25:42", actor: "Builder", level: "success", message: "Rebuilt Pricing page · 14/14 visual and link checks passed" },
      { id: "l4", timestamp: "14:26:01", actor: "Sprite", level: "info", message: "Saved restore point ckpt_014 on fly-sprite-01" },
      { id: "l5", timestamp: "14:26:03", actor: "Firewall", level: "firewall", message: "Paused publish action — waiting for your approval" },
    ],
    proofReceipt: null,
    createdAt: "Today, 14:21",
  },
];

export function createNewTask(instruction: string, budgetCapUsd: number): AgentTask {
  const id = `task_${Math.floor(100 + Math.random() * 900)}`;
  const shortTitle = instruction.trim().slice(0, 44) + (instruction.trim().length > 44 ? "..." : "");
  const task: AgentTask = {
    id,
    title: shortTitle,
    instruction,
    status: "planning",
    statusHeadline: "Planning your goal and assembling the team...",
    budgetCapUsd: Math.max(1, Math.min(budgetCapUsd || 15, 500)),
    spentUsd: 0.14,
    spriteName: "fly-sprite-01",
    activeCheckpointId: "ckpt_001",
    previewUrl: "https://acme-cloud.fly.dev",
    workers: [
      { id: "w1", role: "Lead Planner", engine: "Gemini", status: "working", currentAction: "Breaking goal into clear steps", costUsd: 0.14 },
      { id: "w2", role: "Designer", engine: "OpenCode", status: "idle", currentAction: "Standing by", costUsd: 0 },
      { id: "w3", role: "Builder", engine: "Claude Code", status: "idle", currentAction: "Standing by", costUsd: 0 },
      { id: "w4", role: "Verifier", engine: "Playwright", status: "idle", currentAction: "Standing by", costUsd: 0 },
    ],
    checklist: [
      { id: "c1", title: "Understand goal & recall past context", detail: "Reading preferences from Pinecone memory.", status: "in_progress", worker: "Gemini", updatedAt: now() },
      { id: "c2", title: "Create visual layout & pages", detail: "Waiting for plan.", status: "remaining", worker: "OpenCode", updatedAt: "Queued" },
      { id: "c3", title: "Verify quality & fix weak spots", detail: "Automated visual and functional audit.", status: "remaining", worker: "Playwright", updatedAt: "Queued" },
      { id: "c4", title: "Ask your approval before publishing", detail: "Auto-saves restore point before any risky action.", status: "remaining", worker: "Approval Firewall", updatedAt: "Queued" },
      { id: "c5", title: "Deliver verified Proof Receipt in Box", detail: "Files, screenshots, logs & spend summary.", status: "remaining", worker: "Box Vault", updatedAt: "Queued" },
    ],
    pendingApproval: null,
    approvalHistory: [],
    checkpoints: [
      { id: "ckpt_001", label: "Snapshot #1", note: "Fresh Sprite workspace initialized", createdAt: now(), canRestore: true },
    ],
    logs: [
      { id: "l1", timestamp: now(), actor: "Planner", level: "info", message: `Started "${shortTitle}" with hard budget cap $${budgetCapUsd.toFixed(2)}` },
    ],
    proofReceipt: null,
    createdAt: "Just now",
  };
  tasks.unshift(task);
  return task;
}
