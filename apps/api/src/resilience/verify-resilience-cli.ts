import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createNewTask } from "../store.js";
import { spriteRuntime } from "../sprites/service.js";
import {
  analyzeCrashRecovery,
  recoverTaskAfterCrash,
} from "./recovery.js";
import {
  deletePersistedTaskState,
  loadPersistedTaskById,
  persistTaskState,
  recordPauseProofSpend,
} from "./stateStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

async function main() {
  console.log(
    "\n=== Infinite 48h Checkpoints, NOCA Safe Crash Recovery & Pause-Proof Budget — Live Verification ===\n"
  );

  // Create a synthetic 48h task with completed Step 1, safe Step 2, and risky Step 3 (deploy)
  const task = createNewTask(
    "Build Stripe-like site and deploy to Fly.io under $10 cap",
    10
  );
  task.id = "task_verify_48h";
  task.checklist = [
    {
      id: "c_1",
      title: "Scaffold Next.js workspace",
      detail: "Initialize project files on Fly.io Sprite",
      status: "done",
      worker: "OpenCode",
      executiveRole: "CTO",
      estimatedCostUsd: 2.0,
      requiresApproval: false,
      updatedAt: "10:00:01",
    },
    {
      id: "c_2",
      title: "Build responsive Pricing page",
      detail: "Implement monthly/annual pricing cards on Sprite disk",
      status: "in_progress",
      worker: "Claude Code",
      executiveRole: "CTO",
      estimatedCostUsd: 3.0,
      requiresApproval: false,
      updatedAt: "10:01:15",
    },
    {
      id: "c_3",
      title: "Publish live to Fly.io production",
      detail: "Run fly deploy --app acme-cloud --strategy rolling",
      status: "remaining",
      worker: "Approval Firewall",
      executiveRole: "CFO",
      estimatedCostUsd: 0.25,
      requiresApproval: true,
      updatedAt: "Queued",
    },
  ];
  task.status = "working";
  task.spentUsd = 0;

  try {
    // 1. Capture native Fly.io Sprite checkpoint + record spend + persist to BOTH local disk & Sprite disk
    const ckpt = await spriteRuntime.createCheckpoint(
      "48h resilience verification milestone #1"
    );
    const spend1 = await recordPauseProofSpend(task, {
      stepId: "c_1",
      actor: "CTO · OpenCode",
      amountUsd: 2.5,
      mirrorToSprite: true,
    });
    const savedState = await persistTaskState(task, {
      checkpointId: ckpt.id,
      mirrorToSprite: true,
    });
    console.log(
      `1. Persisted 48h Milestone State: checkpoint=${savedState.lastCheckpointId} | localDisk=${savedState.persistedToLocalDisk} | spriteDisk=${savedState.persistedToSpriteDisk} | spent=$${spend1.ledger.spentUsd}/$${spend1.ledger.budgetCapUsd}`
    );
    if (!savedState.persistedToLocalDisk) {
      throw new Error("Failed to persist 48h state to local disk");
    }

    // 2. Simulate crash mid-way through SAFE Step #2 -> reload fresh from disk -> verify auto-resume at Step #2!
    const reloadedSafe = loadPersistedTaskById(task.id);
    if (!reloadedSafe) {
      throw new Error("Failed to reload persisted task from disk after simulated crash");
    }
    let resumedAtIndex = -1;
    const safeRecovery = await recoverTaskAfterCrash(reloadedSafe, {
      resumeRunner: async (_t, idx) => {
        resumedAtIndex = idx;
      },
    });
    console.log(
      `2. NOCA Safe Step Crash Recovery: decision=${safeRecovery.analysis.decision} | resumeStepIndex=${safeRecovery.analysis.resumeStepIndex} (skipped Step #1!) | recoveryCount=${reloadedSafe.resilience?.recoveryCount}`
    );
    if (
      safeRecovery.analysis.decision !== "auto_resumed" ||
      resumedAtIndex !== 1
    ) {
      throw new Error(
        `Expected auto_resumed at index 1, got decision=${safeRecovery.analysis.decision} idx=${resumedAtIndex}`
      );
    }

    // 3. Simulate crash during RISKY Step #3 (deploy) -> verify NOCA NEVER blindly retries deploy!
    reloadedSafe.checklist[1].status = "done";
    reloadedSafe.checklist[2].status = "in_progress";
    await persistTaskState(reloadedSafe, { mirrorToSprite: false });

    const reloadedRisky = loadPersistedTaskById(task.id)!;
    let riskyAutoExecuted = false;
    const riskyRecovery = await recoverTaskAfterCrash(reloadedRisky, {
      resumeRunner: async () => {
        riskyAutoExecuted = true;
      },
    });
    console.log(
      `3. NOCA Risky Step Crash Safety: decision=${riskyRecovery.analysis.decision} | blindRetryBlocked=${!riskyAutoExecuted} | status=${reloadedRisky.status}`
    );
    if (
      riskyRecovery.analysis.decision !== "held_risky_action" ||
      riskyAutoExecuted
    ) {
      throw new Error("NOCA Risky Step Crash Safety failed — risky action was not held!");
    }

    // 4. Verify Pause-Proof Budget Caps (80% warning + 100% hard stop survives pause & reload!)
    const spend80 = await recordPauseProofSpend(reloadedRisky, {
      stepId: "c_2",
      actor: "CTO · Claude Code",
      amountUsd: 6.0, // total = $8.50 >= 80% of $10
      mirrorToSprite: false,
    });
    reloadedRisky.paused = true;
    await persistTaskState(reloadedRisky, { mirrorToSprite: false });

    // Reload from disk after pause and attempt to exceed $10 hard cap
    const reloadedAfterPause = loadPersistedTaskById(task.id)!;
    if (reloadedAfterPause.spentUsd !== 8.5) {
      throw new Error(
        `Pause-proof spend mismatch: expected $8.50, got $${reloadedAfterPause.spentUsd}`
      );
    }
    const spend100 = await recordPauseProofSpend(reloadedAfterPause, {
      stepId: "c_3",
      actor: "CFO · Deploy",
      amountUsd: 2.0, // projected $10.50 >= $10 cap -> hard stop!
      mirrorToSprite: false,
    });
    const postCapAnalysis = analyzeCrashRecovery(reloadedAfterPause);
    console.log(
      `4. Pause-Proof Budget Caps: 80%Warning=${spend80.warning80JustTriggered} | 100%HardStop=${spend100.hardCapJustTripped} | verifiedZeroWorkers=${spend100.ledger.verifiedZeroActiveWorkers} | recoveryLock=${postCapAnalysis.decision}`
    );
    if (
      !spend80.warning80JustTriggered ||
      !spend100.hardCapJustTripped ||
      !spend100.ledger.verifiedZeroActiveWorkers ||
      postCapAnalysis.decision !== "budget_cap_locked"
    ) {
      throw new Error("Pause-proof budget cap verification failed!");
    }

    console.log(
      "\n=== 48h Checkpoints, Safe Crash Recovery & Pause-Proof Budget PASSED LIVE ===\n"
    );
  } finally {
    deletePersistedTaskState(task.id);
  }
}

main().catch((err) => {
  console.error("\nResilience verification failed:", err);
  process.exit(1);
});
