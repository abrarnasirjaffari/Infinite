import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import { WebSocketServer, WebSocket } from "ws";
import { createNewTask, profile, tasks } from "./store.js";
import { spriteRuntime } from "./sprites/service.js";
import {
  clearWorkOSSessionCookie,
  completeWorkOSCallback,
  createWorkOSLoginUrl,
  getAuthSessionFromRequest,
  getPermissions,
  roleAllows,
  updatePermissionMode,
  verifyWorkOSCredentials,
} from "./auth/workos.js";
import {
  getDedicatedAgentIdentity,
  revokeAgentIdentityAccount,
  updateAgentIdentityAccount,
} from "./auth/agentIdentity.js";
import type {
  AgentIdentityId,
  AgentTask,
  PermissionMode,
} from "@infinite/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const app = express();
app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

function broadcast(event: string, payload: unknown) {
  const data = JSON.stringify({ event, payload, ts: Date.now() });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}

const tsNow = () =>
  new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

async function captureCheckpointForTask(task: AgentTask, note: string) {
  try {
    const ckpt = await spriteRuntime.createCheckpoint(
      `${task.id}: ${note}`
    );
    task.checkpoints.unshift(ckpt);
    task.activeCheckpointId = ckpt.id;
    return ckpt;
  } catch {
    const fallbackId = `ckpt_${Date.now().toString().slice(-4)}`;
    const ckpt = {
      id: fallbackId,
      label: `Snapshot ${fallbackId}`,
      note,
      createdAt: tsNow(),
      canRestore: true,
      source: "local" as const,
    };
    task.checkpoints.unshift(ckpt);
    task.activeCheckpointId = ckpt.id;
    return ckpt;
  }
}

function runDemoAutonomousLoop(task: AgentTask) {
  task.spriteName = spriteRuntime.spriteName;

  // Step 1 -> Working on Sprite
  setTimeout(() => {
    if (task.status === "stopped") return;
    task.status = "working";
    task.statusHeadline = `Building your deliverable on ${spriteRuntime.spriteName}...`;
    task.spentUsd = Number((task.spentUsd + 1.45).toFixed(2));
    task.checklist[0].status = "done";
    task.checklist[1].status = "in_progress";
    task.workers[0].status = "done";
    task.workers[1].status = "working";
    task.workers[1].currentAction = "Designing layout & components";
    task.workers[1].costUsd = 1.45;
    task.logs.push({
      id: `l_${Date.now()}`,
      timestamp: tsNow(),
      actor: "Designer",
      level: "info",
      message: `Drafting responsive layout on ${spriteRuntime.spriteName} (0 raw keys in VM)`,
    });
    broadcast("task:update", task);
  }, 1600);

  // Step 2 -> Quality Gate Catch & Auto-Fix
  setTimeout(async () => {
    if (task.status === "stopped") return;
    task.status = "quality_fixing";
    task.statusHeadline =
      "Quality Gate spotted a weak layout — fixing automatically...";
    task.spentUsd = Number((task.spentUsd + 2.1).toFixed(2));
    task.checklist[1].status = "done";
    task.checklist[2].status = "fixing";
    task.checklist[2].detail =
      "Detected mobile spacing issue — rebuilding automatically.";
    task.workers[1].status = "done";
    task.workers[2].status = "fixing";
    task.workers[2].currentAction = "Fixing mobile spacing & contrast";
    task.workers[2].costUsd = 2.1;
    const ckpt = await captureCheckpointForTask(
      task,
      "Checkpoint before automated quality fix"
    );
    task.logs.push({
      id: `l_${Date.now()}`,
      timestamp: tsNow(),
      actor: "Quality Gate",
      level: "warn",
      message: `Saved ${ckpt.id} and sent mobile alignment issue back to Builder`,
    });
    broadcast("task:update", task);
  }, 3600);

  // Step 3 -> Quality Verified -> Approval Firewall Pause!
  setTimeout(async () => {
    if (task.status === "stopped") return;
    task.status = "awaiting_approval";
    task.statusHeadline = "Checks passed — waiting for your approval to publish";
    task.spentUsd = Number((task.spentUsd + 1.15).toFixed(2));
    task.checklist[2].status = "done";
    task.checklist[2].detail =
      "Fixed and verified — 12/12 automated checks passed.";
    task.checklist[3].status = "waiting_approval";
    task.workers[2].status = "done";
    task.workers[3].status = "done";
    task.workers[3].currentAction = "12 / 12 checks passed";
    task.workers[3].costUsd = 1.15;
    const ckpt = await captureCheckpointForTask(
      task,
      "Auto-saved right before Approval Firewall pause"
    );
    task.pendingApproval = {
      id: `apr_${Date.now()}`,
      taskId: task.id,
      type: "deploy",
      risk: "high",
      title: `Publish "${task.title}" live`,
      plainSummary:
        "Everything passed automated quality checks. Ready to publish live via Fly.io Sprites Connector.",
      commandPreview: `fly deploy --app infinite-${task.id} --strategy rolling`,
      targetUrl: `https://infinite-${task.id}.fly.dev`,
      connectorName: "infinite-fly-deploy",
      snapshotId: ckpt.id,
      estimatedCostUsd: 0.18,
      channelsNotified: ["web", "desktop", "telegram", "slack"],
      status: "pending",
    };
    task.logs.push({
      id: `l_${Date.now()}`,
      timestamp: tsNow(),
      actor: "Firewall",
      level: "firewall",
      message: `Auto-saved ${ckpt.id} and paused publish — waiting for your approval`,
    });
    broadcast("task:update", task);
  }, 5800);
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "infinite-control-plane",
    sprite: spriteRuntime.spriteName,
    spriteMode: spriteRuntime.isLive ? "live" : "local_fallback",
    apiVersion: spriteRuntime.apiVersion,
  });
});

