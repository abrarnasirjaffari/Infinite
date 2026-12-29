import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import type { AgentTask } from "@infinite/shared";
import {
  archiveTaskProofReceipt,
  getBoxVaultStatus,
  readArchivedProofArtifact,
  triggerVerifiedBudgetEmergencyStop,
  updateTaskBudgetCap,
} from "./boxProofVault.js";
import { recordPauseProofSpend } from "../resilience/stateStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

function makeVerificationTask(id: string): AgentTask {
  return {
    id,
    title: "Box Proof Vault & Budget Cap Verification",
    instruction:
      "Build Stripe-style pricing site, capture Blood Browser PNGs, scrub secrets & archive Proof Receipt in Box.",
    status: "completed",
    statusHeadline: "Published & verified — archiving Proof Receipt",
    budgetCapUsd: 10,
    spentUsd: 6.5,
    spriteName: "infinite-sprite-01",
    activeCheckpointId: "v13",
    previewUrl: "https://acme-cloud.fly.dev",
    workers: [
      {
        id: "w1",
        role: "CEO · Lead Strategist",
        executiveRole: "CEO",
        engine: "Gemini",
        status: "done",
        currentAction: "Completed",
        costUsd: 1.1,
      },
      {
        id: "w2",
        role: "CTO · Builder & QA",
        executiveRole: "CTO",
        engine: "Claude Code",
        status: "done",
        currentAction: "Completed",
        costUsd: 5.4,
      },
    ],
    checklist: [
      {
        id: "c1",
        title: "Build responsive pricing page",
        detail: "Built inside Fly.io Sprite",
        status: "done",
        worker: "Claude Code",
        executiveRole: "CTO",
        updatedAt: "now",
      },
      {
        id: "c2",
        title: "Blood Browser desktop + mobile PNG QA",
        detail: "0px overflow verified",
        status: "done",
        worker: "Blood Browser",
        executiveRole: "CTO",
        updatedAt: "now",
      },
    ],
    pendingApproval: null,
    approvalHistory: [
      {
        id: "apr_box_verify",
        taskId: id,
        type: "deploy",
        risk: "high",
        title: "Publish Acme Cloud live",
        plainSummary: "Approved once via web",
        commandPreview:
          "fly deploy --app acme-cloud --token sk_live_SUPER_SECRET_123456789",
        commandHash: "sha256:boxverifyhash0123456789",
        snapshotId: "v13",
        connectorName: "infinite-fly-deploy",
        estimatedCostUsd: 0.18,
        channelsNotified: ["web", "telegram"],
        status: "approved",
        approvalScope: "once",
        decidedBy: "Abrar",
        decidedVia: "web",
        decidedAt: "now",
      },
    ],
    checkpoints: [
      {
        id: "v13",
        label: "v13",
        note: "Saved before live deploy",
        createdAt: "now",
        canRestore: true,
        source: "fly_sprite",
      },
    ],
    logs: [
      {
        id: "l1",
        timestamp: "12:00:00",
        actor: "Builder",
        level: "info",
        message: "Verified build with Authorization: Bearer secret_token_abcdef123456",
      },
    ],
    proofReceipt: null,
    createdAt: "Just now",
  };
}

