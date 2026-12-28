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
    spriteName: "infinite-sprite-01",
    activeCheckpointId: "ckpt_014",
    previewUrl: "https://acme-cloud.fly.dev",
    projectContext: {
      mode: "new",
      detectedStack: ["Next.js", "TypeScript", "Tailwind CSS", "Fly.io Sprite"],
      detectedSummary:
        "Fresh startup website workspace on persistent Fly.io Sprite.",
      conventions: [
        "Responsive mobile & desktop layouts verified via Playwright",
        "Auto-snapshot Sprite before Approval Firewall publish",
      ],
      autoSnapshotRequired: false,
    },
    plan: {
      id: "plan_042",
      goalSummary:
        "Plan, build, QA-verify, and deploy a 4-page Stripe-style startup website under a strict $15.00 budget cap.",
      projectMode: "new",
      transport: "gemini_direct",
      plannerModel: "gemini-4-neon",
      fastCheckModel: "gemini-helium",
      planningLatencyMs: 2840,
      firstStepDispatchedMs: 1420,
      budgetAllocation: {
        totalCapUsd: 15,
        warningThresholdUsd: 12,
        estimatedTotalUsd: 7.0,
        byRole: { CEO: 2.25, CTO: 6.75, CMO: 4.5, CFO: 1.5 },
      },
      activeRoles: [
        {
          role: "CEO",
          title: "CEO · Lead Strategist",
          responsibility:
            "Scope Home, Pricing, Docs & Contact and enforce final quality acceptance.",
          engine: "Gemini",
          budgetUsd: 2.25,
        },
        {
          role: "CMO",
          title: "CMO · Design & Copy",
          responsibility:
            "Craft Stripe-inspired typography, layout rhythm, pricing tiers & docs copy.",
          engine: "OpenCode",
          budgetUsd: 4.5,
        },
        {
          role: "CTO",
          title: "CTO · Builder & QA",
          responsibility:
            "Build responsive pages inside Fly.io Sprite and run 14 Playwright checks.",
          engine: "Claude Code",
          budgetUsd: 6.75,
        },
        {
          role: "CFO",
          title: "CFO · Budget & Firewall",
          responsibility:
            "Guard $15.00 hard cap (80% warning at $12) and hold live deploy for sign-off.",
          engine: "Gemini",
          budgetUsd: 1.5,
        },
      ],
      riskFlags: [
        {
          action: "deploy",
          reason:
            "Publishing live to acme-cloud.fly.dev requires explicit approval.",
          requiresApproval: true,
        },
      ],
      fastChecks: [
        {
          id: "fchk_042a",
          kind: "approval_gate",
          model: "gemini-helium",
          decision: "needs_approval",
          reason:
            "Flagged live Fly.io deploy — Approval Firewall & auto-snapshot armed.",
          latencyMs: 390,
          estimatedCostUsd: 0.0002,
          checkedAt: "14:21:04",
        },
      ],
      qualityCriteria: [
        "All 4 pages render cleanly on mobile (390px) and desktop (1440px)",
        "Pricing page includes working monthly/annual billing toggle",
        "Zero broken links or console errors in Playwright suite",
      ],
      generatedAt: "14:21:07",
    },
    qualityReports: [
      {
        id: "qgate_042",
        taskId: "task_042",
        stepId: "c3",
        stepTitle: "Verify Pricing page & mobile responsiveness",
        status: "passed",
        maxAttempts: 3,
        finalScore: 96,
        totalDurationMs: 14820,
        completedAt: "14:25:42",
        lessonsRecalled: [],
        lessonsSaved: [
          {
            id: "lesson_pricing_toggle",
            title:
              "Always wire working monthly/annual pricing toggle & mobile card stack",
            defectPattern:
              "First Pricing draft omitted annual toggle and overflowed horizontally at 390px mobile width.",
            fixApplied:
              "Added interactive monthly/annual toggle + single-column responsive stack below 768px.",
            tags: ["pricing", "mobile", "responsive", "toggle"],
            taskId: "task_042",
            storage: "sprite_local",
            createdAt: "2026-12-28T14:25:00.000Z",
          },
        ],
        attempts: [
          {
            attemptNumber: 1,
            verdict: "rejected_needs_fix",
            score: 54,
            plannerRole: "CEO",
            doerEngine: "claude-code",
            proofCheckerModel: "gemini-4-neon",
            checks: [],
            defectsFound: [
              "Missing interactive monthly/annual pricing toggle",
              "Pricing cards overflow horizontally on 390px mobile screens",
            ],
            checkpointBeforeFixId: "ckpt_012",
            testLogSnippet: "Attempt 1: 2 defects caught by NOCA Proof Checker",
            durationMs: 6940,
            checkedAt: "14:24:19",
          },
          {
            attemptNumber: 2,
            verdict: "passed",
            score: 96,
            plannerRole: "CEO",
            doerEngine: "claude-code",
            proofCheckerModel: "gemini-4-neon",
            checks: [],
            defectsFound: [],
            lessonSavedId: "lesson_pricing_toggle",
            testLogSnippet: "Attempt 2: 14/14 visual & functional checks passed",
            durationMs: 7880,
            checkedAt: "14:25:42",
          },
        ],
      },
    ],
    workers: [
      {
        id: "w1",
        role: "CEO · Lead Strategist",
        executiveRole: "CEO",
        responsibility: "Scope pages & enforce acceptance criteria",
        engine: "Gemini",
        status: "done",
        currentAction: "Done",
        costUsd: 0.94,
        budgetUsd: 2.25,
      },
      {
        id: "w2",
        role: "CMO · Design & Copy",
        executiveRole: "CMO",
        responsibility: "Layout, typography & responsive grid",
        engine: "OpenCode",
        status: "done",
        currentAction: "Done",
        costUsd: 1.68,
        budgetUsd: 4.5,
      },
      {
        id: "w3",
        role: "CTO · Builder & QA",
        executiveRole: "CTO",
        responsibility: "Build pages & fix Pricing mobile toggle",
        engine: "Claude Code",
        status: "done",
        currentAction: "Done",
        costUsd: 3.4,
        budgetUsd: 6.75,
      },
      {
        id: "w4",
        role: "CFO · Budget & Firewall",
        executiveRole: "CFO",
        responsibility: "14/14 checks & $15 budget cap guard",
        engine: "Playwright",
        status: "done",
        currentAction: "14/14",
        costUsd: 0.8,
        budgetUsd: 1.5,
      },
    ],
    checklist: [
      {
        id: "c1",
        title: "Plan pages & recall style memory",
        detail: "Mapped Home, Pricing, Docs & Contact using 3 saved lessons.",
        status: "done",
        worker: "Gemini",
        executiveRole: "CEO",
        estimatedCostUsd: 0.94,
        updatedAt: "14:22",
      },
      {
        id: "c2",
        title: "Build Homepage & navigation",
        detail: "Responsive layout verified on mobile and desktop.",
        status: "done",
        worker: "OpenCode",
        executiveRole: "CMO",
        estimatedCostUsd: 1.68,
        updatedAt: "14:23",
      },
      {
        id: "c3",
        title: "Rebuild Pricing with annual toggle",
        detail:
          "Caught missing toggle & mobile overflow — fixed automatically.",
        status: "done",
        worker: "Claude Code",
        executiveRole: "CTO",
        estimatedCostUsd: 2.2,
        updatedAt: "14:25",
      },
      {
        id: "c4",
        title: "Build Docs & Contact pages",
        detail: "Clean navigation and verified form links.",
        status: "done",
        worker: "OpenCode",
        executiveRole: "CMO",
        estimatedCostUsd: 1.2,
        updatedAt: "14:25",
      },
      {
        id: "c5",
        title: "Run visual & automated tests",
        detail: "14 of 14 browser checks passed with zero broken links.",
        status: "done",
        worker: "Playwright",
        executiveRole: "CTO",
        estimatedCostUsd: 0.8,
        updatedAt: "14:26",
      },
      {
        id: "c6",
        title: "Publish live to acme-cloud.fly.dev",
        detail: "Paused at Approval Firewall · Snapshot #14 saved.",
        status: "waiting_approval",
        worker: "Approval Firewall",
        executiveRole: "CFO",
        estimatedCostUsd: 0.18,
        requiresApproval: true,
        updatedAt: "Waiting",
      },
      {
        id: "c7",
        title: "Archive Proof Receipt in Box",
        detail: "Saves final build, screenshots & cost breakdown.",
        status: "remaining",
        worker: "Box Vault",
        executiveRole: "CEO",
        estimatedCostUsd: 0.04,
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
