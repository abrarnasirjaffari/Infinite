import type {
  BugFixLesson,
  ExecutiveRole,
  ProjectContext,
  QualityCheckItem,
  QualityGateAttempt,
  QualityGateReport,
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

export interface QualityGateLoopInput {
  taskId: string;
  taskTitle: string;
  instruction: string;
  stepId: string;
  stepTitle: string;
  qualityCriteria: string[];
  doerWorkerLabel?: string;
  doerWorkerId?: string;
  projectContext?: ProjectContext;
  maxAttempts?: number;
  callbacks?: {
    onAttempt?: (attempt: QualityGateAttempt) => void;
    onFixing?: (attempt: QualityGateAttempt, checkpointId?: string) => void;
    onLessonSaved?: (lesson: BugFixLesson) => void;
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

async function runSeparateProofChecker(input: {
  instruction: string;
  qualityCriteria: string[];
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
    "Inspect real Sprite workspace artifacts, test logs, screenshot probe path, and automated check results against the user's goal.",
    "Reject weak, incomplete, placeholder, or defect-ridden drafts with concrete fixInstructions so the Doer can rebuild cleanly. Never fake Done.",
    "Return ONLY valid JSON.",
  ].join(" ");

  const prompt = [
    `ATTEMPT: #${input.attemptNumber}`,
    `USER GOAL: ${input.instruction}`,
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
    `TEST LOGS:\n${input.testLogSnippet}`,
    `DELIVERABLE ARTIFACT SNIPPET:\n"""\n${input.artifactSnippet || "(empty)"}\n"""`,
    "",
    "Rules:",
    "- If ANY automated check failed OR the deliverable snippet contains TODO/FIXME/PLACEHOLDER/BROKEN/MISSING markers OR clearly misses a core user requirement (e.g. missing pricing annual toggle or mobile responsiveness when requested), you MUST return verdict=\"rejected_needs_fix\" with specific defectsFound and fixInstructions.",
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

    // Hard guardrail: if automated checks detected placeholders/secrets/empty output, NEVER allow fake pass!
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
 * NOCA-style 3-Role Quality Gate Fix Loop:
 * 1. Planner (CEO): recalls prior Hermes bug-fix lessons & sets quality criteria
 * 2. Proof Checker (Separate Gemini 4 Neon verifier): inspects REAL Sprite files,
 *    test logs, and screenshot probes; rejects weak drafts automatically
 * 3. Doer (CTO Worker inside Fly.io Sprite): auto-saves a Sprite checkpoint,
 *    applies concrete fixes, commits as infinite[bot], and hands back to Proof Checker
 * 4. Hermes Lesson Saver: once a rejected draft is fixed and passes, saves the
 *    bug-fix lesson to Pinecone / Sprite disk so Infinite never repeats the mistake!
 */
export async function runQualityGateLoop(
  input: QualityGateLoopInput
): Promise<QualityGateReport> {
  const startedAt = Date.now();
  const maxAttempts = Math.max(1, Math.min(input.maxAttempts ?? 3, 4));
  const doerEngine: WorkerCliEngine = normalizeWorkerEngine(
    input.doerWorkerLabel || "Claude Code"
  );
  const plannerRole: ExecutiveRole = "CEO";

  // Planner recalls prior Hermes bug-fix lessons relevant to this goal
  const lessonsRecalled = await recallBugFixLessons(
    `${input.instruction} ${input.stepTitle}`,
    3
  );

  const attempts: QualityGateAttempt[] = [];
  const lessonsSaved: BugFixLesson[] = [];
  let priorDefects: string[] = [];
  let finalStatus: QualityGateReport["status"] = "failed_max_retries";
  let finalScore = 0;

  for (let attemptNum = 1; attemptNum <= maxAttempts; attemptNum++) {
    const attemptStart = Date.now();

    // 1. Collect REAL evidence from Fly.io Sprite workspace
    const evidence = await collectSpriteQualityEvidence({
      taskId: input.taskId,
      attemptNumber: attemptNum,
      qualityCriteria: input.qualityCriteria,
    });

    // 2. Run Separate Proof Checker (independent from Doer!)
    const proof = await runSeparateProofChecker({
      instruction: input.instruction,
      qualityCriteria: input.qualityCriteria,
      artifactSnippet: evidence.artifactSnippet,
      testLogSnippet: evidence.testLogSnippet,
      screenshotArtifact: evidence.screenshotArtifact,
      automatedChecks: evidence.automatedChecks,
      recalledLessons: lessonsRecalled,
      attemptNumber: attemptNum,
      priorDefects,
    });

    const attempt: QualityGateAttempt = {
      attemptNumber: attemptNum,
      verdict: proof.verdict,
      score: proof.score,
      plannerRole,
      doerEngine,
      proofCheckerModel: proof.model,
      checks: proof.checks,
      defectsFound: proof.defectsFound,
      fixInstructions: proof.fixInstructions,
      screenshotArtifact: evidence.screenshotArtifact,
      testLogSnippet: evidence.testLogSnippet,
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
            `Doer (${doerEngine}) rebuilt artifact inside Fly.io Sprite and passed Proof Checker (${proof.score}/100).`,
          tags: [
            doerEngine,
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

    // Rejected! If we have remaining retries, auto-snapshot Sprite & dispatch Doer to fix!
    priorDefects = proof.defectsFound.slice();
    if (attemptNum < maxAttempts) {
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

      // Clean any weak draft placeholder files in workspace and dispatch Doer worker to rebuild cleanly
      if (spriteRuntime.isLive) {
        await spriteRuntime
          .execCommand(
            `rm -f '${evidence.workspaceDir}/artifacts/'*draft* '${evidence.workspaceDir}/artifacts/'*weak* 2>/dev/null || true`
          )
          .catch(() => undefined);
      }

      await executeWorkerStepOnSprite({
        taskId: input.taskId,
        taskTitle: input.taskTitle,
        instruction: `${input.instruction}\n\nQUALITY GATE REJECTION FIX (Attempt #${attemptNum}):\nDefects found: ${proof.defectsFound.join("; ")}\nRequired Fix: ${proof.fixInstructions || "Resolve all defects completely with zero TODOs or placeholders."}\nOutput a complete, production-ready deliverable with zero TODO/FIXME/PLACEHOLDER markers.`,
        stepId: `${input.stepId}_fix${attemptNum}`,
        stepTitle: `Auto-Fix #${attemptNum}: ${input.stepTitle}`,
        stepDetail:
          proof.fixInstructions ||
          `Fix defects: ${proof.defectsFound.join("; ")}`,
        executiveRole: "CTO",
        workerLabel: input.doerWorkerLabel || "Claude Code",
        workerId: input.doerWorkerId || `w_doer_fix_${attemptNum}`,
        projectContext: input.projectContext,
        preferredEngine: doerEngine,
      });
    }
  }

  return {
    id: `qgate_${Date.now().toString().slice(-6)}`,
    taskId: input.taskId,
    stepId: input.stepId,
    stepTitle: input.stepTitle,
    status: finalStatus,
    maxAttempts,
    attempts,
    lessonsSaved,
    lessonsRecalled,
    finalScore,
    totalDurationMs: Date.now() - startedAt,
    completedAt: nowTime(),
  };
}