async function main() {
  console.log(
    "\n=== Infinite Box Proof Receipts & Budget Cap — Live Verification ===\n"
  );

  // 1. Check Box Vault Status
  const status = await getBoxVaultStatus();
  console.log(
    `1. Box Proof Vault Status: mode=${status.mode} | configured=${status.configured} | keysOutsideSprite=${status.keysOutsideSprite}`
  );

  // 2. Archive complete Proof Bundle (pulls REAL Blood Browser PNGs + HTML from infinite-sprite-01 `blood_browser_verify`!)
  const taskId = `box_verify_${Date.now().toString().slice(-4)}`;
  const task = makeVerificationTask(taskId);

  const receipt = await archiveTaskProofReceipt(task, {
    sourceSpriteTaskId: "blood_browser_verify",
    extraRawAuditLines: [
      "Debug header leaked check: Bearer topsecret_token_9988776655",
      "Stripe test secret check: sk_test_abcdefghijklmnop",
    ],
  });

  const artifactNames = (receipt.artifacts || []).map((a) => a.name);
  console.log(
    `2. Archived Immutable Proof Receipt: id=${receipt.id} | storage=${receipt.storage} | bundleHash=${receipt.bundleHash} | artifacts=${artifactNames.length} (${artifactNames.join(", ")})`
  );

  const hasDesktopPng = artifactNames.includes(
    "screenshot-desktop-1440x900.png"
  );
  const hasMobilePng = artifactNames.includes("screenshot-mobile-390x844.png");
  if (!hasDesktopPng || !hasMobilePng) {
    throw new Error(
      `Expected real Blood Browser desktop & mobile PNGs in Proof Bundle, got: ${artifactNames.join(", ")}`
    );
  }

  // 3. Verify NOCA Secret Scrubbing on archived audit log (ZERO raw secrets allowed!)
  const auditFile = readArchivedProofArtifact(
    taskId,
    "firewall-audit-scrubbed.json"
  );
  if (!auditFile) {
    throw new Error("Could not read back archived firewall-audit-scrubbed.json!");
  }
  const auditText = auditFile.buffer.toString("utf8");
  if (
    auditText.includes("SUPER_SECRET_123456789") ||
    auditText.includes("secret_token_abcdef123456") ||
    auditText.includes("topsecret_token_9988776655") ||
    auditText.includes("abcdefghijklmnop")
  ) {
    throw new Error("Secret scrubbing FAILED — raw secret found in archived Box audit log!");
  }
  if (!auditText.includes("[REDACTED]")) {
    throw new Error("Expected [REDACTED] markers in scrubbed audit log!");
  }
  console.log(
    "3. NOCA Secret-Scrubbed Audit Log Verified: 0 raw secrets, all sensitive tokens replaced with [REDACTED]"
  );

  // 4. Verify Paperclip 80% Budget Warning + Pause-Proof 100% Hard Stop
  const budTask = makeVerificationTask(`bud_verify_${Date.now().toString().slice(-4)}`);
  budTask.status = "working";
  budTask.budgetCapUsd = 10;
  budTask.spentUsd = 7.0;

  const warnStep = await recordPauseProofSpend(budTask, {
    stepId: "s_warn",
    actor: "CTO · Builder",
    amountUsd: 1.5, // $8.50 / $10.00 = 85% -> triggers 80% warning
    mirrorToSprite: false,
  });
  if (!warnStep.allowed || !warnStep.warning80JustTriggered) {
    throw new Error(`Expected 80% warning trigger, got: ${JSON.stringify(warnStep)}`);
  }

  // Simulate user pausing & resuming — spend must remain monotonic ($8.50) and next $2.00 trips 100% hard cap
  budTask.paused = true;
  budTask.paused = false;
  const capStep = await recordPauseProofSpend(budTask, {
    stepId: "s_cap",
    actor: "CTO · Builder",
    amountUsd: 2.0, // $10.50 >= $10.00 -> trips 100% hard stop
    mirrorToSprite: false,
  });
  if (capStep.allowed || !capStep.hardCapJustTripped || !capStep.ledger.verifiedZeroActiveWorkers) {
    throw new Error(`Expected verified 100% hard stop with 0 active workers, got: ${JSON.stringify(capStep)}`);
  }
  console.log(
    `4. Pause-Proof Budget Cap Verified: 80% warning emitted at $8.50 | 100% hard stop tripped at $${capStep.ledger.spentUsd.toFixed(2)}/$${capStep.ledger.budgetCapUsd.toFixed(2)} | verifiedZeroActiveWorkers=${capStep.ledger.verifiedZeroActiveWorkers}`
  );

  // 5. Verify Cap Update & Manual Verified Emergency Stop
  const raised = await updateTaskBudgetCap(budTask, 20);
  if (raised.budgetCapUsd !== 20 || raised.hardCapTripped) {
    throw new Error("Expected budget cap update to $20 to clear hard cap lock!");
  }
  const estop = await triggerVerifiedBudgetEmergencyStop(
    budTask,
    "Verification emergency stop"
  );
  if (!estop.stopped || !estop.verifiedZeroActiveWorkers) {
    throw new Error("Emergency stop did not verify 0 active workers!");
  }
  console.log(
    `5. Cap Update & Verified Emergency Stop Passed: updated=$${raised.budgetCapUsd} -> emergencyStopped=${estop.stopped} | verifiedZeroActiveWorkers=${estop.verifiedZeroActiveWorkers}`
  );

  console.log(
    "\n=== Box Proof Receipts & Budget Cap Verification PASSED LIVE ===\n"
  );
}

main().catch((err) => {
  console.error("\nBox Proof & Budget verification failed:", err);
  process.exit(1);
});