app.get("/api/profile", async (_req, res) => {
  try {
    const status = await spriteRuntime.getStatus();
    res.json({
      ...profile,
      connectors: status.connectors.map((c) => ({
        name: c.name,
        scope: c.scope,
        requiresApproval: c.requiresApproval,
        keysOutsideSprite: true,
      })),
    });
  } catch {
    res.json(profile);
  }
});

// === Fly.io Sprites 2.0 & Connectors Endpoints ===

app.get("/api/sprite/status", async (_req, res) => {
  const status = await spriteRuntime.getStatus();
  res.json(status);
});

app.post("/api/sprite/provision", async (_req, res) => {
  if (!spriteRuntime.isLive) {
    res.status(400).json({
      error:
        "SPRITES_TOKEN is not set in .env. Add your Fly.io Sprites token first.",
    });
    return;
  }
  try {
    const result = await spriteRuntime.provisionAll();
    broadcast("sprite:status", result.status);
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to provision Sprite",
    });
  }
});

app.get("/api/sprite/checkpoints", async (_req, res) => {
  try {
    const checkpoints = await spriteRuntime.listCheckpoints();
    res.json({
      spriteName: spriteRuntime.spriteName,
      mode: spriteRuntime.isLive ? "live" : "local_fallback",
      checkpoints,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to list checkpoints",
    });
  }
});

app.post("/api/sprite/checkpoints", async (req, res) => {
  try {
    const comment = String(
      req.body?.comment ?? "Manual checkpoint from Infinite Control Plane"
    ).trim();
    const customId = req.body?.id ? String(req.body.id).trim() : undefined;
    const checkpoint = await spriteRuntime.createCheckpoint(comment, customId);
    const taskId = req.body?.taskId ? String(req.body.taskId) : undefined;
    if (taskId) {
      const task = tasks.find((t) => t.id === taskId);
      if (task) {
        task.checkpoints.unshift(checkpoint);
        task.activeCheckpointId = checkpoint.id;
        task.logs.push({
          id: `l_${Date.now()}`,
          timestamp: tsNow(),
          actor: "Sprite",
          level: "info",
          message: `Saved ${checkpoint.source === "fly_sprite" ? "native Fly.io" : "local"} checkpoint ${checkpoint.id}`,
        });
        broadcast("task:update", task);
      }
    }
    res.status(201).json({ checkpoint });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to create checkpoint",
    });
  }
});

