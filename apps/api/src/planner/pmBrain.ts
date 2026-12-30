import type {
  AgentPlatformDisplayName,
  ChecklistItem,
  ExecutiveRole,
  FastDecisionCheck,
  PmBrainPlan,
  ProjectContext,
  RiskyActionType,
  SpecialistWorker,
  TaskAgentPreferences,
  TaskHorizonCategory,
  WorkerCliEngine,
} from "@infinite/shared";
import {
  createMemory,
  recallMemories,
} from "../memory/pineconeMemory.js";
import {
  getEnabledWorkerEngines,
  isValidWorkerCliEngine,
} from "../sprites/agentInstaller.js";
import {
  engineToDisplayName,
  getCliSpec,
  normalizeWorkerEngine,
} from "../workers/cliRunner.js";
import {
  geminiClient,
  parseJsonFromModelText,
  type GeminiTransport,
} from "./geminiClient.js";
import { runFastIntakeCheck } from "./fastDecision.js";
import {
  resolveProjectContext,
  type ProjectContextInput,
} from "./projectInspector.js";

export interface PlanGenerationRequest {
  instruction: string;
  budgetCapUsd: number;
  projectContext?: ProjectContextInput;
  agentPreferences?: TaskAgentPreferences;
  /** Choose primary (gemini-helium) or advanced (gemini-4-neon); defaults to auto-escalation */
  modelTier?: "primary" | "advanced";
  /** Optional streaming callbacks for Freefall-style act-while-streaming step dispatch */
  callbacks?: {
    onFastCheck?: (check: FastDecisionCheck) => void;
    onProjectInspected?: (ctx: ProjectContext) => void;
    onStepDispatched?: (
      step: ChecklistItem,
      index: number,
      total: number,
      firstStepDispatchedMs: number
    ) => void;
    onPlanReady?: (result: GeneratedBrainPlanResult) => void;
  };
}

export interface GeneratedBrainPlanResult {
  title: string;
  projectContext: ProjectContext;
  plan: PmBrainPlan;
  workers: SpecialistWorker[];
  checklist: ChecklistItem[];
  recommendedApprovalAction: {
    type: RiskyActionType;
    title: string;
    plainSummary: string;
    commandPreview: string;
    targetUrl?: string;
    connectorName: string;
    estimatedCostUsd: number;
  };
}

interface RawGeminiPlan {
  title?: string;
  goalSummary?: string;
  horizonCategory?: string;
  roles?: Array<{
    role?: string;
    title?: string;
    responsibility?: string;
    engine?: string;
    budgetSharePct?: number;
  }>;
  checklist?: Array<{
    title?: string;
    detail?: string;
    executiveRole?: string;
    worker?: string;
    estimatedCostUsd?: number;
    estimatedMinutes?: number;
    requiresApproval?: boolean;
  }>;
  riskFlags?: Array<{
    action?: string;
    reason?: string;
    requiresApproval?: boolean;
  }>;
  qualityCriteria?: string[];
  approvalPreview?: {
    type?: string;
    title?: string;
    plainSummary?: string;
    commandPreview?: string;
    targetUrl?: string;
    connectorName?: string;
    estimatedCostUsd?: number;
  };
}

const VALID_EXEC_ROLES: ExecutiveRole[] = ["CEO", "CTO", "CFO", "CMO"];
const VALID_RISKS: RiskyActionType[] = [
  "deploy",
  "send",
  "pay",
  "delete",
  "submit",
];

function nowTime(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function normalizeRole(raw?: string): ExecutiveRole {
  const upper = String(raw || "CTO").toUpperCase() as ExecutiveRole;
  return VALID_EXEC_ROLES.includes(upper) ? upper : "CTO";
}

function estimateStepMinutes(input: {
  rawMinutes?: unknown;
  title?: string;
  detail?: string;
  requiresApproval?: boolean;
  complexity?: "simple" | "standard" | "complex";
}): number {
  const parsed = Number(input.rawMinutes);
  if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 1440) {
    return Math.round(parsed);
  }
  const text = `${input.title || ""} ${input.detail || ""}`.toLowerCase();
  if (input.requiresApproval || /approval firewall|box vault|proof receipt/.test(text)) {
    return 2;
  }
  if (/scope|triage|plan|inspect|snapshot|checkpoint|memory/.test(text)) {
    return input.complexity === "complex" ? 8 : 3;
  }
  if (/quality gate|playwright|blood browser|verify|test/.test(text)) {
    return input.complexity === "complex" ? 20 : 6;
  }
  if (/engine|compiler|rust|architecture|database|multi-agent|distributed|full-stack|tradingview|chart/.test(text)) {
    return 45;
  }
  if (input.complexity === "complex") return 25;
  if (input.complexity === "simple") return 4;
  return 10;
}

function resolveHorizonCategory(input: {
  rawCategory?: string;
  instruction: string;
  estimatedTotalMinutes: number;
  complexity?: "simple" | "standard" | "complex";
}): TaskHorizonCategory {
  const raw = String(input.rawCategory || "").trim().toLowerCase();
  if (raw === "quick" || raw === "standard" || raw === "long_horizon") {
    return raw;
  }
  const low = input.instruction.toLowerCase();
  if (
    /(48h|48-hour|long-horizon|tradingview|chart engine|compiler|operating system|enterprise|full platform|multi-day|autonomous.*engine)/i.test(
      low
    ) ||
    input.estimatedTotalMinutes >= 120 ||
    input.complexity === "complex"
  ) {
    return "long_horizon";
  }
  if (
    input.estimatedTotalMinutes <= 18 &&
    /(summarize|top stories|hacker news|check|lookup|quick|explain|tweet|draft email)/i.test(
      low
    )
  ) {
    return "quick";
  }
  return "standard";
}

