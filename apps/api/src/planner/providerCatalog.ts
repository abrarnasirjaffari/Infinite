import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  ProviderCatalogEntry,
  ProviderCatalogModel,
  ProviderWireProtocol,
} from "@infinite/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_STATE_DIR = path.resolve(__dirname, "../../../../.infinite");
const CACHE_PATH = path.join(LOCAL_STATE_DIR, "models-dev-cache.json");
const MODELS_DEV_URL = "https://models.dev/api.json";
const CACHE_TTL_MS = 30 * 60 * 1000;

interface ModelsDevRawModel {
  id?: string;
  name?: string;
  reasoning?: boolean;
  tool_call?: boolean;
  limit?: {
    context?: number;
    output?: number;
  };
  cost?: {
    input?: number;
    output?: number;
  };
}

interface ModelsDevRawProvider {
  id?: string;
  name?: string;
  npm?: string;
  api?: string;
  env?: string[];
  models?: Record<string, ModelsDevRawModel>;
}

const FEATURED_ORDER = [
  "gemini",
  "anthropic",
  "openai",
  "moonshotai",
  "deepseek",
  "openrouter",
  "groq",
  "xai",
  "mistral",
  "togetherai",
  "fireworks-ai",
  "minimax",
  "alibaba",
  "zhipuai",
  "ollama",
];

const FEATURED_SET = new Set(FEATURED_ORDER);