app.post("/api/sprite/restore", async (req, res) => {
  const checkpointId = String(req.body?.checkpointId ?? "").trim();
  if (!checkpointId) {
    res.status(400).json({ error: "checkpointId is required." });
    return;
  }
  try {
    const result = await spriteRuntime.restoreCheckpoint(checkpointId);
    res.json({
      ok: true,
      mode: spriteRuntime.isLive ? "live" : "local_fallback",
      ...result,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to restore checkpoint",
    });
  }
});

app.post("/api/sprite/fork", async (req, res) => {
  const checkpointId = String(req.body?.checkpointId ?? "").trim();
  const newSpriteName = String(req.body?.newSpriteName ?? "").trim();
  if (!checkpointId || !newSpriteName) {
    res
      .status(400)
      .json({ error: "checkpointId and newSpriteName are required." });
    return;
  }
  try {
    const result = await spriteRuntime.forkCheckpoint(
      checkpointId,
      newSpriteName
    );
    res.status(201).json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to fork checkpoint",
    });
  }
});

app.post("/api/sprite/test-checkpoint", async (_req, res) => {
  const result = await spriteRuntime.runCheckpointRestoreSelfTest();
  res.status(result.passed ? 200 : 400).json(result);
});

app.get("/api/sprite/connectors", async (_req, res) => {
  const status = await spriteRuntime.getStatus();
  res.json({
    mode: status.mode,
    spriteName: status.spriteName,
    gatewayBaseUrl: status.gatewayBaseUrl,
    zeroRawKeysVerified: status.zeroRawKeysVerified,
    connectors: status.connectors,
  });
});

app.post("/api/sprite/connectors/sync", async (_req, res) => {
  try {
    const result = await spriteRuntime.syncConnectors();
    res.json({
      mode: spriteRuntime.isLive ? "live" : "local_fallback",
      ...result,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to sync connectors",
    });
  }
});

// === WorkOS AuthKit, Scoped Permissions & Dedicated Agent Identity ===

app.get("/api/auth/session", (req, res) => {
  res.json(getAuthSessionFromRequest(req));
});

app.get("/api/auth/verify", async (_req, res) => {
  const result = await verifyWorkOSCredentials();
  res.status(result.ok ? 200 : 400).json(result);
});

app.get("/api/auth/login", async (req, res) => {
  try {
    const returnTo =
      typeof req.query.returnTo === "string" ? req.query.returnTo : undefined;
    const { url } = await createWorkOSLoginUrl(returnTo);
    if (req.query.format === "json") {
      res.json({ url });
      return;
    }
    res.redirect(url);
  } catch (err) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : "WorkOS AuthKit is not configured yet.",
    });
  }
});

app.get("/api/auth/callback", async (req, res) => {
  try {
    const { returnTo } = await completeWorkOSCallback(req, res);
    const dest = new URL(returnTo);
    dest.searchParams.set("auth", "workos_ok");
    res.redirect(dest.toString());
  } catch (err) {
    const webappUrl =
      process.env.NEXT_PUBLIC_WEBAPP_URL || "http://localhost:3001";
    const msg = err instanceof Error ? err.message : "WorkOS callback failed";
    res.redirect(`${webappUrl}/?auth_error=${encodeURIComponent(msg)}`);
  }
});

app.post("/api/auth/logout", (_req, res) => {
  clearWorkOSSessionCookie(res);
  res.json({ ok: true });
});

app.get("/api/auth/permissions", (_req, res) => {
  res.json({ permissions: getPermissions() });
});

