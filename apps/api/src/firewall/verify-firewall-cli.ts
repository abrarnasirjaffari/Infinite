import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import type { AgentTask } from "@infinite/shared";
import { firewallEngine } from "./firewallEngine.js";
import { spriteRuntime } from "../sprites/service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

function makeTestTask(id: string): AgentTask {
  return {
    id,
    title: "Firewall Verification Task",
    instruction: "Deploy verified startup site and test existing repo safety.",
    status: "working",
    statusHeadline: "Running verification",
    budgetCapUsd: 15,
    spentUsd: 2.5,
    spriteName: spriteRuntime.spriteName,
    activeCheckpointId: "ckpt_init",
    previewUrl: "https://acme-cloud.fly.dev",
    projectContext: {
      mode: "existing_github",
      repoUrl: "https://github.com/abrarnasirjaffari/Infinite",
      autoSnapshotRequired: true,
    },
    workers: [],
    checklist: [],
    pendingApproval: null,
    approvalHistory: [],
    checkpoints: [],
    logs: [],
    proofReceipt: null,
    createdAt: "Just now",
  };
}

async function main() {
  console.log(
    "\n=== Infinite Approval Firewall Engine — Live Verification ===\n"
  );
  console.log(
    `Sprite Runtime: ${spriteRuntime.spriteName} (mode=${spriteRuntime.isLive ? "live" : "local_fallback"})`
  );

  const task = makeTestTask(`fw_test_${Date.now().toString().slice(-4)}`);

  // 1. Intercept live deploy -> auto-snapshot Sprite + locked commandHash + one-time confirmToken + 1-tap card
  const intercepted = await firewallEngine.interceptAction({
    task,
    type: "deploy",
    title: "Publish verified startup site to acme-cloud.fly.dev",
    plainSummary:
      "All 14 Playwright checks passed. Ready to publish via zero-key Fly.io Connector.",
    commandPreview: "fly deploy --app acme-cloud --strategy rolling",
    targetUrl: "https://acme-cloud.fly.dev",
    connectorName: "infinite-fly-deploy",
    estimatedCostUsd: 0.18,
    baselineCostUsd: 0.18,
    existingRepoEdit: true,
  });

  if (intercepted.verdict !== "held") {
    throw new Error(`Expected verdict="held", got "${intercepted.verdict}"`);
  }
  task.pendingApproval = intercepted.approval;

  const { approval, checkpoint } = intercepted;
  console.log(
    `1. Intercepted Deploy & Auto-Snapshotted Sprite: snapshot=${checkpoint.id} (${checkpoint.source}) | hash=${approval.commandHash} | token=${approval.confirmToken?.slice(0, 12)}... | cardChannels=${approval.channelCard?.channels.join(",")}`
  );
  if (!approval.commandHash?.startsWith("sha256:") || !approval.confirmToken?.startsWith("cfrm_")) {
    throw new Error("Missing locked commandHash or one-time confirmToken!");
  }
  if (!approval.channelCard || approval.channelCard.actions.length !== 3) {
    throw new Error("Missing 1-tap Web/Telegram/Slack FirewallActionCard!");
  }

  // 2. Command Tamper Defense: mutating commandPreview MUST fail with COMMAND_HASH_MISMATCH
  const tamperAttempt = await firewallEngine.verifyAndDecideApproval({
    task,
    decision: "approve",
    confirmToken: approval.confirmToken,
    scope: "once",
    via: "web",
    decidedBy: "Verification Owner",
    expectedCommandPreview: "fly deploy --app acme-cloud --force-destroy-db",
  });
  if (tamperAttempt.ok || tamperAttempt.code !== "COMMAND_HASH_MISMATCH") {
    throw new Error(
      `Expected COMMAND_HASH_MISMATCH on tampered command, got: ${JSON.stringify(tamperAttempt)}`
    );
  }
  console.log(`2. Command Tamper Blocked: ${tamperAttempt.code} (HTTP ${tamperAttempt.status})`);

  // 3. Valid Approve for Task using exact one-time confirmToken
  const originalToken = approval.confirmToken!;
  const approved = await firewallEngine.verifyAndDecideApproval({
    task,
    decision: "approve",
    confirmToken: originalToken,
    scope: "for_task",
    via: "telegram",
    decidedBy: "Abrar (Owner)",
  });
  if (!approved.ok || !approved.grantCreated) {
    throw new Error(`Expected valid approval + for_task grant, got: ${JSON.stringify(approved)}`);
  }
  console.log(
    `3. Valid One-Time Token Approved: scope=${approved.finalized.approvalScope} | grant=${approved.grantCreated.id} | consumed=${approved.finalized.tokenConsumed}`
  );

  // 4. Replay Defense: reusing the exact same confirmToken MUST fail with TOKEN_ALREADY_USED
  const replayAttempt = await firewallEngine.verifyAndDecideApproval({
    task,
    decision: "approve",
    confirmToken: originalToken,
    scope: "once",
    via: "telegram",
    decidedBy: "Replay Attacker",
  });
  if (replayAttempt.ok || replayAttempt.code !== "TOKEN_ALREADY_USED") {
    throw new Error(
      `Expected TOKEN_ALREADY_USED on replay, got: ${JSON.stringify(replayAttempt)}`
    );
  }
  console.log(`4. Replay Attack Blocked: ${replayAttempt.code} (HTTP ${replayAttempt.status})`);

  // 5. Normal repeat action within baseline uses the active `for_task` grant
  const grantedRepeat = await firewallEngine.interceptAction({
    task,
    type: "deploy",
    title: "Deploy updated CSS patch",
    plainSummary: "Small CSS deploy within baseline cost.",
    commandPreview: "fly deploy --app acme-cloud --strategy rolling --patch",
    targetUrl: "https://acme-cloud.fly.dev",
    connectorName: "infinite-fly-deploy",
    estimatedCostUsd: 0.19,
    baselineCostUsd: 0.18,
    skipLiveSnapshot: true,
  });
  if (grantedRepeat.verdict !== "auto_allowed") {
    throw new Error(`Expected for_task grant auto_allowed, got: ${grantedRepeat.verdict}`);
  }
  console.log(`5. Approve-for-Task Grant Honored: ${grantedRepeat.reason}`);

  // 6. >20% Cost-Spike Hold MUST override `for_task` grant and force fresh human sign-off!
  const spikeHold = await firewallEngine.interceptAction({
    task,
    type: "deploy",
    title: "Scale cluster to 8 dedicated GPUs",
    plainSummary: "High-cost scale deploy exceeding baseline estimate.",
    commandPreview: "fly scale count 8 --vm-size a100-80gb",
    targetUrl: "https://acme-cloud.fly.dev",
    connectorName: "infinite-fly-deploy",
    estimatedCostUsd: 2.9,
    baselineCostUsd: 1.0,
    skipLiveSnapshot: true,
  });
  if (
    spikeHold.verdict !== "held" ||
    !spikeHold.costSpikeTriggered ||
    spikeHold.holdReason !== "cost_spike" ||
    spikeHold.approval.allowForTaskScope !== false
  ) {
    throw new Error(`Expected >20% cost-spike hold overriding grant, got: ${JSON.stringify(spikeHold)}`);
  }
  task.pendingApproval = spikeHold.approval;
  console.log(
    `6. >20% Cost-Spike Hold Enforced: +${spikeHold.costSpikePct}% ($2.90 vs $1.00) | allowForTaskScope=${spikeHold.approval.allowForTaskScope}`
  );

  // 7. Reject & Undo rolls back cleanly (using live Sprite checkpoint from Step 1!)
  task.pendingApproval.snapshotId = checkpoint.id;
  const rejected = await firewallEngine.verifyAndDecideApproval({
    task,
    decision: "reject",
    confirmToken: spikeHold.approval.confirmToken,
    via: "slack",
    decidedBy: "Abrar (Owner)",
  });
  if (!rejected.ok || rejected.finalized.status !== "rejected") {
    throw new Error(`Expected clean reject & rollback, got: ${JSON.stringify(rejected)}`);
  }
  console.log(
    `7. Reject & Undo Verified: restoredLive=${rejected.restoredLive} | snapshot=${rejected.finalized.snapshotId}`
  );

  // 8. Destructive Policy Block (`destructive.delete` is set to "off" by default in WorkOS permissions)
  const blockedDelete = await firewallEngine.interceptAction({
    task,
    type: "delete",
    title: "Destroy production database",
    plainSummary: "Attempt to drop production Postgres volume.",
    commandPreview: "fly postgres destroy prod-db-main --yes",
    connectorName: "infinite-fly-deploy",
    estimatedCostUsd: 0.0,
    skipLiveSnapshot: true,
  });
  if (blockedDelete.verdict !== "blocked_policy") {
    throw new Error(`Expected blocked_policy for destructive.delete=off, got: ${blockedDelete.verdict}`);
  }
  console.log(`8. Destructive Delete Hard-Blocked: ${blockedDelete.reason}`);

  // Clean up test task grant so workspace audit stays clean
  firewallEngine.revokeTaskGrants(task.id);

  const status = firewallEngine.getStatus([task]);
  console.log(
    `9. Firewall Status: active=${status.active} | threshold=>${status.costSpikeThresholdPct}% | intercepted=${status.stats.totalIntercepted} | costSpikes=${status.stats.costSpikeHolds} | replayBlocks=${status.stats.replayBlocks} | tamperBlocks=${status.stats.tamperBlocks} | policyBlocks=${status.stats.policyBlocks}`
  );

  console.log(
    "\n=== Approval Firewall Engine Verification PASSED LIVE ===\n"
  );
}

main().catch((err) => {
  console.error("\nApproval Firewall verification failed:", err);
  process.exit(1);
});
