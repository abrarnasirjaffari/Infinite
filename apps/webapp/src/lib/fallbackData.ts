import type { AgentProfile, AgentTask, ApprovalRequest } from "@infinite/shared";

export interface SideChatSummary {
  id: string;
  title: string;
  subtitle: string;
  time: string;
  taskId?: string;
}

export const INITIAL_SIDE_CHATS: SideChatSummary[] = [
  {
    id: "side_website",
    title: "Startup website",
    subtitle: "Ready to publish · $6.82",
    time: "2m",
    taskId: "task_042",
  },
  {
    id: "side_pricing",
    title: "Competitor pricing",
    subtitle: "Saved report to Box",
    time: "1h",
  },
  {
    id: "side_launch",
    title: "Launch post",
    subtitle: "Draft ready in Slack",
    time: "3h",
  },
  {
    id: "side_checkout",
    title: "Checkout review",
    subtitle: "Fixed 2 broken links",
    time: "Yesterday",
  },
];

export const FALLBACK_APPROVAL_HISTORY: ApprovalRequest[] = [
  {
    id: "apr_011",
    taskId: "task_042",
    type: "submit",
    risk: "low",
    title: "Create Box archive folder",
    plainSummary:
      "Created a dedicated Box folder to store final screenshots and receipts.",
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
  {
    id: "apr_010",
    taskId: "task_041",
    type: "send",
    risk: "medium",
    title: "Post launch draft to Slack",
    plainSummary: "Posted the competitor pricing brief to #launches.",
    commandPreview: "slack chat:postMessage --channel #launches",
    connectorName: "slack-webhook",
    snapshotId: "ckpt_010",
    estimatedCostUsd: 0.02,
    channelsNotified: ["telegram", "slack"],
    status: "approved",
    decidedBy: "Abrar",
    decidedVia: "telegram",
    decidedAt: "13:10",
  },
  {
    id: "apr_009",
    taskId: "task_040",
    type: "delete",
    risk: "high",
    title: "Delete old staging database",
    plainSummary:
      "Blocked destructive drop and restored OS Snapshot #9 automatically.",
    commandPreview: "fly postgres destroy staging-db-old",
    connectorName: "fly-deploy-token",
    snapshotId: "Snapshot #9",
    estimatedCostUsd: 0.0,
    channelsNotified: ["web", "telegram"],
    status: "rejected",
    decidedBy: "Abrar",
    decidedVia: "web",
    decidedAt: "Yesterday",
  },
];

export const FALLBACK_PROFILE: AgentProfile = {
  name: "Infinite",
  email: "agent@infinite.dev",
  domain: "acme-cloud.fly.dev",
  authProvider: "WorkOS",
  channels: {
    telegram: { connected: true, handle: "@InfiniteAgentBot" },
    slack: { connected: true, channel: "#launches" },
    desktopTray: { connected: true, platform: "Native macOS / Windows alerts" },
  },
  connectors: [
    {
      name: "Fly.io Deploy",
      scope: "Requires approval",
      requiresApproval: true,
      keysOutsideSprite: true,
    },
    {
      name: "Box Proof Vault",
      scope: "Write receipts",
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
      name: "WorkOS Identity",
      scope: "Scoped permissions",
      requiresApproval: false,
      keysOutsideSprite: true,
    },
  ],
};

export const FALLBACK_TASKS: AgentTask[] = [
  {
    id: "task_042",
    title: "Startup website like Stripe",
    instruction:
      "Build my startup website like Stripe — Home, Pricing with an annual toggle, Docs, and Contact. Keep it under $15 and ask me before publishing.",
    status: "awaiting_approval",
    statusHeadline: "Waiting for your approval",
    budgetCapUsd: 15,
    spentUsd: 6.82,
    spriteName: "Fly.io Sprite",
    activeCheckpointId: "ckpt_014",
    previewUrl: "https://acme-cloud.fly.dev",
    workers: [
      {
        id: "w1",
        role: "Planner",
        engine: "Gemini",
        status: "done",
        currentAction: "Done",
        costUsd: 0.94,
      },
      {
        id: "w2",
        role: "Designer",
        engine: "OpenCode",
        status: "done",
        currentAction: "Done",
        costUsd: 1.68,
      },
      {
        id: "w3",
        role: "Builder",
        engine: "Claude Code",
        status: "done",
        currentAction: "Done",
        costUsd: 3.4,
      },
      {
        id: "w4",
        role: "Verifier",
        engine: "Playwright",
        status: "done",
        currentAction: "14/14",
        costUsd: 0.8,
      },
    ],
    checklist: [
      {
        id: "c1",
        title: "Plan pages & recall style memory",
        detail: "Mapped Home, Pricing, Docs & Contact using 3 saved lessons.",
        status: "done",
        worker: "Gemini",
        updatedAt: "14:22",
      },
      {
        id: "c2",
        title: "Build Homepage & navigation",
        detail: "Responsive layout verified on mobile and desktop.",
        status: "done",
        worker: "OpenCode",
        updatedAt: "14:23",
      },
      {
        id: "c3",
        title: "Rebuild Pricing with annual toggle",
        detail: "Caught missing toggle & mobile overflow — fixed automatically.",
        status: "done",
        worker: "Claude Code",
        updatedAt: "14:25",
      },
      {
        id: "c4",
        title: "Build Docs & Contact pages",
        detail: "Clean navigation and verified form links.",
        status: "done",
        worker: "OpenCode",
        updatedAt: "14:25",
      },
      {
        id: "c5",
        title: "Run visual & automated tests",
        detail: "14 of 14 browser checks passed with zero broken links.",
        status: "done",
        worker: "Playwright",
        updatedAt: "14:26",
      },
      {
        id: "c6",
        title: "Publish live to acme-cloud.fly.dev",
        detail: "Paused at Approval Firewall · Snapshot #14 saved.",
        status: "waiting_approval",
        worker: "Approval Firewall",
        updatedAt: "Waiting",
      },
      {
        id: "c7",
        title: "Archive Proof Receipt in Box",
        detail: "Saves final build, screenshots & cost breakdown.",
        status: "remaining",
        worker: "Box Vault",
        updatedAt: "Next",
      },
    ],
    pendingApproval: {
      id: "apr_014",
      taskId: "task_042",
      type: "deploy",
      risk: "high",
      title: "Publish website live to acme-cloud.fly.dev",
      plainSummary:
        "Infinite finished building and checking all 4 pages. Approve below to publish live via Fly.io Sprites Connector — your raw API keys never enter the agent's computer.",
      commandPreview: "fly deploy --app acme-cloud --strategy rolling",
      targetUrl: "https://acme-cloud.fly.dev",
      connectorName: "fly-deploy-token",
      snapshotId: "Snapshot #14",
      estimatedCostUsd: 0.18,
      channelsNotified: ["web", "desktop", "telegram", "slack"],
      status: "pending",
    },
    approvalHistory: FALLBACK_APPROVAL_HISTORY,
    checkpoints: [
      {
        id: "ckpt_014",
        label: "Snapshot #14",
        note: "Saved before publish",
        createdAt: "14:26",
        canRestore: true,
      },
      {
        id: "ckpt_013",
        label: "Snapshot #13",
        note: "Pricing fixed (14/14)",
        createdAt: "14:25",
        canRestore: true,
      },
      {
        id: "ckpt_012",
        label: "Snapshot #12",
        note: "Homepage & Docs built",
        createdAt: "14:23",
        canRestore: true,
      },
    ],
    logs: [
      {
        id: "l1",
        timestamp: "14:22:08",
        actor: "Planner",
        level: "info",
        message:
          "On it. I'll plan all four pages, build them on your workspace computer, and test both phone and desktop layouts before asking to publish.",
      },
      {
        id: "l2",
        timestamp: "14:25:42",
        actor: "Builder",
        level: "success",
        message:
          "The first Pricing draft missed the annual toggle and looked cramped on phones, so I rebuilt it. Everything passes cleanly now.",
      },
    ],
    proofReceipt: {
      id: "rcpt_0042",
      taskId: "task_042",
      boxUrl: "https://app.box.com/s/infinite-task_042-proof",
      verifiedAt: "today at 14:27",
      totalSpentUsd: 7.0,
      budgetCapUsd: 15.0,
      checkpointsSaved: 3,
      items: [
        {
          label: "Homepage & responsive layout",
          result: "3 screenshots saved",
          passed: true,
        },
        {
          label: "Pricing page (auto-fixed annual toggle)",
          result: "Passed mobile & desktop",
          passed: true,
        },
        {
          label: "Docs & Contact pages",
          result: "0 broken links",
          passed: true,
        },
        {
          label: "Automated Playwright suite",
          result: "14 / 14 passed",
          passed: true,
        },
        {
          label: "Approval Firewall sign-off",
          result: "Approved by Abrar",
          passed: true,
        },
      ],
    },
    createdAt: "2m",
  },
];
