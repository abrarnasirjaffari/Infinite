import { Router } from "express";
import type {
  AgentIdentityId,
  AgentTask,
  PermissionMode,
} from "@infinite/shared";
import {
  clearWorkOSSessionCookie,
  completeWorkOSCallback,
  createWorkOSLoginUrl,
  getAuthSessionFromRequest,
  getPermissions,
  getPermissionsVersion,
  hasStaleSessionCookie,
  requireOwnerRole,
  revokeAllWorkOSSessions,
  updatePermissionMode,
  verifyWorkOSCredentials,
  WorkOSAuthError,
} from "../auth/workos.js";
import { findOwnedTask, getTasksForCurrentScope } from "../store.js";
import { firewallEngine } from "../firewall/firewallEngine.js";
import { agentIdentityRuntime } from "../identity/agentIdentityRuntime.js";
import {
  SAFE_EMAIL_RE,
  SAFE_REPO_SLUG_RE,
  validateStructuredStringField,
} from "../lib/validation.js";

export interface AuthIdentityRouterDeps {
  tasks: AgentTask[];
  broadcast: (event: string, payload: unknown) => void;
  disconnectAllClients?: (reason?: string) => number;
}

export function createAuthIdentityRouter(deps: AuthIdentityRouterDeps): Router {
  const router = Router();
  const { tasks, broadcast, disconnectAllClients } = deps;

  // === WorkOS AuthKit, Scoped Permissions & Dedicated Agent Identity ===

  router.get("/api/auth/session", (req, res) => {
    if (hasStaleSessionCookie(req)) {
      clearWorkOSSessionCookie(res);
    }
    res.json(getAuthSessionFromRequest(req));
  });

  router.post("/api/auth/revoke-all-sessions", (req, res) => {
    const auth = requireOwnerRole(req, "revoke all active Infinite sessions");
    if (!auth.ok) {
      res.status(auth.status).json({ error: auth.error });
      return;
    }
    const result = revokeAllWorkOSSessions();
    const disconnectedSockets = disconnectAllClients
      ? disconnectAllClients("All sessions revoked by workspace owner")
      : 0;
    clearWorkOSSessionCookie(res);
    res.json({
      ok: true,
      ...result,
      disconnectedSockets,
    });
  });

  router.get("/api/auth/verify", async (_req, res) => {
    const result = await verifyWorkOSCredentials();
    res.status(result.ok ? 200 : 400).json(result);
  });

  router.get("/api/auth/login", async (req, res) => {
    try {
      const returnTo =
        typeof req.query.returnTo === "string"
          ? req.query.returnTo
          : undefined;
      const loginHint =
        typeof req.query.loginHint === "string"
          ? req.query.loginHint
          : undefined;
      const rawScreenHint =
        typeof req.query.screenHint === "string"
          ? req.query.screenHint.trim()
          : undefined;
      const screenHint =
        rawScreenHint === "sign-in" || rawScreenHint === "sign-up"
          ? rawScreenHint
          : undefined;
      const { url } = await createWorkOSLoginUrl(
        returnTo,
        {
          loginHint,
          screenHint,
        },
        res
      );
      if (req.query.format === "json") {
        res.json({ url });
        return;
      }
      res.redirect(url);
    } catch (err) {
      const status = err instanceof WorkOSAuthError ? err.status : 400;
      res.status(status).json({
        error:
          err instanceof Error
            ? err.message
            : "WorkOS AuthKit is not configured yet.",
      });
    }
  });

  router.get("/api/auth/callback", async (req, res) => {
    try {
      const { returnTo } = await completeWorkOSCallback(req, res);
      const dest = new URL(returnTo);
      dest.searchParams.set("auth", "workos_ok");
      res.redirect(dest.toString());
    } catch (err) {
      const webappUrl =
        process.env.NEXT_PUBLIC_WEBAPP_URL || "http://localhost:3001";
      const msg =
        err instanceof Error ? err.message : "WorkOS callback failed";
      if (req.query.format === "json") {
        const status = err instanceof WorkOSAuthError ? err.status : 400;
        res.status(status).json({ error: msg });
        return;
      }
      res.redirect(`${webappUrl}/?auth_error=${encodeURIComponent(msg)}`);
    }
  });

  router.post("/api/auth/logout", (_req, res) => {
    clearWorkOSSessionCookie(res);
    res.json({ ok: true });
  });

  router.get("/api/auth/permissions", (_req, res) => {
    res.json({
      permissions: getPermissions(),
      version: getPermissionsVersion(),
    });
  });

  router.put("/api/auth/permissions/:id", (req, res) => {
    const auth = requireOwnerRole(req, "edit tool permissions");
    if (!auth.ok) {
      res.status(auth.status).json({ error: auth.error });
      return;
    }
    if (typeof req.body?.mode !== "string") {
      res.status(400).json({
        error: "mode must be a string ('allowed', 'ask_first', or 'off').",
      });
      return;
    }
    const mode = req.body.mode.trim() as PermissionMode;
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
    const latestPermissions = getPermissions();
    broadcast("auth:permissions", {
      permissions: latestPermissions,
      version: updated.version,
    });
    res.json({
      permission: updated.rule,
      permissions: latestPermissions,
      version: updated.version,
    });
  });

  router.get("/api/agent-identity", (_req, res) => {
    res.json(agentIdentityRuntime.getFullIdentity());
  });

  router.put("/api/agent-identity/:id", (req, res) => {
    const auth = requireOwnerRole(req, "modify Dedicated Agent Identity");
    if (!auth.ok) {
      res.status(auth.status).json({ error: auth.error });
      return;
    }
    const id = req.params.id;
    if (!["agentmail", "github_bot", "x_handle", "x_social"].includes(id)) {
      res.status(404).json({ error: "Agent identity account not found." });
      return;
    }
    if (
      req.body?.handle !== undefined &&
      (typeof req.body.handle !== "string" || req.body.handle.length > 120)
    ) {
      res
        .status(400)
        .json({ error: "handle must be a string (max 120 chars)." });
      return;
    }
    if (
      req.body?.mode !== undefined &&
      (typeof req.body.mode !== "string" ||
        !["allowed", "ask_first", "off"].includes(req.body.mode))
    ) {
      res
        .status(400)
        .json({ error: "mode must be allowed, ask_first, or off." });
      return;
    }
    if (
      req.body?.status !== undefined &&
      (typeof req.body.status !== "string" ||
        !["connected", "paused", "setup_required"].includes(req.body.status))
    ) {
      res.status(400).json({
        error: "status must be connected, paused, or setup_required.",
      });
      return;
    }
    if (
      req.body?.filterOtpEmails !== undefined &&
      typeof req.body.filterOtpEmails !== "boolean"
    ) {
      res.status(400).json({ error: "filterOtpEmails must be a boolean." });
      return;
    }
    const updated = agentIdentityRuntime.updateAccount(id as AgentIdentityId, {
      handle: req.body?.handle,
      mode: req.body?.mode,
      status: req.body?.status,
      filterOtpEmails: req.body?.filterOtpEmails,
    });
    if (!updated) {
      res.status(404).json({ error: "Agent identity account not found." });
      return;
    }
    const identity = agentIdentityRuntime.getFullIdentity();
    broadcast("agent:identity", identity);
    res.json({ account: updated, identity });
  });

  router.post("/api/agent-identity/:id/revoke", async (req, res) => {
    const auth = requireOwnerRole(req, "revoke an agent identity");
    if (!auth.ok) {
      res.status(auth.status).json({ error: auth.error });
      return;
    }
    const revoked = await agentIdentityRuntime.revokeAccount(
      req.params.id as AgentIdentityId
    );
    if (!revoked.account) {
      res.status(404).json({ error: "Agent identity account not found." });
      return;
    }
    const identity = agentIdentityRuntime.getFullIdentity();
    broadcast("agent:identity", identity);
    res.json({
      account: revoked.account,
      revokedTokenCount: revoked.revokedTokenCount,
      identity,
    });
  });

  router.get("/api/agent-identity/inbox", async (_req, res) => {
    const messages = await agentIdentityRuntime.fetchInbox();
    res.json({ messages });
  });

  router.post("/api/agent-identity/mail/ingest", (req, res) => {
    const from = String(req.body?.from || "security@example.com");
    const subject = String(req.body?.subject || "Verification code 491820");
    const body = String(
      req.body?.body ||
        "Your OTP code is 491820 or reset at https://example.com/password_reset?token=abc12345"
    );
    const message = agentIdentityRuntime.ingestInboundEmail({
      from,
      subject,
      body,
    });
    const identity = agentIdentityRuntime.getFullIdentity();
    broadcast("agent:identity", identity);
    res.status(201).json({ message, identity });
  });

  router.post("/api/agent-identity/mail/send-request", async (req, res) => {
    const taskId =
      typeof req.body?.taskId === "string"
        ? req.body.taskId.trim()
        : tasks[0]?.id || "";
    const scopedTasks = getTasksForCurrentScope();
    const task = findOwnedTask(taskId) || scopedTasks[0];
    if (!task) {
      res.status(404).json({ error: "No task available." });
      return;
    }
    if (typeof req.body?.to !== "string") {
      res
        .status(400)
        .json({ error: "Recipient email (`to`) must be a string." });
      return;
    }
    const to = req.body.to.trim();
    if (
      !to ||
      to.length > 254 ||
      !SAFE_EMAIL_RE.test(to) ||
      /[\r\n\0]/.test(req.body.to)
    ) {
      res.status(400).json({
        error:
          "A valid recipient email (`to`) without control characters is required.",
      });
      return;
    }
    const subjectCheck = validateStructuredStringField(req.body?.subject, {
      fieldName: "subject",
      maxLength: 200,
      required: false,
    });
    if (!subjectCheck.ok) {
      res.status(subjectCheck.status).json({ error: subjectCheck.error });
      return;
    }
    const bodyCheck = validateStructuredStringField(req.body?.body, {
      fieldName: "body",
      maxLength: 4000,
      required: false,
    });
    if (!bodyCheck.ok) {
      res.status(bodyCheck.status).json({ error: bodyCheck.error });
      return;
    }
    const result = await agentIdentityRuntime.queueOutboundEmail({
      task,
      to,
      subject: subjectCheck.value || "Launch update from Infinite",
      body: bodyCheck.value || "All checks passed and ready to publish.",
    });
    if (!result.ok) {
      res.status(403).json(result);
      return;
    }
    broadcast("firewall:update", firewallEngine.getStatus(getTasksForCurrentScope()));
    broadcast("task:update", task);
    res.json({ ...result, task });
  });

  router.post("/api/agent-identity/github/mint-token", async (req, res) => {
    const rawRepo =
      req.body?.repository === undefined
        ? "abrarnasirjaffari/Infinite"
        : req.body.repository;
    if (
      typeof rawRepo !== "string" ||
      !SAFE_REPO_SLUG_RE.test(rawRepo.trim()) ||
      rawRepo.includes("..")
    ) {
      res
        .status(400)
        .json({ error: "repository must be a valid owner/repo slug." });
      return;
    }
    const result = await agentIdentityRuntime.mintGithubBotScopedToken(
      rawRepo.trim()
    );
    if (!result.ok) {
      res.status(403).json(result);
      return;
    }
    const identity = agentIdentityRuntime.getFullIdentity();
    broadcast("agent:identity", identity);
    res.status(201).json({ lease: result.lease, identity });
  });

  router.post("/api/agent-identity/github/draft-pr", async (req, res) => {
    const rawRepo =
      req.body?.repository === undefined
        ? "abrarnasirjaffari/Infinite"
        : req.body.repository;
    if (
      typeof rawRepo !== "string" ||
      !SAFE_REPO_SLUG_RE.test(rawRepo.trim()) ||
      rawRepo.includes("..")
    ) {
      res
        .status(400)
        .json({ error: "repository must be a valid owner/repo slug." });
      return;
    }
    const result = await agentIdentityRuntime.openDraftPrAsBot({
      repository: rawRepo.trim(),
      branch:
        typeof req.body?.branch === "string"
          ? req.body.branch.trim().slice(0, 120)
          : "infinite/update",
      base:
        typeof req.body?.base === "string"
          ? req.body.base.trim().slice(0, 80)
          : "main",
      title:
        typeof req.body?.title === "string"
          ? req.body.title.trim().slice(0, 200)
          : "Automated Draft PR via infinite[bot]",
      body:
        typeof req.body?.body === "string"
          ? req.body.body.trim().slice(0, 4000)
          : "Opened by Dedicated Agent Identity.",
      attemptSelfMerge: Boolean(req.body?.attemptSelfMerge),
    });
    if (!result.ok) {
      res.status(403).json(result);
      return;
    }
    const identity = agentIdentityRuntime.getFullIdentity();
    broadcast("agent:identity", identity);
    res.status(201).json({ ...result, identity });
  });

  router.post("/api/agent-identity/x/draft-post", async (req, res) => {
    const taskId =
      typeof req.body?.taskId === "string"
        ? req.body.taskId.trim()
        : tasks[0]?.id || "";
    const scopedTasks = getTasksForCurrentScope();
    const task = findOwnedTask(taskId) || scopedTasks[0];
    if (!task) {
      res.status(404).json({ error: "No task available." });
      return;
    }
    const textCheck = validateStructuredStringField(req.body?.text, {
      fieldName: "text",
      maxLength: 280,
      required: false,
    });
    if (!textCheck.ok) {
      res.status(textCheck.status).json({ error: textCheck.error });
      return;
    }
    const text =
      textCheck.value ||
      "Just shipped a new build with Infinite on Fly.io Sprites — verified by Blood Browser QA and gated by Approval Firewall.";
    const result = await agentIdentityRuntime.queueApprovalGatedXPost({
      task,
      text,
    });
    if (!result.ok) {
      res.status(403).json(result);
      return;
    }
    const identity = agentIdentityRuntime.getFullIdentity();
    broadcast("agent:identity", identity);
    broadcast("firewall:update", firewallEngine.getStatus(getTasksForCurrentScope()));
    broadcast("task:update", task);
    res.status(201).json({ ...result, task, identity });
  });

  return router;
}
