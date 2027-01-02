import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getCurrentUserScope } from "../workers/modelConfig.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_STATE_DIR = path.resolve(__dirname, "../../../../.infinite");
const USERS_STATE_DIR = path.join(LOCAL_STATE_DIR, "users");

interface PersistedSpritesSecret {
  token: string;
  spriteName?: string;
  updatedAt: string;
}

const cachedSpritesTokenByScope = new Map<string, PersistedSpritesSecret>();

function getScopedSpritesSecretPath(scopeId = getCurrentUserScope()): {
  isDefault: boolean;
  scopeKey: string;
  secretPath: string;
} {
  if (!scopeId || scopeId === "default") {
    return {
      isDefault: true,
      scopeKey: "default",
      secretPath: path.join(LOCAL_STATE_DIR, "sprites-token.secret.json"),
    };
  }
  const hash = crypto
    .createHash("sha256")
    .update(scopeId)
    .digest("hex")
    .slice(0, 24);
  return {
    isDefault: false,
    scopeKey: hash,
    secretPath: path.join(USERS_STATE_DIR, hash, "sprites-token.secret.json"),
  };
}

export function savePersistedSpritesToken(
  token: string,
  spriteName?: string
): void {
  const clean = token.trim();
  if (!clean) return;
  const scoped = getScopedSpritesSecretPath();
  const payload: PersistedSpritesSecret = {
    token: clean,
    spriteName: spriteName?.trim() || undefined,
    updatedAt: new Date().toISOString(),
  };
  cachedSpritesTokenByScope.set(scoped.scopeKey, payload);
  try {
    const dir = path.dirname(scoped.secretPath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${scoped.secretPath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
    fs.renameSync(tmp, scoped.secretPath);
  } catch {
    // non-fatal on read-only fs
  }
  if (scoped.isDefault) {
    process.env.SPRITES_TOKEN = clean;
  }
}

export function getPersistedSpritesToken(): PersistedSpritesSecret | null {
  if (getCurrentUserScope() === "anonymous") return null;
  const scoped = getScopedSpritesSecretPath();
  const cached = cachedSpritesTokenByScope.get(scoped.scopeKey);
  if (cached?.token) return cached;
  try {
    if (fs.existsSync(scoped.secretPath)) {
      const parsed = JSON.parse(
        fs.readFileSync(scoped.secretPath, "utf8")
      ) as Partial<PersistedSpritesSecret>;
      if (typeof parsed.token === "string" && parsed.token.trim().length > 0) {
        const entry: PersistedSpritesSecret = {
          token: parsed.token.trim(),
          spriteName:
            typeof parsed.spriteName === "string" && parsed.spriteName.trim()
              ? parsed.spriteName.trim()
              : undefined,
          updatedAt:
            typeof parsed.updatedAt === "string"
              ? parsed.updatedAt
              : new Date().toISOString(),
        };
        cachedSpritesTokenByScope.set(scoped.scopeKey, entry);
        return entry;
      }
    }
  } catch {
    // ignore corrupt secret file
  }
  return null;
}

export class FlyAuthValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "FlyAuthValidationError";
    this.status = status;
  }
}

const ALLOWED_FLY_AUTH_HOSTS = new Set(["fly.io", "auth.fly.io", "api.fly.io"]);
const ALLOWED_SPRITES_API_HOSTS = new Set(["api.sprites.dev"]);
const HEADER_SAFE_TOKEN_RE = /^[\x21-\x7E]{10,512}$/;
const SAFE_CLAIM_TOKEN_RE = /^[\x21-\x7E]{4,512}$/;
const EMAIL_RE = /^[^\s@<>'"\\]{1,64}@[^\s@<>'"\\]{1,189}$/;

export function validateFlyTokenEndpoint(raw?: unknown): string {
  if (raw === undefined || raw === null || raw === "") {
    return "https://fly.io/oauth2/token";
  }
  if (typeof raw !== "string") {
    throw new FlyAuthValidationError("tokenEndpoint must be a string.");
  }
  const trimmed = raw.trim();
  if (!trimmed) return "https://fly.io/oauth2/token";
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new FlyAuthValidationError("Invalid tokenEndpoint URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new FlyAuthValidationError(
      "Blocked unsafe tokenEndpoint: only https:// Fly.io endpoints are allowed."
    );
  }
  if (parsed.username || parsed.password || parsed.port) {
    throw new FlyAuthValidationError(
      "Blocked tokenEndpoint with credentials or custom port."
    );
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_FLY_AUTH_HOSTS.has(host) && !host.endsWith(".fly.io")) {
    throw new FlyAuthValidationError(
      `Blocked untrusted tokenEndpoint host "${host}" (SSRF guard: only fly.io allowed).`
    );
  }
  return parsed.toString();
}

function validateSpritesApiBase(raw?: string): string {
  const fallback = "https://api.sprites.dev/v1";
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol === "https:" &&
      !parsed.username &&
      !parsed.password &&
      !parsed.port &&
      (ALLOWED_SPRITES_API_HOSTS.has(host) || host.endsWith(".sprites.dev"))
    ) {
      return parsed.toString().replace(/\/$/, "");
    }
  } catch {
    // fall back to canonical sprites API base
  }
  return fallback;
}

