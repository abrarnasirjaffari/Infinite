"use client";

import { useEffect, useState } from "react";
import type {
  BrainStatusInfo,
  CoreBrainProvider,
  ExecutiveRole,
  InstalledAgentPlatform,
  ProviderCatalogEntry,
  ProviderCatalogModel,
  RoleDefaultAssignment,
  ThinkingEffort,
  WorkerCliEngine,
  WorkerRuntimeStatus,
} from "@infinite/shared";
import {
  Check,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { API_URL, fetchBrainProviders } from "@/lib/api";

interface AgentsModelsViewProps {
  brainStatus: BrainStatusInfo | null;
  workerStatus: WorkerRuntimeStatus | null;
  onSaveCoreBrain: (input: {
    provider: CoreBrainProvider;
    model: string;
    baseUrl?: string;
    thinkingEffort?: ThinkingEffort;
    apiKey?: string;
  }) => Promise<void>;
  onUpdateEnabledEngines: (engines: WorkerCliEngine[]) => Promise<void>;
  onSaveAdapterConfig: (input: {
    engine?: WorkerCliEngine;
    model?: string;
    customModelId?: string;
    thinkingEffort?: ThinkingEffort;
    roleDefaults?: Partial<Record<ExecutiveRole, RoleDefaultAssignment>>;
  }) => Promise<void>;
  onDetectModels: (engine: WorkerCliEngine) => Promise<void>;
  onMintPrivateLaunchLink: (engine: WorkerCliEngine) => Promise<{
    signedLaunchPath: string;
    targetUrl: string;
    sshFallbackCommand: string;
  } | null>;
}

const FALLBACK_CORE_MODELS_BY_PROVIDER: Record<string, string[]> = {
  gemini: [
    "gemini-4-neon",
    "gemini-helium",
    "gemini-4-hydrogen",
    "gemini-2.5-pro",
    "gemini-2.5-flash",
  ],
  anthropic: ["claude-opus-4-5", "claude-sonnet-4-5", "claude-haiku-4-5"],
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

const FALLBACK_PLATFORMS: InstalledAgentPlatform[] = [
  {
    engine: "claude-code",
    brandId: "claude-code",
    label: "Claude Code",
    shortTag: "CLI",
    category: "coding",
    enabled: true,
    installedOnSprite: false,
    strengths: ["Deep architecture", "Multi-file refactors"],
    defaultModel: "claude-sonnet-4-5",
    thinkingEffort: "high",
    availableModels: ["claude-opus-4-5", "claude-sonnet-4-5", "claude-haiku-4-5"],
    authMode: "sprite_connector",
    keysOutsideSprite: true,
  },
  {
    engine: "opencode",
    brandId: "opencode",
    label: "OpenCode",
    shortTag: "CLI",
    category: "coding",
    enabled: true,
    installedOnSprite: false,
    strengths: ["Multi-provider", "Fast UI & full-stack"],
    defaultModel: "anthropic/claude-sonnet-4-5",
    thinkingEffort: "medium",
    availableModels: [
      "anthropic/claude-sonnet-4-5",
      "anthropic/claude-opus-4-5",
      "openai/gpt-5.2",
      "moonshotai/kimi-k2.5",
      "google/gemini-2.5-pro",
    ],
    authMode: "sprite_connector",
    keysOutsideSprite: true,
  },
  {
    engine: "antigravity",
    brandId: "antigravity",
    label: "Antigravity",
    shortTag: "CLI",
    category: "agentic_ide",
    enabled: true,
    installedOnSprite: false,
    strengths: ["Autonomous orchestration", "Full-stack"],
    defaultModel: "gemini-4-neon",
    thinkingEffort: "high",
    availableModels: ["gemini-4-neon", "gemini-helium", "gemini-2.5-pro"],
    authMode: "oauth_or_connector",
    keysOutsideSprite: true,
  },
  {
    engine: "codex",
    brandId: "codex",
    label: "OpenAI Codex",
    shortTag: "CLI",
    category: "coding",
    enabled: true,
    installedOnSprite: false,
    strengths: ["Tests & QA", "Systems code"],
    defaultModel: "gpt-5.2-codex",
    thinkingEffort: "medium",
    availableModels: ["gpt-5.2-codex", "gpt-5.2", "o4-mini", "o3"],
    authMode: "sprite_connector",
    keysOutsideSprite: true,
  },
  {
    engine: "cursor",
    brandId: "cursor",
    label: "Cursor Agent",
    shortTag: "CLI",
    category: "agentic_ide",
    enabled: false,
    installedOnSprite: false,
    strengths: ["Codebase edits", "Fast iteration"],
    defaultModel: "claude-4-sonnet",
    thinkingEffort: "medium",
    availableModels: ["claude-4-sonnet", "claude-4-opus", "gpt-5.2"],
    authMode: "oauth_or_connector",
    keysOutsideSprite: true,
  },
  {
    engine: "openclaw",
    brandId: "openclaw",
    label: "OpenClaw",
    shortTag: "CLI",
    category: "assistant",
    enabled: false,
    installedOnSprite: false,
    strengths: ["Browser & workflows", "Ops automation"],
    defaultModel: "claude-sonnet-4-5",
    thinkingEffort: "medium",
    availableModels: ["claude-sonnet-4-5", "gpt-5-mini", "gemini-2.5-flash"],
    authMode: "sprite_connector",
    keysOutsideSprite: true,
  },
  {
    engine: "hermes",
    brandId: "hermes",
    label: "Hermes Agent",
    shortTag: "CLI",
    category: "memory",
    enabled: false,
    installedOnSprite: false,
    strengths: ["Long-horizon memory", "Lesson learning"],
    defaultModel: "nous/hermes-4-405b",
    thinkingEffort: "medium",
    availableModels: ["nous/hermes-4-405b", "nous/hermes-4-70b", "claude-sonnet-4-5"],
    authMode: "sprite_connector",
    keysOutsideSprite: true,
  },
  {
    engine: "gemini",
    brandId: "gemini",
    label: "Gemini CLI",
    shortTag: "CLI",
    category: "planner",
    enabled: false,
    installedOnSprite: false,
    strengths: ["Large context", "Fast synthesis"],
    defaultModel: "gemini-helium",
    thinkingEffort: "medium",
    availableModels: ["gemini-helium", "gemini-4-neon", "gemini-2.5-pro", "gemini-2.5-flash"],
    authMode: "zero_key_gateway",
    keysOutsideSprite: true,
  },
];

const DEFAULT_ROLE_ASSIGNMENTS: Record<ExecutiveRole, RoleDefaultAssignment> = {
  CEO: { engine: "antigravity", model: "gemini-4-neon", thinkingEffort: "medium" },
  CTO: { engine: "claude-code", model: "claude-opus-4-5", thinkingEffort: "high" },
  CFO: { engine: "codex", model: "gpt-5.2-codex", thinkingEffort: "medium" },
  CMO: { engine: "opencode", model: "anthropic/claude-sonnet-4-5", thinkingEffort: "medium" },
};

const ROLE_DESCRIPTIONS: Array<{
  role: ExecutiveRole;
  label: string;
}> = [
  { role: "CEO", label: "CEO · Planning" },
  { role: "CTO", label: "CTO · Engineering" },
  { role: "CFO", label: "CFO · QA & Budget" },
  { role: "CMO", label: "CMO · UI & Docs" },
];

const EFFORTS: Array<{ id: ThinkingEffort; label: string }> = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Med" },
  { id: "high", label: "High" },
  { id: "xhigh", label: "XHigh" },
  { id: "max", label: "2xHigh" },
];

const CLI_LOGO_SLUG: Record<WorkerCliEngine, string> = {
  "claude-code": "anthropic",
  opencode: "opencode",
  antigravity: "google",
  codex: "openai",
  cursor: "cursor",
  openclaw: "openclaw",
  hermes: "hermes",
  gemini: "google",
};

function ProviderLogo({
  providerId,
  name,
  size = 18,
}: {
  providerId: string;
  name: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const logoSlug = providerId === "gemini" ? "google" : providerId;

  if (
    failed ||
    providerId === "custom" ||
    providerId === "openclaw" ||
    providerId === "hermes"
  ) {
    return (
      <span
        style={{ width: size + 6, height: size + 6 }}
        className="flex shrink-0 items-center justify-center rounded-[6px] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
      >
        <Cpu style={{ width: size - 4, height: size - 4 }} />
      </span>
    );
  }

  return (
    <span
      style={{ width: size + 6, height: size + 6 }}
      className="flex shrink-0 items-center justify-center rounded-[6px] bg-[var(--bg-subtle)]/70 p-[3px]"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`https://models.dev/logos/${encodeURIComponent(logoSlug)}.svg`}
        alt={`${name} logo`}
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailed(true)}
        className="size-full object-contain opacity-90 dark:invert"
      />
    </span>
  );
}

