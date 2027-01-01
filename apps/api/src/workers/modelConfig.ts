import { AsyncLocalStorage } from "node:async_hooks";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  AgentAdapterConfig,
  AgentModelSettings,
  CoreBrainConfig,
  CoreBrainProvider,
  ExecutiveRole,
  RoleDefaultAssignment,
  ThinkingEffort,
  WorkerCliEngine,
} from "@infinite/shared";
import { ALL_WORKER_ENGINES, isValidWorkerCliEngine } from "../sprites/agentInstaller.js";
import { spriteRuntime } from "../sprites/service.js";
import { resolveProviderMetaSync } from "../planner/providerCatalog.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_STATE_DIR = path.resolve(__dirname, "../../../../.infinite");
const USERS_STATE_DIR = path.join(LOCAL_STATE_DIR, "users");
const CONFIG_PATH = path.join(LOCAL_STATE_DIR, "agent-models.json");
const SECRET_PATH = path.join(LOCAL_STATE_DIR, "core-brain-secret.json");

export interface UserScopeContext {
  scopeId: string;
  email?: string;
}

const userScopeStorage = new AsyncLocalStorage<UserScopeContext>();

function getConfiguredOwnerEmails(): Set<string> {
  const raw = [
    process.env.INFINITE_OWNER_EMAILS || "",
    process.env.WORKOS_OWNER_EMAILS || "",
    process.env.INFINITE_OWNER_EMAIL || "",
  ]
    .join(",")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return new Set(raw);
}

export function runWithUserScope<T>(
  userScopeId: string | undefined,
  fn: () => T,
  options?: { email?: string }
): T {
  const clean = (userScopeId || "default").trim() || "default";
  const email = options?.email?.trim().toLowerCase() || undefined;
  return userScopeStorage.run({ scopeId: clean, email }, fn);
}

export function getCurrentUserScope(): string {
  return userScopeStorage.getStore()?.scopeId || "default";
}

export function getCurrentUserScopeContext(): UserScopeContext {
  return userScopeStorage.getStore() || { scopeId: "default" };
}

/**
 * Strictly controls whether the active request scope may inherit server-level
 * process.env secrets (GEMINI_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY,
 * SPRITES_TOKEN, etc.) and legacy "default" workspace data.
 *
 * - "default" (local dev / CLI scripts when WorkOS is not enabled): allowed
 * - "anonymous" (unauthenticated request when WorkOS IS enabled): NEVER allowed
 * - Authenticated WorkOS user: ONLY allowed if their email is explicitly listed
 *   in INFINITE_OWNER_EMAILS / WORKOS_OWNER_EMAILS. Every other user starts
 *   100% isolated and must supply their own API keys & Fly.io Sprite token.
 */
export function canScopeInheritServerEnv(ctx?: UserScopeContext): boolean {
  const active = ctx || getCurrentUserScopeContext();
  if (active.scopeId === "default") return true;
  if (active.scopeId === "anonymous") return false;
  const ownerEmails = getConfiguredOwnerEmails();
  if (ownerEmails.size === 0) return false;
  if (active.email && ownerEmails.has(active.email.toLowerCase())) {
    return true;
  }
  if (active.scopeId.startsWith("email:")) {
    const scopeEmail = active.scopeId.slice("email:".length).toLowerCase();
    if (ownerEmails.has(scopeEmail)) return true;
  }
  return false;
}

export function canCurrentScopeInheritServerEnv(): boolean {
  return canScopeInheritServerEnv(getCurrentUserScopeContext());
}

export function getUserScopeHash(scopeId = getCurrentUserScope()): string {
  return crypto.createHash("sha256").update(scopeId).digest("hex").slice(0, 24);
}

