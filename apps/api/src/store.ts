import type {
  AgentProfile,
  AgentTask,
  ApprovalRequest,
  ProjectContext,
} from "@infinite/shared";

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
    spriteName: "infinite-sprite-01",
    activeCheckpointId: "ckpt_014",
    previewUrl: "https://acme-cloud.fly.dev/pricing",
    projectContext: {
      mode: "new",
      detectedStack: ["Next.js", "TypeScript", "Tailwind CSS", "Fly.io Sprite"],
      detectedSummary: "Fresh startup website workspace on persistent Fly.io Sprite.",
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
            "Build responsive pages inside Fly.io Sprite and run 14 Playwright visual checks.",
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
          reason: "Publishing live to acme-cloud.fly.dev requires explicit approval.",
          requiresApproval: true,
        },
      ],
      fastChecks: [
        {
          id: "fchk_042a",
          kind: "approval_gate",
          model: "gemini-helium",
          decision: "needs_approval",
          reason: "Flagged live Fly.io deploy — Approval Firewall & auto-snapshot armed.",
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
            checks: [
              {
                id: "chk_1",
                label: "Pricing annual toggle",
                category: "functional",
                passed: false,
                evidence: "Missing monthly/annual toggle button",
              },
              {
                id: "chk_2",
                label: "Mobile 390px viewport fit",
                category: "responsive",
                passed: false,
                evidence: "Horizontal overflow on 3-tier pricing row",
              },
            ],
            defectsFound: [
              "Missing interactive monthly/annual pricing toggle",
              "Pricing cards overflow horizontally on 390px mobile screens",
            ],
            fixInstructions:
              "Add working monthly/annual toggle and stack pricing cards cleanly on mobile.",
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
            checks: [
              {
                id: "chk_1",
                label: "Pricing annual toggle",
                category: "functional",
                passed: true,
                evidence: "Interactive monthly/annual switch verified",
              },
              {
                id: "chk_2",
                label: "Mobile 390px & Desktop 1440px fit",
                category: "responsive",
                passed: true,
                evidence: "Zero horizontal overflow across 14 checks",
              },
            ],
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
      { id: "w1", role: "CEO · Lead Strategist", executiveRole: "CEO", responsibility: "Scope pages & enforce acceptance criteria", engine: "Gemini", status: "done", currentAction: "Verified all 4 pages against goal", costUsd: 0.94, budgetUsd: 2.25 },
      { id: "w2", role: "CMO · Design & Copy", executiveRole: "CMO", responsibility: "Layout, typography & responsive grid", engine: "OpenCode", status: "done", currentAction: "Layout, typography & responsive grid", costUsd: 1.68, budgetUsd: 4.5 },
      { id: "w3", role: "CTO · Builder & QA", executiveRole: "CTO", responsibility: "Build pages & fix Pricing mobile toggle", engine: "Claude Code", status: "done", currentAction: "Rebuilt Pricing page with annual toggle", costUsd: 3.4, budgetUsd: 6.75 },
      { id: "w4", role: "CFO · Budget & Firewall", executiveRole: "CFO", responsibility: "14/14 checks & $15 budget cap guard", engine: "Playwright", status: "done", currentAction: "14 / 14 visual & link checks passed", costUsd: 0.8, budgetUsd: 1.5 },
    ],
    checklist: [
      { id: "c1", title: "Plan pages & recall style preferences", detail: "Mapped Home, Pricing, Docs & Contact with 3 saved memory lessons.", status: "done", worker: "Gemini", executiveRole: "CEO", estimatedCostUsd: 0.94, updatedAt: "14:22" },
      { id: "c2", title: "Build Homepage & navigation", detail: "Responsive hero, clear value prop, and fast navigation.", status: "done", worker: "OpenCode", executiveRole: "CMO", estimatedCostUsd: 1.68, updatedAt: "14:23" },
      { id: "c3", title: "Fix Pricing page (Quality Gate catch)", detail: "First draft missed the annual toggle and overflowed on phones. Automatically rebuilt and verified.", status: "done", worker: "Claude Code", executiveRole: "CTO", estimatedCostUsd: 2.2, updatedAt: "14:25" },
      { id: "c4", title: "Build Docs & Contact pages", detail: "Clean documentation layout and verified contact form.", status: "done", worker: "OpenCode", executiveRole: "CMO", estimatedCostUsd: 1.2, updatedAt: "14:25" },
      { id: "c5", title: "Run visual & automated checks", detail: "14 / 14 checks passed across mobile and desktop viewports.", status: "done", worker: "Playwright", executiveRole: "CTO", estimatedCostUsd: 0.8, updatedAt: "14:26" },
      { id: "c6", title: "Publish live to Fly.io", detail: "Paused at Approval Firewall. Snapshot saved so you can undo in 1 click.", status: "waiting_approval", worker: "Approval Firewall", executiveRole: "CFO", estimatedCostUsd: 0.18, requiresApproval: true, updatedAt: "14:26" },
      { id: "c7", title: "Save verified Proof Receipt in Box", detail: "Uploads final files, screenshots, test logs & spend summary.", status: "remaining", worker: "Box Vault", executiveRole: "CEO", estimatedCostUsd: 0.04, updatedAt: "Queued" },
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

export function createNewTask(
  instruction: string,
  budgetCapUsd: number,
  initialProjectContext?: ProjectContext
): AgentTask {
  const id = `task_${Math.floor(100 + Math.random() * 900)}`;
  const shortTitle =
    instruction.trim().slice(0, 44) +
    (instruction.trim().length > 44 ? "..." : "");
  const modeLabel =
    initialProjectContext?.mode === "existing_github"
      ? `existing GitHub repo (${initialProjectContext.repoUrl || "connecting"})`
      : initialProjectContext?.mode === "existing_local"
        ? `existing local folder`
        : "new Fly.io Sprite workspace";

  const task: AgentTask = {
    id,
    title: shortTitle,
    instruction,
    status: "planning",
    statusHeadline:
      "Gemini PM Brain running Flash-Lite triage & streaming plan...",
    budgetCapUsd: Math.max(1, Math.min(budgetCapUsd || 15, 500)),
    spentUsd: 0.01,
    spriteName: "infinite-sprite-01",
    activeCheckpointId: "ckpt_001",
    previewUrl: "https://acme-cloud.fly.dev",
    projectContext: initialProjectContext ?? {
      mode: "new",
      autoSnapshotRequired: false,
    },
    plan: null,
    workers: [
      {
        id: "w_ceo_1",
        role: "CEO · PM Brain",
        executiveRole: "CEO",
        responsibility: "Running Gemini PM Brain planner & streaming Step 1",
        engine: "Gemini",
        status: "working",
        currentAction: "Streaming checklist & allocating CEO/CTO/CFO/CMO roles",
        costUsd: 0.01,
      },
      {
        id: "w_cfo_2",
        role: "CFO · Flash-Lite Guard",
        executiveRole: "CFO",
        responsibility: "Fast decision checks, 80% budget warning & Firewall",
        engine: "Gemini",
        status: "working",
        currentAction: "Running Gemini Flash-Lite intake risk & budget triage",
        costUsd: 0,
      },
    ],
    checklist: [
      {
        id: "c_init",
        title: "Running Gemini Flash-Lite triage & PM Brain planner",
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
    checkpoints: [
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
        actor: "PM Brain",
        level: "info",
        message: `Started "${shortTitle}" (${modeLabel}) · hard budget cap $${budgetCapUsd.toFixed(2)}`,
      },
    ],
    proofReceipt: null,
    createdAt: "Just now",
  };
  tasks.unshift(task);
  return task;
}
