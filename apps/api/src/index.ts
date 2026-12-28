import http from "node:http";
import express from "express";
import cors from "cors";
import { WebSocketServer, WebSocket } from "ws";
import { createNewTask, profile, tasks } from "./store.js";
import type { AgentTask } from "@infinite/shared";

const app = express();
app.use(cors());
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

function runDemoAutonomousLoop(task: AgentTask) {
  // Step 1 -> Working on Sprite
  setTimeout(() => {
    if (task.status === "stopped") return;
    task.status = "working";
    task.statusHeadline = "Building your deliverable on Fly.io Sprite...";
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
      message: "Drafting responsive layout on fly-sprite-01 (0 raw keys in VM)",
    });
    broadcast("task:update", task);
  }, 1600);

  // Step 2 -> Quality Gate Catch & Auto-Fix
  setTimeout(() => {
    if (task.status === "stopped") return;
    task.status = "quality_fixing";
    task.statusHeadline = "Quality Gate spotted a weak layout — fixing automatically...";
    task.spentUsd = Number((task.spentUsd + 2.1).toFixed(2));
    task.checklist[1].status = "done";
    task.checklist[2].status = "fixing";
    task.checklist[2].detail = "Detected mobile spacing issue — rebuilding automatically.";
    task.workers[1].status = "done";
    task.workers[2].status = "fixing";
    task.workers[2].currentAction = "Fixing mobile spacing & contrast";
    task.workers[2].costUsd = 2.1;
    task.checkpoints.unshift({
      id: "ckpt_002",
      label: "Snapshot #2",
      note: "Checkpoint before automated quality fix",
      createdAt: tsNow(),
      canRestore: true,
    });
    task.activeCheckpointId = "ckpt_002";
    task.logs.push({
      id: `l_${Date.now()}`,
      timestamp: tsNow(),
      actor: "Quality Gate",
      level: "warn",
      message: "Caught mobile alignment issue — sent back to Builder automatically",
    });
    broadcast("task:update", task);
  }, 3600);

  // Step 3 -> Quality Verified -> Approval Firewall Pause!
  setTimeout(() => {
    if (task.status === "stopped") return;
    task.status = "awaiting_approval";
    task.statusHeadline = "Checks passed — waiting for your approval to publish";
    task.spentUsd = Number((task.spentUsd + 1.15).toFixed(2));
    task.checklist[2].status = "done";
    task.checklist[2].detail = "Fixed and verified — 12/12 automated checks passed.";
    task.checklist[3].status = "waiting_approval";
    task.workers[2].status = "done";
    task.workers[3].status = "done";
    task.workers[3].currentAction = "12 / 12 checks passed";
    task.workers[3].costUsd = 1.15;
    task.checkpoints.unshift({
      id: "ckpt_003",
      label: "Snapshot #3",
      note: "Auto-saved right before Approval Firewall pause",
      createdAt: tsNow(),
      canRestore: true,
    });
    task.activeCheckpointId = "ckpt_003";
    task.pendingApproval = {
      id: `apr_${Date.now()}`,
      taskId: task.id,
      type: "deploy",
      risk: "high",
      title: `Publish "${task.title}" live`,
      plainSummary: "Everything passed automated quality checks. Ready to publish live via Fly.io Sprites Connector.",
      commandPreview: `fly deploy --app infinite-${task.id} --strategy rolling`,
      targetUrl: `https://infinite-${task.id}.fly.dev`,
      connectorName: "fly-deploy-token",
      snapshotId: "ckpt_003",
      estimatedCostUsd: 0.18,
      channelsNotified: ["web", "desktop", "telegram", "slack"],
      status: "pending",
    };
    task.logs.push({
      id: `l_${Date.now()}`,
      timestamp: tsNow(),
      actor: "Firewall",
      level: "firewall",
      message: "Auto-saved ckpt_003 and paused publish — waiting for your approval",
    });
    broadcast("task:update", task);
  }, 5800);
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "infinite-control-plane", sprite: "fly-sprite-01" });
});

app.get("/api/profile", (_req, res) => {
  res.json(profile);
});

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
  broadcast("task:created", task);
  runDemoAutonomousLoop(task);
  res.status(201).json({ task });
});

app.post("/api/tasks/:id/approval", (req, res) => {
  const task = tasks.find((t) => t.id === req.params.id);
  if (!task || !task.pendingApproval) {
    res.status(404).json({ error: "No pending approval for this task." });
    return;
  }
  const decision = req.body?.decision === "approve" ? "approved" : "rejected";
  const via = req.body?.via || "web";

  const finalized = {
    ...task.pendingApproval,
    status: decision as "approved" | "rejected",
    decidedBy: "Abrar",
    decidedVia: via,
    decidedAt: tsNow(),
  };
  task.approvalHistory.unshift(finalized);
  task.pendingApproval = null;

  if (decision === "approved") {
    task.spentUsd = Number((task.spentUsd + finalized.estimatedCostUsd).toFixed(2));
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
        { label: "Deliverable build & responsive pages", result: "Verified", passed: true },
        { label: "Quality Gate auto-fix & visual diff", result: "Passed", passed: true },
        { label: "Automated Playwright checks", result: "14 / 14 passed", passed: true },
        { label: "Approval Firewall sign-off", result: `Approved via ${via}`, passed: true },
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

app.post("/api/tasks/:id/restore", (req, res) => {
  const task = tasks.find((t) => t.id === req.params.id);
  const checkpointId = String(req.body?.checkpointId ?? "");
  if (!task) {
    res.status(404).json({ error: "Task not found." });
    return;
  }
  task.activeCheckpointId = checkpointId || task.activeCheckpointId;
  task.logs.push({
    id: `l_${Date.now()}`,
    timestamp: tsNow(),
    actor: "Sprite",
    level: "info",
    message: `Restored persistent Sprite filesystem to ${task.activeCheckpointId}`,
  });
  broadcast("task:update", task);
  res.json({ task });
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
  console.log(`Infinite Control Plane listening on http://localhost:${port}`);
});