function getScopedPaths(scopeId = getCurrentUserScope()): {
  isDefault: boolean;
  isAnonymous: boolean;
  scopeKey: string;
  configPath: string;
  secretPath: string;
} {
  if (scopeId === "anonymous") {
    const dir = path.join(USERS_STATE_DIR, "_anonymous_readonly");
    return {
      isDefault: false,
      isAnonymous: true,
      scopeKey: "anonymous",
      configPath: path.join(dir, "agent-models.json"),
      secretPath: path.join(dir, "core-brain-secret.json"),
    };
  }
  if (!scopeId || scopeId === "default") {
    return {
      isDefault: true,
      isAnonymous: false,
      scopeKey: "default",
      configPath: CONFIG_PATH,
      secretPath: SECRET_PATH,
    };
  }
  const hash = getUserScopeHash(scopeId);
  const dir = path.join(USERS_STATE_DIR, hash);
  return {
    isDefault: false,
    isAnonymous: false,
    scopeKey: hash,
    configPath: path.join(dir, "agent-models.json"),
    secretPath: path.join(dir, "core-brain-secret.json"),
  };
}

const SAFE_MODEL_ID_RE = /^[a-zA-Z0-9._:/-]{1,160}$/;
const SAFE_PROVIDER_ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const VALID_EFFORTS: ReadonlySet<ThinkingEffort> = new Set([
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
]);
const VALID_ROLES: ExecutiveRole[] = ["CEO", "CTO", "CFO", "CMO"];

export const CURATED_CORE_BRAIN_MODELS: Record<string, string[]> = {
  gemini: [
    "gemini-4-neon",
    "gemini-helium",
    "gemini-4-hydrogen",
    "gemini-2.5-pro",
    "gemini-2.5-flash",
  ],
  anthropic: [
    "claude-opus-4-5",
    "claude-sonnet-4-5",
    "claude-haiku-4-5",
  ],
  openai: ["gpt-5.2", "gpt-5-mini", "o4-mini"],
  moonshotai: ["kimi-k2.5", "kimi-k2-0905-preview", "kimi-k2-thinking"],
  deepseek: ["deepseek-chat", "deepseek-reasoner"],
  openrouter: [
    "anthropic/claude-sonnet-4.5",
    "openai/gpt-5.2",
    "moonshotai/kimi-k2.5",
  ],
  groq: ["llama-3.3-70b-versatile", "qwen/qwen3-32b"],
  xai: ["grok-4", "grok-3-mini"],
  mistral: ["mistral-large-latest", "codestral-latest"],
};

export const CURATED_ENGINE_MODELS: Record<WorkerCliEngine, string[]> = {
  "claude-code": [
    "claude-opus-4-5",
    "claude-sonnet-4-5",
    "claude-haiku-4-5",
    "claude-3-7-sonnet-latest",
  ],
  opencode: [
    "anthropic/claude-sonnet-4-5",
    "anthropic/claude-opus-4-5",
    "openai/gpt-5.2",
    "google/gemini-2.5-pro",
    "google/gemini-2.5-flash",
  ],
  codex: ["gpt-5.2-codex", "gpt-5.2", "o4-mini", "o3"],
  antigravity: [
    "gemini-4-neon",
    "gemini-helium",
    "gemini-2.5-pro",
    "claude-sonnet-4-5",
  ],
  cursor: [
    "claude-4-sonnet",
    "claude-4-opus",
    "gpt-5.2",
    "gemini-2.5-pro",
  ],
  openclaw: [
    "claude-sonnet-4-5",
    "gpt-5-mini",
    "gemini-2.5-flash",
  ],
  hermes: [
    "nous/hermes-4-405b",
    "nous/hermes-4-70b",
    "claude-sonnet-4-5",
    "gemini-2.5-pro",
  ],
  gemini: [
    "gemini-helium",
    "gemini-4-neon",
    "gemini-4-hydrogen",
    "gemini-2.5-pro",
    "gemini-2.5-flash",
  ],
};

interface CoreBrainSecretFile {
  provider: CoreBrainProvider;
  apiKey: string;
  keysByProvider?: Record<string, string>;
  updatedAt: string;
}

const cachedSettingsByScope = new Map<string, AgentModelSettings>();
const cachedRuntimeApiKeysByScope = new Map<string, Map<string, string>>();
const launchSigningSecret =
  process.env.INFINITE_LAUNCH_SECRET?.trim() ||
  process.env.WORKOS_COOKIE_PASSWORD?.trim() ||
  crypto.randomBytes(32).toString("hex");

