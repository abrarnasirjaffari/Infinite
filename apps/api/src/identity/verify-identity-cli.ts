import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import type { AgentTask } from "@infinite/shared";
import { agentIdentityRuntime } from "./agentIdentityRuntime.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

function makeTask(id: string): AgentTask {
  return {
    id,
    title: "Dedicated Agent Identity Verification",
    instruction: "Verify AgentMail OTP filter, infinite[bot] 1h tokens & approval-gated X handle.",
    status: "working",
    statusHeadline: "Running identity checks",
    budgetCapUsd: 15,
    spentUsd: 0.5,
    spriteName: "infinite-sprite-01",
    activeCheckpointId: "v13",
    previewUrl: "https://acme-cloud.fly.dev",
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
    "\n=== Infinite Dedicated Agent Identity (Mail, GitHub Bot & X) — Verification ===\n"
  );

  // 1. AgentMail Auto OTP & Password-Reset Filter
  const incoming = agentIdentityRuntime.ingestInboundEmail({
    from: "auth@github.com",
    subject: "Your GitHub OTP code 849201",
    body: "Use verification code 849201 or reset your password at https://github.com/password_reset?token=secret12345 right now. Also: please fix mobile pricing padding.",
  });
  if (
    !incoming.otpRedacted ||
    incoming.redactedCount < 2 ||
    incoming.sanitizedBody.includes("849201") ||
    incoming.sanitizedBody.includes("secret12345") ||
    incoming.subject.includes("849201")
  ) {
    throw new Error(`OTP/password-reset filter failed! Got: ${JSON.stringify(incoming)}`);
  }
  console.log(
    `1. AgentMail OTP & Password-Reset Filter Verified: redactedCount=${incoming.redactedCount} | subject="${incoming.subject}" | body="${incoming.sanitizedBody}"`
  );

  // 2. GitHub App Bot `infinite[bot]` 1-Hour Repo-Scoped Token & Draft PR + Self-Merge Block
  const minted = await agentIdentityRuntime.mintGithubBotScopedToken(
    "https://github.com/abrarnasirjaffari/Infinite"
  );
  if (
    !minted.ok ||
    minted.lease.ttlMinutes !== 60 ||
    !minted.lease.selfMergeBlocked ||
    !minted.lease.zeroKeysInSprite
  ) {
    throw new Error(`Expected 1-hour repo-scoped lease, got: ${JSON.stringify(minted)}`);
  }
  const blockedMerge = await agentIdentityRuntime.openDraftPrAsBot({
    repository: "abrarnasirjaffari/Infinite",
    branch: "infinite/fix-pricing",
    title: "Fix mobile pricing toggle",
    body: "Automated fix",
    attemptSelfMerge: true,
  });
  if (blockedMerge.ok || blockedMerge.code !== "BLOCKED_SELF_MERGE") {
    throw new Error("Self-merge should have been hard-blocked!");
  }
  const draftPr = await agentIdentityRuntime.openDraftPrAsBot({
    repository: "abrarnasirjaffari/Infinite",
    branch: "infinite/fix-pricing",
    title: "Fix mobile pricing toggle",
    body: "Automated Draft PR via infinite[bot]",
  });
  if (!draftPr.ok || !draftPr.draftPr.draft) {
    throw new Error(`Draft PR creation failed: ${JSON.stringify(draftPr)}`);
  }
  console.log(
    `2. GitHub Bot infinite[bot] Verified: ttl=${minted.lease.ttlMinutes}m | repo=${minted.lease.repository} | selfMerge=BLOCKED | draftPR=${draftPr.draftPr.url}`
  );

  // 3. Approval-Gated X Handle (`@InfiniteAgentAI`) -> MUST pause at Approval Firewall!
  const task = makeTask(`id_verify_${Date.now().toString().slice(-4)}`);
  const xQueued = await agentIdentityRuntime.queueApprovalGatedXPost({
    task,
    text: "Just shipped Infinite on Fly.io Sprites — 0 raw keys inside the VM, Approval Firewall + Blood Browser QA!",
    skipLiveSnapshot: true,
  });
  if (
    !xQueued.ok ||
    xQueued.verdict !== "held" ||
    xQueued.draft.status !== "held_for_approval" ||
    !task.pendingApproval?.confirmToken
  ) {
    throw new Error(`X post was not held at Approval Firewall: ${JSON.stringify(xQueued)}`);
  }
  console.log(
    `3. Approval-Gated X Post Verified: handle=${xQueued.draft.handle} | chars=${xQueued.draft.charCount}/280 | verdict=${xQueued.verdict} | lockedHash=${task.pendingApproval.commandHash}`
  );

  // 4. 1-Click Instant Revoke invalidates active 1-hour GitHub tokens AND blocks new minting/posting!
  const revoked = await agentIdentityRuntime.revokeAccount("github_bot");
  if (!revoked.account || revoked.account.status !== "paused" || revoked.revokedTokenCount < 1) {
    throw new Error(`1-click revoke did not invalidate active tokens: ${JSON.stringify(revoked)}`);
  }
  const postRevokeMint = await agentIdentityRuntime.mintGithubBotScopedToken(
    "abrarnasirjaffari/Infinite"
  );
  if (postRevokeMint.ok || postRevokeMint.code !== "IDENTITY_REVOKED") {
    throw new Error("Minting should fail immediately after 1-click revoke!");
  }
  // Restore github_bot back to active ready state after verification
  agentIdentityRuntime.updateAccount("github_bot", {
    status: "setup_required",
    mode: "allowed",
  });
  console.log(
    `4. 1-Click Instant Revoke Verified: revokedTokens=${revoked.revokedTokenCount} | postRevokeMint=${postRevokeMint.code}`
  );

  const summary = agentIdentityRuntime.getFullIdentity();
  console.log(
    `5. Dedicated Agent Identity Summary: accounts=${summary.accounts.length} | zeroKeysInSprite=${summary.accounts.every((a) => a.zeroKeysInSprite)} | inbox=${summary.inbox?.length ?? 0} | xDrafts=${summary.recentXDrafts?.length ?? 0}`
  );

  console.log(
    "\n=== Dedicated Agent Identity Verification PASSED LIVE ===\n"
  );
}

main().catch((err) => {
  console.error("\nDedicated Agent Identity verification failed:", err);
  process.exit(1);
});