export const BUILTIN_PROVIDERS: ProviderCatalogEntry[] = [
  {
    id: "gemini",
    name: "Google Gemini",
    protocol: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    envVars: ["GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"],
    featured: true,
    models: [
      { id: "gemini-4-neon", name: "Gemini 4 Neon", reasoning: true, toolCall: true },
      { id: "gemini-helium", name: "Gemini Helium", reasoning: true, toolCall: true },
      { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", reasoning: true, toolCall: true },
      { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", reasoning: true, toolCall: true },
      { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", reasoning: true, toolCall: true },
    ],
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    protocol: "anthropic",
    baseUrl: "https://api.anthropic.com",
    envVars: ["ANTHROPIC_API_KEY"],
    featured: true,
    models: [
      { id: "claude-opus-4-5", name: "Claude Opus 4.5", reasoning: true, toolCall: true },
      { id: "claude-sonnet-4-5", name: "Claude Sonnet 4.5", reasoning: true, toolCall: true },
      { id: "claude-haiku-4-5", name: "Claude Haiku 4.5", toolCall: true },
      { id: "claude-3-7-sonnet-latest", name: "Claude 3.7 Sonnet", reasoning: true, toolCall: true },
    ],
  },
  {
    id: "openai",
    name: "OpenAI",
    protocol: "openai-compatible",
    baseUrl: "https://api.openai.com/v1",
    envVars: ["OPENAI_API_KEY"],
    featured: true,
    models: [
      { id: "gpt-5.2", name: "GPT-5.2", reasoning: true, toolCall: true },
      { id: "gpt-5-mini", name: "GPT-5 Mini", reasoning: true, toolCall: true },
      { id: "o4-mini", name: "o4-mini", reasoning: true, toolCall: true },
      { id: "gpt-4.1", name: "GPT-4.1", toolCall: true },
    ],
  },
  {
    id: "moonshotai",
    name: "Moonshot AI (Kimi)",
    protocol: "openai-compatible",
    baseUrl: "https://api.moonshot.ai/v1",
    envVars: ["MOONSHOT_API_KEY", "KIMI_API_KEY"],
    featured: true,
    models: [
      { id: "kimi-k2.5", name: "Kimi K2.5", reasoning: true, toolCall: true },
      { id: "kimi-k2-0905-preview", name: "Kimi K2 Preview", toolCall: true },
      { id: "kimi-k2-thinking", name: "Kimi K2 Thinking", reasoning: true, toolCall: true },
    ],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    protocol: "openai-compatible",
    baseUrl: "https://api.deepseek.com/v1",
    envVars: ["DEEPSEEK_API_KEY"],
    featured: true,
    models: [
      { id: "deepseek-chat", name: "DeepSeek Chat", toolCall: true },
      { id: "deepseek-reasoner", name: "DeepSeek Reasoner", reasoning: true, toolCall: true },
    ],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    protocol: "openai-compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    envVars: ["OPENROUTER_API_KEY"],
    featured: true,
    models: [
      { id: "anthropic/claude-sonnet-4.5", name: "Claude Sonnet 4.5 (OpenRouter)", toolCall: true },
      { id: "openai/gpt-5.2", name: "GPT-5.2 (OpenRouter)", toolCall: true },
      { id: "moonshotai/kimi-k2.5", name: "Kimi K2.5 (OpenRouter)", toolCall: true },
      { id: "deepseek/deepseek-r1", name: "DeepSeek R1 (OpenRouter)", reasoning: true },
    ],
  },
  {
    id: "groq",
    name: "Groq",
    protocol: "openai-compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    envVars: ["GROQ_API_KEY"],
    featured: true,
    models: [
      { id: "llama-3.3-70b-versatile", name: "Llama 3.3 70B Versatile", toolCall: true },
      { id: "qwen/qwen3-32b", name: "Qwen 3 32B", reasoning: true, toolCall: true },
    ],
  },
  {
    id: "xai",
    name: "xAI (Grok)",
    protocol: "openai-compatible",
    baseUrl: "https://api.x.ai/v1",
    envVars: ["XAI_API_KEY"],
    featured: true,
    models: [
      { id: "grok-4", name: "Grok 4", reasoning: true, toolCall: true },
      { id: "grok-3-mini", name: "Grok 3 Mini", reasoning: true, toolCall: true },
    ],
  },
  {
    id: "mistral",
    name: "Mistral AI",
    protocol: "openai-compatible",
    baseUrl: "https://api.mistral.ai/v1",
    envVars: ["MISTRAL_API_KEY"],
    featured: true,
    models: [
      { id: "mistral-large-latest", name: "Mistral Large", toolCall: true },
      { id: "codestral-latest", name: "Codestral", toolCall: true },
    ],
  },
  {
    id: "togetherai",
    name: "Together AI",
    protocol: "openai-compatible",
    baseUrl: "https://api.together.xyz/v1",
    envVars: ["TOGETHER_API_KEY"],
    featured: true,
    models: [
      { id: "deepseek-ai/DeepSeek-V3", name: "DeepSeek V3", toolCall: true },
      { id: "meta-llama/Llama-3.3-70B-Instruct-Turbo", name: "Llama 3.3 70B Turbo", toolCall: true },
    ],
  },
  {
    id: "fireworks-ai",
    name: "Fireworks AI",
    protocol: "openai-compatible",
    baseUrl: "https://api.fireworks.ai/inference/v1",
    envVars: ["FIREWORKS_API_KEY"],
    featured: true,
    models: [
      { id: "accounts/fireworks/models/deepseek-v3", name: "DeepSeek V3", toolCall: true },
    ],
  },
  {
    id: "minimax",
    name: "MiniMax",
    protocol: "openai-compatible",
    baseUrl: "https://api.minimax.io/v1",
    envVars: ["MINIMAX_API_KEY"],
    featured: true,
    models: [
      { id: "MiniMax-M1", name: "MiniMax M1", reasoning: true, toolCall: true },
    ],
  },
  {
    id: "alibaba",
    name: "Alibaba (Qwen)",
    protocol: "openai-compatible",
    baseUrl: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    envVars: ["DASHSCOPE_API_KEY", "ALIBABA_API_KEY"],
    featured: true,
    models: [
      { id: "qwen3-coder-plus", name: "Qwen3 Coder Plus", toolCall: true },
      { id: "qwen-max", name: "Qwen Max", toolCall: true },
    ],
  },
  {
    id: "zhipuai",
    name: "Zhipu AI (GLM)",
    protocol: "openai-compatible",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    envVars: ["ZHIPU_API_KEY"],
    featured: true,
    models: [
      { id: "glm-4.5", name: "GLM-4.5", reasoning: true, toolCall: true },
    ],
  },
  {
    id: "ollama",
    name: "Ollama (Local / OpenAI-Compatible)",
    protocol: "openai-compatible",
    baseUrl: "http://127.0.0.1:11434/v1",
    envVars: ["OLLAMA_API_KEY"],
    featured: true,
    models: [
      { id: "qwen3:32b", name: "Qwen3 32B" },
      { id: "llama3.3", name: "Llama 3.3" },
      { id: "deepseek-r1:32b", name: "DeepSeek R1 32B" },
    ],
  },
  {
    id: "custom",
    name: "Custom OpenAI-Compatible Endpoint",
    protocol: "openai-compatible",
    baseUrl: "",
    envVars: ["CUSTOM_OPENAI_API_KEY"],
    featured: true,
    models: [
      { id: "custom-model", name: "Custom Model ID" },
    ],
  },
];

const BUILTIN_BY_ID = new Map<string, ProviderCatalogEntry>(
  BUILTIN_PROVIDERS.map((p) => [p.id, p])
);

let memoryCache: {
  providers: ProviderCatalogEntry[];
  source: "models.dev" | "cache" | "builtin";
  fetchedAt: number;
} | null = null;

const DEFAULT_BASE_URL_BY_PROVIDER: Record<string, string> = {
  gemini: "https://generativelanguage.googleapis.com/v1beta",
  google: "https://generativelanguage.googleapis.com/v1beta",
  anthropic: "https://api.anthropic.com",
  openai: "https://api.openai.com/v1",
  moonshotai: "https://api.moonshot.ai/v1",
  deepseek: "https://api.deepseek.com/v1",
  openrouter: "https://openrouter.ai/api/v1",
  groq: "https://api.groq.com/openai/v1",
  xai: "https://api.x.ai/v1",
  mistral: "https://api.mistral.ai/v1",
  togetherai: "https://api.together.xyz/v1",
  "fireworks-ai": "https://api.fireworks.ai/inference/v1",
  minimax: "https://api.minimax.io/v1",
  alibaba: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
  zhipuai: "https://open.bigmodel.cn/api/paas/v4",
  perplexity: "https://api.perplexity.ai",
  deepinfra: "https://api.deepinfra.com/v1/openai",
  cerebras: "https://api.cerebras.ai/v1",
  cohere: "https://api.cohere.ai/compatibility/v1",
  venice: "https://api.venice.ai/api/v1",
  aihubmix: "https://aihubmix.com/v1",
  vercel: "https://ai-gateway.vercel.sh/v1",
  ollama: "http://127.0.0.1:11434/v1",
};

// Cloud IAM / non-standard SDK providers that require OAuth/SigV4 rather than a simple API key
const UNSUPPORTED_NON_API_KEY_NPMS = new Set([
  "@ai-sdk/amazon-bedrock",
  "@ai-sdk/google-vertex",
  "@ai-sdk/google-vertex/anthropic",
  "@ai-sdk/azure",
  "@jerome-benoit/sap-ai-provider",
  "watsonx-ai-provider",
  "gitlab-ai-provider",
  "ai-gateway-provider",
]);

function inferProtocol(
  id: string,
  npm?: string
): ProviderWireProtocol {
  const lowerId = id.toLowerCase();
  if (lowerId === "gemini" || lowerId === "google" || npm === "@ai-sdk/google") {
    return "gemini";
  }
  if (lowerId === "anthropic" || npm === "@ai-sdk/anthropic") {
    return "anthropic";
  }
  return "openai-compatible";
}

function normalizeBaseUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return undefined;
  return trimmed;
}

function parseModelsDevPayload(
  raw: Record<string, ModelsDevRawProvider>
): ProviderCatalogEntry[] {
  const byId = new Map<string, ProviderCatalogEntry>();

  // Seed built-ins first so Gemini, Anthropic, OpenAI, Kimi, etc. always have sensible defaults
  for (const builtin of BUILTIN_PROVIDERS) {
    byId.set(builtin.id, {
      ...builtin,
      models: [...builtin.models],
      envVars: [...builtin.envVars],
    });
  }

  for (const [key, item] of Object.entries(raw)) {
    if (!item || typeof item !== "object") continue;
    const rawId = (item.id || key).trim().toLowerCase();
    if (!rawId) continue;

    // Map models.dev "google" into Infinite's canonical "gemini" provider
    const id = rawId === "google" ? "gemini" : rawId;
    if (item.npm && UNSUPPORTED_NON_API_KEY_NPMS.has(item.npm)) {
      continue;
    }
    const protocol = inferProtocol(id, item.npm);
    const existing = byId.get(id);
    const apiBase =
      normalizeBaseUrl(item.api) ||
      existing?.baseUrl ||
      DEFAULT_BASE_URL_BY_PROVIDER[id];

    // Only expose providers we can directly call over Gemini, Anthropic, or OpenAI-compatible HTTP
    if (
      protocol === "openai-compatible" &&
      !apiBase &&
      id !== "openai" &&
      id !== "custom"
    ) {
      continue;
    }

    const models: ProviderCatalogModel[] = [];
    if (item.models && typeof item.models === "object") {
      for (const [mKey, m] of Object.entries(item.models)) {
        const modelId = (m?.id || mKey).trim();
        if (!modelId) continue;
        models.push({
          id: modelId,
          name: (m?.name || modelId).trim(),
          reasoning: Boolean(m?.reasoning),
          toolCall: Boolean(m?.tool_call),
          contextLimit:
            typeof m?.limit?.context === "number" ? m.limit.context : undefined,
          outputLimit:
            typeof m?.limit?.output === "number" ? m.limit.output : undefined,
          costInputPer1M:
            typeof m?.cost?.input === "number" ? m.cost.input : undefined,
          costOutputPer1M:
            typeof m?.cost?.output === "number" ? m.cost.output : undefined,
        });
      }
    }

    if (models.length === 0 && !existing) continue;

    // Merge curated models ahead of dynamic models for featured providers so defaults stay top-listed
    const mergedModelsMap = new Map<string, ProviderCatalogModel>();
    if (existing) {
      for (const m of existing.models) mergedModelsMap.set(m.id, m);
    }
    for (const m of models) {
      if (!mergedModelsMap.has(m.id)) {
        mergedModelsMap.set(m.id, m);
      } else {
        mergedModelsMap.set(m.id, { ...mergedModelsMap.get(m.id)!, ...m });
      }
    }

    const envVars = Array.from(
      new Set([
        ...(existing?.envVars || []),
        ...(Array.isArray(item.env)
          ? item.env.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
          : []),
      ])
    );

    byId.set(id, {
      id,
      name: existing?.name || item.name?.trim() || id,
      protocol,
      baseUrl: apiBase,
      envVars,
      featured: FEATURED_SET.has(id) || id === "custom",
      models: Array.from(mergedModelsMap.values()).slice(0, 60),
    });
  }

  return Array.from(byId.values()).sort((a, b) => {
    const aIdx = FEATURED_ORDER.indexOf(a.id);
    const bIdx = FEATURED_ORDER.indexOf(b.id);
    if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
    if (aIdx !== -1) return -1;
    if (bIdx !== -1) return 1;
    if (a.id === "custom") return 1;
    if (b.id === "custom") return -1;
    return a.name.localeCompare(b.name);
  });
}

function readDiskCache(): {
  providers: ProviderCatalogEntry[];
  fetchedAt: number;
} | null {
  try {
    if (!fs.existsSync(CACHE_PATH)) return null;
    const parsed = JSON.parse(fs.readFileSync(CACHE_PATH, "utf8")) as {
      providers?: ProviderCatalogEntry[];
      fetchedAt?: number;
    };
    if (Array.isArray(parsed.providers) && parsed.providers.length > 0) {
      return {
        providers: parsed.providers,
        fetchedAt: typeof parsed.fetchedAt === "number" ? parsed.fetchedAt : 0,
      };
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

function writeDiskCache(providers: ProviderCatalogEntry[], fetchedAt: number): void {
  try {
    if (!fs.existsSync(LOCAL_STATE_DIR)) {
      fs.mkdirSync(LOCAL_STATE_DIR, { recursive: true });
    }
    fs.writeFileSync(
      CACHE_PATH,
      JSON.stringify({ providers, fetchedAt }, null, 2),
      "utf8"
    );
  } catch {
    // non-fatal cache write error
  }
}

export async function getProviderCatalog(opts?: {
  refresh?: boolean;
  search?: string;
}): Promise<{
  providers: ProviderCatalogEntry[];
  totalProviders: number;
  source: "models.dev" | "cache" | "builtin";
  fetchedAt: string;
}> {
  const now = Date.now();
  if (
    !opts?.refresh &&
    memoryCache &&
    now - memoryCache.fetchedAt < CACHE_TTL_MS
  ) {
    return filterCatalog(memoryCache, opts?.search);
  }

  try {
    const res = await fetch(MODELS_DEV_URL, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) {
      const raw = (await res.json()) as Record<string, ModelsDevRawProvider>;
      const providers = parseModelsDevPayload(raw);
      memoryCache = { providers, source: "models.dev", fetchedAt: now };
      writeDiskCache(providers, now);
      return filterCatalog(memoryCache, opts?.search);
    }
  } catch {
    // fall through to disk cache or built-ins
  }

  const disk = readDiskCache();
  if (disk) {
    memoryCache = {
      providers: disk.providers,
      source: "cache",
      fetchedAt: disk.fetchedAt || now,
    };
    return filterCatalog(memoryCache, opts?.search);
  }

  memoryCache = {
    providers: BUILTIN_PROVIDERS,
    source: "builtin",
    fetchedAt: now,
  };
  return filterCatalog(memoryCache, opts?.search);
}

function filterCatalog(
  state: {
    providers: ProviderCatalogEntry[];
    source: "models.dev" | "cache" | "builtin";
    fetchedAt: number;
  },
  search?: string
): {
  providers: ProviderCatalogEntry[];
  totalProviders: number;
  source: "models.dev" | "cache" | "builtin";
  fetchedAt: string;
} {
  const q = search?.trim().toLowerCase();
  const filtered = q
    ? state.providers.filter(
        (p) =>
          p.id.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.models.some(
            (m) =>
              m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)
          )
      )
    : state.providers;

  return {
    providers: filtered,
    totalProviders: state.providers.length,
    source: state.source,
    fetchedAt: new Date(state.fetchedAt).toISOString(),
  };
}

export function resolveProviderMetaSync(
  providerId: string,
  customBaseUrl?: string
): ProviderCatalogEntry {
  const id = (providerId || "gemini").trim().toLowerCase();
  const fromMem = memoryCache?.providers.find((p) => p.id === id);
  const fromDisk =
    !fromMem ? readDiskCache()?.providers.find((p) => p.id === id) : undefined;
  const base = fromMem || fromDisk || BUILTIN_BY_ID.get(id);

  if (base) {
    return {
      ...base,
      baseUrl: normalizeBaseUrl(customBaseUrl) || base.baseUrl,
    };
  }

  return {
    id,
    name: id,
    protocol: inferProtocol(id),
    baseUrl: normalizeBaseUrl(customBaseUrl),
    envVars: [`${id.replace(/[^a-z0-9]+/gi, "_").toUpperCase()}_API_KEY`],
    models: [],
  };
}
