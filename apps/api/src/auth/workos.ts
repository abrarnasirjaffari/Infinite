import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Request, Response } from "express";
import { WorkOS } from "@workos-inc/node";
import type {
  PermissionMode,
  ScopedPermissionRule,
  WorkOSAuthSession,
  WorkOSRole,
  WorkOSUser,
} from "@infinite/shared";
import {
  canCurrentScopeInheritServerEnv,
  getCurrentUserScope,
  getUserScopeHash,
} from "../workers/modelConfig.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(__dirname, "../../../..");
const PERMISSIONS_STATE_PATH = path.join(
  WORKSPACE_ROOT,
  ".infinite",
  "permissions.json"
);

const SESSION_COOKIE = "infinite_wos_session";
const PKCE_COOKIE = "infinite_wos_pkce";
const PKCE_TTL_MS = 30 * 60 * 1000;
const VALID_ROLES = new Set<WorkOSRole>(["viewer", "operator", "owner"]);
const SESSION_EPOCH_PATH = path.join(
  WORKSPACE_ROOT,
  ".infinite",
  "session-epoch.json"
);
// Bumped to 2 for multi-tenant isolation rollout — invalidates all legacy cookies immediately.
const MIN_SESSION_EPOCH = 2;

let activeSessionEpoch = MIN_SESSION_EPOCH;

function loadSessionEpoch(): number {
  const envEpoch = Number(process.env.WORKOS_SESSION_EPOCH || "");
  let epoch =
    Number.isFinite(envEpoch) && envEpoch >= MIN_SESSION_EPOCH
      ? Math.floor(envEpoch)
      : MIN_SESSION_EPOCH;
  try {
    if (fs.existsSync(SESSION_EPOCH_PATH)) {
      const parsed = JSON.parse(
        fs.readFileSync(SESSION_EPOCH_PATH, "utf8")
      ) as { epoch?: unknown };
      if (
        typeof parsed?.epoch === "number" &&
        Number.isFinite(parsed.epoch) &&
        parsed.epoch > epoch
      ) {
        epoch = Math.floor(parsed.epoch);
      }
    }
  } catch {
    // ignore corrupt epoch file
  }
  activeSessionEpoch = epoch;
  return epoch;
}

export function getActiveSessionEpoch(): number {
  return activeSessionEpoch;
}

