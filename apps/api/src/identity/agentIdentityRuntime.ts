import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  AgentIdentityAccount,
  AgentIdentityId,
  AgentMailMessage,
  AgentTask,
  DedicatedAgentIdentity,
  GithubBotScopedLease,
  PermissionMode,
  XSocialDraftPost,
} from "@infinite/shared";
import {
  getDedicatedAgentIdentity as getBaseIdentity,
  revokeAgentIdentityAccount as revokeBaseIdentity,
  sanitizeAgentEmailBody,
  updateAgentIdentityAccount as updateBaseIdentity,
} from "../auth/agentIdentity.js";
import { firewallEngine, scrubSecrets } from "../firewall/firewallEngine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(__dirname, "../../../..");
export const AGENT_IDENTITY_STATE_PATH = path.join(
  WORKSPACE_ROOT,
  ".infinite",
  "agent-identity.json"
);

interface PersistedIdentityExtras {
  inbox: AgentMailMessage[];
  githubLeases: GithubBotScopedLease[];
  xDrafts: XSocialDraftPost[];
}

const DEFAULT_SEEDED_INBOX: AgentMailMessage[] = [
  {
    id: "mail_seed_1",
    from: "founder@acme-cloud.dev",
    to: process.env.AGENTMAIL_ADDRESS || "infinite@agentmail.to",
    subject: "Update pricing page copy & mobile layout",
    sanitizedBody:
      "Please update the Enterprise tier copy to highlight SOC2 readiness and verify mobile spacing.",
    otpRedacted: false,
    redactedCount: 0,
    receivedAt: "Today, 14:15",
    source: "sandbox",
  },
  {
    id: "mail_seed_2",
    from: "security@example-auth.com",
    to: process.env.AGENTMAIL_ADDRESS || "infinite@agentmail.to",
    subject: "Your login verification code",
    sanitizedBody:
      "Your verification code is [REDACTED_OTP_CODE]. Or reset your password at [REDACTED_SENSITIVE_AUTH_LINK].",
    otpRedacted: true,
    redactedCount: 2,
    receivedAt: "Today, 14:18",
    source: "sandbox",
  },
];