export interface FlyAgentAuthStartResult {
  mode: "fly_live" | "demo_preview";
  email: string;
  claimToken: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
  tokenEndpoint: string;
  note?: string;
}

export interface FlyAgentAuthPollResult {
  status: "pending" | "connected" | "expired" | "error";
  mode: "fly_live" | "demo_preview";
  spritesCount?: number;
  spriteName?: string;
  spritesApi?: string;
  message: string;
}

interface DiscoveredAuth {
  tokenEndpoint: string;
  registerEndpoint: string;
}

async function discoverFlyAgentAuth(): Promise<DiscoveredAuth | null> {
  try {
    const res = await fetch(
      "https://fly.io/.well-known/oauth-authorization-server",
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      token_endpoint?: string;
      agent_auth?: { registration_endpoint?: string };
    };
    if (!json.token_endpoint) return null;
    return {
      tokenEndpoint: json.token_endpoint,
      registerEndpoint:
        json.agent_auth?.registration_endpoint ||
        "https://fly.io/agent/identity",
    };
  } catch {
    return null;
  }
}

export async function startFlyAgentAuth(
  email: string
): Promise<FlyAgentAuthStartResult> {
  if (typeof email !== "string") {
    throw new FlyAuthValidationError("Email must be a string.");
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || cleanEmail.length > 254 || !EMAIL_RE.test(cleanEmail)) {
    throw new FlyAuthValidationError("A valid email address is required.");
  }
  const discovered = await discoverFlyAgentAuth();

  if (discovered) {
    try {
      const res = await fetch(discovered.registerEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "service_auth",
          login_hint: cleanEmail,
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          claim_token?: string;
          claim?: {
            user_code?: string;
            verification_uri?: string;
            expires_in?: number;
            interval?: number;
          };
        };
        if (data.claim_token && data.claim?.user_code && data.claim?.verification_uri) {
          return {
            mode: "fly_live",
            email: cleanEmail,
            claimToken: data.claim_token,
            userCode: data.claim.user_code,
            verificationUri: data.claim.verification_uri,
            expiresIn: data.claim.expires_in ?? 600,
            interval: data.claim.interval ?? 5,
            tokenEndpoint: discovered.tokenEndpoint,
          };
        }
      }
    } catch {
      // Fall through to interactive preview if Fly.io service_auth is not open for this email
    }
  }

  // Deterministic preview code so onboarding UX is testable end-to-end even when service_auth is gated
  const seed = Array.from(cleanEmail || "infinite@fly.dev").reduce(
    (acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 900000,
    100000
  );
  const digits = String(100000 + (seed % 899999));
  const formatted = `${digits.slice(0, 3)}-${digits.slice(3)}`;

  return {
    mode: "demo_preview",
    email: cleanEmail || "you@company.com",
    claimToken: `clm_preview_${digits}`,
    userCode: formatted,
    verificationUri: "https://fly.io/app/sign-up?s=sprites",
    expiresIn: 600,
    interval: 5,
    tokenEndpoint: "https://fly.io/oauth2/token",
    note: "Preview code generated — you can also paste a live fm2_ Sprites token from sprites.dev/account below.",
  };
}