function resolveAllowedEngines(
  prefs?: TaskAgentPreferences
): {
  mode: "auto" | "custom";
  allowedEngines: WorkerCliEngine[];
  effectivePrefs: TaskAgentPreferences;
} {
  if (prefs?.mode === "custom" && Array.isArray(prefs.selectedEngines)) {
    const cleaned = Array.from(
      new Set(prefs.selectedEngines.filter(isValidWorkerCliEngine))
    );
    if (cleaned.length > 0) {
      return {
        mode: "custom",
        allowedEngines: cleaned,
        effectivePrefs: {
          mode: "custom",
          selectedEngines: cleaned,
          primaryEngine: cleaned.length === 1 ? cleaned[0] : prefs.primaryEngine,
        },
      };
    }
  }

  const enabled = getEnabledWorkerEngines();
  const pool: WorkerCliEngine[] =
    enabled.length > 0
      ? enabled
      : ["claude-code", "opencode", "antigravity", "codex", "gemini"];
  return {
    mode: "auto",
    allowedEngines: pool,
    effectivePrefs: {
      mode: "auto",
      selectedEngines: pool,
    },
  };
}

export type RoutingDomain =
  | "qa"
  | "research"
  | "ui"
  | "agentic_ide"
  | "coding"
  | "channels"
  | "planning"
  | "governance";

const DOMAIN_RANKING: Record<
  RoutingDomain,
  { engines: WorkerCliEngine[]; plainStrength: string }
> = {
  qa: {
    engines: [
      "antigravity",
      "codex",
      "claude-code",
      "opencode",
      "cursor",
      "hermes",
      "openclaw",
      "gemini",
    ],
    plainStrength: "visual QA, browser checks & catching regressions",
  },
  research: {
    engines: [
      "hermes",
      "gemini",
      "openclaw",
      "claude-code",
      "antigravity",
      "opencode",
      "codex",
      "cursor",
    ],
    plainStrength: "research briefs, notes & long-horizon memory",
  },
  ui: {
    engines: [
      "opencode",
      "antigravity",
      "cursor",
      "claude-code",
      "codex",
      "openclaw",
      "hermes",
      "gemini",
    ],
    plainStrength: "fast UI layouts, styling & polish",
  },
  agentic_ide: {
    engines: [
      "antigravity",
      "cursor",
      "claude-code",
      "codex",
      "opencode",
      "hermes",
      "openclaw",
      "gemini",
    ],
    plainStrength: "agentic workspace edits & multi-step runs",
  },
  coding: {
    engines: [
      "claude-code",
      "codex",
      "opencode",
      "antigravity",
      "cursor",
      "hermes",
      "openclaw",
      "gemini",
    ],
    plainStrength: "multi-file coding, APIs & bugfixes",
  },
  channels: {
    engines: [
      "openclaw",
      "hermes",
      "gemini",
      "claude-code",
      "antigravity",
      "opencode",
      "codex",
      "cursor",
    ],
    plainStrength: "messaging, Slack/Telegram & assistant updates",
  },
  planning: {
    engines: [
      "gemini",
      "hermes",
      "antigravity",
      "claude-code",
      "openclaw",
      "opencode",
      "codex",
      "cursor",
    ],
    plainStrength: "goal planning, scoping & team orchestration",
  },
  governance: {
    engines: [
      "gemini",
      "hermes",
      "claude-code",
      "antigravity",
      "codex",
      "opencode",
      "openclaw",
      "cursor",
    ],
    plainStrength: "budget checks & approval safety gates",
  },
};

export function detectRoutingDomain(
  hintText: string,
  role: ExecutiveRole
): RoutingDomain | null {
  const low = hintText.toLowerCase();
  if (
    /(telegram|slack|discord|whatsapp|channel|notify|notification|alert|message|assistant)/i.test(
      low
    )
  ) {
    return "channels";
  }
  if (
    /(quality gate|playwright|blood browser|screenshot|visual qa|e2e|unit test|regression|verify layout|audit ui|qa\b)/i.test(
      low
    )
  ) {
    return "qa";
  }
  if (
    /(research|competitor|pricing brief|market|compare|summary|brief|memory|skill|lesson|investigate|analyze|audit)/i.test(
      low
    )
  ) {
    return "research";
  }
  if (
    /(\bui\b|ux|design|layout|landing page|homepage|hero|css|tailwind|style|theme|dark mode|responsive|typography|copy|polish|component|modal|card|navbar)/i.test(
      low
    )
  ) {
    return "ui";
  }
  if (
    /(existing repo|existing project|github repo|local folder|workspace|multi-step|agentic|ide\b|inspect.*repo|scoped edit|refactor)/i.test(
      low
    )
  ) {
    return "agentic_ide";
  }
  if (
    /(api\b|backend|database|schema|endpoint|server|auth|route|bugfix|fix bug|patch|build core|feature|implement|code|typescript|rust|python|node|webhook|pipeline)/i.test(
      low
    )
  ) {
    return "coding";
  }
  if (role === "CEO") return "planning";
  if (role === "CFO") return "governance";
  if (role === "CMO") return "ui";
  if (role === "CTO") return "coding";
  return null;
}

