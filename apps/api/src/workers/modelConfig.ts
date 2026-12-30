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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_STATE_DIR = path.resolve(__dirname, "../../../../.infinite");
const CONFIG_PATH = path.join(LOCAL_STATE_DIR, "agent-models.json");
const SECRET_PATH = path.join(LOCAL_STATE_DIR, "core-brain-secret.json");

const SAFE_MODEL_ID_RE = /^[a-zA-Z0-9._:/-]{1,120}$/;
const VALID_EFFORTS: ReadonlySet<ThinkingEffort> = new Set([
  "low",
  "medium",
  "high",
]);
const VALID_PROVIDERS: ReadonlySet<CoreBrainProvider> = new Set([
  "gemini",
  "anthropic",
  "openai",
]);
const VALID_ROLES: ExecutiveRole[] = ["CEO", "CTO", "CFO", "CMO"];

export const CURATED_CORE_BRAIN_MODELS: Record<CoreBrainProvider, string[]> = {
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
  updatedAt: string;
}

let cachedSettings: AgentModelSettings | null = null;
let cachedRuntimeApiKey: { provider: CoreBrainProvider; apiKey: string } | null = null;
const launchSigningSecret =
  process.env.INFINITE_LAUNCH_SECRET?.trim() ||
  process.env.WORKOS_COOKIE_PASSWORD?.trim() ||
  crypto.randomBytes(32).toString("hex");

export function isValidThinkingEffort(v: unknown): v is ThinkingEffort {
  return typeof v === "string" && VALID_EFFORTS.has(v as ThinkingEffort);
}

export function isValidCoreBrainProvider(v: unknown): v is CoreBrainProvider {
  return typeof v === "string" && VALID_PROVIDERS.has(v as CoreBrainProvider);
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

function readSecretFromDisk(): CoreBrainSecretFile | null {
  try {
    if (!fs.existsSync(SECRET_PATH)) return null;
    const raw = JSON.parse(fs.readFileSync(SECRET_PATH, "utf8")) as Partial<CoreBrainSecretFile>;
    if (
      isValidCoreBrainProvider(raw.provider) &&
      typeof raw.apiKey === "string" &&
      raw.apiKey.trim().length > 0
    ) {
      return {
        provider: raw.provider,
        apiKey: raw.apiKey.trim(),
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
  if (!fs.existsSync(LOCAL_STATE_DIR)) {
    fs.mkdirSync(LOCAL_STATE_DIR, { recursive: true });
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
  if (cachedRuntimeApiKey && cachedRuntimeApiKey.provider === provider && cachedRuntimeApiKey.apiKey) {
    return cachedRuntimeApiKey.apiKey;
  }
  const fromDisk = readSecretFromDisk();
  if (fromDisk) {
    cachedRuntimeApiKey = { provider: fromDisk.provider, apiKey: fromDisk.apiKey };
    if (fromDisk.provider === provider) return fromDisk.apiKey;
  }
  if (provider === "gemini") return (process.env.GEMINI_API_KEY || "").trim();
  if (provider === "anthropic") return (process.env.ANTHROPIC_API_KEY || "").trim();
  return (process.env.OPENAI_API_KEY || "").trim();
}

function buildDefaultSettings(): AgentModelSettings {
  const now = new Date().toISOString();
  const envGeminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const diskSecret = readSecretFromDisk();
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

  const coreBrain: CoreBrainConfig = {
    provider: activeProvider,
    model:
      process.env.GEMINI_PRIMARY_MODEL?.trim() ||
      CURATED_CORE_BRAIN_MODELS[activeProvider][0],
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
  if (cachedSettings) return cachedSettings;
  const defaults = buildDefaultSettings();
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const parsed = JSON.parse(
        fs.readFileSync(CONFIG_PATH, "utf8")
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

      const diskSecret = readSecretFromDisk();
      const provider = isValidCoreBrainProvider(parsed.coreBrain?.provider)
        ? parsed.coreBrain!.provider
        : defaults.coreBrain.provider;
      const runtimeKey = getRuntimeCoreBrainApiKey(provider);

      cachedSettings = {
        coreBrain: {
          provider,
          model:
            sanitizeModelId(parsed.coreBrain?.model) ||
            CURATED_CORE_BRAIN_MODELS[provider][0],
          apiKeyConfigured: runtimeKey.length > 0 || Boolean(diskSecret?.apiKey),
          apiKeyHint: runtimeKey ? maskApiKey(runtimeKey) : parsed.coreBrain?.apiKeyHint,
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
      return cachedSettings;
    }
  } catch {
    // Fall back to defaults
  }

  cachedSettings = defaults;
  return cachedSettings;
}

export function updateCoreBrainConfig(input: {
  provider?: CoreBrainProvider;
  model?: string;
  apiKey?: string;
}): AgentModelSettings {
  const current = getAgentModelSettings();
  const provider =
    input.provider && isValidCoreBrainProvider(input.provider)
      ? input.provider
      : current.coreBrain.provider;
  const model =
    sanitizeModelId(input.model) ||
    (provider !== current.coreBrain.provider
      ? CURATED_CORE_BRAIN_MODELS[provider][0]
      : current.coreBrain.model);
  const now = new Date().toISOString();

  if (typeof input.apiKey === "string" && input.apiKey.trim().length > 0) {
    const cleanKey = input.apiKey.trim();
    cachedRuntimeApiKey = { provider, apiKey: cleanKey };
    writeFileAtomic(
      SECRET_PATH,
      JSON.stringify({ provider, apiKey: cleanKey, updatedAt: now }, null, 2),
      0o600
    );
    // Keep zero raw keys inside the Sprite: only sync to control-plane process memory
    if (provider === "gemini") {
      process.env.GEMINI_API_KEY = cleanKey;
    }
  }

  const effectiveKey = getRuntimeCoreBrainApiKey(provider);
  const next: AgentModelSettings = {
    ...current,
    coreBrain: {
      provider,
      model,
      apiKeyConfigured: effectiveKey.length > 0,
      apiKeyHint: effectiveKey.length > 0 ? maskApiKey(effectiveKey) : undefined,
      keysOutsideSprite: true,
      updatedAt: now,
    },
    updatedAt: now,
  };

  cachedSettings = next;
  writeFileAtomic(CONFIG_PATH, JSON.stringify(next, null, 2));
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

  cachedSettings = next;
  writeFileAtomic(CONFIG_PATH, JSON.stringify(next, null, 2));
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
  cachedSettings = next;
  writeFileAtomic(CONFIG_PATH, JSON.stringify(next, null, 2));

  return {
    engine,
    models: merged,
    source,
    detectedAt,
  };
}

export interface PrivateLaunchLinkResult {
  engine: WorkerCliEngine;
  spriteName: string;
  targetUrl: string;
  signedLaunchPath: string;
  expiresAt: string;
  ownerOnly: true;
  sshFallbackCommand: string;
}

export function mintPrivateAgentLaunchLink(input: {
  engine: WorkerCliEngine;
  ownerEmail: string;
  spriteName?: string;
}): PrivateLaunchLinkResult {
  const spriteName = (input.spriteName || spriteRuntime.spriteName || "infinite-sprite-01")
    .trim()
    .toLowerCase();
  const subPrefixMap: Record<WorkerCliEngine, string> = {
    "claude-code": "claude",
    opencode: "opencode",
    codex: "codex",
    antigravity: "antigravity",
    cursor: "cursor",
    openclaw: "openclaw",
    hermes: "hermes",
    gemini: "gemini",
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
  expectedEngine: WorkerCliEngine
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
