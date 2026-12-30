import type {
  BugFixLesson,
  DetectedProjectStack,
  ExecutiveRole,
  ProjectContext,
  QualityCheckItem,
  QualityGateAttempt,
  QualityGateReport,
  ThinkingEffort,
  WorkerCliEngine,
} from "@infinite/shared";
import {
  geminiClient,
  parseJsonFromModelText,
} from "../planner/geminiClient.js";
import { spriteRuntime } from "../sprites/service.js";
import {
  executeWorkerStepOnSprite,
  normalizeWorkerEngine,
} from "../workers/cliRunner.js";
import { collectSpriteQualityEvidence } from "./evidenceCollector.js";
import { recallBugFixLessons, saveBugFixLesson } from "./lessonStore.js";
import { computeErrorSignature } from "./stackVerifier.js";

export interface QualityGateBudgetDecision {
  allowed: boolean;
  reason?: string;
}

export interface QualityGateLoopInput {
  taskId: string;
  taskTitle: string;
  instruction: string;
  stepId: string;
  stepTitle: string;
  qualityCriteria: string[];
  doerWorkerLabel?: string;
  doerWorkerId?: string;
  preferredModel?: string;
  thinkingEffort?: ThinkingEffort;
  projectContext?: ProjectContext;
  /** Maximum verification/fix attempts (default: 8 when budget-gated, 3 otherwise; max 15). */
  maxAttempts?: number;
  /** Number of consecutive identical errors before escalating once, then pausing for user (default: 3). */
  stuckThreshold?: number;
  /** Estimated USD cost charged per auto-fix iteration (default: 0.12). */
  fixIterationCostUsd?: number;
  callbacks?: {
    onAttempt?: (attempt: QualityGateAttempt) => void;
    onFixing?: (attempt: QualityGateAttempt, checkpointId?: string) => void;
    onEscalated?: (info: {
      attemptNumber: number;
      fromEngine: WorkerCliEngine;
      toEngine: WorkerCliEngine;
      errorSignature: string;
      reason: string;
    }) => void;
    onStuckLoop?: (info: {
      attemptNumber: number;
      engine: WorkerCliEngine;
      errorSignature: string;
      defectsFound: string[];
      compilerErrorSummary: string;
    }) => void;
    onBudgetCap?: (attemptNumber: number, reason: string) => void;
    onLessonSaved?: (lesson: BugFixLesson) => void;
    /** Optional Pause-Proof budget gate called before each Doer auto-fix iteration. */
    chargeFixBudget?: (
      attemptNumber: number,
      amountUsd: number,
      engine: WorkerCliEngine
    ) => Promise<QualityGateBudgetDecision>;
    /** Returns true if the user stopped the task. */
    shouldStop?: () => boolean;
    /** Waits while the task is paused; returns false if stopped while waiting. */
    waitIfPaused?: () => Promise<boolean>;
  };
}

interface RawProofCheckerVerdict {
  verdict?: "passed" | "rejected_needs_fix";
  score?: number;
  checks?: Array<{
    label?: string;
    category?: QualityCheckItem["category"];
    passed?: boolean;
    evidence?: string;
  }>;
  defectsFound?: string[];
  fixInstructions?: string;
  lessonTitle?: string;
  defectPattern?: string;
  fixAppliedSummary?: string;
}

