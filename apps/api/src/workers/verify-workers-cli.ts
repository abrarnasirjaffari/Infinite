import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createNewTask } from "../store.js";
import {
  detectSpriteWorkerClis,
  executeWorkerStepOnSprite,
} from "./cliRunner.js";
import {
  detectInstantCommand,
  executeInstantCommand,
} from "./instantCommands.js";
import { syncAllPlaybooksToSprite } from "./playbooks.js";
import {
  acquireStepLock,
  releaseStepLock,
  StepLockConflictError,
} from "./stepLock.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

async function main() {
  console.log("\n=== Infinite Sprite Worker CLIs — Live Verification ===\n");

  // 1. Probe Worker CLIs inside infinite-sprite-01
  const clis = await detectSpriteWorkerClis(true);
  console.log("1. Worker CLIs inside Fly.io Sprite:");
  for (const c of clis) {
    console.log(
      `   - ${c.label} (${c.binary}): ${c.installed ? `INSTALLED (${c.version || "ok"})` : "ready via zero-key gateway / installable"} | auth=${c.authMode}`
    );
  }

  // 2. Sync Teach Mode SKILL.md Playbooks to persistent Sprite disk
  const pbSync = await syncAllPlaybooksToSprite();
  console.log(
    `\n2. Teach Mode SKILL.md Playbooks synced (${pbSync.synced.length}): ${pbSync.synced.join(", ")} -> ${pbSync.spriteRoot}`
  );

  // 3. Verify Paperclip-style One-Owner Step Lock collision prevention
  console.log("\n3. One-Owner Step Lock Collision Test:");
  const lock = await acquireStepLock({
    taskId: "verify_lock_task",
    stepId: "c_1",
    ownerWorkerId: "worker_cto_1",
    ownerRole: "CTO",
    engine: "opencode",
  });
  let collisionBlocked = false;
  try {
    await acquireStepLock({
      taskId: "verify_lock_task",
      stepId: "c_1",
      ownerWorkerId: "worker_cmo_2",
      ownerRole: "CMO",
      engine: "claude-code",
    });
  } catch (err) {
    if (err instanceof StepLockConflictError) {
      collisionBlocked = true;
      console.log(`   [PASS] Collision rejected: ${err.message}`);
    }
  }
  await releaseStepLock(lock.taskId, lock.stepId, lock.ownerWorkerId);
  if (!collisionBlocked) {
    throw new Error("One-Owner Step Lock failed to reject worker collision!");
  }

  // 4. Execute a REAL worker step inside infinite-sprite-01 (zero raw keys + infinite[bot] commit)
  console.log(
    "\n4. Live Sprite Worker Execution (Zero-Key Connector + infinite[bot] git commit):"
  );
  const run = await executeWorkerStepOnSprite({
    taskId: "task_verify_worker",
    taskTitle: "Stripe-like Startup Website",
    instruction:
      "Build a Stripe-like startup landing page with Home, Pricing annual toggle, Docs & Contact",
    stepId: "c_1",
    stepTitle: "Scaffold responsive Pricing section",
    stepDetail:
      "Create responsive 3-tier pricing cards with monthly/annual toggle and mobile fit.",
    executiveRole: "CTO",
    workerLabel: "OpenCode",
    workerId: "w_cto_verify",
    projectContext: { mode: "new", autoSnapshotRequired: false },
  });
  console.log(
    `   mode=${run.executionMode} | exit=${run.exitCode} | duration=${run.durationMs}ms`
  );
  console.log(`   workspace=${run.workspaceDir}`);
  console.log(`   gitAuthor=${run.gitAuthor}`);
  console.log(`   playbookUsed=${run.playbookUsed || "none"}`);
  console.log(`   filesTouched=${run.filesTouched.join(", ")}`);
  console.log(`   outputPreview=${run.stdoutPreview.replace(/\r?\n/g, " ").slice(0, 160)}`);

  // 5. Verify Instant Zero-AI Commands (~1-25ms, $0.00 AI cost)
  console.log("\n5. Instant Zero-AI Commands ($0.00 AI cost):");
  const demoTask = createNewTask("Verify instant commands", 10);
  const detected = detectInstantCommand("/pause");
  if (detected !== "pause") {
    throw new Error(`Expected 'pause' instant command, got ${detected}`);
  }
  const pauseRes = await executeInstantCommand("pause", demoTask, {
    source: "cli",
  });
  const resumeRes = await executeInstantCommand("resume", demoTask, {
    source: "cli",
  });
  const stopRes = await executeInstantCommand("stop", demoTask, {
    source: "cli",
  });
  console.log(
    `   [PASS] pause=${pauseRes.latencyMs}ms ($${pauseRes.aiCostUsd}), resume=${resumeRes.latencyMs}ms ($${resumeRes.aiCostUsd}), stop=${stopRes.latencyMs}ms ($${stopRes.aiCostUsd})`
  );

  if (run.exitCode !== 0) {
    throw new Error(`Sprite worker run failed with exit code ${run.exitCode}`);
  }

  console.log("\n=== Sprite Worker CLI Verification PASSED LIVE ===\n");
}

main().catch((err) => {
  console.error("\nWorker CLI verification failed:", err);
  process.exit(1);
});
