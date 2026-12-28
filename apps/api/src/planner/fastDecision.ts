import type {
  ExecutiveRole,
  FastDecisionCheck,
  ProjectContext,
  RiskyActionType,
} from "@infinite/shared";
import { geminiClient, parseJsonFromModelText } from "./geminiClient.js";

export interface FastIntakeResult {
  check: FastDecisionCheck;
  recommendedRoles: ExecutiveRole[];
  riskyActions: RiskyActionType[];
  needsCmo: boolean;
  needsCto: boolean;
  complexity: "simple" | "standard" | "complex";
  transport: "gemini_direct" | "sprite_connector" | "local_fallback";
}

interface RawIntakeJson {
  decision?: "proceed" | "needs_approval" | "warn_budget";
  reason?: string;
  recommendedRoles?: string[];
  riskyActions?: string[];
  complexity?: "simple" | "standard" | "complex";
}

interface RawStepRiskJson {
  decision?: "proceed" | "needs_approval" | "warn_budget" | "reject_fix";
  reason?: string;
}

const VALID_ROLES = new Set<ExecutiveRole>(["CEO", "CTO", "CFO", "CMO"]);
const VALID_RISKS = new Set<RiskyActionType>([
  "deploy",
  "send",
  "pay",
  "delete",
  "submit",
]);