function nowTime(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/**
 * Picks a stronger fallback agent platform when the current worker is stuck
 * repeating the exact same compiler/test error.
 */
function pickEscalationEngine(current: WorkerCliEngine): WorkerCliEngine {
  if (current === "claude-code") return "codex";
  if (current === "codex") return "claude-code";
  return "claude-code";
}

async function runSeparateProofChecker(input: {
  instruction: string;
  qualityCriteria: string[];
  detectedStacks: DetectedProjectStack[];
  compilerErrorSummary: string;
  artifactSnippet: string;
  testLogSnippet: string;
  screenshotArtifact: string;
  automatedChecks: QualityCheckItem[];
  recalledLessons: BugFixLesson[];
  attemptNumber: number;
  priorDefects: string[];
}): Promise<{
  verdict: "passed" | "rejected_needs_fix";
  score: number;
  checks: QualityCheckItem[];
  defectsFound: string[];
  fixInstructions?: string;
  lessonTitle?: string;
  defectPattern?: string;
  fixAppliedSummary?: string;
  model: string;
}> {
  const autoFailed = input.automatedChecks.filter((c) => !c.passed);

  const systemInstruction = [
    "You are Infinite's NOCA Separate Proof Checker — an independent QA verifier that NEVER wrote the code.",
    "Inspect real Sprite workspace artifacts, real compiler/test output, screenshot probes, and automated check results against the user's goal.",
    "Reject weak, incomplete, placeholder, failing-build, or failing-test drafts with concrete fixInstructions so the Doer can fix them cleanly. Never fake Done.",
    "Return ONLY valid JSON.",
  ].join(" ");

  const prompt = [
    `ATTEMPT: #${input.attemptNumber}`,
    `USER GOAL: ${input.instruction}`,
    `DETECTED STACK(S): ${input.detectedStacks.join(", ")}`,
    `QUALITY CRITERIA: ${input.qualityCriteria.join(" | ")}`,
    input.recalledLessons.length > 0
      ? `PAST HERMES LESSONS TO WATCH FOR: ${input.recalledLessons
          .map((l) => `${l.title} (${l.defectPattern})`)
          .join(" | ")}`
      : "",
    input.priorDefects.length > 0
      ? `PRIOR ATTEMPT DEFECTS (verify these are now genuinely fixed): ${input.priorDefects.join(" | ")}`
      : "",
    `SCREENSHOT ARTIFACT: ${input.screenshotArtifact}`,
    `AUTOMATED CHECKS:\n${input.automatedChecks
      .map((c) => `- [${c.passed ? "PASS" : "FAIL"}] ${c.label}: ${c.evidence}`)
      .join("\n")}`,
    input.compilerErrorSummary
      ? `REAL COMPILER / TEST ERRORS:\n${input.compilerErrorSummary}`
      : "",
    `TEST LOGS:\n${input.testLogSnippet}`,
    `DELIVERABLE ARTIFACT SNIPPET:\n"""\n${input.artifactSnippet || "(empty)"}\n"""`,
    "",
    "Rules:",
    "- If ANY automated check failed (including cargo check/test, tsc, npm build/test, go build/test, python compileall/pytest, inline JS, Blood Browser, placeholders, or secrets) OR clearly misses a core user requirement, you MUST return verdict=\"rejected_needs_fix\" with specific defectsFound and concrete file-level fixInstructions.",
    "- If all automated checks pass and the deliverable cleanly satisfies the goal & criteria, return verdict=\"passed\" with score >= 85.",
    "- If verdict is \"passed\" AND priorDefects was non-empty, also provide lessonTitle, defectPattern, and fixAppliedSummary so we save a Hermes bug-fix lesson.",
    "",
    `Return JSON:
{
  "verdict": "passed" | "rejected_needs_fix",
  "score": 0-100,
  "checks": [
    { "label": "check name", "category": "visual"|"functional"|"responsive"|"build"|"security", "passed": true|false, "evidence": "short concrete evidence" }
  ],
  "defectsFound": ["only if rejected"],
  "fixInstructions": "concrete fix instructions for Doer if rejected",
  "lessonTitle": "short reusable lesson title if a prior defect was fixed",
  "defectPattern": "what went wrong",
  "fixAppliedSummary": "how the fix resolved it"
}`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    // Separate Proof Checker uses Advanced model (gemini-4-neon -> fallback gemini-4-hydrogen)
    const res = await geminiClient.generate(
      {
        systemInstruction,
        prompt,
        responseMimeType: "application/json",
        temperature: 0.1,
        maxOutputTokens: 2048,
        disableThinking: true,
      },
      "advanced"
    );

    const parsed = parseJsonFromModelText<RawProofCheckerVerdict>(res.text);
    const modelChecks: QualityCheckItem[] = Array.isArray(parsed.checks)
      ? parsed.checks.slice(0, 6).map((c, idx) => ({
          id: `proof_${idx + 1}`,
          label: c.label?.trim() || `Quality check #${idx + 1}`,
          category: c.category || "functional",
          passed: Boolean(c.passed),
          evidence: c.evidence?.trim() || "Verified by Proof Checker",
        }))
      : [];

    const combinedChecks = [...input.automatedChecks, ...modelChecks];
    const defectsFound = Array.isArray(parsed.defectsFound)
      ? parsed.defectsFound.map((d) => String(d).trim()).filter(Boolean)
      : [];

    // Hard guardrail: if automated checks (compiler, tests, browser, placeholders, secrets) failed, NEVER allow fake pass!
    const forceReject = autoFailed.length > 0;
    const verdict: "passed" | "rejected_needs_fix" =
      forceReject || parsed.verdict === "rejected_needs_fix"
        ? "rejected_needs_fix"
        : "passed";

    if (forceReject && defectsFound.length === 0) {
      for (const f of autoFailed) defectsFound.push(`${f.label}: ${f.evidence}`);
    }

    const score =
      typeof parsed.score === "number"
        ? Math.max(0, Math.min(100, Math.round(parsed.score)))
        : verdict === "passed"
          ? 94
          : 52;

    return {
      verdict,
      score: forceReject ? Math.min(score, 62) : score,
      checks: combinedChecks,
      defectsFound,
      fixInstructions:
        parsed.fixInstructions?.trim() ||
        (verdict === "rejected_needs_fix"
          ? `Resolve all detected defects: ${defectsFound.join("; ")}`
          : undefined),
      lessonTitle: parsed.lessonTitle?.trim(),
      defectPattern: parsed.defectPattern?.trim(),
      fixAppliedSummary: parsed.fixAppliedSummary?.trim(),
      model: res.model,
    };
  } catch {
    // Deterministic fallback if offline
    const verdict: "passed" | "rejected_needs_fix" =
      autoFailed.length > 0 ? "rejected_needs_fix" : "passed";
    const defectsFound = autoFailed.map((f) => `${f.label}: ${f.evidence}`);
    return {
      verdict,
      score: verdict === "passed" ? 90 : 48,
      checks: input.automatedChecks,
      defectsFound,
      fixInstructions:
        verdict === "rejected_needs_fix"
          ? `Fix failed checks: ${defectsFound.join("; ")}`
          : undefined,
      model: `${geminiClient.fallbackModel} (deterministic-fallback)`,
    };
  }
}

/**
 * NOCA-style 3-Role Never-Stop Quality Gate Fix Loop (Phase 3):
 * 1. Stack Auto-Detection & Real Verification: detects Rust (Cargo.toml), Node/TS (package.json/tsconfig),
 *    Go (go.mod), Python, and Web HTML; runs real compiler, typecheck, test, and Blood Browser checks.
 * 2. Separate Proof Checker: independent verifier that inspects real build/test outputs & workspace files.
 * 3. Budget-Gated Auto-Fix Loop: feeds real compiler & test errors back into the Doer worker until green
 *    or until the Pause-Proof budget cap is reached.
 * 4. Stuck-Loop Detection & Escalation: after `stuckThreshold` (default 3) consecutive identical errors,
 *    escalates once to a stronger agent with high thinking effort; if still stuck, pauses for user input.
 * 5. Hermes Lesson Saver: once a rejected draft is fixed and passes, saves the bug-fix lesson.
 */
export async function runQualityGateLoop(
  input: QualityGateLoopInput
): Promise<QualityGateReport> {
  const startedAt = Date.now();
  const hasBudgetGate = Boolean(input.callbacks?.chargeFixBudget);
  const maxAttempts = Math.max(
    1,
    Math.min(input.maxAttempts ?? (hasBudgetGate ? 8 : 3), 15)
  );
  const stuckThreshold = Math.max(2, Math.min(input.stuckThreshold ?? 3, 6));
  const fixIterationCostUsd = Math.max(0.02, input.fixIterationCostUsd ?? 0.12);

  let currentDoerEngine: WorkerCliEngine = normalizeWorkerEngine(
    input.doerWorkerLabel || "Claude Code"
  );
  let currentThinkingEffort: ThinkingEffort | undefined = input.thinkingEffort;
  const plannerRole: ExecutiveRole = "CEO";

  // Planner recalls prior Hermes bug-fix lessons relevant to this goal
  const lessonsRecalled = await recallBugFixLessons(
    `${input.instruction} ${input.stepTitle}`,
    3
  );

  const attempts: QualityGateAttempt[] = [];
  const lessonsSaved: BugFixLesson[] = [];
  let detectedStacks: DetectedProjectStack[] = [];
  let priorDefects: string[] = [];
  let finalStatus: QualityGateReport["status"] = "failed_max_retries";
  let finalScore = 0;

  let lastErrorSignature: string | undefined;
  let consecutiveSameError = 0;
  let escalationsCount = 0;
  let stuckLoopDetected = false;
  let stuckErrorSignature: string | undefined;
  let totalFixCostUsd = 0;

  for (let attemptNum = 1; attemptNum <= maxAttempts; attemptNum++) {
    if (input.callbacks?.shouldStop?.()) break;
    if (input.callbacks?.waitIfPaused) {
      const keepGoing = await input.callbacks.waitIfPaused();
      if (!keepGoing) break;
    }

    const attemptStart = Date.now();

    // 1. Collect REAL evidence + run auto-detected stack compiler/test/browser checks on Fly.io Sprite
    const evidence = await collectSpriteQualityEvidence({
      taskId: input.taskId,
      attemptNumber: attemptNum,
      qualityCriteria: input.qualityCriteria,
    });
    detectedStacks = evidence.detectedStacks;

    // 2. Run Separate Proof Checker (independent from Doer!)
    const proof = await runSeparateProofChecker({
      instruction: input.instruction,
      qualityCriteria: input.qualityCriteria,
      detectedStacks: evidence.detectedStacks,
      compilerErrorSummary: evidence.compilerErrorSummary,
      artifactSnippet: evidence.artifactSnippet,
      testLogSnippet: evidence.testLogSnippet,
      screenshotArtifact: evidence.screenshotArtifact,
      automatedChecks: evidence.automatedChecks,
      recalledLessons: lessonsRecalled,
      attemptNumber: attemptNum,
      priorDefects,
    });

    const attemptErrorSig =
      proof.verdict === "rejected_needs_fix"
        ? evidence.errorSignature ||
          computeErrorSignature(
            proof.defectsFound.join(" | ") || proof.fixInstructions || "rejected"
          )
        : undefined;

    const attempt: QualityGateAttempt = {
      attemptNumber: attemptNum,
      verdict: proof.verdict,
      score: proof.score,
      plannerRole,
      doerEngine: currentDoerEngine,
      proofCheckerModel: proof.model,
      checks: proof.checks,
      defectsFound: proof.defectsFound,
      fixInstructions: proof.fixInstructions,
      screenshotArtifact: evidence.screenshotArtifact,
      testLogSnippet: evidence.testLogSnippet,
      detectedStacks: evidence.detectedStacks,
      commandResults: evidence.commandResults,
      errorSignature: attemptErrorSig,
      durationMs: Date.now() - attemptStart,
      checkedAt: nowTime(),
    };

    attempts.push(attempt);
    finalScore = proof.score;
    input.callbacks?.onAttempt?.(attempt);

    if (proof.verdict === "passed") {
      finalStatus = "passed";

      // If we recovered from a previous rejection, save a Hermes bug-fix lesson!
      if (priorDefects.length > 0) {
        const lesson = await saveBugFixLesson({
          title:
            proof.lessonTitle ||
            `Auto-fixed quality defect in "${input.stepTitle}"`,
          defectPattern:
            proof.defectPattern || priorDefects.join("; ").slice(0, 260),
          fixApplied:
            proof.fixAppliedSummary ||
            `Doer (${currentDoerEngine}) fixed ${evidence.detectedStacks.join("/")} errors inside Fly.io Sprite and passed Proof Checker (${proof.score}/100).`,
          tags: [
            currentDoerEngine,
            ...evidence.detectedStacks,
            input.projectContext?.mode || "new",
            ...input.stepTitle
              .toLowerCase()
              .split(/\s+/)
              .filter((w) => w.length > 3)
              .slice(0, 4),
          ],
          taskId: input.taskId,
        });
        attempt.lessonSavedId = lesson.id;
        lessonsSaved.push(lesson);
        input.callbacks?.onLessonSaved?.(lesson);
      }
      break;
    }

    // Rejected! Track consecutive identical error signatures for stuck-loop detection
    priorDefects = proof.defectsFound.slice();
    if (attemptErrorSig && attemptErrorSig === lastErrorSignature) {
      consecutiveSameError += 1;
    } else {
      lastErrorSignature = attemptErrorSig;
      consecutiveSameError = 1;
    }

    if (attemptNum >= maxAttempts) {
      finalStatus = "failed_max_retries";
      break;
    }

    // Stuck-loop rule: after `stuckThreshold` (default 3) consecutive identical errors,
    // escalate ONCE to a stronger agent; if the same error persists after escalation
    // (2 consecutive failures), pause for user input instead of wasting budget.
    const activeThreshold =
      escalationsCount === 0 ? stuckThreshold : Math.min(2, stuckThreshold);
    if (consecutiveSameError >= activeThreshold && attemptErrorSig) {
      if (escalationsCount === 0) {
        const prevEngine = currentDoerEngine;
        currentDoerEngine = pickEscalationEngine(prevEngine);
        currentThinkingEffort = "high";
        escalationsCount += 1;
        consecutiveSameError = 0;
        attempt.escalatedToEngine = currentDoerEngine;
        input.callbacks?.onEscalated?.({
          attemptNumber: attemptNum,
          fromEngine: prevEngine,
          toEngine: currentDoerEngine,
          errorSignature: attemptErrorSig,
          reason: `Same error repeated ${stuckThreshold}x (${attemptErrorSig}) — escalating from ${prevEngine} to ${currentDoerEngine} (high effort).`,
        });
      } else {
        stuckLoopDetected = true;
        stuckErrorSignature = attemptErrorSig;
        finalStatus = "paused_stuck_loop";
        input.callbacks?.onStuckLoop?.({
          attemptNumber: attemptNum,
          engine: currentDoerEngine,
          errorSignature: attemptErrorSig,
          defectsFound: proof.defectsFound,
          compilerErrorSummary: evidence.compilerErrorSummary,
        });
        break;
      }
    }

    // Budget gate: verify remaining budget before spending on another Doer fix iteration
    if (input.callbacks?.chargeFixBudget) {
      const budgetDecision = await input.callbacks.chargeFixBudget(
        attemptNum,
        fixIterationCostUsd,
        currentDoerEngine
      );
      if (!budgetDecision.allowed) {
        finalStatus = "stopped_budget_cap";
        input.callbacks.onBudgetCap?.(
          attemptNum,
          budgetDecision.reason || "Hard budget cap reached during Quality Gate fix loop."
        );
        break;
      }
      totalFixCostUsd = Number((totalFixCostUsd + fixIterationCostUsd).toFixed(2));
      attempt.fixCostUsd = fixIterationCostUsd;
    }

    if (input.callbacks?.shouldStop?.()) break;

    // Auto-snapshot Sprite & dispatch Doer worker with EXACT compiler/test error output!
    let checkpointId: string | undefined;
    if (spriteRuntime.isLive) {
      const ckpt = await spriteRuntime
        .createCheckpoint(
          `${input.taskId}: before Quality Gate auto-fix #${attemptNum}`
        )
        .catch(() => null);
      checkpointId = ckpt?.id;
    }
    attempt.checkpointBeforeFixId = checkpointId;
    input.callbacks?.onFixing?.(attempt, checkpointId);

    // Clean any weak draft placeholder files in workspace and dispatch Doer worker to fix cleanly
    if (spriteRuntime.isLive) {
      await spriteRuntime
        .execCommand(
          `rm -f '${evidence.workspaceDir}/artifacts/'*draft* '${evidence.workspaceDir}/artifacts/'*weak* 2>/dev/null || true`
        )
        .catch(() => undefined);
    }

    const fixPromptSections = [
      input.instruction,
      "",
      `QUALITY GATE REJECTION FIX (Attempt #${attemptNum}/${maxAttempts}):`,
      `Detected Stack(s): ${evidence.detectedStacks.join(", ")}`,
      `Defects Found: ${proof.defectsFound.join("; ")}`,
      proof.fixInstructions
        ? `Required Fix: ${proof.fixInstructions}`
        : "Required Fix: Resolve all compiler, test, and quality defects completely.",
      evidence.compilerErrorSummary
        ? `\nEXACT COMPILER / TEST ERRORS FROM SPRITE:\n${evidence.compilerErrorSummary}`
        : "",
      "\nFix the exact files in the workspace so all compiler, typecheck, test, and visual checks pass with zero TODO/FIXME/PLACEHOLDER markers.",
    ]
      .filter(Boolean)
      .join("\n");

    await executeWorkerStepOnSprite({
      taskId: input.taskId,
      taskTitle: input.taskTitle,
      instruction: fixPromptSections,
      stepId: `${input.stepId}_fix${attemptNum}`,
      stepTitle: `Auto-Fix #${attemptNum}: ${input.stepTitle}`,
      stepDetail:
        proof.fixInstructions ||
        `Fix defects: ${proof.defectsFound.join("; ")}`,
      executiveRole: "CTO",
      workerLabel: currentDoerEngine,
      workerId: input.doerWorkerId || `w_doer_fix_${attemptNum}`,
      projectContext: input.projectContext,
      preferredEngine: currentDoerEngine,
      preferredModel: input.preferredModel,
      thinkingEffort: currentThinkingEffort,
    });
  }

  return {
    id: `qgate_${Date.now().toString().slice(-6)}`,
    taskId: input.taskId,
    stepId: input.stepId,
    stepTitle: input.stepTitle,
    status: finalStatus,
    maxAttempts,
    attempts,
    detectedStacks,
    escalationsCount,
    stuckLoopDetected,
    stuckErrorSignature,
    totalFixCostUsd: totalFixCostUsd > 0 ? totalFixCostUsd : undefined,
    lessonsSaved,
    lessonsRecalled,
    finalScore,
    totalDurationMs: Date.now() - startedAt,
    completedAt: nowTime(),
  };
}
