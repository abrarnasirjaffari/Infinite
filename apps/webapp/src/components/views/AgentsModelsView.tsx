"use client";

import { useEffect, useState } from "react";
import type {
  BrainStatusInfo,
  CoreBrainProvider,
  ExecutiveRole,
  InstalledAgentPlatform,
  RoleDefaultAssignment,
  ThinkingEffort,
  WorkerCliEngine,
  WorkerRuntimeStatus,
} from "@infinite/shared";
import {
  Check,
  Cpu,
  ExternalLink,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { API_URL } from "@/lib/api";

interface AgentsModelsViewProps {
  brainStatus: BrainStatusInfo | null;
  workerStatus: WorkerRuntimeStatus | null;
  onSaveCoreBrain: (input: {
    provider: CoreBrainProvider;
    model: string;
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

const CORE_MODELS_BY_PROVIDER: Record<CoreBrainProvider, string[]> = {
  gemini: [
    "gemini-4-neon",
    "gemini-helium",
    "gemini-4-hydrogen",
    "gemini-2.5-pro",
    "gemini-2.5-flash",
  ],
  anthropic: ["claude-opus-4-5", "claude-sonnet-4-5", "claude-haiku-4-5"],
  openai: ["gpt-5.2", "gpt-5-mini", "o4-mini"],
};

const ROLE_DESCRIPTIONS: Array<{
  role: ExecutiveRole;
  label: string;
  scope: string;
}> = [
  { role: "CEO", label: "CEO · Planning & Architect", scope: "Goal decomposition, milestones & strategy" },
  { role: "CTO", label: "CTO · Core & Backend", scope: "Multi-file engineering, APIs & systems" },
  { role: "CFO", label: "CFO · QA, Tests & Budget", scope: "Verification, tests & cost discipline" },
  { role: "CMO", label: "CMO · UI, Design & Copy", scope: "Frontend polish, responsive CSS & docs" },
];

const EFFORTS: ThinkingEffort[] = ["low", "medium", "high"];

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
    workerStatus?.installedPlatforms || [];
  const enabledEngines = new Set<WorkerCliEngine>(
    workerStatus?.enabledEngines || []
  );

  const [coreProvider, setCoreProvider] = useState<CoreBrainProvider>(
    modelSettings?.coreBrain.provider || brainStatus?.coreProvider || "gemini"
  );
  const [coreModel, setCoreModel] = useState<string>(
    modelSettings?.coreBrain.model ||
      brainStatus?.coreModel ||
      brainStatus?.primaryModel ||
      "gemini-4-neon"
  );
  const [coreDirty, setCoreDirty] = useState(false);
  const [coreApiKey, setCoreApiKey] = useState("");
  const [savingCore, setSavingCore] = useState(false);

  useEffect(() => {
    if (coreDirty) return;
    const syncedProvider =
      modelSettings?.coreBrain.provider || brainStatus?.coreProvider;
    const syncedModel =
      modelSettings?.coreBrain.model || brainStatus?.coreModel;
    if (syncedProvider) setCoreProvider(syncedProvider);
    if (syncedModel) setCoreModel(syncedModel);
  }, [
    coreDirty,
    modelSettings?.coreBrain.provider,
    modelSettings?.coreBrain.model,
    brainStatus?.coreProvider,
    brainStatus?.coreModel,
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
      await onSaveCoreBrain({
        provider: coreProvider,
        model: coreModel,
        apiKey: coreApiKey.trim() || undefined,
      });
      setCoreApiKey("");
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

  const coreModelsList = CORE_MODELS_BY_PROVIDER[coreProvider] || [];

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col gap-[26px] overflow-y-auto bg-[var(--bg-app)] px-4 py-5 sm:px-6 sm:py-8 lg:px-[72px] lg:py-[44px]">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-[4px]">
          <h1 className="text-[28px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
            Agents &amp; Models
          </h1>
          <p className="text-[14.5px] text-[var(--ink-secondary)]">
            Configure Infinite&apos;s core brain, per-platform default models, thinking effort, role routing, and private owner-only Sprite launchers.
          </p>
        </div>
        <div className="inline-flex items-center gap-[6px] rounded-full border border-[var(--accent-green)]/25 bg-[var(--accent-green)]/10 px-[12px] py-[6px] text-[12px] font-semibold text-[var(--accent-green)]">
          <ShieldCheck className="size-[14px]" />
          0 Raw Keys Inside Fly.io Sprite
        </div>
      </div>

      {/* Section 1: Infinite Core Brain Model & API Key */}
      <form
        onSubmit={handleSaveCoreSubmit}
        className="flex flex-col gap-[16px] rounded-[20px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[20px] sm:p-[24px]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-[10px]">
            <div className="flex size-[36px] items-center justify-center rounded-[12px] bg-[var(--accent-blue)]/12 text-[var(--accent-blue)]">
              <Sparkles className="size-[18px]" />
            </div>
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                Infinite Core Brain Model &amp; API Key
              </h2>
              <p className="text-[12.5px] text-[var(--ink-secondary)]">
                Powers Infinite&apos;s PM Brain, planning, and orchestration. Stored securely on the control plane outside the Sprite.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-[5px] rounded-full px-[10px] py-[4px] text-[11.5px] font-semibold ${
              modelSettings?.coreBrain.apiKeyConfigured || brainStatus?.apiKeyConfigured
                ? "bg-[var(--accent-green)]/12 text-[var(--accent-green)]"
                : "bg-amber-500/12 text-amber-600 dark:text-amber-400"
            }`}
          >
            <KeyRound className="size-[12px]" />
            {modelSettings?.coreBrain.apiKeyConfigured || brainStatus?.apiKeyConfigured
              ? `Key configured (${modelSettings?.coreBrain.apiKeyHint || brainStatus?.apiKeyHint || "env"})`
              : "Using Zero-Key Sprite Connector"}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-[12px] md:grid-cols-3">
          <label className="flex flex-col gap-[5px]">
            <span className="text-[12px] font-medium text-[var(--ink-secondary)]">
              Core Provider
            </span>
            <select
              value={coreProvider}
              onChange={(e) => {
                const nextProv = e.target.value as CoreBrainProvider;
                setCoreDirty(true);
                setCoreProvider(nextProv);
                setCoreModel(CORE_MODELS_BY_PROVIDER[nextProv][0]);
              }}
              className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-[12px] py-[9px] text-[13.5px] text-[var(--ink-primary)] outline-none focus:border-[var(--accent-blue)]"
            >
              <option value="gemini">Google Gemini</option>
              <option value="anthropic">Anthropic Claude</option>
              <option value="openai">OpenAI</option>
            </select>
          </label>

          <label className="flex flex-col gap-[5px]">
            <span className="text-[12px] font-medium text-[var(--ink-secondary)]">
              Core Brain Model
            </span>
            <select
              value={coreModelsList.includes(coreModel) ? coreModel : coreModelsList[0]}
              onChange={(e) => {
                setCoreDirty(true);
                setCoreModel(e.target.value);
              }}
              className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-[12px] py-[9px] text-[13.5px] text-[var(--ink-primary)] outline-none focus:border-[var(--accent-blue)]"
            >
              {coreModelsList.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-[5px]">
            <span className="text-[12px] font-medium text-[var(--ink-secondary)]">
              API Key (stored outside Sprite)
            </span>
            <input
              type="password"
              value={coreApiKey}
              onChange={(e) => setCoreApiKey(e.target.value)}
              placeholder={
                modelSettings?.coreBrain.apiKeyHint
                  ? `Saved (${modelSettings.coreBrain.apiKeyHint}) — paste to rotate`
                  : "Paste provider API key (optional)"
              }
              className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-[12px] py-[9px] text-[13.5px] text-[var(--ink-primary)] outline-none focus:border-[var(--accent-blue)]"
            />
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingCore}
            className="inline-flex cursor-pointer items-center gap-[6px] rounded-full bg-[var(--accent-blue)] px-[18px] py-[8px] text-[13px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)] disabled:opacity-50"
          >
            <Check className="size-[14px]" />
            {savingCore ? "Saving..." : "Save Core Brain"}
          </button>
        </div>
      </form>

      {/* Section 2: 8 Agentic Platforms */}
      <div className="flex flex-col gap-[14px]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[17px] font-semibold text-[var(--ink-primary)]">
              Agentic Platforms on Fly.io Sprite ({platforms.length || 8})
            </h2>
            <p className="text-[13px] text-[var(--ink-secondary)]">
              Each platform runs with its own model, thinking effort, and `--model` CLI flag inside{" "}
              <span className="font-mono text-[12px]">
                {workerStatus?.spriteName || "infinite-sprite-01"}
              </span>
              .
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-[16px] xl:grid-cols-2">
          {platforms.map((platform) => {
            const adapter = modelSettings?.adapters?.[platform.engine];
            const currentModel =
              adapter?.model || platform.defaultModel || platform.availableModels?.[0] || "";
            const currentEffort: ThinkingEffort =
              adapter?.thinkingEffort || platform.thinkingEffort || "medium";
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
                    <div className="flex flex-wrap items-center gap-[7px]">
                      <Cpu className="size-[15px] text-[var(--accent-blue)]" />
                      <h3 className="text-[15.5px] font-semibold text-[var(--ink-primary)]">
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
                          key={eff}
                          type="button"
                          onClick={() =>
                            void handleSaveEngineModel(
                              platform.engine,
                              currentModel,
                              eff,
                              customVal
                            )
                          }
                          className={`cursor-pointer rounded-full px-[9px] py-[2.5px] text-[11px] font-medium capitalize transition-colors ${
                            currentEffort === eff
                              ? "bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-xs"
                              : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          {eff}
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
      <div className="flex flex-col gap-[14px] rounded-[20px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[20px] sm:p-[24px]">
        <div>
          <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
            Executive Role Defaults
          </h2>
          <p className="text-[12.5px] text-[var(--ink-secondary)]">
            Map which platform and thinking effort automatically handles each role when Infinite builds a team.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-[10px] md:grid-cols-2">
          {ROLE_DESCRIPTIONS.map(({ role, label, scope }) => {
            const assigned = modelSettings?.roleDefaults?.[role] || {
              engine: "claude-code" as WorkerCliEngine,
              thinkingEffort: "medium" as ThinkingEffort,
            };
            const platformObj = platforms.find((p) => p.engine === assigned.engine);
            const roleModels = Array.from(
              new Set([
                ...(platformObj?.availableModels || []),
                ...(assigned.model ? [assigned.model] : []),
              ])
            );

            return (
              <div
                key={role}
                className="flex flex-col gap-[10px] rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-app)] p-[14px]"
              >
                <div>
                  <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                    {label}
                  </div>
                  <div className="text-[11.5px] text-[var(--ink-secondary)]">
                    {scope}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-[8px] sm:grid-cols-3">
                  <select
                    value={assigned.engine}
                    onChange={(e) => {
                      const nextEngine = e.target.value as WorkerCliEngine;
                      const nextPlat = platforms.find((p) => p.engine === nextEngine);
                      void onSaveAdapterConfig({
                        roleDefaults: {
                          [role]: {
                            engine: nextEngine,
                            model: nextPlat?.defaultModel || nextPlat?.availableModels?.[0],
                            thinkingEffort: assigned.thinkingEffort || "medium",
                          },
                        },
                      });
                    }}
                    className="rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[8px] py-[6px] text-[12px] text-[var(--ink-primary)]"
                  >
                    {platforms.map((p) => (
                      <option key={p.engine} value={p.engine}>
                        {p.label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={assigned.model || roleModels[0] || ""}
                    onChange={(e) =>
                      void onSaveAdapterConfig({
                        roleDefaults: {
                          [role]: {
                            engine: assigned.engine,
                            model: e.target.value,
                            thinkingEffort: assigned.thinkingEffort || "medium",
                          },
                        },
                      })
                    }
                    className="rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[8px] py-[6px] text-[12px] text-[var(--ink-primary)]"
                  >
                    {roleModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>

                  <select
                    value={assigned.thinkingEffort || "medium"}
                    onChange={(e) =>
                      void onSaveAdapterConfig({
                        roleDefaults: {
                          [role]: {
                            engine: assigned.engine,
                            model: assigned.model,
                            thinkingEffort: e.target.value as ThinkingEffort,
                          },
                        },
                      })
                    }
                    className="rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[8px] py-[6px] text-[12px] capitalize text-[var(--ink-primary)]"
                  >
                    <option value="low">Low effort</option>
                    <option value="medium">Medium effort</option>
                    <option value="high">High effort</option>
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