export function isValidThinkingEffort(v: unknown): v is ThinkingEffort {
  return typeof v === "string" && VALID_EFFORTS.has(v as ThinkingEffort);
}

export function isValidCoreBrainProvider(v: unknown): v is CoreBrainProvider {
  return typeof v === "string" && SAFE_PROVIDER_ID_RE.test(v.trim());
}

export function sanitizeBaseUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return undefined;
  if (!/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) return undefined;
  return trimmed;
}

export function sanitizeModelId(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || !SAFE_MODEL_ID_RE.test(trimmed)) return undefined;
  return trimmed;
}

function maskApiKey(key: string): string {
  const clean = key.trim();
  if (clean.length <= 8) return "••••";
  return `${clean.slice(0, 4)}…${clean.slice(-4)}`;
}

function readSecretFromDisk(secretPath = getScopedPaths().secretPath): CoreBrainSecretFile | null {
  try {
    if (!fs.existsSync(secretPath)) return null;
    const raw = JSON.parse(fs.readFileSync(secretPath, "utf8")) as Partial<CoreBrainSecretFile>;
    const keysByProvider: Record<string, string> = {};
    if (raw.keysByProvider && typeof raw.keysByProvider === "object") {
      for (const [k, v] of Object.entries(raw.keysByProvider)) {
        if (isValidCoreBrainProvider(k) && typeof v === "string" && v.trim().length > 0) {
          keysByProvider[k.trim().toLowerCase()] = v.trim();
        }
      }
    }
    if (
      isValidCoreBrainProvider(raw.provider) &&
      typeof raw.apiKey === "string" &&
      raw.apiKey.trim().length > 0
    ) {
      const normalizedProvider = raw.provider.trim().toLowerCase();
      if (!keysByProvider[normalizedProvider]) {
        keysByProvider[normalizedProvider] = raw.apiKey.trim();
      }
      return {
        provider: normalizedProvider,
        apiKey: raw.apiKey.trim(),
        keysByProvider,
        updatedAt:
          typeof raw.updatedAt === "string"
            ? raw.updatedAt
            : new Date().toISOString(),
      };
    }
    const firstKeyEntry = Object.entries(keysByProvider)[0];
    if (firstKeyEntry) {
      return {
        provider: firstKeyEntry[0],
        apiKey: firstKeyEntry[1],
        keysByProvider,
        updatedAt:
          typeof raw.updatedAt === "string"
            ? raw.updatedAt
            : new Date().toISOString(),
      };
    }
  } catch {
    // ignore corrupt secret file
  }
  return null;
}