export function revokeAllWorkOSSessions(): { epoch: number; revokedAt: string } {
  activeSessionEpoch += 1;
  const revokedAt = new Date().toISOString();
  try {
    fs.mkdirSync(path.dirname(SESSION_EPOCH_PATH), { recursive: true });
    const tmp = `${SESSION_EPOCH_PATH}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({ epoch: activeSessionEpoch, revokedAt }, null, 2),
      "utf8"
    );
    fs.renameSync(tmp, SESSION_EPOCH_PATH);
  } catch {
    // non-fatal on read-only fs
  }
  return { epoch: activeSessionEpoch, revokedAt };
}

loadSessionEpoch();

export class WorkOSAuthError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "WorkOSAuthError";
    this.status = status;
  }
}

export function getAllowedRedirectOrigins(): Set<string> {
  const origins = new Set<string>([
    "http://localhost:3000",
    "http://localhost:3001",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:3001",
    "https://infiniteagent.site",
    "https://app.infiniteagent.site",
  ]);
  for (const envUrl of [
    process.env.NEXT_PUBLIC_WEBAPP_URL,
    process.env.NEXT_PUBLIC_WEBSITE_URL,
    ...(process.env.CORS_ALLOWED_ORIGINS || "").split(","),
  ]) {
    if (!envUrl?.trim()) continue;
    try {
      const parsed = new URL(envUrl.trim());
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        origins.add(parsed.origin);
      }
    } catch {
      // ignore malformed env URL
    }
  }
  return origins;
}

export function sanitizeReturnToUrl(
  raw: string | undefined,
  defaultUrl: string
): string {
  if (!raw || !raw.trim()) return defaultUrl;
  const trimmed = raw.trim();
  if (trimmed.startsWith("//") || trimmed.includes("\\")) {
    throw new WorkOSAuthError("Blocked untrusted returnTo redirect URL.", 400);
  }
  // Allow safe relative paths on the webapp
  if (trimmed.startsWith("/")) {
    const base = new URL(defaultUrl);
    return new URL(trimmed, base.origin).toString();
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new WorkOSAuthError("Invalid returnTo redirect URL.", 400);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new WorkOSAuthError(
      "Blocked unsafe returnTo protocol (only http/https allowed).",
      400
    );
  }
  if (parsed.username || parsed.password) {
    throw new WorkOSAuthError("Blocked credentialed returnTo redirect URL.", 400);
  }
  const allowed = getAllowedRedirectOrigins();
  if (!allowed.has(parsed.origin)) {
    throw new WorkOSAuthError(
      `Blocked open redirect to untrusted origin "${parsed.origin}".`,
      400
    );
  }
  return parsed.toString();
}

interface PendingPkceEntry {
  codeVerifier: string;
  returnTo: string;
  createdAt: number;
}

const pendingPkce = new Map<string, PendingPkceEntry>();

const defaultPermissions: ScopedPermissionRule[] = [
  {
    id: "perm_sprite_edit",
    tool: "sprite.read_edit",
    label: "Read & edit code on Sprite",
    description: "Safe workspace edits inside the isolated Fly.io Sprite sandbox.",
    risk: "low",
    mode: "allowed",
    requiresRole: "operator",
  },
  {
    id: "perm_github_pr",
    tool: "github.draft_pr",
    label: "Open Draft PR as infinite[bot]",
    description: "1-hour repo-scoped bot token; self-merge is always blocked.",
    risk: "medium",
    mode: "allowed",
    requiresRole: "operator",
  },
  {
    id: "perm_fly_deploy",
    tool: "fly.deploy",
    label: "Publish live to Fly.io",
    description: "Snapshots Sprite first and requires Approval Firewall sign-off.",
    risk: "high",
    mode: "ask_first",
    requiresRole: "owner",
  },
  {
    id: "perm_email_send",
    tool: "email.send",
    label: "Send outbound email (AgentMail)",
    description: "Reading mail is allowed (OTPs hidden); sending pauses for approval.",
    risk: "high",
    mode: "ask_first",
    requiresRole: "owner",
  },
  {
    id: "perm_social_post",
    tool: "social.post_x",
    label: "Post to X / social handle",
    description: "CMO drafts freely; Approval Firewall shows exact post preview first.",
    risk: "high",
    mode: "ask_first",
    requiresRole: "owner",
  },
  {
    id: "perm_billing_spend",
    tool: "billing.spend",
    label: "Spend above soft warning (80%)",
    description: "Alerts at 80% budget and hard-stops execution at 100% cap.",
    risk: "high",
    mode: "ask_first",
    requiresRole: "owner",
  },
  {
    id: "perm_destructive",
    tool: "destructive.delete",
    label: "Delete repos, branches, or prod data",
    description: "Blocked by default — agent cannot perform destructive deletes.",
    risk: "high",
    mode: "off",
    requiresRole: "owner",
  },
];

const USERS_STATE_DIR = path.join(WORKSPACE_ROOT, ".infinite", "users");

interface ScopedPermissionsState {
  rules: ScopedPermissionRule[];
  version: number;
}

const permissionsByScope = new Map<string, ScopedPermissionsState>();

function getScopedPermissionsFilePath(scopeKey: string): string {
  if (scopeKey === "default") return PERMISSIONS_STATE_PATH;
  return path.join(USERS_STATE_DIR, scopeKey, "permissions.json");
}

function getPermissionsScopeKey(): string {
  const scope = getCurrentUserScope();
  if (scope === "anonymous") return "anonymous";
  if (canCurrentScopeInheritServerEnv()) return "default";
  return getUserScopeHash(scope);
}

function getOrLoadScopedPermissions(): ScopedPermissionsState {
  const scopeKey = getPermissionsScopeKey();
  if (scopeKey === "anonymous") {
    return {
      rules: defaultPermissions.map((p) => ({ ...p })),
      version: 1,
    };
  }
  const existing = permissionsByScope.get(scopeKey);
  if (existing) return existing;

  const state: ScopedPermissionsState = {
    rules: defaultPermissions.map((p) => ({ ...p })),
    version: 1,
  };
  const filePath = getScopedPermissionsFilePath(scopeKey);
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw) as {
        version?: number;
        modes?: Record<string, PermissionMode>;
      };
      if (parsed?.modes && typeof parsed.modes === "object") {
        for (const rule of state.rules) {
          const saved = parsed.modes[rule.id];
          if (saved === "allowed" || saved === "ask_first" || saved === "off") {
            rule.mode = saved;
          }
        }
      }
      if (typeof parsed?.version === "number" && Number.isFinite(parsed.version)) {
        state.version = Math.max(1, Math.floor(parsed.version));
      }
    }
  } catch {
    // ignore corrupt permissions cache; fall back to safe defaults
  }
  permissionsByScope.set(scopeKey, state);
  return state;
}

function persistScopedPermissionsAtomic(
  scopeKey: string,
  state: ScopedPermissionsState
) {
  if (scopeKey === "anonymous") return;
  try {
    const filePath = getScopedPermissionsFilePath(scopeKey);
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const modes: Record<string, PermissionMode> = {};
    for (const rule of state.rules) {
      modes[rule.id] = rule.mode;
    }
    const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({ version: state.version, modes }, null, 2),
      "utf8"
    );
    fs.renameSync(tmp, filePath);
  } catch {
    // non-fatal on read-only fs
  }
}

const devFallbackUser: WorkOSUser = {
  id: "user_local_owner",
  email: "abrar@infinite.dev",
  firstName: "Abrar",
  lastName: "Jaffari",
  role: "owner",
};

function getWorkOSConfig() {
  const apiKey = (process.env.WORKOS_API_KEY || "").trim();
  const clientId = (process.env.WORKOS_CLIENT_ID || "").trim();
  const webappUrl = (
    process.env.NEXT_PUBLIC_WEBAPP_URL || "http://localhost:3001"
  )
    .trim()
    .replace(/\/+$/, "");
  const redirectUri = (
    process.env.WORKOS_REDIRECT_URI || `${webappUrl}/auth/callback`
  ).trim();
  const cookieSecret = (
    process.env.WORKOS_COOKIE_PASSWORD ||
    process.env.WORKOS_API_KEY ||
    "infinite-dev-cookie-secret-change-in-prod-32chars"
  ).trim();

  return {
    apiKey,
    clientId,
    redirectUri,
    webappUrl,
    cookieSecret,
    configured: Boolean(apiKey && clientId),
  };
}

function getWorkOSClient(): WorkOS {
  const cfg = getWorkOSConfig();
  if (!cfg.configured) {
    throw new Error(
      "WORKOS_API_KEY and WORKOS_CLIENT_ID must be set in .env for live WorkOS AuthKit."
    );
  }
  return new WorkOS(cfg.apiKey, { clientId: cfg.clientId });
}

function signSessionPayload(user: WorkOSUser, secret: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      user,
      epoch: activeSessionEpoch,
      iat: Date.now(),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifySessionToken(
  token: string,
  secret: string
): WorkOSUser | null {
  if (!token || token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { user?: Partial<WorkOSUser>; exp?: unknown; epoch?: unknown };
    if (typeof parsed.exp !== "number" || !Number.isFinite(parsed.exp)) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    if (
      typeof parsed.epoch !== "number" ||
      parsed.epoch < activeSessionEpoch
    ) {
      return null;
    }
    const u = parsed.user;
    if (
      !u ||
      typeof u.id !== "string" ||
      !u.id ||
      typeof u.email !== "string" ||
      !u.email ||
      typeof u.firstName !== "string" ||
      typeof u.lastName !== "string" ||
      typeof u.role !== "string" ||
      !VALID_ROLES.has(u.role as WorkOSRole)
    ) {
      return null;
    }
    return {
      id: u.id,
      email: u.email,
      firstName: u.firstName,
      lastName: u.lastName,
      role: u.role as WorkOSRole,
      organizationId:
        typeof u.organizationId === "string" ? u.organizationId : undefined,
      profilePictureUrl:
        typeof u.profilePictureUrl === "string"
          ? u.profilePictureUrl
          : undefined,
    };
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie || "";
  if (!header || header.length > 16384) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function pruneExpiredPkce() {
  const cutoff = Date.now() - PKCE_TTL_MS;
  for (const [state, entry] of pendingPkce.entries()) {
    if (entry.createdAt < cutoff) pendingPkce.delete(state);
  }
}

export function getPermissions(): ScopedPermissionRule[] {
  return getOrLoadScopedPermissions().rules.map((p) => ({ ...p }));
}

export function getPermissionsVersion(): number {
  return getOrLoadScopedPermissions().version;
}

export function updatePermissionMode(
  id: string,
  mode: PermissionMode
): { rule: ScopedPermissionRule; version: number } | null {
  const scopeKey = getPermissionsScopeKey();
  if (scopeKey === "anonymous") return null;
  const state = getOrLoadScopedPermissions();
  const rule = state.rules.find((p) => p.id === id);
  if (!rule) return null;
  rule.mode = mode;
  state.version += 1;
  persistScopedPermissionsAtomic(scopeKey, state);
  return { rule: { ...rule }, version: state.version };
}

export function roleAllows(
  actualRole: WorkOSRole,
  requiredRole: WorkOSRole
): boolean {
  const rank: Record<WorkOSRole, number> = {
    viewer: 1,
    operator: 2,
    owner: 3,
  };
  return rank[actualRole] >= rank[requiredRole];
}

export function getAuthSessionFromRequest(req: Request): WorkOSAuthSession {
  const cfg = getWorkOSConfig();
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE];

  if (rawToken) {
    const verifiedUser = verifySessionToken(rawToken, cfg.cookieSecret);
    if (verifiedUser) {
      return {
        authenticated: true,
        workosConfigured: cfg.configured,
        mode: cfg.configured ? "workos_live" : "local_dev",
        user: verifiedUser,
        permissions: getPermissions(),
        redirectUri: cfg.redirectUri,
      };
    }
  }

  if (!cfg.configured) {
    return {
      authenticated: true,
      workosConfigured: false,
      mode: "local_dev",
      user: devFallbackUser,
      permissions: getPermissions(),
      redirectUri: cfg.redirectUri,
    };
  }

  return {
    authenticated: false,
    workosConfigured: true,
    mode: "workos_live",
    user: null,
    permissions: getPermissions(),
    redirectUri: cfg.redirectUri,
  };
}

export function requireOwnerRole(
  req: Request,
  actionDescription: string
): { ok: true; session: WorkOSAuthSession } | { ok: false; status: number; error: string } {
  const session = getAuthSessionFromRequest(req);
  const strictAuthRequired =
    process.env.REQUIRE_WORKOS_AUTH === "true" ||
    process.env.NODE_ENV === "production";

  if (session.user && !roleAllows(session.user.role, "owner")) {
    return {
      ok: false,
      status: 403,
      error: `WorkOS Owner role is required to ${actionDescription} (current role: ${session.user.role}).`,
    };
  }
  if (!session.user && session.workosConfigured && strictAuthRequired) {
    return {
      ok: false,
      status: 401,
      error: `Sign in with WorkOS Owner account to ${actionDescription}.`,
    };
  }
  return { ok: true, session };
}

function signPkcePayload(
  entry: { state: string; codeVerifier: string; returnTo: string },
  secret: string
): string {
  const payload = Buffer.from(
    JSON.stringify({
      ...entry,
      exp: Date.now() + PKCE_TTL_MS,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`pkce:${payload}`)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifyPkceCookie(
  token: string | undefined,
  expectedState: string,
  secret: string
): PendingPkceEntry | null {
  if (!token || token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`pkce:${payload}`)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as {
      state?: unknown;
      codeVerifier?: unknown;
      returnTo?: unknown;
      exp?: unknown;
    };
    if (
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp) ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    if (
      typeof parsed.state !== "string" ||
      parsed.state !== expectedState ||
      typeof parsed.codeVerifier !== "string" ||
      !parsed.codeVerifier ||
      typeof parsed.returnTo !== "string"
    ) {
      return null;
    }
    return {
      codeVerifier: parsed.codeVerifier,
      returnTo: parsed.returnTo,
      createdAt: parsed.exp - PKCE_TTL_MS,
    };
  } catch {
    return null;
  }
}

export async function createWorkOSLoginUrl(
  returnTo?: string,
  options?: {
    loginHint?: string;
    screenHint?: "sign-in" | "sign-up";
  },
  res?: Response
): Promise<{
  url: string;
  state: string;
}> {
  pruneExpiredPkce();
  const cfg = getWorkOSConfig();
  const safeReturnTo = sanitizeReturnToUrl(returnTo, cfg.webappUrl);
  const workos = getWorkOSClient();

  const cleanLoginHint =
    typeof options?.loginHint === "string" && options.loginHint.trim().includes("@")
      ? options.loginHint.trim().slice(0, 254)
      : undefined;
  const screenHint =
    options?.screenHint === "sign-in" || options?.screenHint === "sign-up"
      ? options.screenHint
      : undefined;

  const { url, state, codeVerifier } =
    await workos.userManagement.getAuthorizationUrlWithPKCE({
      provider: "authkit",
      clientId: cfg.clientId,
      redirectUri: cfg.redirectUri,
      ...(cleanLoginHint ? { loginHint: cleanLoginHint } : {}),
      ...(screenHint ? { screenHint } : {}),
    });

  pendingPkce.set(state, {
    codeVerifier,
    returnTo: safeReturnTo,
    createdAt: Date.now(),
  });

  if (res) {
    const signedPkce = signPkcePayload(
      { state, codeVerifier, returnTo: safeReturnTo },
      cfg.cookieSecret
    );
    res.cookie(PKCE_COOKIE, signedPkce, {
      ...getSessionCookieOptions(),
      maxAge: PKCE_TTL_MS,
    });
  }

  return { url, state };
}

function getSessionCookieDomain(): string | undefined {
  const explicit = (process.env.WORKOS_COOKIE_DOMAIN || "").trim();
  if (explicit) return explicit;
  const webappUrl = (process.env.NEXT_PUBLIC_WEBAPP_URL || "").trim();
  if (!webappUrl) return undefined;
  try {
    const parsed = new URL(webappUrl);
    if (parsed.protocol !== "https:") return undefined;
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      return undefined;
    }
    const parts = host.split(".").filter(Boolean);
    if (parts.length >= 2) {
      return `.${parts.slice(-2).join(".")}`;
    }
  } catch {
    // ignore malformed URL
  }
  return undefined;
}

function getSessionCookieOptions() {
  const isProd = process.env.NODE_ENV === "production";
  const domain = isProd ? getSessionCookieDomain() : undefined;
  return {
    httpOnly: true,
    sameSite: (isProd ? (domain ? "lax" : "none") : "lax") as "none" | "lax",
    secure: isProd,
    path: "/",
    ...(domain ? { domain } : {}),
  };
}

export async function completeWorkOSCallback(
  req: Request,
  res: Response
): Promise<{ user: WorkOSUser; returnTo: string }> {
  pruneExpiredPkce();
  const cfg = getWorkOSConfig();
  const workos = getWorkOSClient();

  const code = typeof req.query.code === "string" ? req.query.code.trim() : "";
  const state =
    typeof req.query.state === "string" ? req.query.state.trim() : "";
  if (!code) {
    throw new WorkOSAuthError("Missing WorkOS authorization code.", 400);
  }
  if (!state) {
    throw new WorkOSAuthError(
      "Missing OAuth state parameter (CSRF check failed).",
      400
    );
  }

  const cookies = parseCookies(req);
  let pkceEntry = pendingPkce.get(state);
  if (!pkceEntry || Date.now() - pkceEntry.createdAt > PKCE_TTL_MS) {
    pendingPkce.delete(state);
    pkceEntry =
      verifyPkceCookie(cookies[PKCE_COOKIE], state, cfg.cookieSecret) ??
      undefined;
  }
  if (!pkceEntry) {
    res.clearCookie(PKCE_COOKIE, getSessionCookieOptions());
    throw new WorkOSAuthError(
      "Invalid or expired OAuth state parameter (CSRF check failed).",
      400
    );
  }
  pendingPkce.delete(state);
  res.clearCookie(PKCE_COOKIE, getSessionCookieOptions());

  const authRes = await workos.userManagement.authenticateWithCode({
    code,
    clientId: cfg.clientId,
    codeVerifier: pkceEntry.codeVerifier,
  });

  const wosUser = authRes.user;
  const user: WorkOSUser = {
    id: wosUser.id,
    email: wosUser.email,
    firstName: wosUser.firstName || wosUser.email.split("@")[0] || "User",
    lastName: wosUser.lastName || "",
    role: "owner",
    organizationId: authRes.organizationId,
    profilePictureUrl: wosUser.profilePictureUrl || undefined,
  };

  const signed = signSessionPayload(user, cfg.cookieSecret);
  res.cookie(SESSION_COOKIE, signed, {
    ...getSessionCookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  return {
    user,
    returnTo: sanitizeReturnToUrl(pkceEntry.returnTo, cfg.webappUrl),
  };
}

export function hasStaleSessionCookie(req: Request): boolean {
  const cfg = getWorkOSConfig();
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE];
  if (!rawToken) return false;
  return verifySessionToken(rawToken, cfg.cookieSecret) === null;
}

export function clearWorkOSSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, getSessionCookieOptions());
}

export async function verifyWorkOSCredentials(): Promise<{
  ok: boolean;
  configured: boolean;
  clientId?: string;
  redirectUri: string;
  userCount?: number;
  organizationCount?: number;
  authUrlPreview?: string;
  error?: string;
}> {
  const cfg = getWorkOSConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      configured: false,
      redirectUri: cfg.redirectUri,
      error: "WORKOS_API_KEY and WORKOS_CLIENT_ID are not set in .env",
    };
  }

  try {
    const workos = getWorkOSClient();
    const [users, orgs, pkce] = await Promise.all([
      workos.userManagement.listUsers({ limit: 5 }),
      workos.organizations.listOrganizations({ limit: 5 }),
      workos.userManagement.getAuthorizationUrlWithPKCE({
        provider: "authkit",
        clientId: cfg.clientId,
        redirectUri: cfg.redirectUri,
      }),
    ]);

    return {
      ok: true,
      configured: true,
      clientId: cfg.clientId,
      redirectUri: cfg.redirectUri,
      userCount: users.data.length,
      organizationCount: orgs.data.length,
      authUrlPreview: pkce.url.split("?")[0],
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      clientId: cfg.clientId,
      redirectUri: cfg.redirectUri,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
