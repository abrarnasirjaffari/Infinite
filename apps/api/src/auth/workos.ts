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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(__dirname, "../../../..");
const PERMISSIONS_STATE_PATH = path.join(
  WORKSPACE_ROOT,
  ".infinite",
  "permissions.json"
);

const SESSION_COOKIE = "infinite_wos_session";
const PKCE_TTL_MS = 10 * 60 * 1000;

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

let permissionRules: ScopedPermissionRule[] = defaultPermissions.map((p) => ({
  ...p,
}));
let permissionsVersion = 1;

function loadPersistedPermissions() {
  try {
    if (!fs.existsSync(PERMISSIONS_STATE_PATH)) return;
    const raw = fs.readFileSync(PERMISSIONS_STATE_PATH, "utf8");
    const parsed = JSON.parse(raw) as {
      version?: number;
      modes?: Record<string, PermissionMode>;
    };
    if (parsed?.modes && typeof parsed.modes === "object") {
      for (const rule of permissionRules) {
        const saved = parsed.modes[rule.id];
        if (saved === "allowed" || saved === "ask_first" || saved === "off") {
          rule.mode = saved;
        }
      }
    }
    if (typeof parsed?.version === "number" && Number.isFinite(parsed.version)) {
      permissionsVersion = Math.max(1, Math.floor(parsed.version));
    }
  } catch {
    // ignore corrupt permissions cache; fall back to safe defaults
  }
}

function persistPermissionsAtomic() {
  try {
    const dir = path.dirname(PERMISSIONS_STATE_PATH);
    fs.mkdirSync(dir, { recursive: true });
    const modes: Record<string, PermissionMode> = {};
    for (const rule of permissionRules) {
      modes[rule.id] = rule.mode;
    }
    const tmp = `${PERMISSIONS_STATE_PATH}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({ version: permissionsVersion, modes }, null, 2),
      "utf8"
    );
    fs.renameSync(tmp, PERMISSIONS_STATE_PATH);
  } catch {
    // non-fatal on read-only fs
  }
}

loadPersistedPermissions();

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
  const redirectUri = (
    process.env.WORKOS_REDIRECT_URI || "http://localhost:3001/auth/callback"
  ).trim();
  const webappUrl = (
    process.env.NEXT_PUBLIC_WEBAPP_URL || "http://localhost:3001"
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
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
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
    ) as { user?: WorkOSUser; exp?: number };
    if (!parsed.user || (parsed.exp && Date.now() > parsed.exp)) return null;
    return parsed.user;
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie || "";
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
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
  return permissionRules.map((p) => ({ ...p }));
}

export function getPermissionsVersion(): number {
  return permissionsVersion;
}

export function updatePermissionMode(
  id: string,
  mode: PermissionMode
): { rule: ScopedPermissionRule; version: number } | null {
  const rule = permissionRules.find((p) => p.id === id);
  if (!rule) return null;
  rule.mode = mode;
  permissionsVersion += 1;
  persistPermissionsAtomic();
  return { rule: { ...rule }, version: permissionsVersion };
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

export async function createWorkOSLoginUrl(returnTo?: string): Promise<{
  url: string;
  state: string;
}> {
  pruneExpiredPkce();
  const cfg = getWorkOSConfig();
  const workos = getWorkOSClient();

  const { url, state, codeVerifier } =
    await workos.userManagement.getAuthorizationUrlWithPKCE({
      provider: "authkit",
      clientId: cfg.clientId,
      redirectUri: cfg.redirectUri,
    });

  pendingPkce.set(state, {
    codeVerifier,
    returnTo: returnTo || cfg.webappUrl,
    createdAt: Date.now(),
  });

  return { url, state };
}

export async function completeWorkOSCallback(
  req: Request,
  res: Response
): Promise<{ user: WorkOSUser; returnTo: string }> {
  const cfg = getWorkOSConfig();
  const workos = getWorkOSClient();

  const code = String(req.query.code || "").trim();
  const state = String(req.query.state || "").trim();
  if (!code) {
    throw new Error("Missing WorkOS authorization code.");
  }

  const pkceEntry = state ? pendingPkce.get(state) : undefined;
  if (state) pendingPkce.delete(state);

  const authRes = await workos.userManagement.authenticateWithCode({
    code,
    clientId: cfg.clientId,
    ...(pkceEntry?.codeVerifier ? { codeVerifier: pkceEntry.codeVerifier } : {}),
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
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  return {
    user,
    returnTo: pkceEntry?.returnTo || cfg.webappUrl,
  };
}

export function clearWorkOSSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { path: "/" });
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