function writeFileAtomic(targetPath: string, content: string, mode?: number): void {
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`;
  try {
    fs.writeFileSync(tmpPath, content, { encoding: "utf8", mode });
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup
    }
    throw err;
  }
}

export function getRuntimeCoreBrainApiKey(provider: CoreBrainProvider = "gemini"): string {
  const normalized = (provider || "gemini").trim().toLowerCase();
  const scoped = getScopedPaths();
  if (scoped.isAnonymous) return "";
  let scopeMap = cachedRuntimeApiKeysByScope.get(scoped.scopeKey);
  if (!scopeMap) {
    scopeMap = new Map<string, string>();
    cachedRuntimeApiKeysByScope.set(scoped.scopeKey, scopeMap);
  }
  const cached = scopeMap.get(normalized);
  if (cached) return cached;

  const fromDisk = readSecretFromDisk(scoped.secretPath);
  if (fromDisk) {
    if (fromDisk.keysByProvider) {
      for (const [k, v] of Object.entries(fromDisk.keysByProvider)) {
        if (v) scopeMap.set(k, v);
      }
    }
    if (fromDisk.provider && fromDisk.apiKey) {
      scopeMap.set(fromDisk.provider, fromDisk.apiKey);
    }
    const matched = scopeMap.get(normalized);
    if (matched) return matched;
  }

  // SECURITY: Never leak server process.env API keys to non-owner users!
  if (!canCurrentScopeInheritServerEnv()) {
    return "";
  }

  const meta = resolveProviderMetaSync(normalized);
  for (const envName of meta.envVars) {
    const val = (process.env[envName] || "").trim();
    if (val) return val;
  }
  if (normalized === "gemini") return (process.env.GEMINI_API_KEY || "").trim();
  if (normalized === "anthropic") return (process.env.ANTHROPIC_API_KEY || "").trim();
  if (normalized === "openai") return (process.env.OPENAI_API_KEY || "").trim();
  return "";
}

function buildDefaultSettings(): AgentModelSettings {
  const now = new Date().toISOString();
  const allowServerEnv = canCurrentScopeInheritServerEnv();
  const envGeminiKey = allowServerEnv ? (process.env.GEMINI_API_KEY || "").trim() : "";
  const scoped = getScopedPaths();
  const diskSecret = scoped.isAnonymous ? null : readSecretFromDisk(scoped.secretPath);
  const activeProvider: CoreBrainProvider = diskSecret?.provider || "gemini";
  const activeKey = diskSecret?.apiKey || (activeProvider === "gemini" ? envGeminiKey : "");

  const adapters = {} as Record<WorkerCliEngine, AgentAdapterConfig>;
  for (const engine of ALL_WORKER_ENGINES) {
    adapters[engine] = {
      engine,
      model: CURATED_ENGINE_MODELS[engine][0],
      thinkingEffort: engine === "claude-code" || engine === "antigravity" ? "high" : "medium",
      detectedModels: [...CURATED_ENGINE_MODELS[engine]],
    };
  }

  const roleDefaults: Record<ExecutiveRole, RoleDefaultAssignment> = {
    CEO: {
      engine: "antigravity",
      model: CURATED_ENGINE_MODELS["antigravity"][0],
      thinkingEffort: "medium",
    },
    CTO: {
      engine: "claude-code",
      model: CURATED_ENGINE_MODELS["claude-code"][0],
      thinkingEffort: "high",
    },
    CFO: {
      engine: "codex",
      model: CURATED_ENGINE_MODELS["codex"][0],
      thinkingEffort: "medium",
    },
    CMO: {
      engine: "opencode",
      model: CURATED_ENGINE_MODELS["opencode"][0],
      thinkingEffort: "medium",
    },
  };

  const meta = resolveProviderMetaSync(activeProvider);
  const coreBrain: CoreBrainConfig = {
    provider: activeProvider,
    model:
      (activeProvider === "gemini" ? process.env.GEMINI_PRIMARY_MODEL?.trim() : "") ||
      CURATED_CORE_BRAIN_MODELS[activeProvider]?.[0] ||
      meta.models[0]?.id ||
      "gemini-4-neon",
    baseUrl: meta.baseUrl,
    thinkingEffort: "medium",
    apiKeyConfigured: activeKey.length > 0,
    apiKeyHint: activeKey.length > 0 ? maskApiKey(activeKey) : undefined,
    keysOutsideSprite: true,
    updatedAt: now,
  };

  return {
    coreBrain,
    adapters,
    roleDefaults,
    updatedAt: now,
  };
}

export function getAgentModelSettings(): AgentModelSettings {
  const scoped = getScopedPaths();
  const cached = cachedSettingsByScope.get(scoped.scopeKey);
  if (cached) return cached;
  const defaults = buildDefaultSettings();
  try {
    if (fs.existsSync(scoped.configPath)) {
      const parsed = JSON.parse(
        fs.readFileSync(scoped.configPath, "utf8")
      ) as Partial<AgentModelSettings>;
      const mergedAdapters = { ...defaults.adapters };
      if (parsed.adapters && typeof parsed.adapters === "object") {
        for (const engine of ALL_WORKER_ENGINES) {
          const item = (parsed.adapters as Record<string, Partial<AgentAdapterConfig>>)[engine];
          if (!item) continue;
          const safeModel = sanitizeModelId(item.model) || defaults.adapters[engine].model;
          const safeCustom = sanitizeModelId(item.customModelId);
          mergedAdapters[engine] = {
            engine,
            model: safeModel,
            customModelId: safeCustom,
            thinkingEffort: isValidThinkingEffort(item.thinkingEffort)
              ? item.thinkingEffort
              : defaults.adapters[engine].thinkingEffort,
            detectedModels: Array.isArray(item.detectedModels)
              ? item.detectedModels
                  .map((m) => sanitizeModelId(m))
                  .filter((m): m is string => Boolean(m))
              : defaults.adapters[engine].detectedModels,
            lastDetectedAt:
              typeof item.lastDetectedAt === "string"
                ? item.lastDetectedAt
                : undefined,
          };
        }
      }

      const mergedRoles = { ...defaults.roleDefaults };
      if (parsed.roleDefaults && typeof parsed.roleDefaults === "object") {
        for (const role of VALID_ROLES) {
          const item = (parsed.roleDefaults as Record<string, Partial<RoleDefaultAssignment>>)[role];
          if (!item || !isValidWorkerCliEngine(item.engine)) continue;
          mergedRoles[role] = {
            engine: item.engine,
            model: sanitizeModelId(item.model),
            thinkingEffort: isValidThinkingEffort(item.thinkingEffort)
              ? item.thinkingEffort
              : undefined,
          };
        }
      }

      const provider = isValidCoreBrainProvider(parsed.coreBrain?.provider)
        ? parsed.coreBrain!.provider.trim().toLowerCase()
        : defaults.coreBrain.provider;
      const runtimeKey = getRuntimeCoreBrainApiKey(provider);
      const providerMeta = resolveProviderMetaSync(
        provider,
        sanitizeBaseUrl(parsed.coreBrain?.baseUrl)
      );

      const resolved: AgentModelSettings = {
        coreBrain: {
          provider,
          model:
            sanitizeModelId(parsed.coreBrain?.model) ||
            CURATED_CORE_BRAIN_MODELS[provider]?.[0] ||
            providerMeta.models[0]?.id ||
            "gemini-4-neon",
          baseUrl: sanitizeBaseUrl(parsed.coreBrain?.baseUrl) || providerMeta.baseUrl,
          thinkingEffort: isValidThinkingEffort(parsed.coreBrain?.thinkingEffort)
            ? parsed.coreBrain!.thinkingEffort
            : "medium",
          apiKeyConfigured: runtimeKey.length > 0,
          apiKeyHint: runtimeKey ? maskApiKey(runtimeKey) : undefined,
          keysOutsideSprite: true,
          updatedAt:
            typeof parsed.coreBrain?.updatedAt === "string"
              ? parsed.coreBrain.updatedAt
              : defaults.updatedAt,
        },
        adapters: mergedAdapters,
        roleDefaults: mergedRoles,
        updatedAt:
          typeof parsed.updatedAt === "string" ? parsed.updatedAt : defaults.updatedAt,
      };
      cachedSettingsByScope.set(scoped.scopeKey, resolved);
      return resolved;
    }
  } catch {
    // Fall back to defaults
  }

  cachedSettingsByScope.set(scoped.scopeKey, defaults);
  return defaults;
}

export function updateCoreBrainConfig(input: {
  provider?: CoreBrainProvider;
  model?: string;
  apiKey?: string;
  baseUrl?: string;
  thinkingEffort?: ThinkingEffort;
}): AgentModelSettings {
  const current = getAgentModelSettings();
  const provider =
    input.provider && isValidCoreBrainProvider(input.provider)
      ? input.provider.trim().toLowerCase()
      : current.coreBrain.provider;
  const providerChanged = provider !== current.coreBrain.provider;
  const explicitBaseUrl =
    input.baseUrl !== undefined
      ? sanitizeBaseUrl(input.baseUrl)
      : providerChanged
        ? undefined
        : current.coreBrain.baseUrl;
  const meta = resolveProviderMetaSync(provider, explicitBaseUrl);
  const model =
    sanitizeModelId(input.model) ||
    (providerChanged
      ? CURATED_CORE_BRAIN_MODELS[provider]?.[0] || meta.models[0]?.id || "custom-model"
      : current.coreBrain.model);
  const thinkingEffort: ThinkingEffort = isValidThinkingEffort(input.thinkingEffort)
    ? input.thinkingEffort
    : current.coreBrain.thinkingEffort || "medium";
  const now = new Date().toISOString();

  const scoped = getScopedPaths();
  if (typeof input.apiKey === "string" && input.apiKey.trim().length > 0) {
    const cleanKey = input.apiKey.trim();
    const existingDisk = readSecretFromDisk(scoped.secretPath);
    const keysByProvider: Record<string, string> = {
      ...(existingDisk?.keysByProvider || {}),
      [provider]: cleanKey,
    };
    let scopeMap = cachedRuntimeApiKeysByScope.get(scoped.scopeKey);
    if (!scopeMap) {
      scopeMap = new Map<string, string>();
      cachedRuntimeApiKeysByScope.set(scoped.scopeKey, scopeMap);
    }
    scopeMap.set(provider, cleanKey);
    writeFileAtomic(
      scoped.secretPath,
      JSON.stringify(
        { provider, apiKey: cleanKey, keysByProvider, updatedAt: now },
        null,
        2
      ),
      0o600
    );
    // Only sync into global process.env for single-tenant default scope
    if (scoped.isDefault) {
      const primaryEnv = meta.envVars[0];
      if (provider === "gemini") {
        process.env.GEMINI_API_KEY = cleanKey;
      } else if (provider === "anthropic") {
        process.env.ANTHROPIC_API_KEY = cleanKey;
      } else if (provider === "openai") {
        process.env.OPENAI_API_KEY = cleanKey;
      } else if (primaryEnv) {
        process.env[primaryEnv] = cleanKey;
      }
    }
  }

  const effectiveKey = getRuntimeCoreBrainApiKey(provider);
  const next: AgentModelSettings = {
    ...current,
    coreBrain: {
      provider,
      model,
      baseUrl: explicitBaseUrl || meta.baseUrl,
      thinkingEffort,
      apiKeyConfigured: effectiveKey.length > 0,
      apiKeyHint: effectiveKey.length > 0 ? maskApiKey(effectiveKey) : undefined,
      keysOutsideSprite: true,
      updatedAt: now,
    },
    updatedAt: now,
  };

  cachedSettingsByScope.set(scoped.scopeKey, next);
  writeFileAtomic(scoped.configPath, JSON.stringify(next, null, 2));
  return next;
}

export function updateAgentAdapterSettings(input: {
  engine?: WorkerCliEngine;
  model?: string;
  customModelId?: string;
  thinkingEffort?: ThinkingEffort;
  roleDefaults?: Partial<Record<ExecutiveRole, RoleDefaultAssignment>>;
}): AgentModelSettings {
  const current = getAgentModelSettings();
  const now = new Date().toISOString();
  const nextAdapters = { ...current.adapters };

  if (input.engine && isValidWorkerCliEngine(input.engine)) {
    const prev = nextAdapters[input.engine];
    const safeCustom =
      input.customModelId !== undefined
        ? sanitizeModelId(input.customModelId)
        : prev.customModelId;
    const safeModel =
      sanitizeModelId(input.model) ||
      safeCustom ||
      prev.model;
    nextAdapters[input.engine] = {
      ...prev,
      model: safeModel,
      customModelId: safeCustom,
      thinkingEffort: isValidThinkingEffort(input.thinkingEffort)
        ? input.thinkingEffort
        : prev.thinkingEffort,
    };
  }

  const nextRoles = { ...current.roleDefaults };
  if (input.roleDefaults && typeof input.roleDefaults === "object") {
    for (const role of VALID_ROLES) {
      const patch = input.roleDefaults[role];
      if (!patch || !isValidWorkerCliEngine(patch.engine)) continue;
      nextRoles[role] = {
        engine: patch.engine,
        model: sanitizeModelId(patch.model) || nextAdapters[patch.engine].model,
        thinkingEffort: isValidThinkingEffort(patch.thinkingEffort)
          ? patch.thinkingEffort
          : nextAdapters[patch.engine].thinkingEffort,
      };
    }
  }

  const next: AgentModelSettings = {
    ...current,
    adapters: nextAdapters,
    roleDefaults: nextRoles,
    updatedAt: now,
  };

  const scopedAdapter = getScopedPaths();
  cachedSettingsByScope.set(scopedAdapter.scopeKey, next);
  writeFileAtomic(scopedAdapter.configPath, JSON.stringify(next, null, 2));
  return next;
}

export function resolveEffectiveAdapterConfig(
  engine: WorkerCliEngine,
  overrides?: {
    model?: string;
    thinkingEffort?: ThinkingEffort;
    executiveRole?: ExecutiveRole;
  }
): { model: string; thinkingEffort: ThinkingEffort } {
  const settings = getAgentModelSettings();
  const base = settings.adapters[engine];
  const roleDefault = overrides?.executiveRole
    ? settings.roleDefaults[overrides.executiveRole]
    : undefined;
  const roleMatchesEngine = roleDefault && roleDefault.engine === engine;

  const model =
    sanitizeModelId(overrides?.model) ||
    (roleMatchesEngine ? sanitizeModelId(roleDefault.model) : undefined) ||
    sanitizeModelId(base?.customModelId) ||
    base?.model ||
    CURATED_ENGINE_MODELS[engine][0];

  const thinkingEffort: ThinkingEffort =
    (isValidThinkingEffort(overrides?.thinkingEffort)
      ? overrides?.thinkingEffort
      : undefined) ||
    (roleMatchesEngine && isValidThinkingEffort(roleDefault.thinkingEffort)
      ? roleDefault.thinkingEffort
      : undefined) ||
    base?.thinkingEffort ||
    "medium";

  return { model, thinkingEffort };
}

export async function detectSpriteModelsForEngine(
  engine: WorkerCliEngine,
  geminiLiveModels?: string[]
): Promise<{
  engine: WorkerCliEngine;
  models: string[];
  source: "sprite_cli" | "gemini_api" | "curated";
  detectedAt: string;
}> {
  const detectedAt = new Date().toISOString();
  const curated = [...CURATED_ENGINE_MODELS[engine]];
  let discovered: string[] = [];
  let source: "sprite_cli" | "gemini_api" | "curated" = "curated";

  if (engine === "gemini" && Array.isArray(geminiLiveModels) && geminiLiveModels.length > 0) {
    discovered = geminiLiveModels.slice(0, 20);
    source = "gemini_api";
  } else if (spriteRuntime.isLive) {
    const probeCmdByEngine: Partial<Record<WorkerCliEngine, string>> = {
      opencode: "opencode models 2>/dev/null | head -n 25",
      "claude-code": "claude --help 2>/dev/null | grep -oE 'claude-[a-z0-9.-]+' | sort -u | head -n 15",
      codex: "codex --help 2>/dev/null | grep -oE '(gpt-[0-9a-z.-]+|o[34]-[a-z0-9.-]+)' | sort -u | head -n 15",
      gemini: "gemini --help 2>/dev/null | grep -oE 'gemini-[0-9a-z.-]+' | sort -u | head -n 15",
      cursor: "cursor-agent models 2>/dev/null | head -n 20",
      hermes: "hermes models 2>/dev/null | head -n 20",
      openclaw: "openclaw models 2>/dev/null | head -n 20",
      antigravity: "(command -v antigravity >/dev/null 2>&1 && antigravity models || agy models) 2>/dev/null | head -n 20",
    };
    const probeCmd = probeCmdByEngine[engine];
    if (probeCmd) {
      const res = await spriteRuntime
        .execCommand(probeCmd)
        .catch(() => ({ stdout: "", stderr: "", exitCode: 1 }));
      if (res.exitCode === 0 && res.stdout.trim()) {
        const parsed = res.stdout
          .split(/\r?\n/)
          .map((line) => line.trim().split(/\s+/)[0] || "")
          .map((m) => sanitizeModelId(m))
          .filter((m): m is string => typeof m === "string" && m.length >= 3);
        if (parsed.length > 0) {
          discovered = parsed;
          source = "sprite_cli";
        }
      }
    }
  }

  const merged = Array.from(new Set([...discovered, ...curated])).slice(0, 24);
  const current = getAgentModelSettings();
  const next: AgentModelSettings = {
    ...current,
    adapters: {
      ...current.adapters,
      [engine]: {
        ...current.adapters[engine],
        detectedModels: merged,
        lastDetectedAt: detectedAt,
      },
    },
    updatedAt: detectedAt,
  };
  const scopedDetect = getScopedPaths();
  cachedSettingsByScope.set(scopedDetect.scopeKey, next);
  writeFileAtomic(scopedDetect.configPath, JSON.stringify(next, null, 2));

  return {
    engine,
    models: merged,
    source,
    detectedAt,
  };
}

export type LaunchableServiceEngine = WorkerCliEngine | "vscode";

export interface PrivateLaunchLinkResult {
  engine: LaunchableServiceEngine;
  spriteName: string;
  targetUrl: string;
  signedLaunchPath: string;
  expiresAt: string;
  ownerOnly: true;
  sshFallbackCommand: string;
}

export function mintPrivateAgentLaunchLink(input: {
  engine: LaunchableServiceEngine;
  ownerEmail: string;
  spriteName?: string;
}): PrivateLaunchLinkResult {
  const spriteName = (input.spriteName || spriteRuntime.spriteName || "infinite-sprite-01")
    .trim()
    .toLowerCase();
  const subPrefixMap: Record<LaunchableServiceEngine, string> = {
    "claude-code": "claude",
    opencode: "opencode",
    codex: "codex",
    antigravity: "antigravity",
    cursor: "cursor",
    openclaw: "openclaw",
    hermes: "hermes",
    gemini: "gemini",
    vscode: "code",
  };
  const targetUrl = `https://${subPrefixMap[input.engine]}-${spriteName}.sprites.app`;
  const expMs = Date.now() + 15 * 60 * 1000;
  const payload = Buffer.from(
    JSON.stringify({
      eng: input.engine,
      own: input.ownerEmail,
      spr: spriteName,
      exp: expMs,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", launchSigningSecret)
    .update(payload)
    .digest("base64url");
  const token = `${payload}.${sig}`;

  return {
    engine: input.engine,
    spriteName,
    targetUrl,
    signedLaunchPath: `/api/workers/launch/${encodeURIComponent(input.engine)}?token=${encodeURIComponent(token)}`,
    expiresAt: new Date(expMs).toISOString(),
    ownerOnly: true,
    sshFallbackCommand: `ssh ${spriteName}@sprites.dev`,
  };
}

export function verifyPrivateAgentLaunchToken(
  token: string,
  expectedEngine: LaunchableServiceEngine
): { ok: true; ownerEmail: string; spriteName: string; targetUrl: string } | { ok: false; error: string } {
  const parts = token.split(".");
  if (parts.length !== 2) {
    return { ok: false, error: "Malformed owner launch token." };
  }
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", launchSigningSecret)
    .update(payload)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, error: "Invalid launch token signature." };
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { eng?: string; own?: string; spr?: string; exp?: number };
    if (parsed.eng !== expectedEngine) {
      return { ok: false, error: "Launch token does not match requested agent." };
    }
    if (!parsed.exp || Date.now() > parsed.exp) {
      return { ok: false, error: "Launch token expired. Mint a fresh private link." };
    }
    const spr = parsed.spr || "infinite-sprite-01";
    const subPrefix = expectedEngine === "claude-code" ? "claude" : expectedEngine;
    return {
      ok: true,
      ownerEmail: parsed.own || "owner@infinite.local",
      spriteName: spr,
      targetUrl: `https://${subPrefix}-${spr}.sprites.app`,
    };
  } catch {
    return { ok: false, error: "Unable to decode launch token." };
  }
}
