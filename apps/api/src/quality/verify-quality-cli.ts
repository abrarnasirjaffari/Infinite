import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { spriteRuntime } from "../sprites/service.js";
import { bootstrapSpriteTaskWorkspace } from "../workers/workspace.js";
import { recallBugFixLessons } from "./lessonStore.js";
import { runQualityGateLoop } from "./qualityGate.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

async function main() {
  console.log("\n=== Infinite NOCA 3-Role Quality Gate Fix Loop — Live Verification ===\n");

  const taskId = "task_verify_qgate";

  // 1. Bootstrap workspace & plant an intentionally WEAK draft on infinite-sprite-01
  const ws = await bootstrapSpriteTaskWorkspace({
    taskId,
    title: "Stripe-like Startup Website",
    projectContext: { mode: "new", autoSnapshotRequired: false },
  });

  const weakDraft = [
    "# Weak Pricing Draft",
    "TODO: add monthly/annual pricing toggle later",
    "FIXME: mobile 390px cards currently overflow horizontally",
    "PLACEHOLDER pricing copy",
  ].join("\n");
  const weakB64 = Buffer.from(weakDraft, "utf8").toString("base64");

  if (spriteRuntime.isLive) {
    await spriteRuntime.execCommand(
      `cd '${ws.workspaceDir}' && rm -rf artifacts/* index.html .infinite-prompt-*.txt && mkdir -p artifacts && printf '%s' '${weakB64}' | base64 -d > artifacts/weak-pricing-draft.md && git add -A && git commit -m "draft: initial weak pricing draft" --allow-empty -q`
    );
  }
  console.log(
    `1. Seeded intentionally weak draft on ${spriteRuntime.spriteName} (${ws.workspaceDir}/artifacts/weak-pricing-draft.md)`
  );

  // 2. Run the live NOCA 3-role Quality Gate Loop (Planner -> Proof Checker -> Doer Fix -> Re-Verify -> Save Hermes Lesson)
  console.log("\n2. Running NOCA 3-Role Quality Gate Loop:");
  const report = await runQualityGateLoop({
    taskId,
    taskTitle: "Stripe-like Startup Website",
    instruction:
      "Build a Stripe-like startup website with Home, Pricing with working monthly/annual toggle, Docs & Contact, verified for mobile (390px) and desktop.",
    stepId: "c_pricing",
    stepTitle: "Verify Pricing page & mobile responsiveness",
    qualityCriteria: [
      "Pricing includes working monthly/annual billing toggle",
      "Zero TODO, FIXME, or placeholder text",
      "Responsive layout fits 390px mobile and 1440px desktop without horizontal overflow",
    ],
    doerWorkerLabel: "Claude Code",
    maxAttempts: 3,
    callbacks: {
      onAttempt: (a) => {
        console.log(
          `   [Attempt #${a.attemptNumber} · ${a.proofCheckerModel} · ${a.durationMs}ms] verdict=${a.verdict} score=${a.score}/100`
        );
        if (a.defectsFound.length > 0) {
          console.log(`     Defects caught: ${a.defectsFound.join(" | ")}`);
        }
      },
      onFixing: (a, ckptId) => {
        console.log(
          `   [Auto-Fix Triggered] Saved Sprite checkpoint ${ckptId || "local"} -> dispatching Doer (${a.doerEngine}) with fix instructions...`
        );
      },
      onLessonSaved: (lesson) => {
        console.log(
          `   [Hermes Lesson Saved · ${lesson.storage}] "${lesson.title}" (id=${lesson.id})`
        );
      },
    },
  });

  console.log(
    `\n3. Final Quality Gate Result: status=${report.status} | attempts=${report.attempts.length} | finalScore=${report.finalScore}/100 | total=${report.totalDurationMs}ms`
  );
  console.log(
    `   Lessons recalled before check: ${report.lessonsRecalled.length}`
  );
  console.log(
    `   New Hermes bug-fix lessons saved: ${report.lessonsSaved.length}`
  );

  // 4. Verify Hermes lesson recall works immediately on future queries
  const recalled = await recallBugFixLessons("pricing annual toggle mobile overflow", 3);
  console.log(
    `4. Hermes Recall Check: matched ${recalled.length} lesson(s) -> "${recalled[0]?.title || "none"}"`
  );

  const rejectedFirst = report.attempts[0]?.verdict === "rejected_needs_fix";
  const passedAfterFix =
    report.status === "passed" && report.attempts.length >= 2;
  const savedLesson = report.lessonsSaved.length >= 1;

  if (!rejectedFirst || !passedAfterFix || !savedLesson) {
    throw new Error(
      `Quality Gate verification failed expectations: rejectedFirst=${rejectedFirst}, passedAfterFix=${passedAfterFix}, savedLesson=${savedLesson}`
    );
  }

  console.log("\n=== NOCA Quality Gate Fix Loop Verification PASSED LIVE ===\n");
}

main().catch((err) => {
  console.error("\nQuality Gate verification failed:", err);
  process.exit(1);
});