export function AgentsModelsView({
  brainStatus,
  workerStatus,
  onSaveCoreBrain,
  onUpdateEnabledEngines,
  onSaveAdapterConfig,
  onDetectModels,
  onMintPrivateLaunchLink,
}: AgentsModelsViewProps) {
  const modelSettings = workerStatus?.modelSettings;
  const platforms: InstalledAgentPlatform[] =
    workerStatus?.installedPlatforms && workerStatus.installedPlatforms.length > 0
      ? workerStatus.installedPlatforms
      : FALLBACK_PLATFORMS;
  const enabledEngines = new Set<WorkerCliEngine>(
    workerStatus?.enabledEngines && workerStatus.enabledEngines.length > 0
      ? workerStatus.enabledEngines
      : ["claude-code", "opencode", "antigravity", "codex"]
  );
  const [optimisticRoles, setOptimisticRoles] = useState<
    Partial<Record<ExecutiveRole, RoleDefaultAssignment>>
  >({});
  const [optimisticAdapters, setOptimisticAdapters] = useState<
    Partial<Record<WorkerCliEngine, { model: string; thinkingEffort: ThinkingEffort }>>
  >({});

  const [coreProvider, setCoreProvider] = useState<CoreBrainProvider>(
    modelSettings?.coreBrain.provider || brainStatus?.coreProvider || "gemini"
  );
  const [coreModel, setCoreModel] = useState<string>(
    modelSettings?.coreBrain.model ||
      brainStatus?.coreModel ||
      brainStatus?.primaryModel ||
      "gemini-4-neon"
  );
  const [coreCustomModel, setCoreCustomModel] = useState<string>("");
  const [coreBaseUrl, setCoreBaseUrl] = useState<string>(
    modelSettings?.coreBrain.baseUrl || brainStatus?.coreBaseUrl || ""
  );
  const [coreEffort, setCoreEffort] = useState<ThinkingEffort>(
    modelSettings?.coreBrain.thinkingEffort ||
      brainStatus?.coreThinkingEffort ||
      "medium"
  );
  const [coreDirty, setCoreDirty] = useState(false);
  const [coreApiKey, setCoreApiKey] = useState("");
  const [savingCore, setSavingCore] = useState(false);
  const [providerCatalog, setProviderCatalog] = useState<ProviderCatalogEntry[]>([]);
  const [catalogMeta, setCatalogMeta] = useState<{
    totalProviders: number;
    source: string;
  } | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [providerSearch, setProviderSearch] = useState("");
  const [modelSearch, setModelSearch] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [showAdvancedEndpoint, setShowAdvancedEndpoint] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadingCatalog(true);
    fetchBrainProviders(false)
      .then((res) => {
        if (cancelled) return;
        setProviderCatalog(res.providers || []);
        setCatalogMeta({
          totalProviders: res.totalProviders || res.providers.length,
          source: res.source,
        });
      })
      .catch(() => {
        // fallback curated list still works
      })
      .finally(() => {
        if (!cancelled) setLoadingCatalog(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (coreDirty) return;
    const syncedProvider =
      modelSettings?.coreBrain.provider || brainStatus?.coreProvider;
    const syncedModel =
      modelSettings?.coreBrain.model || brainStatus?.coreModel;
    const syncedBaseUrl =
      modelSettings?.coreBrain.baseUrl || brainStatus?.coreBaseUrl;
    const syncedEffort =
      modelSettings?.coreBrain.thinkingEffort || brainStatus?.coreThinkingEffort;
    if (syncedProvider) setCoreProvider(syncedProvider);
    if (syncedModel) setCoreModel(syncedModel);
    if (syncedBaseUrl !== undefined) setCoreBaseUrl(syncedBaseUrl || "");
    if (syncedEffort) setCoreEffort(syncedEffort);
  }, [
    coreDirty,
    modelSettings?.coreBrain.provider,
    modelSettings?.coreBrain.model,
    modelSettings?.coreBrain.baseUrl,
    modelSettings?.coreBrain.thinkingEffort,
    brainStatus?.coreProvider,
    brainStatus?.coreModel,
    brainStatus?.coreBaseUrl,
    brainStatus?.coreThinkingEffort,
  ]);

  const [customModels, setCustomModels] = useState<Record<string, string>>({});
  const [detectingEngine, setDetectingEngine] = useState<WorkerCliEngine | null>(
    null
  );
  const [launchingEngine, setLaunchingEngine] = useState<WorkerCliEngine | null>(
    null
  );
  const [savingEngine, setSavingEngine] = useState<WorkerCliEngine | null>(null);

  async function handleSaveCoreSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (savingCore) return;
    setSavingCore(true);
    try {
      const effectiveModel = coreCustomModel.trim() || coreModel;
      await onSaveCoreBrain({
        provider: coreProvider,
        model: effectiveModel,
        baseUrl: coreBaseUrl.trim() || undefined,
        thinkingEffort: coreEffort,
        apiKey: coreApiKey.trim() || undefined,
      });
      setCoreApiKey("");
      setCoreCustomModel("");
      setCoreDirty(false);
    } finally {
      setSavingCore(false);
    }
  }

  async function handleTogglePlatform(engine: WorkerCliEngine) {
    const next = new Set(enabledEngines);
    if (next.has(engine)) {
      if (next.size <= 1) return;
      next.delete(engine);
    } else {
      next.add(engine);
    }
    await onUpdateEnabledEngines(Array.from(next));
  }

  async function handleSaveEngineModel(
    engine: WorkerCliEngine,
    model: string,
    effort: ThinkingEffort,
    customModelId?: string
  ) {
    setOptimisticAdapters((prev) => ({
      ...prev,
      [engine]: { model, thinkingEffort: effort },
    }));
    setSavingEngine(engine);
    try {
      await onSaveAdapterConfig({
        engine,
        model,
        customModelId: customModelId !== undefined ? customModelId.trim() : undefined,
        thinkingEffort: effort,
      });
    } finally {
      setSavingEngine(null);
    }
  }

  async function handleSaveRoleDefault(
    role: ExecutiveRole,
    next: RoleDefaultAssignment
  ) {
    setOptimisticRoles((prev) => ({ ...prev, [role]: next }));
    await onSaveAdapterConfig({
      roleDefaults: {
        [role]: next,
      },
    });
  }

  async function handleDetectClick(engine: WorkerCliEngine) {
    setDetectingEngine(engine);
    try {
      await onDetectModels(engine);
    } finally {
      setDetectingEngine(null);
    }
  }

  async function handleLaunchPrivate(engine: WorkerCliEngine) {
    setLaunchingEngine(engine);
    try {
      const link = await onMintPrivateLaunchLink(engine);
      if (link?.signedLaunchPath) {
        window.open(`${API_URL}${link.signedLaunchPath}`, "_blank", "noopener,noreferrer");
      }
    } finally {
      setLaunchingEngine(null);
    }
  }

  const selectedProviderEntry = providerCatalog.find(
    (p) => p.id === coreProvider
  );
  const coreModelEntries: ProviderCatalogModel[] =
    selectedProviderEntry && selectedProviderEntry.models.length > 0
      ? selectedProviderEntry.models
      : (FALLBACK_CORE_MODELS_BY_PROVIDER[coreProvider] || [coreModel]).map(
          (id) => ({ id, name: id })
        );

  const normalizedSearch = providerSearch.trim().toLowerCase();
  const effectiveCatalog: ProviderCatalogEntry[] =
    providerCatalog.length > 0
      ? providerCatalog
      : [
          { id: "gemini", name: "Google Gemini", protocol: "gemini", envVars: [], featured: true, models: FALLBACK_CORE_MODELS_BY_PROVIDER.gemini.map((id) => ({ id, name: id })) },
          { id: "anthropic", name: "Anthropic Claude", protocol: "anthropic", envVars: [], featured: true, models: FALLBACK_CORE_MODELS_BY_PROVIDER.anthropic.map((id) => ({ id, name: id })) },
          { id: "openai", name: "OpenAI", protocol: "openai-compatible", baseUrl: "https://api.openai.com/v1", envVars: [], featured: true, models: FALLBACK_CORE_MODELS_BY_PROVIDER.openai.map((id) => ({ id, name: id })) },
          { id: "moonshotai", name: "Moonshot AI (Kimi)", protocol: "openai-compatible", baseUrl: "https://api.moonshot.ai/v1", envVars: [], featured: true, models: FALLBACK_CORE_MODELS_BY_PROVIDER.moonshotai.map((id) => ({ id, name: id })) },
          { id: "deepseek", name: "DeepSeek", protocol: "openai-compatible", baseUrl: "https://api.deepseek.com/v1", envVars: [], featured: true, models: FALLBACK_CORE_MODELS_BY_PROVIDER.deepseek.map((id) => ({ id, name: id })) },
          { id: "openrouter", name: "OpenRouter", protocol: "openai-compatible", baseUrl: "https://openrouter.ai/api/v1", envVars: [], featured: true, models: FALLBACK_CORE_MODELS_BY_PROVIDER.openrouter.map((id) => ({ id, name: id })) },
          { id: "groq", name: "Groq", protocol: "openai-compatible", baseUrl: "https://api.groq.com/openai/v1", envVars: [], featured: true, models: FALLBACK_CORE_MODELS_BY_PROVIDER.groq.map((id) => ({ id, name: id })) },
          { id: "xai", name: "xAI (Grok)", protocol: "openai-compatible", baseUrl: "https://api.x.ai/v1", envVars: [], featured: true, models: FALLBACK_CORE_MODELS_BY_PROVIDER.xai.map((id) => ({ id, name: id })) },
          { id: "mistral", name: "Mistral AI", protocol: "openai-compatible", baseUrl: "https://api.mistral.ai/v1", envVars: [], featured: true, models: FALLBACK_CORE_MODELS_BY_PROVIDER.mistral.map((id) => ({ id, name: id })) },
        ];

  const filteredCatalog = normalizedSearch
    ? effectiveCatalog.filter(
        (p) =>
          p.id.toLowerCase().includes(normalizedSearch) ||
          p.name.toLowerCase().includes(normalizedSearch) ||
          p.models.some(
            (m) =>
              m.id.toLowerCase().includes(normalizedSearch) ||
              m.name.toLowerCase().includes(normalizedSearch)
          )
      )
    : effectiveCatalog;
  const featuredProviders = filteredCatalog.filter((p) => p.featured);
  const otherProviders = filteredCatalog.filter((p) => !p.featured);

  const normalizedModelSearch = modelSearch.trim().toLowerCase();
  const filteredModels = normalizedModelSearch
    ? coreModelEntries.filter(
        (m) =>
          m.id.toLowerCase().includes(normalizedModelSearch) ||
          m.name.toLowerCase().includes(normalizedModelSearch)
      )
    : coreModelEntries;

  const isSelectedProviderSaved =
    modelSettings?.coreBrain.provider === coreProvider &&
    Boolean(modelSettings?.coreBrain.apiKeyConfigured);
  const needsCustomBaseUrl =
    coreProvider === "custom" ||
    coreProvider === "ollama" ||
    (selectedProviderEntry?.protocol === "openai-compatible" &&
      !selectedProviderEntry?.baseUrl);

  function providerMonogram(name: string, id: string): string {
    const clean = (name || id).replace(/[^a-zA-Z0-9 ]/g, "").trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return clean.slice(0, 2).toUpperCase() || "AI";
  }

  function formatContextWindow(tokens?: number): string | null {
    if (!tokens || tokens <= 0) return null;
    if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
    if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}K`;
    return `${tokens}`;
  }

  function selectProvider(nextProv: CoreBrainProvider) {
    const entry = effectiveCatalog.find((p) => p.id === nextProv);
    setCoreDirty(true);
    setCoreProvider(nextProv);
    setModelSearch("");
    setCoreCustomModel("");
    const nextModel =
      entry?.models[0]?.id ||
      FALLBACK_CORE_MODELS_BY_PROVIDER[nextProv]?.[0] ||
      "custom-model";
    setCoreModel(nextModel);
    setCoreBaseUrl(entry?.baseUrl || "");
  }

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col gap-[26px] overflow-y-auto bg-[var(--bg-app)] px-4 py-5 sm:px-6 sm:py-8 lg:px-[72px] lg:py-[44px]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
            Agents &amp; Models
          </h1>
          <span className="text-[13px] text-[var(--ink-muted)]">
            Providers, CLIs &amp; role routing
          </span>
        </div>
        <div className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-[var(--accent-green)]">
          <ShieldCheck className="size-[13.5px]" />
          0 keys in Sprite
        </div>
      </div>

      {/* Section 1: OpenCode-Style Master-Detail Core Brain Provider & Model Picker */}
      <form
        onSubmit={handleSaveCoreSubmit}
        className="flex shrink-0 flex-col overflow-hidden rounded-[16px] border border-[var(--border-card)] bg-[var(--bg-card)]"
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
              Core Brain
            </h2>
            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
              {catalogMeta ? `${catalogMeta.totalProviders} providers` : "OpenCode"}
            </span>
          </div>

          <div className="flex items-center gap-2 text-[12px]">
            <span
              className={`inline-flex items-center gap-1.5 font-medium ${
                modelSettings?.coreBrain.apiKeyConfigured || brainStatus?.apiKeyConfigured
                  ? "text-[var(--accent-green)]"
                  : "text-[var(--ink-secondary)]"
              }`}
            >
              <span
                className={`size-[7px] rounded-full ${
                  modelSettings?.coreBrain.apiKeyConfigured || brainStatus?.apiKeyConfigured
                    ? "bg-[var(--accent-green)]"
                    : "bg-amber-400"
                }`}
              />
              {modelSettings?.coreBrain.apiKeyConfigured || brainStatus?.apiKeyConfigured
                ? `${modelSettings?.coreBrain.provider || brainStatus?.coreProvider} · ${modelSettings?.coreBrain.model || brainStatus?.coreModel}`
                : "Sprite Connector"}
            </span>
          </div>
        </div>

        {/* Master-Detail Split */}
        <div className="grid grid-cols-1 lg:grid-cols-[276px_1fr]">
          {/* Left Rail: Searchable OpenCode Provider List */}
          <div className="flex flex-col border-b border-[var(--border-subtle)] bg-[var(--bg-app)]/40 lg:border-r lg:border-b-0">
            <div className="border-b border-[var(--border-subtle)] p-3">
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2.5 size-[14px] text-[var(--ink-muted)]" />
                <input
                  type="search"
                  value={providerSearch}
                  onChange={(e) => setProviderSearch(e.target.value)}
                  placeholder={`Filter ${catalogMeta?.totalProviders || 320} providers…`}
                  className="w-full rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-card)] py-[7px] pl-8 pr-3 text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--ink-secondary)]"
                />
              </div>
            </div>

            <div className="max-h-[340px] overflow-y-auto p-2 lg:max-h-[400px]">
              {featuredProviders.length > 0 && (
                <div className="mb-2">
                  <div className="px-2 py-1 text-[10.5px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                    Popular
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {featuredProviders.map((p) => {
                      const active = coreProvider === p.id;
                      const isConnected =
                        modelSettings?.coreBrain.provider === p.id &&
                        Boolean(modelSettings?.coreBrain.apiKeyConfigured);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => selectProvider(p.id)}
                          className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[9px] px-2.5 py-2 text-left transition-colors ${
                            active
                              ? "bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.08)] ring-1 ring-[var(--border-card)]"
                              : "text-[var(--ink-secondary)] hover:bg-[var(--bg-card)]/60 hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <ProviderLogo providerId={p.id} name={p.name} size={16} />
                            <span className="truncate text-[13px] font-medium">
                              {p.name}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {isConnected && (
                              <span className="size-[6px] rounded-full bg-[var(--accent-green)]" />
                            )}
                            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                              {p.models.length}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {otherProviders.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10.5px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                    All Providers ({otherProviders.length})
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {otherProviders.map((p) => {
                      const active = coreProvider === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => selectProvider(p.id)}
                          className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[9px] px-2.5 py-1.5 text-left transition-colors ${
                            active
                              ? "bg-[var(--bg-card)] text-[var(--ink-primary)] ring-1 ring-[var(--border-card)]"
                              : "text-[var(--ink-secondary)] hover:bg-[var(--bg-card)]/60 hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <ProviderLogo providerId={p.id} name={p.name} size={14} />
                            <span className="truncate text-[12.5px]">{p.name}</span>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] text-[var(--ink-muted)]">
                            {p.models.length}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {filteredCatalog.length === 0 && (
                <div className="px-3 py-6 text-center text-[12.5px] text-[var(--ink-muted)]">
                  No providers match &ldquo;{providerSearch}&rdquo;
                </div>
              )}
            </div>
          </div>

          {/* Right Pane: Selected Provider Credentials & Model Selector */}
          <div className="flex flex-col justify-between gap-5 p-5">
            {/* Selected Provider Header + Inline API Key */}
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <ProviderLogo
                    providerId={coreProvider}
                    name={selectedProviderEntry?.name || coreProvider}
                    size={22}
                  />
                  <div>
                    <h3 className="text-[15.5px] font-semibold text-[var(--ink-primary)]">
                      {selectedProviderEntry?.name || coreProvider}
                    </h3>
                    <p className="font-mono text-[11.5px] text-[var(--ink-muted)]">
                      {coreProvider} ·{" "}
                      {selectedProviderEntry?.protocol === "gemini"
                        ? "Gemini API"
                        : selectedProviderEntry?.protocol === "anthropic"
                          ? "Anthropic Messages"
                          : selectedProviderEntry?.baseUrl || coreBaseUrl || "OpenAI-Compatible"}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAdvancedEndpoint((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
                >
                  <SlidersHorizontal className="size-[12.5px]" />
                  {showAdvancedEndpoint || needsCustomBaseUrl
                    ? "Hide endpoint"
                    : "Endpoint / Custom ID"}
                </button>
              </div>

              {/* Inline API Key Bar */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex flex-1 items-center">
                  <KeyRound className="pointer-events-none absolute left-3 size-[14px] text-[var(--ink-muted)]" />
                  <input
                    type={showApiKey ? "text" : "password"}
                    value={coreApiKey}
                    onChange={(e) => setCoreApiKey(e.target.value)}
                    placeholder={
                      isSelectedProviderSaved && modelSettings?.coreBrain.apiKeyHint
                        ? `Connected (${modelSettings.coreBrain.apiKeyHint}) — paste new key to rotate`
                        : coreProvider === "ollama"
                          ? "API key optional for local Ollama"
                          : `Paste ${selectedProviderEntry?.name || coreProvider} API key`
                    }
                    className="w-full rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-app)] py-[9px] pl-9 pr-9 font-mono text-[12.5px] text-[var(--ink-primary)] placeholder:font-sans placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--ink-secondary)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    aria-label={showApiKey ? "Hide API key" : "Show API key"}
                    className="absolute right-2.5 cursor-pointer text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  >
                    {showApiKey ? (
                      <EyeOff className="size-[14px]" />
                    ) : (
                      <Eye className="size-[14px]" />
                    )}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={savingCore}
                  className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] bg-[var(--ink-primary)] px-4 py-[9px] text-[13px] font-semibold text-[var(--bg-app)] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <Check className="size-[14px]" />
                  {savingCore ? "Saving…" : "Connect & Save"}
                </button>
              </div>

              {/* Optional Endpoint & Custom Model ID Drawer */}
              {(showAdvancedEndpoint || needsCustomBaseUrl) && (
                <div className="grid grid-cols-1 gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-app)]/60 p-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11.5px] font-medium text-[var(--ink-secondary)]">
                      API Base URL
                    </span>
                    <input
                      type="url"
                      value={coreBaseUrl}
                      onChange={(e) => {
                        setCoreDirty(true);
                        setCoreBaseUrl(e.target.value);
                      }}
                      placeholder={
                        selectedProviderEntry?.baseUrl || "https://api.openai.com/v1"
                      }
                      className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--ink-primary)] outline-none focus:border-[var(--ink-secondary)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11.5px] font-medium text-[var(--ink-secondary)]">
                      Custom Model ID
                    </span>
                    <input
                      type="text"
                      value={coreCustomModel}
                      onChange={(e) => {
                        setCoreDirty(true);
                        setCoreCustomModel(e.target.value);
                      }}
                      placeholder={coreModel}
                      className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--ink-primary)] outline-none focus:border-[var(--ink-secondary)]"
                    />
                  </label>
                </div>
              )}

              {/* Searchable Model List */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[var(--ink-secondary)]">
                    Select Model{" "}
                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                      ({filteredModels.length}
                      {loadingCatalog ? " · syncing…" : ""})
                    </span>
                  </span>
                  {coreModelEntries.length > 6 && (
                    <input
                      type="search"
                      value={modelSearch}
                      onChange={(e) => setModelSearch(e.target.value)}
                      placeholder="Filter models…"
                      className="w-[180px] rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-1 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--ink-secondary)]"
                    />
                  )}
                </div>

                <div className="max-h-[210px] divide-y divide-[var(--border-subtle)]/60 overflow-y-auto rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-app)]/50">
                  {filteredModels.map((m) => {
                    const selected = !coreCustomModel.trim() && coreModel === m.id;
                    const ctx = formatContextWindow(m.contextLimit);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setCoreDirty(true);
                          setCoreCustomModel("");
                          setCoreModel(m.id);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors ${
                          selected
                            ? "bg-[var(--bg-card)] text-[var(--ink-primary)]"
                            : "text-[var(--ink-secondary)] hover:bg-[var(--bg-card)]/60 hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`flex size-[16px] shrink-0 items-center justify-center rounded-full border ${
                              selected
                                ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-app)]"
                                : "border-[var(--border-subtle)]"
                            }`}
                          >
                            {selected && <Check className="size-[10px]" />}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-medium text-[var(--ink-primary)]">
                              {m.name}
                            </div>
                            {m.name !== m.id && (
                              <div className="truncate font-mono text-[11px] text-[var(--ink-muted)]">
                                {m.id}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10.5px] text-[var(--ink-muted)]">
                          {m.reasoning && (
                            <span className="rounded-[5px] border border-[var(--border-subtle)] px-1.5 py-0.5 text-[var(--ink-secondary)]">
                              Reasoning
                            </span>
                          )}
                          {ctx && (
                            <span className="rounded-[5px] border border-[var(--border-subtle)] px-1.5 py-0.5">
                              {ctx}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}

                  {filteredModels.length === 0 && (
                    <div className="px-3 py-4 text-center text-[12px] text-[var(--ink-muted)]">
                      No models match &ldquo;{modelSearch}&rdquo; — open{" "}
                      <button
                        type="button"
                        onClick={() => setShowAdvancedEndpoint(true)}
                        className="cursor-pointer underline hover:text-[var(--ink-primary)]"
                      >
                        Endpoint / Custom ID
                      </button>{" "}
                      to enter any custom model ID.
                    </div>
                  )}
                </div>

                {/* Contextual Thinking Level Selector for the Selected Model */}
                {(coreCustomModel.trim() || coreModel) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-app)]/60 px-3 py-2">
                    <div className="flex items-center gap-2 text-[12px]">
                      <span className="font-medium text-[var(--ink-secondary)]">
                        Thinking Level
                      </span>
                      <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                        {coreCustomModel.trim() || coreModel}
                      </span>
                    </div>
                    <div className="inline-flex rounded-[8px] bg-[var(--bg-subtle)] p-[2px]">
                      {EFFORTS.map((eff) => {
                        const active = coreEffort === eff.id;
                        return (
                          <button
                            key={eff.id}
                            type="button"
                            onClick={() => {
                              setCoreDirty(true);
                              setCoreEffort(eff.id);
                            }}
                            className={`cursor-pointer rounded-[6px] px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                              active
                                ? "bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-xs"
                                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                            }`}
                          >
                            {eff.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* Section 2: 8 Agentic Platforms */}
      <div className="flex shrink-0 flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
            Agent CLIs ({platforms.length})
          </h2>
          <span className="font-mono text-[11.5px] text-[var(--ink-muted)]">
            {workerStatus?.spriteName || "infinite-sprite-01"}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {platforms.map((platform) => {
            const adapter = modelSettings?.adapters?.[platform.engine];
            const optimistic = optimisticAdapters[platform.engine];
            const currentModel =
              optimistic?.model ||
              adapter?.model ||
              platform.defaultModel ||
              platform.availableModels?.[0] ||
              "";
            const currentEffort: ThinkingEffort =
              optimistic?.thinkingEffort ||
              adapter?.thinkingEffort ||
              platform.thinkingEffort ||
              "medium";
            const modelList = Array.from(
              new Set([
                ...(adapter?.detectedModels || []),
                ...(platform.availableModels || []),
                ...(currentModel ? [currentModel] : []),
              ])
            );
            const customVal =
              customModels[platform.engine] ?? adapter?.customModelId ?? "";
            const isEnabled = enabledEngines.has(platform.engine);

            return (
              <div
                key={platform.engine}
                className="flex flex-col gap-[14px] rounded-[20px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[18px]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-[3px]">
                    <div className="flex flex-wrap items-center gap-[8px]">
                      <ProviderLogo
                        providerId={CLI_LOGO_SLUG[platform.engine]}
                        name={platform.label}
                        size={16}
                      />
                      <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                        {platform.label}
                      </h3>
                      <span className="rounded-full bg-[var(--bg-subtle)] px-[8px] py-[1.5px] text-[10.5px] font-medium text-[var(--ink-secondary)]">
                        {platform.shortTag}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-[6px] text-[11.5px] text-[var(--ink-secondary)]">
                      <span
                        className={`inline-flex items-center gap-[4px] font-medium ${
                          platform.installedOnSprite
                            ? "text-[var(--accent-green)]"
                            : "text-[var(--ink-secondary)]"
                        }`}
                      >
                        <span
                          className={`size-[6px] rounded-full ${
                            platform.installedOnSprite
                              ? "bg-[var(--accent-green)]"
                              : "bg-[var(--ink-secondary)]/50"
                          }`}
                        />
                        {platform.installedOnSprite
                          ? `Installed on Sprite${platform.version ? ` · ${platform.version}` : ""}`
                          : "Zero-Key Connector Ready"}
                      </span>
                      <span>·</span>
                      <span>{platform.strengths.slice(0, 2).join(", ")}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleTogglePlatform(platform.engine)}
                    className={`shrink-0 cursor-pointer rounded-full px-[11px] py-[4px] text-[11.5px] font-semibold transition-colors ${
                      isEnabled
                        ? "bg-[var(--accent-blue)]/14 text-[var(--accent-blue)]"
                        : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    {isEnabled ? "Enabled" : "Disabled"}
                  </button>
                </div>

                {/* Model dropdown + Detect from Sprite */}
                <div className="flex flex-col gap-[8px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-medium text-[var(--ink-secondary)]">
                      Default Model (`--model`)
                    </span>
                    <button
                      type="button"
                      disabled={detectingEngine === platform.engine}
                      onClick={() => void handleDetectClick(platform.engine)}
                      className="inline-flex cursor-pointer items-center gap-[4px] text-[11.5px] font-medium text-[var(--accent-blue)] hover:underline disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`size-[11px] ${
                          detectingEngine === platform.engine ? "animate-spin" : ""
                        }`}
                      />
                      {detectingEngine === platform.engine
                        ? "Detecting..."
                        : "Detect from Sprite"}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-[8px] sm:grid-cols-2">
                    <select
                      value={currentModel}
                      onChange={(e) =>
                        void handleSaveEngineModel(
                          platform.engine,
                          e.target.value,
                          currentEffort,
                          customVal
                        )
                      }
                      className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-[10px] py-[7px] text-[12.5px] text-[var(--ink-primary)] outline-none focus:border-[var(--accent-blue)]"
                    >
                      {modelList.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center gap-[6px]">
                      <input
                        type="text"
                        value={customVal}
                        onChange={(e) =>
                          setCustomModels((prev) => ({
                            ...prev,
                            [platform.engine]: e.target.value,
                          }))
                        }
                        placeholder="Custom model ID (optional)"
                        className="min-w-0 flex-1 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-[10px] py-[7px] text-[12.5px] text-[var(--ink-primary)] outline-none focus:border-[var(--accent-blue)]"
                      />
                      <button
                        type="button"
                        disabled={savingEngine === platform.engine}
                        onClick={() =>
                          void handleSaveEngineModel(
                            platform.engine,
                            customVal.trim() || currentModel,
                            currentEffort,
                            customVal
                          )
                        }
                        className="shrink-0 cursor-pointer rounded-[10px] bg-[var(--bg-subtle)] px-[10px] py-[7px] text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
                      >
                        Set
                      </button>
                    </div>
                  </div>
                </div>

                {/* Thinking Effort + Private Owner-Only Launch */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-[10px]">
                  <div className="flex items-center gap-[6px]">
                    <span className="text-[11.5px] text-[var(--ink-secondary)]">
                      Thinking:
                    </span>
                    <div className="inline-flex rounded-full bg-[var(--bg-subtle)] p-[2px]">
                      {EFFORTS.map((eff) => (
                        <button
                          key={eff.id}
                          type="button"
                          onClick={() =>
                            void handleSaveEngineModel(
                              platform.engine,
                              currentModel,
                              eff.id,
                              customVal
                            )
                          }
                          className={`cursor-pointer rounded-full px-[8px] py-[2.5px] text-[11px] font-medium transition-colors ${
                            currentEffort === eff.id
                              ? "bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-xs"
                              : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          {eff.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={launchingEngine === platform.engine}
                    onClick={() => void handleLaunchPrivate(platform.engine)}
                    title="Mints a 15-minute owner-only signed launch link on Fly.io Sprite"
                    className="inline-flex cursor-pointer items-center gap-[5px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-app)] px-[10px] py-[4px] text-[11.5px] font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-blue)] hover:text-[var(--accent-blue)] disabled:opacity-50"
                  >
                    <Lock className="size-[11px]" />
                    {launchingEngine === platform.engine
                      ? "Minting..."
                      : "Private Sprite URL"}
                    <ExternalLink className="size-[11px]" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Role Defaults */}
      <div className="flex shrink-0 flex-col gap-3.5 rounded-[16px] border border-[var(--border-card)] bg-[var(--bg-card)] p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
            Role Defaults
          </h2>
          <span className="font-mono text-[11px] text-[var(--ink-muted)]">
            4 roles
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {ROLE_DESCRIPTIONS.map(({ role, label }) => {
            const assigned =
              optimisticRoles[role] ||
              modelSettings?.roleDefaults?.[role] ||
              DEFAULT_ROLE_ASSIGNMENTS[role];
            const platformObj =
              platforms.find((p) => p.engine === assigned.engine) || platforms[0];
            const adapterForEngine = modelSettings?.adapters?.[assigned.engine];
            const roleModels = Array.from(
              new Set([
                ...(adapterForEngine?.detectedModels || []),
                ...(platformObj?.availableModels || []),
                ...(platformObj?.defaultModel ? [platformObj.defaultModel] : []),
                ...(assigned.model ? [assigned.model] : []),
              ])
            ).filter(Boolean);
            const selectedModel =
              assigned.model && roleModels.includes(assigned.model)
                ? assigned.model
                : roleModels[0] || "";

            return (
              <div
                key={role}
                className="flex flex-col gap-2.5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-app)]/60 p-3.5"
              >
                <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  {label}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <select
                    aria-label={`${role} platform`}
                    value={assigned.engine}
                    onChange={(e) => {
                      const nextEngine = e.target.value as WorkerCliEngine;
                      const nextPlat = platforms.find((p) => p.engine === nextEngine);
                      const nextModel =
                        modelSettings?.adapters?.[nextEngine]?.model ||
                        nextPlat?.defaultModel ||
                        nextPlat?.availableModels?.[0];
                      void handleSaveRoleDefault(role, {
                        engine: nextEngine,
                        model: nextModel,
                        thinkingEffort: assigned.thinkingEffort || "medium",
                      });
                    }}
                    className="cursor-pointer rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-[7px] text-[12px] text-[var(--ink-primary)] outline-none focus:border-[var(--ink-secondary)]"
                  >
                    {platforms.map((p) => (
                      <option key={p.engine} value={p.engine}>
                        {p.label}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={`${role} model`}
                    value={selectedModel}
                    onChange={(e) =>
                      void handleSaveRoleDefault(role, {
                        engine: assigned.engine,
                        model: e.target.value,
                        thinkingEffort: assigned.thinkingEffort || "medium",
                      })
                    }
                    className="cursor-pointer rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-[7px] font-mono text-[11.5px] text-[var(--ink-primary)] outline-none focus:border-[var(--ink-secondary)]"
                  >
                    {roleModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={`${role} thinking effort`}
                    value={assigned.thinkingEffort || "medium"}
                    onChange={(e) =>
                      void handleSaveRoleDefault(role, {
                        engine: assigned.engine,
                        model: selectedModel,
                        thinkingEffort: e.target.value as ThinkingEffort,
                      })
                    }
                    className="cursor-pointer rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-[7px] text-[12px] capitalize text-[var(--ink-primary)] outline-none focus:border-[var(--ink-secondary)]"
                  >
                    <option value="low">Low effort</option>
                    <option value="medium">Medium effort</option>
                    <option value="high">High effort</option>
                    <option value="xhigh">XHigh effort</option>
                    <option value="max">2xHigh / Max</option>
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