function nowTime(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function heuristicIntake(
  instruction: string,
  budgetCapUsd: number,
  projectContext: ProjectContext,
  latencyMs: number
): FastIntakeResult {
  const lower = instruction.toLowerCase();
  const riskyActions: RiskyActionType[] = [];
  if (/(deploy|publish|launch|ship|push|merge|pr\b|release)/i.test(lower))
    riskyActions.push("deploy");
  if (/(email|slack|telegram|tweet|post|message|notify|outreach)/i.test(lower))
    riskyActions.push("send");
  if (/(pay|buy|purchase|stripe|billing|charge|domain)/i.test(lower))
    riskyActions.push("pay");
  if (/(delete|drop|remove|destroy|wipe|purge)/i.test(lower))
    riskyActions.push("delete");
  if (/(submit|apply|form|register|sign up)/i.test(lower))
    riskyActions.push("submit");

  const needsCmo =
    /(website|landing|design|brand|ui|ux|copy|marketing|pricing|docs|blog|post|launch|pitch|slide|pdf|report|competitor)/i.test(
      lower
    ) || projectContext.mode === "new";
  const needsCto =
    /(build|code|app|website|fix|bug|refactor|api|repo|github|test|deploy|feature|component|page|mobile|responsive|pr\b)/i.test(
      lower
    ) || projectContext.mode !== "new";

  const roles: ExecutiveRole[] = ["CEO", "CFO"];
  if (needsCto) roles.splice(1, 0, "CTO");
  if (needsCmo) roles.push("CMO");

  const tightBudget = budgetCapUsd < 4;
  const decision: FastDecisionCheck["decision"] = tightBudget
    ? "warn_budget"
    : riskyActions.length > 0
      ? "needs_approval"
      : "proceed";

  const reason = tightBudget
    ? `Tight $${budgetCapUsd.toFixed(2)} cap — CFO enforcing strict token limits and 80% warning.`
    : riskyActions.length > 0
      ? `Flagged approval-gated action(s): ${riskyActions.join(", ")}. Auto-snapshot armed.`
      : `Safe autonomous build (${projectContext.mode === "new" ? "new project" : "existing project"}) — cleared to dispatch Step 1.`;

  return {
    check: {
      id: `fchk_${Date.now().toString().slice(-5)}`,
      kind: riskyActions.length > 0 ? "approval_gate" : "scope_classify",
      model: `${geminiClient.fastModel} (heuristic-fallback)`,
      decision,
      reason,
      latencyMs,
      estimatedCostUsd: 0.0001,
      checkedAt: nowTime(),
    },
    recommendedRoles: roles,
    riskyActions,
    needsCmo,
    needsCto,
    complexity: instruction.length > 140 ? "complex" : "standard",
    transport: "local_fallback",
  };
}

/**
 * Freefall-style fast decision check using Gemini Flash-Lite.
 * Runs in sub-second / low-latency mode to classify roles, budget pressure,
 * and Approval Firewall gates before dispatching Step 1.
 */
export async function runFastIntakeCheck(
  instruction: string,
  budgetCapUsd: number,
  projectContext: ProjectContext
): Promise<FastIntakeResult> {
  const started = Date.now();
  const prompt = [
    "You are Infinite's Freefall-style ultra-fast triage checker (Gemini Flash-Lite).",
    "Evaluate this user goal and return ONLY compact valid JSON with keys:",
    `{"decision":"proceed"|"needs_approval"|"warn_budget","reason":"<=18 words","recommendedRoles":["CEO","CTO","CFO","CMO"],"riskyActions":["deploy"|"send"|"pay"|"delete"|"submit"],"complexity":"simple"|"standard"|"complex"}`,
    "",
    "Rules:",
    "- Always include CEO (PM alignment) and CFO (budget cap guard).",
    "- Include CTO if coding, bugfixing, repo work, testing, or deployment is involved.",
    "- Include CMO if UI design, copywriting, landing pages, docs, research, or launch assets are involved.",
    "- Flag riskyActions for any live deploy, external send/post/email, payment, deletion, or form submission.",
    `- Budget cap: $${budgetCapUsd.toFixed(2)} USD. Project mode: ${projectContext.mode}.`,
    projectContext.repoUrl ? `- Repo: ${projectContext.repoUrl}` : "",
    projectContext.localPath ? `- Local folder: ${projectContext.localPath}` : "",
    `User goal: "${instruction}"`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const res = await geminiClient.generate(
      {
        prompt,
        responseMimeType: "application/json",
        temperature: 0.1,
        maxOutputTokens: 512,
        disableThinking: true,
      },
      "primary"
    );

    const parsed = parseJsonFromModelText<RawIntakeJson>(res.text);
    const roles = (parsed.recommendedRoles || [])
      .map((r) => String(r).toUpperCase() as ExecutiveRole)
      .filter((r) => VALID_ROLES.has(r));
    if (!roles.includes("CEO")) roles.unshift("CEO");
    if (!roles.includes("CFO")) roles.push("CFO");

    const riskyActions = (parsed.riskyActions || [])
      .map((a) => String(a).toLowerCase() as RiskyActionType)
      .filter((a) => VALID_RISKS.has(a));

    const decision: FastDecisionCheck["decision"] =
      parsed.decision === "needs_approval" ||
      parsed.decision === "warn_budget" ||
      parsed.decision === "proceed"
        ? parsed.decision
        : riskyActions.length > 0
          ? "needs_approval"
          : "proceed";

    return {
      check: {
        id: `fchk_${Date.now().toString().slice(-5)}`,
        kind: riskyActions.length > 0 ? "approval_gate" : "scope_classify",
        model: res.model,
        decision,
        reason:
          parsed.reason?.trim() ||
          `Triaged ${roles.join("/")} roles for ${projectContext.mode} project.`,
        latencyMs: res.latencyMs,
        estimatedCostUsd: res.usage?.estimatedCostUsd ?? 0.0002,
        checkedAt: nowTime(),
      },
      recommendedRoles: Array.from(new Set(roles)),
      riskyActions: Array.from(new Set(riskyActions)),
      needsCmo: roles.includes("CMO"),
      needsCto: roles.includes("CTO"),
      complexity: parsed.complexity || "standard",
      transport: res.transport,
    };
  } catch {
    return heuristicIntake(
      instruction,
      budgetCapUsd,
      projectContext,
      Date.now() - started
    );
  }
}

/**
 * Fast Gemini Flash-Lite guard check for an individual step before dispatch
 * (checks Approval Firewall requirement + >20% cost spike / budget pressure).
 */
export async function runFastStepRiskCheck(input: {
  stepTitle: string;
  stepDetail: string;
  estimatedCostUsd: number;
  remainingBudgetUsd: number;
  totalBudgetCapUsd: number;
}): Promise<FastDecisionCheck> {
  const started = Date.now();
  const prompt = [
    "You are Infinite's fast CFO/Firewall step checker (Gemini Flash-Lite). Return ONLY JSON:",
    `{"decision":"proceed"|"needs_approval"|"warn_budget","reason":"<=16 words"}`,
    `Step: "${input.stepTitle}" — ${input.stepDetail}`,
    `Estimated cost: $${input.estimatedCostUsd.toFixed(2)}, Remaining budget: $${input.remainingBudgetUsd.toFixed(2)} of $${input.totalBudgetCapUsd.toFixed(2)}.`,
    "Return needs_approval if the step deploys live, pushes/merges PR, sends external messages, pays, or deletes data.",
    "Return warn_budget if estimated cost exceeds 80% of remaining budget.",
  ].join("\n");

  try {
    const res = await geminiClient.generate(
      {
        prompt,
        responseMimeType: "application/json",
        temperature: 0.05,
        maxOutputTokens: 512,
        disableThinking: true,
      },
      "primary"
    );
    const parsed = parseJsonFromModelText<RawStepRiskJson>(res.text);
    const decision: FastDecisionCheck["decision"] =
      parsed.decision === "needs_approval" ||
      parsed.decision === "warn_budget" ||
      parsed.decision === "reject_fix" ||
      parsed.decision === "proceed"
        ? parsed.decision
        : "proceed";

    return {
      id: `fchk_${Date.now().toString().slice(-5)}`,
      kind: decision === "warn_budget" ? "budget_check" : "risk_check",
      model: res.model,
      decision,
      reason:
        parsed.reason?.trim() || "Cleared by fast Flash-Lite safety check.",
      latencyMs: res.latencyMs,
      estimatedCostUsd: res.usage?.estimatedCostUsd ?? 0.0001,
      checkedAt: nowTime(),
    };
  } catch {
    const needsApproval =
      /(deploy|publish|push|merge|send|email|slack|telegram|pay|delete|submit)/i.test(
        `${input.stepTitle} ${input.stepDetail}`
      );
    const warnBudget =
      input.estimatedCostUsd > input.remainingBudgetUsd * 0.8;
    return {
      id: `fchk_${Date.now().toString().slice(-5)}`,
      kind: warnBudget ? "budget_check" : "risk_check",
      model: `${geminiClient.fastModel} (heuristic-fallback)`,
      decision: needsApproval
        ? "needs_approval"
        : warnBudget
          ? "warn_budget"
          : "proceed",
      reason: needsApproval
        ? "Approval Firewall pause required before external side effect."
        : warnBudget
          ? "Step approaches 80% budget warning threshold."
          : "Safe read/build step cleared for immediate execution.",
      latencyMs: Date.now() - started,
      estimatedCostUsd: 0.0001,
      checkedAt: nowTime(),
    };
  }
}
