import type {
  AgentIdentityAccount,
  AgentIdentityId,
  DedicatedAgentIdentity,
  PermissionMode,
} from "@infinite/shared";
import { scrubSecrets } from "../firewall/firewallEngine.js";
import {
  canCurrentScopeInheritServerEnv,
  getCurrentUserScope,
} from "../workers/modelConfig.js";

function buildInitialAccounts(allowServerEnv: boolean): AgentIdentityAccount[] {
  return [
    {
      id: "agentmail",
      label: "Own Email (AgentMail)",
      provider: "AgentMail",
      handle:
        (allowServerEnv ? process.env.AGENTMAIL_ADDRESS : "") ||
        "infinite@agentmail.to",
      status:
        allowServerEnv && process.env.AGENTMAIL_API_KEY
          ? "connected"
          : "setup_required",
      mode: "ask_first",
      zeroKeysInSprite: true,
      scopeSummary:
        "Reads inbox & email-to-task freely; Firewall pauses every outbound email.",
      guardrailNote:
        "Auto-hides OTP codes & password-reset links before the AI reads mail.",
      filterOtpEmails: true,
    },
    {
      id: "github_bot",
      label: "Own GitHub Bot",
      provider: "GitHub App",
      handle:
        (allowServerEnv ? process.env.GITHUB_APP_BOT_HANDLE : "") ||
        "infinite[bot]",
      status:
        allowServerEnv && (process.env.GITHUB_APP_ID || process.env.GITHUB_TOKEN)
          ? "connected"
          : "setup_required",
      mode: "allowed",
      zeroKeysInSprite: true,
      scopeSummary:
        "Opens Draft PRs under its own bot identity; branch rules block self-merge.",
      guardrailNote:
        "1-hour repo-scoped installation tokens minted outside Sprite.",
      tokenTtlMinutes: 60,
    },
    {
      id: "x_social",
      label: "Own X / Social Handle",
      provider: "X (Sprites Connector)",
      handle:
        (allowServerEnv ? process.env.X_AGENT_HANDLE : "") || "@InfiniteAgentAI",
      status:
        allowServerEnv && process.env.X_API_TOKEN
          ? "connected"
          : "setup_required",
      mode: "ask_first",
      zeroKeysInSprite: true,
      scopeSummary: "CMO role researches mentions & drafts launch threads.",
      guardrailNote:
        "Approval Firewall always shows exact post preview before publishing.",
    },
  ];
}

const identityStateByScope = new Map<
  string,
  { accounts: AgentIdentityAccount[]; lastUpdatedAt: string }
>();

function getScopedIdentityState() {
  const scope = getCurrentUserScope();
  const allowServerEnv = canCurrentScopeInheritServerEnv();
  const key = allowServerEnv ? "default" : scope;
  if (key === "anonymous") {
    return {
      accounts: buildInitialAccounts(false),
      lastUpdatedAt: new Date().toISOString(),
    };
  }
  let state = identityStateByScope.get(key);
  if (!state) {
    state = {
      accounts: buildInitialAccounts(allowServerEnv),
      lastUpdatedAt: new Date().toISOString(),
    };
    identityStateByScope.set(key, state);
  }
  return state;
}

export function getDedicatedAgentIdentity(): DedicatedAgentIdentity {
  const state = getScopedIdentityState();
  return {
    accounts: state.accounts.map((a) => ({ ...a })),
    lastUpdatedAt: state.lastUpdatedAt,
  };
}

export function updateAgentIdentityAccount(
  id: AgentIdentityId,
  patch: {
    handle?: string;
    mode?: PermissionMode;
    status?: "connected" | "paused" | "setup_required";
    filterOtpEmails?: boolean;
  }
): AgentIdentityAccount | null {
  const state = getScopedIdentityState();
  const target = state.accounts.find((a) => a.id === id);
  if (!target) return null;

  if (typeof patch.handle === "string" && patch.handle.trim()) {
    target.handle = patch.handle.trim();
  }
  if (patch.mode && ["allowed", "ask_first", "off"].includes(patch.mode)) {
    target.mode = patch.mode;
  }
  if (
    patch.status &&
    ["connected", "paused", "setup_required"].includes(patch.status)
  ) {
    target.status = patch.status;
  }
  if (typeof patch.filterOtpEmails === "boolean" && target.id === "agentmail") {
    target.filterOtpEmails = patch.filterOtpEmails;
  }

  state.lastUpdatedAt = new Date().toISOString();
  return { ...target };
}

export function revokeAgentIdentityAccount(
  id: AgentIdentityId
): AgentIdentityAccount | null {
  const state = getScopedIdentityState();
  const target = state.accounts.find((a) => a.id === id);
  if (!target) return null;

  target.status = "paused";
  target.mode = "off";
  target.lastRevokedAt = new Date().toISOString();
  state.lastUpdatedAt = target.lastRevokedAt;
  return { ...target };
}

/**
 * Strips 2FA/OTP codes, backup recovery codes, raw API keys, and password-reset
 * magic links from incoming AgentMail text before any AI worker ever sees the body.
 */
export function sanitizeAgentEmailBody(rawText: string): {
  sanitized: string;
  redactedCount: number;
} {
  let redactedCount = 0;
  let text = rawText;

  // 1. Redact magic login / password reset / verification / OAuth / recovery URLs
  text = text.replace(
    /https?:\/\/[^\s"'<>]*(?:reset|password|verify|magic|login|token|otp|signin|sign-in|confirm|activate|recovery|invite|oauth|sso|2fa|mfa)[^\s"'<>]*/gi,
    () => {
      redactedCount += 1;
      return "[REDACTED_SENSITIVE_AUTH_LINK]";
    }
  );

  // 2. Redact 4-8 digit (including hyphen/space grouped like 123-456 or 123 456) OTP codes AFTER keyword
  text = text.replace(
    /((?:code|otp|verification|pin|passcode|2fa|mfa|security|login|sign-?in)[^\d\r\n]{0,28})\b(\d{3}[-\s]\d{3}|\d{4,8})\b/gi,
    (_m, prefix: string) => {
      redactedCount += 1;
      return `${prefix}[REDACTED_OTP_CODE]`;
    }
  );

  // 3. Redact 4-8 digit OTP codes BEFORE keyword (e.g. "491820 is your verification code")
  text = text.replace(
    /\b(\d{3}[-\s]\d{3}|\d{4,8})\b([^\r\n]{0,28}\b(?:is your|verification|otp|one-?time|passcode|login code|security code|2fa|mfa))/gi,
    (_m, _code: string, suffix: string) => {
      redactedCount += 1;
      return `[REDACTED_OTP_CODE]${suffix}`;
    }
  );

  // 4. Redact alphanumeric recovery / backup codes near backup/recovery keywords
  text = text.replace(
    /((?:backup|recovery)[^\r\n]{0,24})\b([A-Z0-9]{4,5}-[A-Z0-9]{4,5}(?:-[A-Z0-9]{4,5})?)\b/gi,
    (_m, prefix: string) => {
      redactedCount += 1;
      return `${prefix}[REDACTED_RECOVERY_CODE]`;
    }
  );

  // 5. Scrub any leaked API keys / Bearer tokens / JWTs
  const scrubbed = scrubSecrets(text);
  if (scrubbed !== text) {
    redactedCount += 1;
    text = scrubbed;
  }

  return { sanitized: text, redactedCount };
}
