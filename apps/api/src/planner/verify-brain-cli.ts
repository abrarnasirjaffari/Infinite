import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { geminiClient } from "./geminiClient.js";
import { generatePmBrainPlan } from "./pmBrain.js";
import { runFastStepRiskCheck } from "./fastDecision.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

async function main() {
  console.log("\n=== Infinite Gemini PM Brain — Live Verification ===\n");

  // 1. Check Gemini transport status
  const status = await geminiClient.getStatus();
  console.log("1. Brain Status:");
  console.log(
    `   transport=${status.transport} | ready=${status.ready} | primary=${status.primaryModel} | advanced=${status.advancedModel} | fallback=${status.fallbackModel}`
  );
  if (status.connectorGatewayUrl) {
    console.log(
      `   zero-key connector="${status.connectorName}" -> ${status.connectorGatewayUrl}`
    );
  }
  const avail = await geminiClient.listAvailableModels().catch(() => null);
  if (avail && avail.models.length > 0) {
    const gen4 = avail.models.filter((m) =>
      /helium|neon|hydrogen|gemini-4/i.test(m)
    );
    console.log(`   available Gemini 4 models: ${gen4.join(", ")}`);
  }

  // 2. Test LIVE New Project Plan + Freefall Flash-Lite fast check + Streaming Step Dispatch
  console.log("\n2. Live Plan — NEW Project ($15 budget):");
  const dispatchedNew: string[] = [];
  const newPlan = await generatePmBrainPlan({
    instruction:
      "Build my startup website like Stripe — Home, Pricing with annual toggle, Docs, and Contact. Ask me before publishing live.",
    budgetCapUsd: 15,
    projectContext: { mode: "new" },
    callbacks: {
      onFastCheck: (chk) => {
        console.log(
          `   [Flash-Lite Fast Check · ${chk.latencyMs}ms · ${chk.model}] decision=${chk.decision} — ${chk.reason}`
        );
      },
      onStepDispatched: (step, idx, total) => {
        dispatchedNew.push(
          `#${idx + 1}/${total} [${step.executiveRole}] ${step.title} ($${step.estimatedCostUsd?.toFixed(2)})`
        );
      },
    },
  });
  console.log(
    `   Title: "${newPlan.title}" | transport=${newPlan.plan.transport} | model=${newPlan.plan.plannerModel}`
  );
  console.log(
    `   Speed clocks: total=${newPlan.plan.planningLatencyMs}ms, firstStepDispatched=${newPlan.plan.firstStepDispatchedMs}ms`
  );
  console.log(
    `   Executive Roles (${newPlan.plan.activeRoles.length}): ${newPlan.plan.activeRoles
      .map((r) => `${r.role}($${r.budgetUsd})`)
      .join(", ")}`
  );
  console.log(
    `   Checklist (${newPlan.checklist.length} steps, est $${newPlan.plan.budgetAllocation.estimatedTotalUsd} / $${newPlan.plan.budgetAllocation.totalCapUsd}):`
  );
  for (const line of dispatchedNew) console.log(`     - ${line}`);

  // 3. Test LIVE Existing Project Plan (local repo F:\HackMas)
  console.log("\n3. Live Plan — EXISTING Project (local folder F:\\HackMas, $10 budget):");
  const existingPlan = await generatePmBrainPlan({
    instruction:
      "Inspect this existing repo, fix mobile sidebar spacing in the webapp, run typechecks, and open a Draft PR via infinite[bot].",
    budgetCapUsd: 10,
    projectContext: {
      mode: "existing_local",
      localPath: path.resolve(__dirname, "../../../.."),
    },
    callbacks: {
      onFastCheck: (chk) => {
        console.log(
          `   [Flash-Lite Fast Check · ${chk.latencyMs}ms · ${chk.model}] decision=${chk.decision} — ${chk.reason}`
        );
      },
    },
  });
  console.log(
    `   Detected stack: ${(existingPlan.projectContext.detectedStack || []).join(", ")}`
  );
  console.log(
    `   Pre-edit Sprite snapshot required: ${existingPlan.projectContext.autoSnapshotRequired}`
  );
  console.log(
    `   Title: "${existingPlan.title}" | transport=${existingPlan.plan.transport} | total=${existingPlan.plan.planningLatencyMs}ms`
  );
  console.log(
    `   Executive Roles: ${existingPlan.plan.activeRoles
      .map((r) => `${r.role}($${r.budgetUsd})`)
      .join(", ")}`
  );
  for (const [idx, step] of existingPlan.checklist.entries()) {
    console.log(
      `     - #${idx + 1} [${step.executiveRole}] ${step.title} (approval=${Boolean(step.requiresApproval)})`
    );
  }

  // 4. Test Fast Step Risk Check (Primary: gemini-helium)
  console.log("\n4. Fast Step Risk Check (Primary: gemini-helium):");
  const stepCheck = await runFastStepRiskCheck({
    stepTitle: "Publish updated webapp live to Fly.io production",
    stepDetail: "Run fly deploy --app infinite-prod --strategy rolling",
    estimatedCostUsd: 0.18,
    remainingBudgetUsd: 6.5,
    totalBudgetCapUsd: 15,
  });
  console.log(
    `   [${stepCheck.latencyMs}ms · ${stepCheck.model}] decision=${stepCheck.decision} — ${stepCheck.reason}`
  );

  // 5. Verify Fallback Model (gemini-4-hydrogen) directly
  console.log("\n5. Fallback Model Health Check (gemini-4-hydrogen):");
  const fallbackRes = await geminiClient.generate(
    {
      prompt: 'Return JSON: {"fallbackReady":true,"model":"gemini-4-hydrogen"}',
      responseMimeType: "application/json",
      maxOutputTokens: 256,
      disableThinking: true,
    },
    "fallback"
  );
  console.log(
    `   [${fallbackRes.latencyMs}ms · ${fallbackRes.model}] ${fallbackRes.text}`
  );

  const liveSuccess =
    newPlan.plan.transport !== "local_fallback" &&
    existingPlan.plan.transport !== "local_fallback";

  console.log(
    `\n=== Verification ${liveSuccess ? "PASSED LIVE" : "COMPLETED IN FALLBACK MODE"} ===\n`
  );
  if (!liveSuccess) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Brain verification failed:", err);
  process.exit(1);
});