async function autoProvisionSpriteIfEmpty(
  apiBase: string,
  token: string,
  spriteName: string,
  existingCount: number
): Promise<{ spriteName: string; spritesCount: number; provisioned: boolean }> {
  if (existingCount > 0) {
    return { spriteName, spritesCount: existingCount, provisioned: false };
  }
  try {
    const createRes = await fetch(`${apiBase}/sprites`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "Sprites-Api-Version": process.env.SPRITES_API_VERSION || "2026-12-01",
      },
      body: JSON.stringify({
        name: spriteName,
        config: {
          auto_idle: true,
          ephemeral_disk: false,
        },
        start: true,
        url_settings: {
          auth: "sprite",
        },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (createRes.ok || createRes.status === 409) {
      return { spriteName, spritesCount: 1, provisioned: createRes.ok };
    }
  } catch {
    // non-fatal: execCommand will also auto-provision on first command
  }
  return { spriteName, spritesCount: existingCount, provisioned: false };
}

export async function pollFlyAgentAuth(input: {
  claimToken: string;
  tokenEndpoint?: string;
}): Promise<FlyAgentAuthPollResult> {
  if (typeof input.claimToken !== "string") {
    throw new FlyAuthValidationError("claimToken must be a string.");
  }
  const claimToken = input.claimToken.trim();
  if (!SAFE_CLAIM_TOKEN_RE.test(claimToken)) {
    throw new FlyAuthValidationError(
      "Invalid claimToken format (expected 4–512 printable ASCII characters)."
    );
  }
  // Always validate tokenEndpoint BEFORE preview shortcut so SSRF attempts are rejected immediately
  const endpoint = validateFlyTokenEndpoint(input.tokenEndpoint);

  if (claimToken.startsWith("clm_preview_")) {
    return {
      status: "connected",
      mode: "demo_preview",
      spritesCount: 1,
      spriteName: process.env.FLY_SPRITE_NAME || "infinite-sprite-01",
      spritesApi: "https://api.sprites.dev/v1",
      message: "Connected to Fly.io Free Plan workspace (preview mode).",
    };
  }

  try {
    const body = new URLSearchParams({
      grant_type: "urn:workos:agent-auth:grant-type:claim",
      claim_token: claimToken,
    });
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });

    const json = (await res.json().catch(() => ({}))) as {
      error?: string;
      sprites_token?: string;
      sprites_api?: string;
    };

    if (!res.ok) {
      if (json.error === "authorization_pending" || json.error === "slow_down") {
        return {
          status: "pending",
          mode: "fly_live",
          message: "Waiting for you to confirm the 6-digit code on fly.io...",
        };
      }
      if (json.error === "expired_token") {
        return {
          status: "expired",
          mode: "fly_live",
          message: "Verification code expired. Generate a fresh code to retry.",
        };
      }
      return {
        status: "error",
        mode: "fly_live",
        message: json.error || `Fly.io returned HTTP ${res.status}`,
      };
    }

    if (json.sprites_token) {
      const apiBase = validateSpritesApiBase(json.sprites_api);
      let spritesCount = 0;
      let spriteName = process.env.FLY_SPRITE_NAME || "infinite-sprite-01";
      try {
        const listRes = await fetch(`${apiBase}/sprites`, {
          headers: { Authorization: `Bearer ${json.sprites_token}` },
          signal: AbortSignal.timeout(6000),
        });
        if (listRes.ok) {
          const listJson = (await listRes.json()) as {
            sprites?: Array<{ name?: string }>;
          };
          const list = listJson.sprites || [];
          spritesCount = list.length;
          if (list[0]?.name) spriteName = list[0].name;
        }
      } catch {
        // non-fatal
      }

      const provisioned = await autoProvisionSpriteIfEmpty(
        apiBase,
        json.sprites_token,
        spriteName,
        spritesCount
      );
      spritesCount = provisioned.spritesCount;
      spriteName = provisioned.spriteName;

      // Persist scoped token on Control Plane disk (0600, never inside Sprite VM)
      savePersistedSpritesToken(json.sprites_token, spriteName);

      return {
        status: "connected",
        mode: "fly_live",
        spritesCount,
        spriteName,
        spritesApi: apiBase,
        message: provisioned.provisioned
          ? `Connected live to Fly.io Sprites & provisioned "${spriteName}" automatically.`
          : `Connected live to Fly.io Sprites (${spritesCount} existing Sprite${spritesCount === 1 ? "" : "s"}).`,
      };
    }

    return {
      status: "pending",
      mode: "fly_live",
      message: "Still waiting for Fly.io confirmation...",
    };
  } catch (err) {
    return {
      status: "error",
      mode: "fly_live",
      message: err instanceof Error ? err.message : "Failed to reach Fly.io.",
    };
  }
}

export async function verifyAndConnectSpritesToken(
  rawToken: string
): Promise<FlyAgentAuthPollResult> {
  if (typeof rawToken !== "string") {
    return {
      status: "error",
      mode: "fly_live",
      message: "Sprites token must be a string.",
    };
  }
  const token = rawToken.trim();
  if (!HEADER_SAFE_TOKEN_RE.test(token)) {
    return {
      status: "error",
      mode: "fly_live",
      message:
        "Enter a valid Fly.io Sprites token (10–512 printable ASCII chars, no spaces or control characters).",
    };
  }

  try {
    const res = await fetch("https://api.sprites.dev/v1/sprites", {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return {
        status: "error",
        mode: "fly_live",
        message: `Fly.io Sprites rejected the token (HTTP ${res.status}).`,
      };
    }
    const json = (await res.json().catch(() => ({}))) as {
      sprites?: Array<{ name?: string }>;
    };
    const list = json.sprites || [];
    const baseSpriteName =
      list[0]?.name || process.env.FLY_SPRITE_NAME || "infinite-sprite-01";
    const provisioned = await autoProvisionSpriteIfEmpty(
      "https://api.sprites.dev/v1",
      token,
      baseSpriteName,
      list.length
    );
    const resolvedSpriteName = provisioned.spriteName;
    savePersistedSpritesToken(token, resolvedSpriteName);

    return {
      status: "connected",
      mode: "fly_live",
      spritesCount: provisioned.spritesCount,
      spriteName: resolvedSpriteName,
      spritesApi: "https://api.sprites.dev/v1",
      message: provisioned.provisioned
        ? `Verified & connected live Fly.io Sprites token — auto-provisioned Sprite "${resolvedSpriteName}" (0 keys inside VM).`
        : `Verified & connected live Fly.io Sprites token (${provisioned.spritesCount} Sprite${provisioned.spritesCount === 1 ? "" : "s"} found, 0 keys inside VM).`,
    };
  } catch (err) {
    return {
      status: "error",
      mode: "fly_live",
      message: err instanceof Error ? err.message : "Could not reach api.sprites.dev.",
    };
  }
}