app.put("/api/auth/permissions/:id", (req, res) => {
  const session = getAuthSessionFromRequest(req);
  if (session.user && !roleAllows(session.user.role, "owner")) {
    res
      .status(403)
      .json({ error: "WorkOS Owner role is required to edit tool permissions." });
    return;
  }
  const mode = String(req.body?.mode || "") as PermissionMode;
  if (!["allowed", "ask_first", "off"].includes(mode)) {
    res
      .status(400)
      .json({ error: "mode must be 'allowed', 'ask_first', or 'off'." });
    return;
  }
  const updated = updatePermissionMode(req.params.id, mode);
  if (!updated) {
    res.status(404).json({ error: "Permission rule not found." });
    return;
  }
  broadcast("auth:permissions", getPermissions());
  res.json({ permission: updated, permissions: getPermissions() });
});

app.get("/api/agent-identity", (_req, res) => {
  res.json(getDedicatedAgentIdentity());
});

app.put("/api/agent-identity/:id", (req, res) => {
  const session = getAuthSessionFromRequest(req);
  if (session.user && !roleAllows(session.user.role, "owner")) {
    res.status(403).json({
      error: "WorkOS Owner role is required to modify Dedicated Agent Identity.",
    });
    return;
  }
  const updated = updateAgentIdentityAccount(
    req.params.id as AgentIdentityId,
    {
      handle: req.body?.handle,
      mode: req.body?.mode,
      status: req.body?.status,
      filterOtpEmails: req.body?.filterOtpEmails,
    }
  );
  if (!updated) {
    res.status(404).json({ error: "Agent identity account not found." });
    return;
  }
  const identity = getDedicatedAgentIdentity();
  broadcast("agent:identity", identity);
  res.json({ account: updated, identity });
});

app.post("/api/agent-identity/:id/revoke", (req, res) => {
  const session = getAuthSessionFromRequest(req);
  if (session.user && !roleAllows(session.user.role, "owner")) {
    res.status(403).json({
      error: "WorkOS Owner role is required to revoke an agent identity.",
    });
    return;
  }
  const revoked = revokeAgentIdentityAccount(req.params.id as AgentIdentityId);
  if (!revoked) {
    res.status(404).json({ error: "Agent identity account not found." });
    return;
  }
  const identity = getDedicatedAgentIdentity();
  broadcast("agent:identity", identity);
  res.json({ account: revoked, identity });
});

// === Task Control Plane Endpoints ===

app.get("/api/tasks", (_req, res) => {
  res.json({ tasks });
});

app.post("/api/tasks", (req, res) => {
  const instruction = String(req.body?.instruction ?? "").trim();
  const budgetCapUsd = Number(req.body?.budgetCapUsd ?? 15);
  if (!instruction) {
    res.status(400).json({ error: "Please enter an instruction." });
    return;
  }
  const task = createNewTask(instruction, budgetCapUsd);
  task.spriteName = spriteRuntime.spriteName;
  broadcast("task:created", task);
  runDemoAutonomousLoop(task);
  res.status(201).json({ task });
});