export function smartRouteStepPlatform(input: {
  rawWorker?: string;
  role: ExecutiveRole;
  allowedEngines: WorkerCliEngine[];
  mode: "auto" | "custom";
  hintText: string;
  allowPlaywright?: boolean;
}): {
  display: AgentPlatformDisplayName;
  engine?: WorkerCliEngine;
  domain: RoutingDomain;
  reason: string;
} {
  const pool =
    input.allowedEngines.length > 0 ? input.allowedEngines : ["gemini"];
  const raw = String(input.rawWorker || "").trim();
  const domain =
    detectRoutingDomain(input.hintText, input.role) ||
    (input.role === "CMO" ? "ui" : input.role === "CEO" ? "planning" : input.role === "CFO" ? "governance" : "coding");
  const rule = DOMAIN_RANKING[domain];

  // Explicit single-platform user lock takes precedence (except infra workers)
  if (input.mode === "custom" && pool.length === 1) {
    const only = pool[0] as WorkerCliEngine;
    const spec = getCliSpec(only);
    return {
      display: spec.label,
      engine: only,
      domain,
      reason: `Locked by you for this chat (${spec.shortTag})`,
    };
  }

  // Keep Playwright when QA browser verification is explicitly requested
  if (
    input.allowPlaywright &&
    (raw.toLowerCase() === "playwright" || raw.toLowerCase() === "blood browser")
  ) {
    // If Antigravity is enabled alongside others, prefer Antigravity for unified agentic QA transparency
    if (pool.includes("antigravity")) {
      return {
        display: "Antigravity",
        engine: "antigravity",
        domain: "qa",
        reason: `Best enabled pick for ${DOMAIN_RANKING.qa.plainStrength}`,
      };
    }
    return {
      display: "Playwright",
      engine: undefined,
      domain: "qa",
      reason: "Browser checks for layout, mobile width & zero console errors",
    };
  }

  const pickBest = (): WorkerCliEngine => {
    for (const candidate of rule.engines) {
      if (pool.includes(candidate)) return candidate;
    }
    return (pool[0] as WorkerCliEngine) || "gemini";
  };

  // Check if the model already proposed a valid enabled engine that matches this domain's top tier
  const hasExplicitModelEngine =
    raw.length > 0 &&
    /(antigravity|claude|opencode|codex|cursor|openclaw|hermes|gemini)/i.test(raw);
  const modelEngine = hasExplicitModelEngine
    ? normalizeWorkerEngine(raw)
    : undefined;
  const bestEngine = pickBest();

  // If the user has multiple enabled platforms, override a weak model pick when a clearly stronger domain specialist is enabled
  const topTier = rule.engines.slice(0, 2);
  const chosenEngine =
    modelEngine &&
    pool.includes(modelEngine) &&
    (topTier.includes(modelEngine) || !topTier.includes(bestEngine))
      ? modelEngine
      : bestEngine;

  const spec = getCliSpec(chosenEngine);
  const poolNote =
    pool.length > 1
      ? input.mode === "custom"
        ? " from your selected platforms"
        : " from your enabled platforms"
      : "";
  const isTopMatch = chosenEngine === rule.engines[0];
  const reason = isTopMatch
    ? `Best pick for ${rule.plainStrength}${poolNote}`
    : `Strong enabled fit for ${rule.plainStrength}${poolNote}`;

  return {
    display: spec.label,
    engine: chosenEngine,
    domain,
    reason,
  };
}

function pickBestAllowedEngineForRole(
  role: ExecutiveRole,
  allowedEngines: WorkerCliEngine[],
  mode: "auto" | "custom",
  hintText = ""
): { engine: WorkerCliEngine; display: AgentPlatformDisplayName; reason: string } {
  const routed = smartRouteStepPlatform({
    role,
    allowedEngines,
    mode,
    hintText,
    allowPlaywright: false,
  });
  return {
    engine: routed.engine || allowedEngines[0] || "gemini",
    display: routed.display,
    reason: routed.reason,
  };
}

export function rerouteStepsForPreferences(
  checklist: ChecklistItem[],
  workers: SpecialistWorker[],
  prefs?: TaskAgentPreferences
): {
  effectivePrefs: TaskAgentPreferences;
  reroutedCount: number;
  checklist: ChecklistItem[];
  workers: SpecialistWorker[];
} {
  const { mode, allowedEngines, effectivePrefs } = resolveAllowedEngines(prefs);
  let reroutedCount = 0;

  const updatedChecklist = checklist.map((step) => {
    // Only re-route unstarted / remaining steps; never rewrite completed or active steps
    if (
      step.status !== "remaining" ||
      step.requiresApproval ||
      /^(approval firewall|box vault)$/i.test(step.worker || "")
    ) {
      return step;
    }
    const execRole = step.executiveRole || "CTO";
    const routed = smartRouteStepPlatform({
      rawWorker: step.worker,
      role: execRole,
      allowedEngines,
      mode,
      hintText: `${step.title} ${step.detail}`,
      allowPlaywright: true,
    });
    const changed =
      step.engine !== routed.engine ||
      step.worker !== routed.display ||
      step.selectionReason !== routed.reason;
    if (changed) reroutedCount++;
    return {
      ...step,
      worker: routed.display,
      engine: routed.engine,
      selectionReason: routed.reason,
    };
  });

  const updatedWorkers = workers.map((w) => {
    if (w.status === "done" || w.status === "working" || w.status === "fixing") {
      return w;
    }
    const role = w.executiveRole || "CTO";
    const routed = smartRouteStepPlatform({
      rawWorker: w.engine,
      role,
      allowedEngines,
      mode,
      hintText: w.responsibility || w.role,
      allowPlaywright: false,
    });
    return {
      ...w,
      engine: routed.display,
      selectionReason: routed.reason,
    };
  });

  return {
    effectivePrefs,
    reroutedCount,
    checklist: updatedChecklist,
    workers: updatedWorkers,
  };
}

function normalizeRisk(raw?: string): RiskyActionType {
  const lower = String(raw || "deploy").toLowerCase() as RiskyActionType;
  return VALID_RISKS.includes(lower) ? lower : "deploy";
}

function defaultRoleTitle(role: ExecutiveRole): string {
  switch (role) {
    case "CEO":
      return "CEO · Goal Strategist";
    case "CTO":
      return "CTO · Systems & Code Builder";
    case "CFO":
      return "CFO · Budget & Firewall Guard";
    case "CMO":
      return "CMO · Design & Copy Lead";
  }
}

