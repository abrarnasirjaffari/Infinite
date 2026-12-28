import type {
  AgentIdentityAccount,
  AgentIdentityId,
  DedicatedAgentIdentity,
  PermissionMode,
} from "@infinite/shared";

const initialAccounts: AgentIdentityAccount[] = [
  {
    id: "agentmail",
    label: "Own Email (AgentMail)",
    provider: "AgentMail",
    handle: process.env.AGENTMAIL_ADDRESS || "infinite@agentmail.to",
    status: process.env.AGENTMAIL_API_KEY ? "connected" : "setup_required",
    mode: "ask_first",
    zeroKeysInSprite: true,
    scopeSummary: "Reads inbox & email-to-task freely; Firewall pauses every outbound email.",
    guardrailNote: "Auto-hides OTP codes & password-reset links before the AI reads mail.",
    filterOtpEmails: true,
  },
  {
    id: "github_bot",
    label: "Own GitHub Bot",
    provider: "GitHub App",
    handle: process.env.GITHUB_APP_BOT_HANDLE || "infinite[bot]",
    status:
      process.env.GITHUB_APP_ID || process.env.GITHUB_TOKEN
        ? "connected"
        : "setup_required",
    mode: "allowed",
    zeroKeysInSprite: true,
    scopeSummary: "Opens Draft PRs under its own bot identity; branch rules block self-merge.",
    guardrailNote: "1-hour repo-scoped installation tokens minted outside Sprite.",
    tokenTtlMinutes: 60,
  },
  {
    id: "x_social",
    label: "Own X / Social Handle",
    provider: "X (Sprites Connector)",
    handle: process.env.X_AGENT_HANDLE || "@InfiniteAgentAI",
    status: process.env.X_API_TOKEN ? "connected" : "setup_required",
    mode: "ask_first",
    zeroKeysInSprite: true,
    scopeSummary: "CMO role researches mentions & drafts launch threads.",
    guardrailNote: "Approval Firewall always shows exact post preview before publishing.",
  },
];

let accounts: AgentIdentityAccount[] = initialAccounts.map((a) => ({ ...a }));
let lastUpdatedAt = new Date().toISOString();

export function getDedicatedAgentIdentity(): DedicatedAgentIdentity {
  return {
    accounts: accounts.map((a) => ({ ...a })),
    lastUpdatedAt,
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
  const target = accounts.find((a) => a.id === id);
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

  lastUpdatedAt = new Date().toISOString();
  return { ...target };
}

export function revokeAgentIdentityAccount(
  id: AgentIdentityId
): AgentIdentityAccount | null {
  const target = accounts.find((a) => a.id === id);
  if (!target) return null;

  target.status = "paused";
  target.mode = "off";
  target.lastRevokedAt = new Date().toISOString();
  lastUpdatedAt = target.lastRevokedAt;
  return { ...target };
}

/**
 * Strips 2FA/OTP codes and password-reset magic links from incoming AgentMail text
 * before any AI worker ever sees the email body (Muse.ai-inspired safety rule).
 */
export function sanitizeAgentEmailBody(rawText: string): {
  sanitized: string;
  redactedCount: number;
} {
  let redactedCount = 0;
  let text = rawText;

  // Redact magic login / password reset URLs
  text = text.replace(
    /https?:\/\/[^\s"'<>]*(?:reset|password|verify|magic|login|token|otp|signin)[^\s"'<>]*/gi,
    () => {
      redactedCount += 1;
      return "[REDACTED_SENSITIVE_AUTH_LINK]";
    }
  );

  // Redact 6-8 digit verification/OTP codes near verification keywords
  text = text.replace(
    /((?:code|otp|verification|pin|passcode|2fa)[^\d]{0,24})\b(\d{4,8})\b/gi,
    (_m, prefix: string) => {
      redactedCount += 1;
      return `${prefix}[REDACTED_OTP_CODE]`;
    }
  );

  return { sanitized: text, redactedCount };
}