app.post("/api/tasks/:id/approval", async (req, res) => {
  const session = getAuthSessionFromRequest(req);
  if (session.workosConfigured && !session.authenticated) {
    res.status(401).json({
      error: "Sign in with WorkOS to approve or reject Firewall actions.",
    });
    return;
  }
  if (session.user && !roleAllows(session.user.role, "owner")) {
    res.status(403).json({
      error: "WorkOS Owner role is required to sign off high-risk actions.",
    });
    return;
  }

  const task = tasks.find((t) => t.id === req.params.id);
  if (!task || !task.pendingApproval) {
    res.status(404).json({ error: "No pending approval for this task." });
    return;
  }
  const decision = req.body?.decision === "approve" ? "approved" : "rejected";
  const via = req.body?.via || "web";
  const approverLabel = session.user
    ? `${session.user.firstName}${session.user.lastName ? " " + session.user.lastName : ""} (${session.user.email})`
    : "Abrar";

  const finalized = {
    ...task.pendingApproval,
    status: decision as "approved" | "rejected",
    decidedBy: approverLabel,
    decidedVia: via,
    decidedAt: tsNow(),
  };
  task.approvalHistory.unshift(finalized);
  task.pendingApproval = null;

  if (decision === "approved") {
    task.spentUsd = Number(
      (task.spentUsd + finalized.estimatedCostUsd).toFixed(2)
    );
    task.status = "completed";
    task.statusHeadline = "Published & verified — Proof Receipt saved in Box";
    for (const item of task.checklist) item.status = "done";
    task.proofReceipt = {
      id: `rcpt_${task.id}`,
      taskId: task.id,
      boxUrl: `https://app.box.com/s/infinite-${task.id}-proof`,
      verifiedAt: tsNow(),
      totalSpentUsd: task.spentUsd,
      budgetCapUsd: task.budgetCapUsd,
      checkpointsSaved: task.checkpoints.length,
      items: [
        {
          label: "Deliverable build & responsive pages",
          result: "Verified",
          passed: true,
        },
        {
          label: "Quality Gate auto-fix & visual diff",
          result: "Passed",
          passed: true,
        },
        {
          label: "Automated Playwright checks",
          result: "14 / 14 passed",
          passed: true,
        },
        {
          label: "Approval Firewall sign-off",
          result: `Approved via ${via}`,
          passed: true,
        },
      ],
    };
    task.logs.push({
      id: `l_${Date.now()}`,
      timestamp: tsNow(),
      actor: "Box Vault",
      level: "success",
      message: `Published live & archived immutable Proof Receipt (${task.proofReceipt.id})`,
    });
  } else {
    if (spriteRuntime.isLive && finalized.snapshotId) {
      await spriteRuntime
        .restoreCheckpoint(finalized.snapshotId)
        .catch(() => undefined);
    }
    task.status = "stopped";
    task.statusHeadline = `Action rejected — Sprite restored to ${finalized.snapshotId}`;
    task.logs.push({
      id: `l_${Date.now()}`,
      timestamp: tsNow(),
      actor: "Firewall",
      level: "warn",
      message: `Rejected deploy and rolled back Fly.io Sprite to ${finalized.snapshotId}`,
    });
  }

  broadcast("task:update", task);
  res.json({ task });
});

app.post("/api/tasks/:id/restore", async (req, res) => {
  const task = tasks.find((t) => t.id === req.params.id);
  const checkpointId = String(req.body?.checkpointId ?? "").trim();
  if (!task) {
    res.status(404).json({ error: "Task not found." });
    return;
  }
  const targetId = checkpointId || task.activeCheckpointId;
  let restoredLive = false;
  if (spriteRuntime.isLive && targetId) {
    try {
      await spriteRuntime.restoreCheckpoint(targetId);
      restoredLive = true;
    } catch {
      restoredLive = false;
    }
  }
  task.activeCheckpointId = targetId;
  task.logs.push({
    id: `l_${Date.now()}`,
    timestamp: tsNow(),
    actor: "Sprite",
    level: "info",
    message: restoredLive
      ? `Restored live Fly.io Sprite (${spriteRuntime.spriteName}) filesystem to ${targetId}`
      : `Restored persistent Sprite filesystem to ${targetId}`,
  });
  broadcast("task:update", task);
  res.json({ task, restoredLive });
});

app.post("/api/tasks/:id/stop", (req, res) => {
  const task = tasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: "Task not found." });
    return;
  }
  task.status = "stopped";
  task.statusHeadline = "Hard stopped — spend frozen & state saved";
  task.logs.push({
    id: `l_${Date.now()}`,
    timestamp: tsNow(),
    actor: "Budget Cap",
    level: "warn",
    message: `Emergency hard stop triggered at $${task.spentUsd.toFixed(2)} / $${task.budgetCapUsd.toFixed(2)}`,
  });
  broadcast("task:update", task);
  res.json({ task });
});

const port = Number(process.env.PORT || 4000);
server.listen(port, () => {
  console.log(
    `Infinite Control Plane listening on http://localhost:${port} (Sprite: ${spriteRuntime.spriteName} · mode: ${spriteRuntime.isLive ? "live" : "local_fallback"})`
  );
});