function buildDeterministicFallbackPlan(
  instruction: string,
  budgetCapUsd: number,
  projectContext: ProjectContext,
  recommendedRoles: ExecutiveRole[],
  riskyActions: RiskyActionType[]
): RawGeminiPlan {
  const isExisting = projectContext.mode !== "new";
  const shortTitle =
    instruction.trim().slice(0, 48) +
    (instruction.trim().length > 48 ? "..." : "");
  const targetName =
    projectContext.repoUrl?.replace(/^https?:\/\/github\.com\//i, "") ||
    projectContext.localPath ||
    "new-workspace";

  const roles: NonNullable<RawGeminiPlan["roles"]> = recommendedRoles.map(
    (role) => {
      if (role === "CEO") {
        return {
          role: "CEO",
          title: defaultRoleTitle("CEO"),
          responsibility:
            "Break goal into verifiable milestones, coordinate crew, and validate final deliverable.",
          engine: "Gemini",
          budgetSharePct: 15,
        };
      }
      if (role === "CTO") {
        return {
          role: "CTO",
          title: defaultRoleTitle("CTO"),
          responsibility: isExisting
            ? `Inspect ${targetName}, implement changes safely on Fly.io Sprite, and run automated tests.`
            : "Architect code, build responsive pages/APIs inside Fly.io Sprite, and verify with Playwright.",
          engine: "Claude Code",
          budgetSharePct: 50,
        };
      }
      if (role === "CFO") {
        return {
          role: "CFO",
          title: defaultRoleTitle("CFO"),
          responsibility: `Enforce $${budgetCapUsd.toFixed(2)} hard cap, 80% warning threshold, and Approval Firewall sign-off.`,
          engine: "Gemini",
          budgetSharePct: 10,
        };
      }
      return {
        role: "CMO",
        title: defaultRoleTitle("CMO"),
        responsibility:
          "Polish visual hierarchy, brand copy, documentation, and mobile responsiveness.",
        engine: "OpenCode",
        budgetSharePct: 25,
      };
    }
  );

  const checklist: NonNullable<RawGeminiPlan["checklist"]> = isExisting
    ? [
        {
          title: `Inspect existing ${projectContext.mode === "existing_github" ? "GitHub repo" : "local codebase"} & save OS snapshot`,
          detail: `Read stack (${(projectContext.detectedStack || []).join(", ")}) and capture pre-edit Fly.io Sprite checkpoint.`,
          executiveRole: "CEO",
          worker: "Gemini",
          estimatedCostUsd: Number((budgetCapUsd * 0.08).toFixed(2)),
          requiresApproval: false,
        },
        {
          title: "Implement requested changes following repo conventions",
          detail: `Apply scoped edits cleanly without breaking existing routes or tests.`,
          executiveRole: "CTO",
          worker: "Claude Code",
          estimatedCostUsd: Number((budgetCapUsd * 0.35).toFixed(2)),
          requiresApproval: false,
        },
        {
          title: "Polish UI / copy & update docs if affected",
          detail: "Verify visual craft on desktop & mobile viewports.",
          executiveRole: recommendedRoles.includes("CMO") ? "CMO" : "CTO",
          worker: "OpenCode",
          estimatedCostUsd: Number((budgetCapUsd * 0.15).toFixed(2)),
          requiresApproval: false,
        },
        {
          title: "Run Quality Gate build, tests & visual checks",
          detail: "Reject weak drafts automatically until tests & checks pass 100%.",
          executiveRole: "CTO",
          worker: "Playwright",
          estimatedCostUsd: Number((budgetCapUsd * 0.12).toFixed(2)),
          requiresApproval: false,
        },
        {
          title: "Approval Firewall: open Draft PR / deploy live",
          detail: "Auto-save Sprite checkpoint and pause for exact-preview human approval.",
          executiveRole: "CFO",
          worker: "Approval Firewall",
          estimatedCostUsd: 0.15,
          requiresApproval: true,
        },
        {
          title: "Archive verified Proof Receipt in Box",
          detail: "Save diff summary, screenshots, test logs & budget breakdown.",
          executiveRole: "CEO",
          worker: "Box Vault",
          estimatedCostUsd: 0.04,
          requiresApproval: false,
        },
      ]
    : [
        {
          title: "Scope deliverables, architecture & memory recall",
          detail: "Convert prompt into page/feature checklist and allocate CEO/CTO/CFO/CMO budgets.",
          executiveRole: "CEO",
          worker: "Gemini",
          estimatedCostUsd: Number((budgetCapUsd * 0.08).toFixed(2)),
          requiresApproval: false,
        },
        {
          title: "Design layout, typography & visual system",
          detail: "Craft responsive mobile + desktop structure and crisp copy.",
          executiveRole: recommendedRoles.includes("CMO") ? "CMO" : "CTO",
          worker: "OpenCode",
          estimatedCostUsd: Number((budgetCapUsd * 0.22).toFixed(2)),
          requiresApproval: false,
        },
        {
          title: "Build core app features inside Fly.io Sprite",
          detail: "Implement pages, interactions, and state on persistent Sprite disk (0 raw keys).",
          executiveRole: "CTO",
          worker: "Claude Code",
          estimatedCostUsd: Number((budgetCapUsd * 0.32).toFixed(2)),
          requiresApproval: false,
        },
        {
          title: "Run Quality Gate & fix any visual/test defects",
          detail: "Inspect real screenshots & test logs; auto-fix before marking ready.",
          executiveRole: "CTO",
          worker: "Playwright",
          estimatedCostUsd: Number((budgetCapUsd * 0.12).toFixed(2)),
          requiresApproval: false,
        },
        {
          title: "Approval Firewall: publish deliverable live",
          detail: "Auto-snapshot Fly.io Sprite and hold for explicit human sign-off.",
          executiveRole: "CFO",
          worker: "Approval Firewall",
          estimatedCostUsd: 0.18,
          requiresApproval: true,
        },
        {
          title: "Deliver verified Proof Receipt in Box",
          detail: "Archive build artifacts, live screenshots, test logs & spend summary.",
          executiveRole: "CEO",
          worker: "Box Vault",
          estimatedCostUsd: 0.04,
          requiresApproval: false,
        },
      ];

  const primaryRisk = riskyActions[0] || "deploy";
  return {
    title: shortTitle,
    goalSummary: isExisting
      ? `Safely execute "${shortTitle}" on existing project (${targetName}) with pre-edit Sprite snapshot, Quality Gate verification, and Approval Firewall.`
      : `Plan, build, verify, and ship "${shortTitle}" inside a persistent Fly.io Sprite under a strict $${budgetCapUsd.toFixed(2)} budget cap.`,
    roles,
    checklist,
    riskFlags: (riskyActions.length > 0 ? riskyActions : ["deploy"]).map(
      (action) => ({
        action,
        reason: `External ${action} action requires human sign-off at the Approval Firewall.`,
        requiresApproval: true,
      })
    ),
    qualityCriteria: [
      "Zero TypeScript or build errors",
      "Responsive layout verified on mobile and desktop",
      "Automated checks pass with zero regressions",
      "Spend remains strictly below hard budget cap",
    ],
    approvalPreview: {
      type: primaryRisk,
      title: isExisting
        ? `Open Draft PR / publish updates for "${shortTitle}"`
        : `Publish "${shortTitle}" live via Fly.io`,
      plainSummary: isExisting
        ? `All automated checks passed on ${targetName}. Ready to push branch via infinite[bot] with a pre-edit Sprite snapshot saved.`
        : "All pages and automated Quality Gate checks passed. Ready to publish live via Fly.io Sprites Connector.",
      commandPreview: isExisting
        ? `gh pr create --draft --title "infinite: ${shortTitle.slice(0, 32)}" --head infinite/task-branch`
        : `fly deploy --app infinite-app --strategy rolling`,
      targetUrl: isExisting
        ? projectContext.repoUrl || "https://github.com/abrarnasirjaffari/Infinite"
        : "https://infinite-app.fly.dev",
      connectorName: isExisting ? "infinite-github-bot" : "infinite-fly-deploy",
      estimatedCostUsd: 0.18,
    },
  };
}

function extractCompletedChecklistItemsFromBuffer(buffer: string): Array<{
  title?: string;
  detail?: string;
  executiveRole?: string;
  worker?: string;
  estimatedCostUsd?: number;
  requiresApproval?: boolean;
}> {
  const keyMatch = /"checklist"\s*:\s*\[/i.exec(buffer);
  if (!keyMatch) return [];
  let i = keyMatch.index + keyMatch[0].length;
  const items: Array<{
    title?: string;
    detail?: string;
    executiveRole?: string;
    worker?: string;
    estimatedCostUsd?: number;
    requiresApproval?: boolean;
  }> = [];

  let inString = false;
  let escaped = false;
  let depth = 0;
  let objStart = -1;

  for (; i < buffer.length; i++) {
    const ch = buffer[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "]" && depth === 0) {
      break;
    }
    if (ch === "{") {
      if (depth === 0) objStart = i;
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0 && objStart !== -1) {
        const rawObj = buffer.slice(objStart, i + 1);
        objStart = -1;
        try {
          items.push(JSON.parse(rawObj));
        } catch {
          // ignore malformed partial object
        }
      }
    }
  }
  return items;
}

/**
 * Gemini PM Brain Planner:
 * 1. Inspects project context (New vs. Existing GitHub Repo vs. Existing Local Folder)
 * 2. Runs Freefall-style Gemini Flash-Lite fast intake decision check (sub-second triage)
 * 3. Calls Gemini PM Brain (via Direct API or Zero-Key Fly.io Sprites Connector) to build
 *    the tailored CEO/CTO/CFO/CMO team, budget allocation, risk flags & full checklist
 * 4. Streams steps out incrementally (Freefall act-while-streaming step dispatch) so Step 1
 *    is dispatched the moment its JSON finishes streaming without blocking on downstream steps!
 */
export async function generatePmBrainPlan(
  req: PlanGenerationRequest
): Promise<GeneratedBrainPlanResult> {
  const startedAt = Date.now();
  const budgetCapUsd = Math.max(1, Math.min(Number(req.budgetCapUsd) || 15, 500));
  const { mode: agentSelectionMode, allowedEngines, effectivePrefs } =
    resolveAllowedEngines(req.agentPreferences);
  const allowedDisplayNames = allowedEngines.map((e) => engineToDisplayName(e));
  const allowedPlatformMenu = allowedEngines
    .map((e) => {
      const s = getCliSpec(e);
      return `${s.label} (${s.strengths.slice(0, 3).join(", ")})`;
    })
    .join(" | ");

  // Step A + Memory Recall in parallel: Resolve project context & recall Pinecone long-horizon memories
  const [projectContext, recalledMemories] = await Promise.all([
    resolveProjectContext(req.instruction, req.projectContext),
    recallMemories(req.instruction, { topK: 3 }).catch(() => []),
  ]);
  req.callbacks?.onProjectInspected?.(projectContext);

  // Step B: Freefall-style fast Flash-Lite decision check
  const fastIntake = await runFastIntakeCheck(
    req.instruction,
    budgetCapUsd,
    projectContext
  );
  const fastChecks: FastDecisionCheck[] = [fastIntake.check];
  req.callbacks?.onFastCheck?.(fastIntake.check);

  // Step C: Full Gemini PM Brain planning prompt (checklist FIRST for earliest SSE step dispatch!)
  const systemInstruction = [
    "You are Infinite's PM Brain — an autonomous executive Product Manager running on Fly.io Sprites.",
    "Turn 1 user instruction + hard budget cap + project context into a crisp, realistic execution plan.",
    "Assign dynamic executive roles from CEO, CTO, CFO, CMO (only pick what fits; always include CEO and CFO).",
    `STRICT AGENT PLATFORM RULE: Only assign worker/engine platforms from this exact enabled list: [${allowedDisplayNames.join(", ")}] (plus "Playwright" for QA, "Approval Firewall" for gated actions, and "Box Vault" for proof archiving). Never assign a platform outside that enabled list.`,
    "For existing projects (GitHub repo or local folder), Step 1 MUST inspect the existing repo/folder and save a pre-edit Sprite snapshot, and delivery MUST use a safe Approval Firewall gate (e.g. Draft PR via infinite[bot] or gated deploy).",
    "Emit the checklist field BEFORE roles so Step 1 can dispatch while streaming.",
    "Keep every string SHORT and precise like a direct teammate — goalSummary must be <=18 words, plainSummary <=20 words, no essays or fluff.",
    "Return ONLY valid JSON matching the requested schema. No markdown prose outside JSON.",
  ].join(" ");

  const plannerPrompt = [
    `USER GOAL: ${req.instruction}`,
    `HARD BUDGET CAP: $${budgetCapUsd.toFixed(2)} USD (80% warning at $${(budgetCapUsd * 0.8).toFixed(2)})`,
    `AGENT SELECTION MODE: ${agentSelectionMode === "custom" ? "USER-LOCKED PLATFORMS" : "AUTO (ENABLED SPRITE PLATFORMS)"}`,
    `ENABLED AGENT PLATFORMS & STRENGTHS: ${allowedPlatformMenu}`,
    `PROJECT MODE: ${projectContext.mode}`,
    projectContext.repoUrl
      ? `EXISTING GITHUB REPO: ${projectContext.repoUrl} (branch: ${projectContext.branch || "main"})`
      : "",
    projectContext.localPath
      ? `EXISTING LOCAL FOLDER: ${projectContext.localPath}`
      : "",
    `DETECTED STACK: ${(projectContext.detectedStack || []).join(", ")}`,
    `PROJECT SUMMARY: ${projectContext.detectedSummary || "Fresh workspace"}`,
    `CONVENTIONS: ${(projectContext.conventions || []).join(" | ")}`,
    recalledMemories.length > 0
      ? `RECALLED PINECONE MEMORIES & LESSONS: ${recalledMemories
          .map((m) => `[${m.category}] ${m.title}: ${m.content.slice(0, 140)}`)
          .join(" | ")}`
      : "",
    `FAST FLASH-LITE TRIAGE: roles=${fastIntake.recommendedRoles.join(",")}, risky=${fastIntake.riskyActions.join(",") || "none"}, note="${fastIntake.check.reason}"`,
    "",
    "Return JSON with this exact key order (checklist early for streaming step dispatch):",
    `{
  "title": "concise 3-7 word task title",
  "goalSummary": "1 crisp sentence explaining what Infinite will deliver",
  "horizonCategory": "quick" | "standard" | "long_horizon",
  "checklist": [
    {
      "title": "Actionable step title (5-8 steps total)",
      "detail": "Concrete detail tailored to the user goal & detected stack",
      "executiveRole": "CEO" | "CTO" | "CFO" | "CMO",
      "worker": "${allowedDisplayNames.join('" | "')}" | "Playwright" | "Approval Firewall" | "Box Vault",
      "estimatedCostUsd": 0.15,
      "estimatedMinutes": 10,
      "requiresApproval": false
    }
  ],
  "roles": [
    {
      "role": "CEO" | "CTO" | "CFO" | "CMO",
      "title": "Role title e.g. CTO · Full-Stack Builder",
      "responsibility": "Concrete 1-sentence responsibility for THIS specific goal",
      "engine": "${allowedDisplayNames.join('" | "')}",
      "budgetSharePct": 10-60
    }
  ],
  "riskFlags": [
    { "action": "deploy" | "send" | "pay" | "delete" | "submit", "reason": "Why it needs approval", "requiresApproval": true }
  ],
  "qualityCriteria": ["3 to 5 specific verifiable pass/fail checks"],
  "approvalPreview": {
    "type": "deploy" | "send" | "pay" | "delete" | "submit",
    "title": "Plain English approval question",
    "plainSummary": "1-2 sentences explaining what happens on Approve",
    "commandPreview": "Exact command preview e.g. fly deploy ... or gh pr create --draft ...",
    "targetUrl": "https://...",
    "connectorName": "infinite-fly-deploy or infinite-github-bot or connector name",
    "estimatedCostUsd": 0.18
  }
}`,
    "Ensure the sum of checklist estimatedCostUsd stays under 80% of the hard budget cap.",
    "Include a Quality Gate verification step, an Approval Firewall step (requiresApproval: true), and a final Box Proof Receipt step.",
  ]
    .filter(Boolean)
    .join("\n");

  // Auto-select tier: Primary (gemini-helium) for fast/standard goals,
  // Advanced (gemini-4-neon) for complex or existing-codebase architecture plans
  // (both automatically fall back to gemini-4-hydrogen on error).
  const selectedTier: "primary" | "advanced" =
    req.modelTier ||
    (fastIntake.complexity === "complex" || projectContext.mode !== "new"
      ? "advanced"
      : "primary");

  let rawPlan: RawGeminiPlan | null = null;
  let transport: GeminiTransport = fastIntake.transport;
  let plannerModel =
    selectedTier === "advanced"
      ? geminiClient.advancedModel
      : geminiClient.primaryModel;
  let streamBuffer = "";
  let streamedDispatchedCount = 0;
  let firstStepDispatchedMs = 0;

  try {
    const genRes = await geminiClient.generate(
      {
        systemInstruction,
        prompt: plannerPrompt,
        responseMimeType: "application/json",
        temperature: 0.25,
        maxOutputTokens: 4096,
        disableThinking: true,
        onChunk: (chunkText) => {
          streamBuffer += chunkText;
          const readyItems = extractCompletedChecklistItemsFromBuffer(streamBuffer);
          while (streamedDispatchedCount < readyItems.length) {
            const idx = streamedDispatchedCount;
            const item = readyItems[idx];
            const execRole = normalizeRole(item.executiveRole);
            const dispatchedAtMs = Date.now() - startedAt;
            if (idx === 0) firstStepDispatchedMs = dispatchedAtMs;
            const rawWorker = item.worker?.trim() || "";
            const isInfraWorker = /^(approval firewall|box vault)$/i.test(rawWorker);
            const routed = isInfraWorker
              ? null
              : smartRouteStepPlatform({
                  rawWorker,
                  role: execRole,
                  allowedEngines,
                  mode: agentSelectionMode,
                  hintText: `${item.title || ""} ${item.detail || ""}`,
                  allowPlaywright: true,
                });
            const resolvedWorker = isInfraWorker
              ? rawWorker
              : routed!.display;
            const liveStep: ChecklistItem = {
              id: `c_${idx + 1}`,
              title: item.title?.trim() || `Milestone ${idx + 1}`,
              detail:
                item.detail?.trim() ||
                "Execute cleanly inside persistent Fly.io Sprite.",
              status: idx === 0 ? "in_progress" : "remaining",
              worker: resolvedWorker,
              engine: isInfraWorker ? undefined : routed!.engine,
              selectionReason: isInfraWorker ? undefined : routed!.reason,
              executiveRole: execRole,
              estimatedCostUsd: Number(
                Math.max(0.02, Number(item.estimatedCostUsd) || 0.25).toFixed(2)
              ),
              estimatedMinutes: estimateStepMinutes({
                rawMinutes: (item as { estimatedMinutes?: unknown }).estimatedMinutes,
                title: item.title,
                detail: item.detail,
                requiresApproval: Boolean(item.requiresApproval),
                complexity: fastIntake.complexity,
              }),
              requiresApproval: Boolean(item.requiresApproval),
              dispatchedAtMs,
              updatedAt: idx === 0 ? nowTime() : "Queued",
            };
            streamedDispatchedCount++;
            req.callbacks?.onStepDispatched?.(
              liveStep,
              idx,
              Math.max(readyItems.length, idx + 1),
              firstStepDispatchedMs
            );
          }
        },
      },
      selectedTier
    );
    rawPlan = parseJsonFromModelText<RawGeminiPlan>(genRes.text);
    transport = genRes.transport;
    plannerModel = genRes.model;
  } catch {
    rawPlan = buildDeterministicFallbackPlan(
      req.instruction,
      budgetCapUsd,
      projectContext,
      fastIntake.recommendedRoles,
      fastIntake.riskyActions
    );
    transport = "local_fallback";
    plannerModel = `${geminiClient.fallbackModel} (offline-fallback)`;
  }

  // Fallback safety if model returned empty checklist or roles
  const fallback = buildDeterministicFallbackPlan(
    req.instruction,
    budgetCapUsd,
    projectContext,
    fastIntake.recommendedRoles,
    fastIntake.riskyActions
  );

  const rawRoles =
    Array.isArray(rawPlan?.roles) && rawPlan.roles.length >= 2
      ? rawPlan.roles
      : fallback.roles!;

  // Deduplicate and normalize CEO/CTO/CFO/CMO roles + allocate exact dollar budgets
  const seenRoles = new Set<ExecutiveRole>();
  const normalizedRoleList: Array<{
    role: ExecutiveRole;
    title: string;
    responsibility: string;
    engine: SpecialistWorker["engine"];
    selectionReason: string;
    sharePct: number;
  }> = [];

  for (const r of rawRoles) {
    const role = normalizeRole(r.role);
    if (seenRoles.has(role)) continue;
    seenRoles.add(role);
    const resp =
      r.responsibility?.trim() ||
      "Deliver assigned milestone cleanly inside Fly.io Sprite.";
    const routedRole = smartRouteStepPlatform({
      rawWorker: r.engine,
      role,
      allowedEngines,
      mode: agentSelectionMode,
      hintText: `${req.instruction} ${resp}`,
      allowPlaywright: false,
    });
    normalizedRoleList.push({
      role,
      title: r.title?.trim() || defaultRoleTitle(role),
      responsibility: resp,
      engine: routedRole.display,
      selectionReason: routedRole.reason,
      sharePct: Math.max(5, Math.min(70, Number(r.budgetSharePct) || 25)),
    });
  }

  // Always guarantee CEO & CFO are present for Paperclip-style governance
  if (!seenRoles.has("CEO")) {
    const ceoPick = pickBestAllowedEngineForRole(
      "CEO",
      allowedEngines,
      agentSelectionMode,
      req.instruction
    );
    normalizedRoleList.unshift({
      role: "CEO",
      title: defaultRoleTitle("CEO"),
      responsibility: "Own goal alignment, milestone scope, and final sign-off.",
      engine: ceoPick.display,
      selectionReason: ceoPick.reason,
      sharePct: 15,
    });
  }
  if (!seenRoles.has("CFO")) {
    const cfoPick = pickBestAllowedEngineForRole(
      "CFO",
      allowedEngines,
      agentSelectionMode,
      req.instruction
    );
    normalizedRoleList.push({
      role: "CFO",
      title: defaultRoleTitle("CFO"),
      responsibility: `Guard $${budgetCapUsd.toFixed(2)} hard cap, 80% alerts, and Approval Firewall.`,
      engine: cfoPick.display,
      selectionReason: cfoPick.reason,
      sharePct: 10,
    });
  }

  const totalPct = normalizedRoleList.reduce((sum, r) => sum + r.sharePct, 0);
  const byRole: Partial<Record<ExecutiveRole, number>> = {};
  const activeRoles = normalizedRoleList.map((r) => {
    const budgetUsd = Number(
      ((r.sharePct / Math.max(1, totalPct)) * budgetCapUsd).toFixed(2)
    );
    byRole[r.role] = budgetUsd;
    return {
      role: r.role,
      title: r.title,
      responsibility: r.responsibility,
      engine: r.engine,
      selectionReason: r.selectionReason,
      budgetUsd,
    };
  });

  // Build SpecialistWorker records mapped to Executive Roles
  const workers: SpecialistWorker[] = activeRoles.map((r, idx) => ({
    id: `w_${r.role.toLowerCase()}_${idx + 1}`,
    role: r.title,
    executiveRole: r.role,
    responsibility: r.responsibility,
    engine: r.engine,
    selectionReason: r.selectionReason,
    status: idx === 0 ? "working" : "idle",
    currentAction:
      idx === 0
        ? `Plan ready (${r.engine}) — dispatching Step 1 immediately`
        : `Standing by · ${r.engine} ($${r.budgetUsd.toFixed(2)} allocated)`,
    costUsd: idx === 0 ? 0.08 : 0,
    budgetUsd: r.budgetUsd,
  }));

  // Normalize checklist items and enforce budget cap ceiling
  const rawSteps =
    Array.isArray(rawPlan?.checklist) && rawPlan.checklist.length >= 3
      ? rawPlan.checklist
      : fallback.checklist!;

  const maxSpendBudget = Number((budgetCapUsd * 0.78).toFixed(2));
  const rawCostSum = rawSteps.reduce(
    (s, item) => s + Math.max(0.02, Number(item.estimatedCostUsd) || 0.25),
    0
  );
  const scaleFactor = rawCostSum > maxSpendBudget ? maxSpendBudget / rawCostSum : 1;

  const checklist: ChecklistItem[] = [];

  // Normalize final checklist and dispatch any steps not already emitted mid-stream
  for (let i = 0; i < rawSteps.length; i++) {
    const item = rawSteps[i];
    const execRole = normalizeRole(item.executiveRole);
    const estCost = Number(
      Math.max(
        0.02,
        (Number(item.estimatedCostUsd) || 0.25) * scaleFactor
      ).toFixed(2)
    );
    const dispatchedAtMs =
      i < streamedDispatchedCount && firstStepDispatchedMs
        ? firstStepDispatchedMs
        : Date.now() - startedAt;
    if (i === 0 && !firstStepDispatchedMs) {
      firstStepDispatchedMs = dispatchedAtMs;
    }

    const rawWorker = item.worker?.trim() || "";
    const isInfraWorker = /^(approval firewall|box vault)$/i.test(rawWorker);
    const routedStep = isInfraWorker
      ? null
      : smartRouteStepPlatform({
          rawWorker,
          role: execRole,
          allowedEngines,
          mode: agentSelectionMode,
          hintText: `${item.title || ""} ${item.detail || ""}`,
          allowPlaywright: true,
        });
    const resolvedWorker = isInfraWorker ? rawWorker : routedStep!.display;
    const stepEngine = isInfraWorker ? undefined : routedStep!.engine;
    const stepPickReason = isInfraWorker ? undefined : routedStep!.reason;

    const step: ChecklistItem = {
      id: `c_${i + 1}`,
      title: item.title?.trim() || `Milestone ${i + 1}`,
      detail:
        item.detail?.trim() || "Execute cleanly inside persistent Fly.io Sprite.",
      status: i === 0 ? "in_progress" : "remaining",
      worker: resolvedWorker,
      engine: stepEngine,
      selectionReason: stepPickReason,
      executiveRole: execRole,
      estimatedCostUsd: estCost,
      estimatedMinutes: estimateStepMinutes({
        rawMinutes: item.estimatedMinutes,
        title: item.title,
        detail: item.detail,
        requiresApproval: Boolean(item.requiresApproval),
        complexity: fastIntake.complexity,
      }),
      requiresApproval: Boolean(item.requiresApproval),
      dispatchedAtMs,
      updatedAt: i === 0 ? nowTime() : "Queued",
    };

    checklist.push(step);
    if (i >= streamedDispatchedCount) {
      req.callbacks?.onStepDispatched?.(
        step,
        i,
        rawSteps.length,
        firstStepDispatchedMs
      );
    }
  }

  const estimatedTotalUsd = Number(
    checklist
      .reduce((sum, s) => sum + (s.estimatedCostUsd ?? 0), 0)
      .toFixed(2)
  );
  const estimatedTotalMinutes = checklist.reduce(
    (sum, s) => sum + (s.estimatedMinutes ?? 5),
    0
  );
  const horizonCategory = resolveHorizonCategory({
    rawCategory: rawPlan?.horizonCategory,
    instruction: req.instruction,
    estimatedTotalMinutes,
    complexity: fastIntake.complexity,
  });

  const riskFlags =
    Array.isArray(rawPlan?.riskFlags) && rawPlan.riskFlags.length > 0
      ? rawPlan.riskFlags.map((rf) => ({
          action: normalizeRisk(rf.action),
          reason:
            rf.reason?.trim() ||
            "External side effect gated by Approval Firewall.",
          requiresApproval: rf.requiresApproval !== false,
        }))
      : fallback.riskFlags!.map((rf) => ({
          action: normalizeRisk(rf.action),
          reason: rf.reason!,
          requiresApproval: true,
        }));

  const qualityCriteria =
    Array.isArray(rawPlan?.qualityCriteria) && rawPlan.qualityCriteria.length > 0
      ? rawPlan.qualityCriteria.map((q) => String(q).trim()).filter(Boolean)
      : fallback.qualityCriteria!;

  const planningLatencyMs = Date.now() - startedAt;

  const plan: PmBrainPlan = {
    id: `plan_${Date.now().toString().slice(-6)}`,
    goalSummary: rawPlan?.goalSummary?.trim() || fallback.goalSummary!,
    projectMode: projectContext.mode,
    transport,
    plannerModel,
    fastCheckModel: fastIntake.check.model,
    planningLatencyMs,
    firstStepDispatchedMs: firstStepDispatchedMs || planningLatencyMs,
    horizonCategory,
    estimatedTotalMinutes,
    agentPreferences: effectivePrefs,
    budgetAllocation: {
      totalCapUsd: budgetCapUsd,
      warningThresholdUsd: Number((budgetCapUsd * 0.8).toFixed(2)),
      estimatedTotalUsd,
      byRole,
    },
    activeRoles,
    riskFlags,
    fastChecks,
    qualityCriteria,
    generatedAt: nowTime(),
  };

  const rawApproval = rawPlan?.approvalPreview || fallback.approvalPreview!;
  const title = rawPlan?.title?.trim() || fallback.title!;

  const result: GeneratedBrainPlanResult = {
    title,
    projectContext,
    plan,
    workers,
    checklist,
    recommendedApprovalAction: {
      type: normalizeRisk(rawApproval.type),
      title: rawApproval.title?.trim() || `Publish "${title}" live`,
      plainSummary:
        rawApproval.plainSummary?.trim() ||
        "All Quality Gate checks passed. Ready to execute via zero-key Sprites Connector.",
      commandPreview:
        rawApproval.commandPreview?.trim() ||
        `fly deploy --app infinite-${plan.id} --strategy rolling`,
      targetUrl: rawApproval.targetUrl?.trim() || undefined,
      connectorName:
        rawApproval.connectorName?.trim() || "infinite-fly-deploy",
      estimatedCostUsd: Number(
        Math.max(0.01, Number(rawApproval.estimatedCostUsd) || 0.18).toFixed(2)
      ),
    },
  };

  // Save concise 48h task context into Pinecone long-horizon memory (non-blocking)
  void createMemory({
    category: "task_context",
    title: `Plan: ${title}`,
    content: `${plan.goalSummary} Roles: ${activeRoles.map((r) => r.role).join("/")}. Budget cap: $${budgetCapUsd.toFixed(2)}.`,
    tags: [projectContext.mode, ...activeRoles.map((r) => r.role.toLowerCase())],
    taskId: plan.id,
  }).catch(() => undefined);

  req.callbacks?.onPlanReady?.(result);
  return result;
}