function tsNow(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

class DedicatedAgentIdentityRuntime {
  private inbox: AgentMailMessage[] = DEFAULT_SEEDED_INBOX.map((m) => ({
    ...m,
  }));
  private githubLeases: GithubBotScopedLease[] = [];
  private liveGithubTokens = new Map<string, string>();
  private xDrafts: XSocialDraftPost[] = [];

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk() {
    try {
      if (!fs.existsSync(AGENT_IDENTITY_STATE_PATH)) return;
      const raw = JSON.parse(
        fs.readFileSync(AGENT_IDENTITY_STATE_PATH, "utf8")
      ) as Partial<PersistedIdentityExtras>;
      if (Array.isArray(raw.inbox) && raw.inbox.length > 0) {
        this.inbox = raw.inbox.slice(0, 30);
      }
      if (Array.isArray(raw.githubLeases)) {
        this.githubLeases = raw.githubLeases.slice(0, 20);
      }
      if (Array.isArray(raw.xDrafts)) {
        this.xDrafts = raw.xDrafts.slice(0, 20);
      }
    } catch {
      // keep clean defaults
    }
  }

  private persistToDisk() {
    try {
      fs.mkdirSync(path.dirname(AGENT_IDENTITY_STATE_PATH), {
        recursive: true,
      });
      const payload: PersistedIdentityExtras = {
        inbox: this.inbox.slice(0, 30),
        githubLeases: this.githubLeases.slice(0, 20),
        xDrafts: this.xDrafts.slice(0, 20),
      };
      const tmp = `${AGENT_IDENTITY_STATE_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), "utf8");
      fs.renameSync(tmp, AGENT_IDENTITY_STATE_PATH);
    } catch {
      // non-fatal
    }
  }

  private getAccount(id: AgentIdentityId): AgentIdentityAccount | undefined {
    return getBaseIdentity().accounts.find((a) => a.id === id);
  }

  getFullIdentity(): DedicatedAgentIdentity {
    const base = getBaseIdentity();
    const now = Date.now();
    const activeLeases = this.githubLeases.filter(
      (l) => !l.revoked && Date.parse(l.expiresAt) > now
    );
    return {
      ...base,
      inbox: this.inbox.slice(0, 10),
      activeGithubLeases: activeLeases,
      recentXDrafts: this.xDrafts.slice(0, 8),
    };
  }

  updateAccount(
    id: AgentIdentityId,
    patch: {
      handle?: string;
      mode?: PermissionMode;
      status?: "connected" | "paused" | "setup_required";
      filterOtpEmails?: boolean;
    }
  ): AgentIdentityAccount | null {
    return updateBaseIdentity(id, patch);
  }

  /**
   * 1-Click Instant Revoke:
   * - Pauses identity & sets permission mode to `off`
   * - If `github_bot`: immediately revokes ALL active 1-hour repo-scoped tokens
   *   (and calls GitHub `DELETE /installation/token` for any live installation tokens)
   */
  async revokeAccount(id: AgentIdentityId): Promise<{
    account: AgentIdentityAccount | null;
    revokedTokenCount: number;
  }> {
    const updated = revokeBaseIdentity(id);
    let revokedTokenCount = 0;

    if (id === "github_bot") {
      for (const lease of this.githubLeases) {
        if (!lease.revoked) {
          lease.revoked = true;
          revokedTokenCount += 1;
          const liveTok = this.liveGithubTokens.get(lease.id);
          if (liveTok) {
            await fetch("https://api.github.com/installation/token", {
              method: "DELETE",
              headers: {
                Authorization: `Bearer ${liveTok}`,
                Accept: "application/vnd.github+json",
              },
            }).catch(() => undefined);
            this.liveGithubTokens.delete(lease.id);
          }
        }
      }
      this.persistToDisk();
    }

    return { account: updated, revokedTokenCount };
  }

  // === 1. AgentMail Inbox + Auto OTP & Password-Reset Filter ===

  async fetchInbox(): Promise<AgentMailMessage[]> {
    const apiKey = (process.env.AGENTMAIL_API_KEY || "").trim();
    const inboxAddress =
      this.getAccount("agentmail")?.handle ||
      process.env.AGENTMAIL_ADDRESS ||
      "infinite@agentmail.to";
    const filterEnabled = this.getAccount("agentmail")?.filterOtpEmails !== false;

    if (apiKey) {
      try {
        const res = await fetch(
          `https://api.agentmail.to/v0/inboxes/${encodeURIComponent(inboxAddress)}/messages?limit=10`,
          {
            headers: { Authorization: `Bearer ${apiKey}` },
          }
        );
        if (res.ok) {
          const json = (await res.json()) as {
            messages?: Array<{
              message_id?: string;
              from?: string;
              subject?: string;
              text?: string;
              timestamp?: string;
            }>;
          };
          if (Array.isArray(json.messages)) {
            return json.messages.map((m, idx) => {
              const rawBody = m.text || "";
              const rawSubject = m.subject || "(no subject)";
              const bodyRes = filterEnabled
                ? sanitizeAgentEmailBody(rawBody)
                : { sanitized: rawBody, redactedCount: 0 };
              const subjRes = filterEnabled
                ? sanitizeAgentEmailBody(rawSubject)
                : { sanitized: rawSubject, redactedCount: 0 };
              const totalRedacted = bodyRes.redactedCount + subjRes.redactedCount;
              return {
                id: m.message_id || `am_${idx}`,
                from: m.from || "unknown",
                to: inboxAddress,
                subject: subjRes.sanitized,
                sanitizedBody: bodyRes.sanitized,
                otpRedacted: totalRedacted > 0,
                redactedCount: totalRedacted,
                receivedAt: m.timestamp || tsNow(),
                source: "agentmail_live",
              };
            });
          }
        }
      } catch {
        // fall through to local inbox cache
      }
    }

    return this.inbox.map((m) => ({ ...m }));
  }

  ingestInboundEmail(input: {
    from: string;
    subject: string;
    body: string;
  }): AgentMailMessage {
    const acct = this.getAccount("agentmail");
    const filterEnabled = acct?.filterOtpEmails !== false;
    const subjRes = filterEnabled
      ? sanitizeAgentEmailBody(input.subject)
      : { sanitized: input.subject, redactedCount: 0 };
    const bodyRes = filterEnabled
      ? sanitizeAgentEmailBody(input.body)
      : { sanitized: input.body, redactedCount: 0 };
    const redactedCount = subjRes.redactedCount + bodyRes.redactedCount;

    const msg: AgentMailMessage = {
      id: `mail_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      from: input.from.trim() || "sender@example.com",
      to: acct?.handle || "infinite@agentmail.to",
      subject: subjRes.sanitized,
      sanitizedBody: bodyRes.sanitized,
      otpRedacted: redactedCount > 0,
      redactedCount,
      receivedAt: tsNow(),
      source: "sandbox",
    };

    this.inbox.unshift(msg);
    this.persistToDisk();
    return msg;
  }

  /**
   * Every outbound email MUST pass through the Approval Firewall (never sent silently).
   */
  async queueOutboundEmail(input: {
    task: AgentTask;
    to: string;
    subject: string;
    body: string;
    skipLiveSnapshot?: boolean;
  }) {
    const acct = this.getAccount("agentmail");
    if (!acct || acct.status === "paused" || acct.mode === "off") {
      return {
        ok: false as const,
        code: "IDENTITY_REVOKED",
        error:
          "AgentMail identity is paused/revoked. Re-enable it in Settings before sending.",
      };
    }

    const cleanBody = scrubSecrets(input.body).slice(0, 280);
    const intercepted = await firewallEngine.interceptAction({
      task: input.task,
      type: "send",
      title: `Send email to ${input.to}`,
      plainSummary: `From ${acct.handle} · Subject: "${input.subject}" — ${cleanBody}`,
      commandPreview: `agentmail send --from ${acct.handle} --to ${input.to} --subject "${input.subject}"`,
      connectorName: "agentmail-connector",
      estimatedCostUsd: 0.01,
      baselineCostUsd: 0.01,
      skipLiveSnapshot: input.skipLiveSnapshot,
    });

    if (intercepted.verdict === "held") {
      input.task.pendingApproval = intercepted.approval;
      input.task.status = "awaiting_approval";
      input.task.statusHeadline = `Outbound email to ${input.to} held at Approval Firewall`;
    }

    return { ok: true as const, intercepted };
  }

  // === 2. GitHub App Bot `infinite[bot]` (1-Hour Repo-Scoped Tokens, Never Self-Merge) ===

  private createGithubAppJwt(appId: string, privateKeyPem: string): string {
    const nowSec = Math.floor(Date.now() / 1000);
    const header = Buffer.from(
      JSON.stringify({ alg: "RS256", typ: "JWT" })
    ).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({
        iat: nowSec - 60,
        exp: nowSec + 9 * 60,
        iss: appId,
      })
    ).toString("base64url");
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(`${header}.${payload}`);
    const sig = signer.sign(privateKeyPem).toString("base64url");
    return `${header}.${payload}.${sig}`;
  }

  async mintGithubBotScopedToken(
    repository: string
  ): Promise<
    | { ok: true; lease: GithubBotScopedLease }
    | { ok: false; code: string; error: string }
  > {
    const acct = this.getAccount("github_bot");
    if (!acct || acct.status === "paused" || acct.mode === "off") {
      return {
        ok: false,
        code: "IDENTITY_REVOKED",
        error:
          "infinite[bot] GitHub identity is revoked/paused. Re-enable in Settings first.",
      };
    }

    const repoClean = repository.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "");
    const repoShort = repoClean.includes("/")
      ? repoClean.split("/")[1]
      : repoClean;

    const ttlMinutes = acct.tokenTtlMinutes || 60;
    const now = Date.now();
    const expiresAt = new Date(now + ttlMinutes * 60 * 1000).toISOString();

    const appId = (process.env.GITHUB_APP_ID || "").trim();
    const installId = (process.env.GITHUB_APP_INSTALLATION_ID || "").trim();
    const privateKey = (process.env.GITHUB_APP_PRIVATE_KEY || "")
      .replace(/\\n/g, "\n")
      .trim();

    let mode: GithubBotScopedLease["mode"] = "scoped_sandbox";
    let tokenValue = `ghs_scoped_${crypto.randomBytes(12).toString("hex")}`;
    let finalExpiresAt = expiresAt;

    if (appId && installId && privateKey) {
      try {
        const jwt = this.createGithubAppJwt(appId, privateKey);
        const res = await fetch(
          `https://api.github.com/app/installations/${encodeURIComponent(installId)}/access_tokens`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${jwt}`,
              Accept: "application/vnd.github+json",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              repositories: [repoShort],
              permissions: {
                contents: "write",
                pull_requests: "write",
              },
            }),
          }
        );
        if (res.ok) {
          const json = (await res.json()) as {
            token?: string;
            expires_at?: string;
          };
          if (json.token) {
            tokenValue = json.token;
            finalExpiresAt = json.expires_at || expiresAt;
            mode = "github_app_live";
          }
        }
      } catch {
        // fall back cleanly to scoped sandbox lease
      }
    }

    const lease: GithubBotScopedLease = {
      id: `ghlease_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      botHandle: acct.handle || "infinite[bot]",
      repository: repoClean || "abrarnasirjaffari/Infinite",
      permissions: ["contents:write", "pull_requests:write"],
      tokenPrefix: `${tokenValue.slice(0, 12)}...`,
      ttlMinutes,
      issuedAt: new Date(now).toISOString(),
      expiresAt: finalExpiresAt,
      revoked: false,
      selfMergeBlocked: true,
      zeroKeysInSprite: true,
      mode,
    };

    if (mode === "github_app_live") {
      this.liveGithubTokens.set(lease.id, tokenValue);
    }

    this.githubLeases.unshift(lease);
    this.persistToDisk();
    return { ok: true, lease };
  }

  async openDraftPrAsBot(input: {
    repository: string;
    branch: string;
    base?: string;
    title: string;
    body: string;
    attemptSelfMerge?: boolean;
  }): Promise<
    | {
        ok: true;
        draftPr: {
          url: string;
          number: number;
          draft: true;
          author: string;
          leaseId: string;
          mode: "github_app_live" | "scoped_sandbox";
        };
      }
    | { ok: false; code: string; error: string }
  > {
    if (input.attemptSelfMerge) {
      return {
        ok: false,
        code: "BLOCKED_SELF_MERGE",
        error:
          "Blocked by Dedicated Agent Identity guardrail: infinite[bot] can ONLY open Draft PRs and can never self-merge.",
      };
    }

    const minted = await this.mintGithubBotScopedToken(input.repository);
    if (!minted.ok) return minted;

    const liveToken = this.liveGithubTokens.get(minted.lease.id);
    if (liveToken && minted.lease.repository.includes("/")) {
      try {
        const res = await fetch(
          `https://api.github.com/repos/${minted.lease.repository}/pulls`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${liveToken}`,
              Accept: "application/vnd.github+json",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              title: input.title,
              head: input.branch,
              base: input.base || "main",
              body: scrubSecrets(input.body),
              draft: true,
            }),
          }
        );
        if (res.ok) {
          const pr = (await res.json()) as { html_url?: string; number?: number };
          return {
            ok: true,
            draftPr: {
              url:
                pr.html_url ||
                `https://github.com/${minted.lease.repository}/pulls`,
              number: pr.number || 1,
              draft: true,
              author: minted.lease.botHandle,
              leaseId: minted.lease.id,
              mode: "github_app_live",
            },
          };
        }
      } catch {
        // fall through to sandbox Draft PR record
      }
    }

    const prNumber = Math.floor(100 + Math.random() * 800);
    return {
      ok: true,
      draftPr: {
        url: `https://github.com/${minted.lease.repository}/pull/${prNumber}`,
        number: prNumber,
        draft: true,
        author: minted.lease.botHandle,
        leaseId: minted.lease.id,
        mode: "scoped_sandbox",
      },
    };
  }

  // === 3. Approval-Gated X / Social Handle (`@InfiniteAgentAI`) ===

  async queueApprovalGatedXPost(input: {
    task: AgentTask;
    text: string;
    skipLiveSnapshot?: boolean;
  }): Promise<
    | {
        ok: true;
        draft: XSocialDraftPost;
        verdict: string;
      }
    | { ok: false; code: string; error: string }
  > {
    const acct = this.getAccount("x_social");
    if (!acct || acct.status === "paused" || acct.mode === "off") {
      return {
        ok: false,
        code: "IDENTITY_REVOKED",
        error:
          "X / Social identity is paused/revoked. Re-enable it in Settings before drafting posts.",
      };
    }

    const cleanText = scrubSecrets(input.text.trim()).slice(0, 280);
    if (!cleanText) {
      return {
        ok: false,
        code: "EMPTY_POST",
        error: "Post text cannot be empty.",
      };
    }

    const intercepted = await firewallEngine.interceptAction({
      task: input.task,
      type: "send",
      title: `Post to X as ${acct.handle}`,
      plainSummary: `Exact post preview (${cleanText.length}/280 chars): "${cleanText}"`,
      commandPreview: `x post --handle ${acct.handle} --text "${cleanText.replace(/"/g, "'")}"`,
      targetUrl: `https://x.com/${acct.handle.replace(/^@/, "")}`,
      connectorName: "x-social-connector",
      estimatedCostUsd: 0.0,
      baselineCostUsd: 0.01,
      skipLiveSnapshot: input.skipLiveSnapshot,
    });

    const draft: XSocialDraftPost = {
      id: `xpost_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      handle: acct.handle,
      text: cleanText,
      charCount: cleanText.length,
      approvalId:
        intercepted.verdict === "held" ? intercepted.approval.id : undefined,
      status:
        intercepted.verdict === "held"
          ? "held_for_approval"
          : "blocked_revoked",
      createdAt: tsNow(),
    };

    if (intercepted.verdict === "held") {
      input.task.pendingApproval = intercepted.approval;
      input.task.status = "awaiting_approval";
      input.task.statusHeadline = `X post for ${acct.handle} paused at Approval Firewall`;
    }

    this.xDrafts.unshift(draft);
    this.persistToDisk();

    return {
      ok: true,
      draft,
      verdict: intercepted.verdict,
    };
  }
}

export const agentIdentityRuntime = new DedicatedAgentIdentityRuntime();
