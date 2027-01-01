"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Terminal,
} from "lucide-react";
import { AgentBrandTile, type AgentBrandId } from "@/components/AgentIcons";
import { LogoOrb } from "@/components/LogoOrb";
import { FlyIoIcon } from "@/components/ProviderIcons";
import { API_URL, WEBAPP_URL } from "@/components/SiteHeader";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";

type StepNumber = 1 | 2 | 3 | 4 | 5 | 6;

const STEPS: Array<{ n: StepNumber; label: string }> = [
  { n: 1, label: "Fly.io" },
  { n: 2, label: "Agents" },
  { n: 3, label: "Model" },
  { n: 4, label: "Channels" },
  { n: 5, label: "Fly Services" },
  { n: 6, label: "Launch" },
];

interface SpriteConnectorItem {
  id?: string;
  name: string;
  provider?: string;
  scope?: string;
  gatewayUrl?: string;
  requiresApproval?: boolean;
  status?: string;
}

const FLY_SERVICES_CATALOG: Array<{
  id: string;
  title: string;
  desc: string;
  href: string;
  cta: string;
}> = [
  {
    id: "oauth-connectors",
    title: "OAuth Connectors",
    desc: "Attach GitHub, OpenRouter, or custom APIs with zero keys in your Sprite.",
    href: "https://sprites.dev/account",
    cta: "Manage",
  },
  {
    id: "fly-extensions",
    title: "Extensions & Plugins",
    desc: "Add managed Postgres, Upstash Redis, Tigris storage, or Sentry.",
    href: "https://fly.io/docs/reference/extensions/",
    cta: "Browse",
  },
  {
    id: "fly-dashboard",
    title: "Fly.io Dashboard",
    desc: "Inspect Sprites, regions, volumes, and usage.",
    href: "https://fly.io/dashboard",
    cta: "Open",
  },
];

interface ClaimState {
  mode: "fly_live" | "demo_preview";
  email: string;
  claimToken: string;
  userCode: string;
  verificationUri: string;
  tokenEndpoint: string;
  note?: string;
}

interface InstalledService {
  id: AgentBrandId;
  name: string;
  status: "live" | "wakes_on_click";
  serviceUrl: string;
  note: string;
}

interface PairingCodeState {
  code: string;
  channel: "telegram" | "slack";
  expiresAt: string;
}

interface ProviderOption {
  id: string;
  name: string;
  models: Array<{ id: string; name?: string }>;
}

const AGENT_CATALOG: Array<{
  id: AgentBrandId;
  name: string;
  kind: string;
  desc: string;
  defaultSelected: boolean;
  webSubdomain?: string;
  webLabel?: string;
}> = [
  {
    id: "claude",
    name: "Claude Code",
    kind: "CLI",
    desc: "Multi-file edits, refactors, and debugging inside your repo.",
    defaultSelected: true,
  },
  {
    id: "opencode",
    name: "OpenCode",
    kind: "Web + CLI",
    desc: "Open-source coding agent with a standalone browser interface.",
    defaultSelected: true,
    webSubdomain: "opencode",
    webLabel: "OpenCode Web UI",
  },
  {
    id: "openclaw",
    name: "OpenClaw",
    kind: "WebChat",
    desc: "Assistant gateway with WebChat and Telegram or Slack routing.",
    defaultSelected: true,
    webSubdomain: "openclaw",
    webLabel: "OpenClaw WebChat",
  },
  {
    id: "hermes",
    name: "Hermes Agent",
    kind: "Web UI",
    desc: "Research and automation agent with persistent skills and memory.",
    defaultSelected: true,
    webSubdomain: "hermes",
    webLabel: "Hermes Agent Web",
  },
  {
    id: "codex",
    name: "Codex",
    kind: "CLI",
    desc: "Code generation, test writing, and pull request edits.",
    defaultSelected: true,
  },
  {
    id: "antigravity",
    name: "Antigravity",
    kind: "Agent",
    desc: "Visual builds, browser QA, and multi-step workspace runs.",
    defaultSelected: true,
  },
  {
    id: "cursor",
    name: "Cursor",
    kind: "CLI",
    desc: "Cursor Agent CLI configured inside your Sprite shell.",
    defaultSelected: false,
  },
  {
    id: "vscode",
    name: "VS Code Web",
    kind: "Browser IDE",
    desc: "Full browser editor attached directly to your Sprite workspace.",
    defaultSelected: true,
    webSubdomain: "code",
    webLabel: "VS Code Web",
  },
];

const AGENT_PRESETS: Array<{
  id: string;
  label: string;
  agents: AgentBrandId[];
}> = [
  {
    id: "engineering",
    label: "Full-stack engineering",
    agents: ["claude", "opencode", "codex", "antigravity", "vscode"],
  },
  {
    id: "research",
    label: "Research & ops",
    agents: ["hermes", "openclaw", "antigravity"],
  },
  {
    id: "all",
    label: "Select all",
    agents: AGENT_CATALOG.map((a) => a.id),
  },
];

const FALLBACK_PROVIDERS: ProviderOption[] = [
  {
    id: "gemini",
    name: "Google Gemini",
    models: [
      { id: "gemini-4-neon", name: "Gemini 4 Neon" },
      { id: "gemini-helium", name: "Gemini Helium" },
      { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
      { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro" },
      { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash" },
    ],
  },
  {
    id: "anthropic",
    name: "Anthropic",
    models: [
      { id: "claude-opus-4-5", name: "Claude Opus 4.5" },
      { id: "claude-sonnet-4-5", name: "Claude Sonnet 4.5" },
      { id: "claude-haiku-4-5", name: "Claude Haiku 4.5" },
    ],
  },
  {
    id: "openai",
    name: "OpenAI",
    models: [
      { id: "gpt-5.2", name: "GPT-5.2" },
      { id: "gpt-5-mini", name: "GPT-5 Mini" },
      { id: "o4-mini", name: "o4-mini" },
    ],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    models: [
      { id: "anthropic/claude-sonnet-4.5", name: "Claude Sonnet 4.5 (OpenRouter)" },
      { id: "openai/gpt-5.2", name: "GPT-5.2 (OpenRouter)" },
      { id: "moonshotai/kimi-k2.5", name: "Kimi K2.5 (OpenRouter)" },
    ],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    models: [
      { id: "deepseek-chat", name: "DeepSeek Chat" },
      { id: "deepseek-reasoner", name: "DeepSeek Reasoner" },
    ],
  },
  {
    id: "moonshotai",
    name: "Moonshot AI (Kimi)",
    models: [
      { id: "kimi-k2.5", name: "Kimi K2.5" },
      { id: "kimi-k2-thinking", name: "Kimi K2 Thinking" },
    ],
  },
  {
    id: "groq",
    name: "Groq",
    models: [
      { id: "llama-3.3-70b-versatile", name: "Llama 3.3 70B" },
      { id: "qwen/qwen3-32b", name: "Qwen 3 32B" },
    ],
  },
  {
    id: "xai",
    name: "xAI (Grok)",
    models: [
      { id: "grok-4", name: "Grok 4" },
      { id: "grok-3-mini", name: "Grok 3 Mini" },
    ],
  },
];

const BRAND_TO_ENGINE: Record<string, string> = {
  claude: "claude-code",
  opencode: "opencode",
  codex: "codex",
  antigravity: "antigravity",
  cursor: "cursor",
  openclaw: "openclaw",
  hermes: "hermes",
  vscode: "vscode",
};

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1c1b18] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f7f6f2]";

interface ComboboxOption {
  id: string;
  name: string;
  sublabel?: string;
}

function SearchableCombobox({
  id,
  label,
  value,
  options,
  onSelect,
  placeholder,
  allowCustom = false,
  emptyText = "No matches found",
}: {
  id: string;
  label: string;
  value: string;
  options: ComboboxOption[];
  onSelect: (nextId: string) => void;
  placeholder: string;
  allowCustom?: boolean;
  emptyText?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(0);

  const selectedOption = useMemo(
    () => options.find((o) => o.id === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.id.toLowerCase().includes(q) ||
        (o.sublabel && o.sublabel.toLowerCase().includes(q))
    );
  }, [options, query]);

  const showCustomOption =
    allowCustom &&
    query.trim().length > 0 &&
    !options.some(
      (o) =>
        o.id.toLowerCase() === query.trim().toLowerCase() ||
        o.name.toLowerCase() === query.trim().toLowerCase()
    );

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    setHighlighted(0);
  }, [query, open]);

  function commitSelection(nextId: string) {
    onSelect(nextId);
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
  }

  return (
    <div ref={containerRef} className="relative flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="text-[12.5px] font-medium text-[#1c1b18]"
      >
        {label}
      </label>
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-listbox`}
          aria-autocomplete="list"
          autoComplete="off"
          value={open ? query : selectedOption ? selectedOption.name : value}
          placeholder={
            open && selectedOption
              ? `${selectedOption.name} — type to filter...`
              : placeholder
          }
          onFocus={() => {
            setOpen(true);
            setQuery("");
          }}
          onClick={() => {
            if (!open) {
              setOpen(true);
              setQuery("");
            }
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              if (!open) {
                setOpen(true);
                return;
              }
              const max = Math.max(0, filtered.length - 1);
              setHighlighted((prev) => Math.min(prev + 1, max));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlighted((prev) => Math.max(prev - 1, 0));
            } else if (e.key === "Enter") {
              if (!open) return;
              e.preventDefault();
              if (filtered[highlighted]) {
                commitSelection(filtered[highlighted].id);
              } else if (allowCustom && query.trim()) {
                commitSelection(query.trim());
              }
            } else if (e.key === "Escape") {
              setOpen(false);
              setQuery("");
              inputRef.current?.blur();
            }
          }}
          className={`h-[44px] w-full rounded-[12px] border border-[#dcd8cc] bg-[#f7f6f2] pl-4 pr-10 text-[14px] text-[#1c1b18] placeholder:text-[#8c897e] transition-colors duration-100 focus:border-[#1c1b18] focus:bg-white ${FOCUS_RING}`}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Toggle ${label} options`}
          onMouseDown={(e) => {
            e.preventDefault();
            if (open) {
              setOpen(false);
              setQuery("");
            } else {
              setOpen(true);
              setQuery("");
              inputRef.current?.focus();
            }
          }}
          className="absolute right-1.5 flex size-8 cursor-pointer items-center justify-center rounded-[8px] text-[#6b6960] transition-colors hover:bg-[#e5e2d9]/70 hover:text-[#1c1b18]"
        >
          <ChevronDown
            className={`size-4 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
      </div>

      {open && (
        <div
          id={`${id}-listbox`}
          role="listbox"
          aria-label={label}
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-[248px] overflow-y-auto rounded-[12px] border border-[#dcd8cc] bg-white p-1.5 shadow-[0_12px_32px_-8px_rgba(28,27,24,0.18)]"
        >
          {filtered.length === 0 && !showCustomOption ? (
            <div className="px-3 py-2.5 text-[13px] text-[#8c897e]">
              {emptyText}
            </div>
          ) : (
            <>
              {filtered.map((opt, idx) => {
                const isSelected = opt.id === value;
                const isActive = idx === highlighted;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlighted(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      commitSelection(opt.id);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[9px] px-3 py-2 text-left text-[13.5px] transition-colors duration-75 ${
                      isActive
                        ? "bg-[#efede7] text-[#1c1b18]"
                        : "text-[#1c1b18] hover:bg-[#f7f6f2]"
                    }`}
                  >
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate font-medium">{opt.name}</span>
                      {opt.sublabel && opt.sublabel !== opt.name && (
                        <span className="truncate font-mono text-[11px] text-[#8c897e]">
                          {opt.sublabel}
                        </span>
                      )}
                    </div>
                    {isSelected && (
                      <Check
                        className="size-4 shrink-0 text-[#16803c]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}

              {showCustomOption && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commitSelection(query.trim());
                  }}
                  className="mt-1 flex w-full cursor-pointer items-center justify-between gap-2 rounded-[9px] border-t border-[#efede7] px-3 py-2 text-left text-[13px] font-medium text-[#0064d4] hover:bg-[#eff6ff]"
                >
                  <span className="truncate">
                    Use custom ID: &ldquo;{query.trim()}&rdquo;
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

const CARD_SURFACE =
  "rounded-[18px] border border-[#e5e2d9] bg-white shadow-[0_1px_2px_rgba(28,27,24,0.04),0_14px_34px_-16px_rgba(28,27,24,0.08)]";

const STEP_TRANSITION = {
  duration: 0.22,
  ease: [0.22, 1, 0.36, 1] as const,
};

function OnboardingFlowInner() {
  const searchParams = useSearchParams();
  const rawEmail = (searchParams.get("email") || "")
    .replace(/[\u0000-\u001F\u007F-\u009F<>]/g, "")
    .trim()
    .slice(0, 120);
  const initialEmail = rawEmail.includes("@") ? rawEmail : "";
  const rawProvider = (searchParams.get("provider") || "").trim().toLowerCase();
  const continuingWithFly = rawProvider === "fly";
  const rawAgent = (searchParams.get("agent") || "").trim().slice(0, 32);
  const preselectAgent = AGENT_CATALOG.some((a) => a.id === rawAgent)
    ? (rawAgent as AgentBrandId)
    : null;

  const prefersReduced = useReducedMotion();

  const [step, setStep] = useState<StepNumber>(1);

  // Soft completion tracking — never locks navigation
  const [step1Done, setStep1Done] = useState(false);
  const [step2Done, setStep2Done] = useState(false);
  const [step3Done, setStep3Done] = useState(false);
  const [step4Done, setStep4Done] = useState(false);
  const [step5Done, setStep5Done] = useState(false);

  // Step 1: Fly.io Sprite
  const [showTokenInput, setShowTokenInput] = useState(false);
  const [email, setEmail] = useState(initialEmail);
  const [claim, setClaim] = useState<ClaimState | null>(null);
  const [startingClaim, setStartingClaim] = useState(false);
  const [pollingClaim, setPollingClaim] = useState(false);
  const [connectedSprite, setConnectedSprite] = useState("infinite-sprite-01");
  const [step1Notice, setStep1Notice] = useState<string | null>(null);
  const [step1Error, setStep1Error] = useState<string | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);
  const [manualToken, setManualToken] = useState("");

  // Step 2: Agents
  const [selectedAgents, setSelectedAgents] = useState<AgentBrandId[]>(() => {
    const base = AGENT_CATALOG.filter((a) => a.defaultSelected).map((a) => a.id);
    if (
      preselectAgent &&
      AGENT_CATALOG.some((a) => a.id === preselectAgent) &&
      !base.includes(preselectAgent)
    ) {
      return [...base, preselectAgent];
    }
    return base;
  });
  const [installingAgents, setInstallingAgents] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);
  const [checkpointLabel, setCheckpointLabel] = useState("Snapshot #1");
  const [installMode, setInstallMode] = useState<"live_sprite" | "ready_preview">("ready_preview");
  const [liveServices, setLiveServices] = useState<InstalledService[]>([]);

  // Step 3: Model & API Key
  const [providers, setProviders] = useState<ProviderOption[]>(FALLBACK_PROVIDERS);
  const [coreProvider, setCoreProvider] = useState("gemini");
  const [coreModel, setCoreModel] = useState("gemini-4-neon");
  const [coreApiKey, setCoreApiKey] = useState("");
  const [apiKeyConfigured, setApiKeyConfigured] = useState(false);
  const [apiKeyHint, setApiKeyHint] = useState<string | null>(null);
  const [savingModel, setSavingModel] = useState(false);
  const [step3Error, setStep3Error] = useState<string | null>(null);

  // Step 4: Channels (Telegram / Slack)
  const [telegramPaired, setTelegramPaired] = useState(false);
  const [slackPaired, setSlackPaired] = useState(false);
  const [telegramHandle, setTelegramHandle] = useState("@InfiniteAgentBot");
  const [slackChannelName, setSlackChannelName] = useState("#launches");
  const [telegramPairing, setTelegramPairing] = useState<PairingCodeState | null>(null);
  const [slackPairing, setSlackPairing] = useState<PairingCodeState | null>(null);
  const [creatingPairFor, setCreatingPairFor] = useState<"telegram" | "slack" | null>(null);
  const [copiedPairChannel, setCopiedPairChannel] = useState<"telegram" | "slack" | null>(null);
  const [step4Error, setStep4Error] = useState<string | null>(null);

  // Step 5: Fly.io Connectors & Services
  const [spriteConnectors, setSpriteConnectors] = useState<SpriteConnectorItem[]>([]);
  const [syncingConnectors, setSyncingConnectors] = useState(false);
  const [step5Feedback, setStep5Feedback] = useState<string | null>(null);
  const [step5Error, setStep5Error] = useState<string | null>(null);

  // Step 6: Launch
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [launchFeedback, setLaunchFeedback] = useState<string | null>(null);
  const [cliCopied, setCliCopied] = useState(false);

  const refreshSpriteConnectors = useCallback(async () => {
    try {
      const res = await fetchWithTimeout(
        `${API_URL}/api/sprite/connectors`,
        {
          credentials: "include",
          cache: "no-store",
        },
        15_000
      );
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        gatewayBaseUrl?: string;
        connectors?: SpriteConnectorItem[];
      } | null;
      if (!data) return;
      if (Array.isArray(data.connectors)) {
        setSpriteConnectors(data.connectors);
        if (data.connectors.some((c) => c.status === "connected")) {
          setStep5Done(true);
        }
      }
    } catch {
      // ignore unreachable API
    }
  }, []);

  async function handleSyncSpriteConnectors() {
    if (syncingConnectors) return;
    setSyncingConnectors(true);
    setStep5Error(null);
    setStep5Feedback(null);
    try {
      const res = await fetchWithTimeout(
        `${API_URL}/api/sprite/connectors/sync`,
        {
          method: "POST",
          credentials: "include",
        },
        20_000
      );
      const data = (await res.json().catch(() => null)) as {
        syncedCount?: number;
        error?: string;
      } | null;
      if (!res.ok) {
        setStep5Error(
          data?.error || `Could not sync connectors (HTTP ${res.status}).`
        );
        return;
      }
      await refreshSpriteConnectors();
      setStep5Done(true);
      setStep5Feedback(
        typeof data?.syncedCount === "number"
          ? `Synced ${data.syncedCount} zero-key connector${data.syncedCount === 1 ? "" : "s"} to ${connectedSprite}.`
          : `Connectors synced to ${connectedSprite}.`
      );
    } catch {
      setStep5Error(
        "Could not reach the Control Plane API to sync connectors. You can sync anytime in Settings."
      );
    } finally {
      setSyncingConnectors(false);
    }
  }

  const refreshChannelStatus = useCallback(async () => {
    try {
      const res = await fetchWithTimeout(
        `${API_URL}/api/channels/status`,
        {
          credentials: "include",
          cache: "no-store",
        },
        12_000
      );
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        telegram?: { botHandle?: string; pairedCount?: number };
        slack?: { channelName?: string; pairedCount?: number };
        pairedTargets?: Array<{ channel?: string }>;
        paired?: Array<{ channel?: string }>;
      } | null;
      if (!data) return;
      const list = Array.isArray(data.pairedTargets)
        ? data.pairedTargets
        : Array.isArray(data.paired)
          ? data.paired
          : [];
      const tg =
        Boolean(data.telegram?.pairedCount && data.telegram.pairedCount > 0) ||
        list.some((p) => p.channel === "telegram");
      const sl =
        Boolean(data.slack?.pairedCount && data.slack.pairedCount > 0) ||
        list.some((p) => p.channel === "slack");
      setTelegramPaired(tg);
      setSlackPaired(sl);
      if (tg || sl) setStep4Done(true);
      if (data.telegram?.botHandle) setTelegramHandle(data.telegram.botHandle);
      if (data.slack?.channelName) setSlackChannelName(data.slack.channelName);
    } catch {
      // ignore unreachable API
    }
  }, []);

  // Hydrate initial Sprite, Installed Agents, Brain, and Channel status on mount
  useEffect(() => {
    let active = true;
    Promise.all([
      fetchWithTimeout(
        `${API_URL}/api/sprite/status`,
        {
          credentials: "include",
          cache: "no-store",
        },
        15_000
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetchWithTimeout(
        `${API_URL}/api/brain/config`,
        {
          credentials: "include",
          cache: "no-store",
        },
        12_000
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetchWithTimeout(
        `${API_URL}/api/brain/providers`,
        {
          credentials: "include",
        },
        15_000
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetchWithTimeout(
        `${API_URL}/api/fly/agents/installed`,
        {
          credentials: "include",
          cache: "no-store",
        },
        15_000
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([sprite, brainCfg, providerCatalog, installedData]) => {
      if (!active) return;

      if (sprite && typeof sprite === "object") {
        const sp = sprite as {
          spriteName?: string;
          mode?: string;
        };
        if (typeof sp.spriteName === "string" && sp.spriteName.trim()) {
          setConnectedSprite(sp.spriteName.trim());
        }
        if (sp.mode === "live") {
          setStep1Done(true);
          setStep1Notice(
            `Connected live to Fly.io Sprite (${sp.spriteName?.trim() || "infinite-sprite-01"}).`
          );
        }
      }

      if (installedData && typeof installedData === "object") {
        const manifest = (
          installedData as { manifest?: { agents?: string[] } }
        ).manifest;
        if (Array.isArray(manifest?.agents)) {
          const validIds = manifest.agents.filter((id): id is AgentBrandId =>
            AGENT_CATALOG.some((a) => a.id === id)
          );
          if (validIds.length > 0) {
            const merged =
              preselectAgent && !validIds.includes(preselectAgent)
                ? [...validIds, preselectAgent]
                : validIds;
            setSelectedAgents(merged);
            setStep2Done(true);
          }
        }
      }

      if (brainCfg && typeof brainCfg === "object") {
        const cb = (
          brainCfg as {
            coreBrain?: {
              provider?: string;
              model?: string;
              apiKeyConfigured?: boolean;
              apiKeyHint?: string | null;
            };
          }
        ).coreBrain;
        if (cb?.provider) setCoreProvider(cb.provider);
        if (cb?.model) setCoreModel(cb.model);
        if (typeof cb?.apiKeyConfigured === "boolean") {
          setApiKeyConfigured(cb.apiKeyConfigured);
          if (cb.apiKeyConfigured) setStep3Done(true);
        }
        if (typeof cb?.apiKeyHint === "string" && cb.apiKeyHint.trim()) {
          setApiKeyHint(cb.apiKeyHint.trim());
        }
      }

      if (
        providerCatalog &&
        typeof providerCatalog === "object" &&
        Array.isArray((providerCatalog as { providers?: ProviderOption[] }).providers)
      ) {
        const list = (providerCatalog as { providers: ProviderOption[] }).providers;
        if (list.length > 0) setProviders(list);
      }
    });

    void refreshChannelStatus();
    void refreshSpriteConnectors();

    return () => {
      active = false;
    };
  }, [refreshChannelStatus, refreshSpriteConnectors, preselectAgent]);

  // Step 1: Fly.io device code
  async function initiateFlyClaim(targetEmail: string) {
    if (startingClaim) return;
    const cleanEmail = targetEmail.trim().slice(0, 254);
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setStep1Error("Enter a valid email address to continue with Fly.io.");
      return;
    }
    setStartingClaim(true);
    setStep1Notice(null);
    setStep1Error(null);
    try {
      const res = await fetchWithTimeout(
        `${API_URL}/api/fly/agent-auth/start`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: cleanEmail }),
        },
        15_000
      );
      const data = (await res.json().catch(() => null)) as
        | (ClaimState & { error?: string })
        | null;
      if (res.ok && data?.claimToken) {
        setClaim(data);
        return;
      }
      setStep1Error(data?.error || `Control Plane returned HTTP ${res.status}.`);
    } catch {
      setStep1Error(
        "Could not reach the Control Plane API. Retry or skip and connect Fly.io later in Settings."
      );
    } finally {
      setStartingClaim(false);
    }
  }

  useEffect(() => {
    if (initialEmail && !step1Done) {
      void initiateFlyClaim(initialEmail);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEmail]);

  const pollClaim = useCallback(
    async (silent = false) => {
      if (!claim || pollingClaim) return;
      if (!silent) {
        setPollingClaim(true);
        setStep1Notice(null);
        setStep1Error(null);
      }
      try {
        const res = await fetchWithTimeout(
          `${API_URL}/api/fly/agent-auth/poll`,
          {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              claimToken: claim.claimToken,
              tokenEndpoint: claim.tokenEndpoint,
            }),
          },
          15_000
        );
        const data = (await res.json().catch(() => null)) as {
          status?: string;
          spriteName?: string;
          message?: string;
          error?: string;
        } | null;
        if (res.ok && data) {
          if (data.status === "connected") {
            setConnectedSprite(data.spriteName || "infinite-sprite-01");
            setStep1Done(true);
            setStep1Notice(data.message || "Connected to Fly.io.");
            setStep(2);
          } else if (!silent) {
            setStep1Notice(data.message || "Still waiting for confirmation on Fly.io.");
          }
          return;
        }
        if (!silent) {
          setStep1Error(
            data?.error || data?.message || `Control Plane returned HTTP ${res.status}.`
          );
        }
      } catch {
        if (!silent) {
          setStep1Error("Could not reach the Control Plane API. Retry or skip for now.");
        }
      } finally {
        if (!silent) setPollingClaim(false);
      }
    },
    [claim, pollingClaim]
  );

  useEffect(() => {
    if (step !== 1 || step1Done || !claim || claim.mode !== "fly_live") return;
    const timer = window.setInterval(() => {
      void pollClaim(true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [step, step1Done, claim, pollClaim]);

  async function handleManualTokenConnect(e: React.FormEvent) {
    e.preventDefault();
    if (pollingClaim) return;
    const trimmed = manualToken.trim();
    if (!trimmed) {
      setStep1Error("Paste a Fly.io Sprites token (fm2_...) to connect.");
      return;
    }
    setPollingClaim(true);
    setStep1Notice(null);
    setStep1Error(null);
    try {
      const res = await fetchWithTimeout(
        `${API_URL}/api/fly/connect-token`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: trimmed }),
        },
        15_000
      );
      const data = (await res.json().catch(() => null)) as {
        status?: string;
        spriteName?: string;
        message?: string;
        error?: string;
      } | null;
      if (res.ok && data?.status === "connected") {
        setConnectedSprite(data.spriteName || "infinite-sprite-01");
        setStep1Done(true);
        setStep1Notice(data.message || "Connected live to Fly.io Sprites.");
        setStep(2);
      } else {
        setStep1Error(
          data?.message || data?.error || `Invalid token (HTTP ${res.status}).`
        );
      }
    } catch {
      setStep1Error(
        "Could not reach the Control Plane API. Retry or skip and connect later in Settings."
      );
    } finally {
      setPollingClaim(false);
    }
  }

  // Step 2: Agents
  function toggleAgent(id: AgentBrandId) {
    setStep2Error(null);
    setSelectedAgents((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleSaveAgents() {
    if (installingAgents) return;
    if (selectedAgents.length === 0) {
      setStep(3);
      return;
    }
    setInstallingAgents(true);
    setStep2Error(null);
    try {
      const res = await fetchWithTimeout(
        `${API_URL}/api/fly/agents/install`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            agents: ["infinite", ...selectedAgents],
            spriteName: connectedSprite,
          }),
        },
        120_000
      );
      const data = (await res.json().catch(() => null)) as {
        checkpointId?: string;
        mode?: "live_sprite" | "ready_preview";
        services?: InstalledService[];
        error?: string;
      } | null;
      if (!res.ok) {
        setStep2Error(
          data?.error ||
            `Could not sync agents right now (HTTP ${res.status}). Retry or skip and configure later.`
        );
        return;
      }
      if (data?.checkpointId) setCheckpointLabel(data.checkpointId);
      if (data?.mode) setInstallMode(data.mode);
      if (Array.isArray(data?.services)) setLiveServices(data.services);
      setStep2Done(true);
      setStep(3);
    } catch {
      setStep2Error(
        "Control Plane is unreachable right now. Retry or skip and install agents later in Settings."
      );
    } finally {
      setInstallingAgents(false);
    }
  }

  // Step 3: Model & API Key
  function selectProvider(nextId: string) {
    setCoreProvider(nextId);
    const found = providers.find((p) => p.id === nextId);
    if (found?.models?.[0]?.id) {
      setCoreModel(found.models[0].id);
    }
  }

  async function handleSaveModel() {
    if (savingModel) return;
    const trimmedModel = coreModel.trim();
    if (!trimmedModel) {
      setStep(4);
      return;
    }
    setSavingModel(true);
    setStep3Error(null);
    try {
      const res = await fetchWithTimeout(
        `${API_URL}/api/brain/config`,
        {
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: coreProvider,
            model: trimmedModel,
            apiKey: coreApiKey.trim() || undefined,
          }),
        },
        15_000
      );
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        coreBrain?: { apiKeyConfigured?: boolean; apiKeyHint?: string | null };
      } | null;
      if (!res.ok) {
        setStep3Error(
          data?.error ||
            `Could not save model settings (HTTP ${res.status}). Retry or skip for now.`
        );
        return;
      }
      if (typeof data?.coreBrain?.apiKeyConfigured === "boolean") {
        setApiKeyConfigured(data.coreBrain.apiKeyConfigured);
      }
      if (data?.coreBrain?.apiKeyHint !== undefined) {
        setApiKeyHint(data.coreBrain.apiKeyHint || null);
      }
      setCoreApiKey("");
      setStep3Done(true);
      setStep(4);
    } catch {
      setStep3Error(
        "Could not reach the Control Plane API. Skip and configure your model later in Settings."
      );
    } finally {
      setSavingModel(false);
    }
  }

  // Step 4: Channels
  async function handleCreatePairingCode(channel: "telegram" | "slack") {
    if (creatingPairFor) return;
    setCreatingPairFor(channel);
    setStep4Error(null);
    try {
      const res = await fetchWithTimeout(
        `${API_URL}/api/channels/pair/create`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channel }),
        },
        12_000
      );
      const data = (await res.json().catch(() => null)) as {
        pairing?: PairingCodeState;
        error?: string;
      } | null;
      if (!res.ok || !data?.pairing?.code) {
        setStep4Error(data?.error || `Could not generate ${channel} pairing code.`);
        return;
      }
      if (channel === "telegram") setTelegramPairing(data.pairing);
      else setSlackPairing(data.pairing);
    } catch {
      setStep4Error(
        "Could not reach the Control Plane API. Skip and pair Telegram or Slack later in Settings."
      );
    } finally {
      setCreatingPairFor(null);
    }
  }

  useEffect(() => {
    if (step !== 4 || (!telegramPairing && !slackPairing)) return;
    const timer = window.setInterval(() => {
      void refreshChannelStatus();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [step, telegramPairing, slackPairing, refreshChannelStatus]);

  // Step 5: Launch helpers
  function buildFallbackServices(picked: AgentBrandId[]): InstalledService[] {
    const slug = connectedSprite.toLowerCase().replace(/[^a-z0-9-]/g, "-");
    return [
      {
        id: "infinite",
        name: "Infinite Command Center",
        status: "live",
        serviceUrl: `https://app-${slug}.sprites.app`,
        note: "Planner, Approval Firewall, and Proof Vault",
      },
      ...AGENT_CATALOG.filter(
        (a) => a.webSubdomain && picked.includes(a.id)
      ).map((a) => ({
        id: a.id,
        name: a.webLabel || a.name,
        status: "wakes_on_click" as const,
        serviceUrl: `https://${a.webSubdomain}-${slug}.sprites.app`,
        note: "Wakes on request",
      })),
    ];
  }

  async function handleOpenPrivateService(svc: InstalledService) {
    const engine = BRAND_TO_ENGINE[svc.id];
    if (!engine) {
      window.open(WEBAPP_URL, "_blank", "noopener,noreferrer");
      return;
    }
    setLaunchingId(svc.id);
    setLaunchFeedback(null);
    try {
      const res = await fetchWithTimeout(
        `${API_URL}/api/workers/launch-link`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ engine }),
        },
        12_000
      );
      const data = (await res.json().catch(() => null)) as {
        signedLaunchPath?: string;
        launchUrl?: string;
        error?: string;
      } | null;
      const resolvedPath = data?.signedLaunchPath || data?.launchUrl;
      if (res.ok && resolvedPath) {
        const target = resolvedPath.startsWith("http")
          ? resolvedPath
          : `${API_URL}${resolvedPath}`;
        window.open(target, "_blank", "noopener,noreferrer");
        setLaunchFeedback(`Opened ${svc.name} in a new tab.`);
      } else {
        setLaunchFeedback(
          data?.error ||
            "Sign in with WorkOS in the Command Center to mint private launch links."
        );
      }
    } catch {
      setLaunchFeedback(
        "Control Plane is offline. Start the API to mint private launch links."
      );
    } finally {
      setLaunchingId(null);
    }
  }

  const displayedServices =
    liveServices.length > 0
      ? liveServices
      : buildFallbackServices(selectedAgents);
  const separateWebServices = displayedServices.filter(
    (s) => s.id !== "infinite"
  );
  const consoleCommand = `sprite console -s ${connectedSprite}`;

  const isStepDone = (n: StepNumber): boolean => {
    if (n === 1) return step1Done;
    if (n === 2) return step2Done;
    if (n === 3) return step3Done;
    if (n === 4) return step4Done;
    if (n === 5) return step5Done;
    return false;
  };

  const dashboardHref = `${WEBAPP_URL}${
    selectedAgents.length > 0
      ? `?agents=${encodeURIComponent(
          selectedAgents
            .filter((a) => a !== "infinite" && a !== "vscode")
            .join(",")
        )}`
      : ""
  }`;

  const providerOptions: ComboboxOption[] = useMemo(
    () =>
      providers.map((p) => ({
        id: p.id,
        name: p.name,
        sublabel: p.id,
      })),
    [providers]
  );

  const modelOptions: ComboboxOption[] = useMemo(() => {
    const activeProvider =
      providers.find((p) => p.id === coreProvider) ||
      FALLBACK_PROVIDERS.find((p) => p.id === coreProvider) ||
      providers[0] ||
      FALLBACK_PROVIDERS[0];
    return (activeProvider?.models || []).map((m) => ({
      id: m.id,
      name: m.name || m.id,
      sublabel: m.id,
    }));
  }, [providers, coreProvider]);

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#f7f6f2] text-[#1c1b18]">
      {/* Whisper-quiet Top Bar (Linear / Raycast pattern) */}
      <header className="w-full px-5 py-5 sm:px-8 lg:px-12">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4">
          <Link
            href="/"
            className={`group inline-flex items-center gap-2.5 rounded-full ${FOCUS_RING}`}
          >
            <span className="transition-transform duration-150 ease-out group-hover:scale-105">
              <LogoOrb size={28} />
            </span>
            <span className="text-[15.5px] font-semibold tracking-[-0.015em] text-[#1c1b18]">
              Infinite
            </span>
          </Link>

          <a
            href={dashboardHref}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-[#6b6960] transition-colors duration-100 hover:bg-[#efede7] hover:text-[#1c1b18] ${FOCUS_RING}`}
          >
            <span>Skip to Dashboard</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </a>
        </div>
      </header>

      {/* Focused Single-Task Center Stage */}
      <main className="mx-auto flex w-full max-w-[760px] flex-1 flex-col items-center justify-center px-5 py-6 sm:px-6 sm:py-10">
        <AnimatePresence mode="wait">
          {/* =================================================================
              STEP 1 — CONNECT FLY.IO (Linear / Vercel Focused Card)
             ================================================================= */}
          {step === 1 && (
            <motion.section
              key="step-1"
              initial={prefersReduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
              transition={STEP_TRANSITION}
              className="flex w-full max-w-[520px] flex-col items-center gap-6"
            >
              {/* Emblem + Editorial Header */}
              <div className="flex flex-col items-center gap-3 text-center">
                <div className="flex size-12 items-center justify-center rounded-[14px] border border-[#e5e2d9] bg-white shadow-[0_2px_10px_rgba(28,27,24,0.05)]">
                  <FlyIoIcon size={24} color="#7C3AED" />
                </div>

                {continuingWithFly && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f3e8ff] px-3 py-0.5 font-mono text-[11px] font-medium text-[#7c3aed]">
                    Continuing with Fly.io
                  </span>
                )}

                <h1 className="text-[28px] font-normal leading-[1.15] tracking-[-0.026em] text-[#1c1b18] sm:text-[34px]">
                  Connect your Fly.io Sprite
                </h1>
                <p className="max-w-[440px] text-[14.5px] leading-[1.58] text-[#6b6960]">
                  Your agents run on a private Fly.io Linux computer (8 vCPU · 8
                  GB RAM · $0/hr idle) with zero raw keys inside the VM.
                </p>
              </div>

              {/* Focused White Card */}
              <div className={`flex w-full flex-col gap-5 p-6 sm:p-7 ${CARD_SURFACE}`}>
                {!showTokenInput ? (
                  <div className="flex flex-col gap-4">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void initiateFlyClaim(email);
                      }}
                      className="flex flex-col gap-3"
                    >
                      <label className="flex flex-col gap-1.5">
                        <span className="text-[12.5px] font-medium text-[#1c1b18]">
                          Fly.io email
                        </span>
                        <input
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@company.com"
                          className={`h-[44px] w-full rounded-[12px] border border-[#dcd8cc] bg-[#f7f6f2] px-4 text-[14px] text-[#1c1b18] placeholder:text-[#8c897e] transition-colors duration-100 focus:border-[#1c1b18] focus:bg-white ${FOCUS_RING}`}
                        />
                      </label>

                      {!claim ? (
                        <button
                          type="submit"
                          disabled={startingClaim}
                          aria-busy={startingClaim}
                          className={`inline-flex h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1c1b18] px-5 text-[14px] font-medium text-[#f7f6f2] shadow-[0_2px_10px_rgba(28,27,24,0.14)] transition-[background-color,transform] duration-100 hover:bg-[#32302a] active:scale-[0.99] disabled:opacity-60 ${FOCUS_RING}`}
                        >
                          <FlyIoIcon size={16} color="#F7F6F2" />
                          <span>
                            {startingClaim
                              ? "Generating sign-in code..."
                              : "Continue with Fly.io"}
                          </span>
                        </button>
                      ) : (
                        <div className="flex flex-col gap-3.5 pt-1">
                          {/* Progressive Disclosure: Code appears only once generated */}
                          <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[#e5e2d9] bg-[#f7f6f2] px-4 py-3.5">
                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono text-[10px] uppercase tracking-wider text-[#8c897e]">
                                {claim.mode === "fly_live"
                                  ? "Confirm this code on Fly.io"
                                  : "Preview verification code"}
                              </span>
                              <span className="font-mono text-[26px] font-semibold tracking-[0.18em] tabular-nums text-[#1c1b18]">
                                {claim.userCode}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(claim.userCode);
                                setCodeCopied(true);
                                window.setTimeout(() => setCodeCopied(false), 1600);
                              }}
                              className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-[#dcd8cc] bg-white px-3.5 text-[12.5px] font-medium text-[#1c1b18] transition-colors duration-100 hover:bg-[#efede7] ${FOCUS_RING}`}
                            >
                              {codeCopied ? (
                                <>
                                  <Check className="size-3.5 text-[#16803c]" aria-hidden="true" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="size-3.5 text-[#6b6960]" aria-hidden="true" />
                                  Copy
                                </>
                              )}
                            </button>
                          </div>

                          <div className="flex flex-col gap-2 sm:flex-row">
                            <a
                              href={claim.verificationUri}
                              target="_blank"
                              rel="noreferrer"
                              className={`inline-flex h-[44px] flex-1 items-center justify-center gap-2 rounded-full bg-[#1c1b18] px-5 text-[13.5px] font-medium text-[#f7f6f2] transition-colors duration-100 hover:bg-[#32302a] ${FOCUS_RING}`}
                            >
                              <FlyIoIcon size={15} color="#F7F6F2" />
                              <span>Authorize on Fly.io</span>
                              <ExternalLink className="size-3.5 opacity-75" aria-hidden="true" />
                            </a>
                            <button
                              type="button"
                              disabled={pollingClaim}
                              aria-busy={pollingClaim}
                              onClick={() => void pollClaim(false)}
                              className={`inline-flex h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#dcd8cc] bg-white px-5 text-[13.5px] font-medium text-[#1c1b18] transition-colors duration-100 hover:bg-[#efede7] disabled:opacity-50 ${FOCUS_RING}`}
                            >
                              {pollingClaim ? (
                                <>
                                  <RefreshCw className="size-3.5 animate-spin" aria-hidden="true" />
                                  Checking...
                                </>
                              ) : (
                                "Verify"
                              )}
                            </button>
                          </div>

                          <button
                            type="submit"
                            disabled={startingClaim}
                            className="w-fit cursor-pointer text-[12px] text-[#6b6960] underline-offset-4 hover:text-[#1c1b18] hover:underline"
                          >
                            Generate a fresh code
                          </button>
                        </div>
                      )}
                    </form>
                  </div>
                ) : (
                  <form
                    onSubmit={handleManualTokenConnect}
                    className="flex flex-col gap-3.5"
                  >
                    <label className="flex flex-col gap-1.5">
                      <span className="text-[12.5px] font-medium text-[#1c1b18]">
                        Fly.io Sprites token
                      </span>
                      <input
                        type="password"
                        autoComplete="off"
                        value={manualToken}
                        onChange={(e) => setManualToken(e.target.value)}
                        placeholder="fm2_..."
                        className={`h-[44px] w-full rounded-[12px] border border-[#dcd8cc] bg-[#f7f6f2] px-4 font-mono text-[13px] text-[#1c1b18] placeholder:text-[#8c897e] transition-colors duration-100 focus:border-[#1c1b18] focus:bg-white ${FOCUS_RING}`}
                      />
                    </label>
                    <p className="text-[12.5px] leading-[1.5] text-[#6b6960]">
                      Grab a token from{" "}
                      <a
                        href="https://sprites.dev/account"
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-[#0064d4] hover:underline"
                      >
                        sprites.dev/account
                      </a>
                      . Stored only on the Control Plane, never inside your VM.
                    </p>
                    <button
                      type="submit"
                      disabled={pollingClaim}
                      aria-busy={pollingClaim}
                      className={`inline-flex h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1c1b18] px-5 text-[14px] font-medium text-[#f7f6f2] transition-colors duration-100 hover:bg-[#32302a] disabled:opacity-60 ${FOCUS_RING}`}
                    >
                      <KeyRound className="size-4" aria-hidden="true" />
                      {pollingClaim ? "Verifying token..." : "Connect token"}
                    </button>
                  </form>
                )}

                {step1Error && (
                  <div
                    role="alert"
                    className="rounded-[12px] border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-[13px] leading-[1.5] text-[#991b1b]"
                  >
                    {step1Error}
                  </div>
                )}

                {!step1Error && (step1Notice || claim?.note) && (
                  <div className="rounded-[12px] border border-[#dbeafe] bg-[#eff6ff] px-4 py-3 text-[13px] leading-[1.5] text-[#1e40af]">
                    {step1Notice || claim?.note}
                  </div>
                )}

                {/* Quiet Toggle + Free Account Link */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#efede7] pt-3.5 text-[12.5px] text-[#6b6960]">
                  <button
                    type="button"
                    onClick={() => {
                      setShowTokenInput((v) => !v);
                      setStep1Error(null);
                    }}
                    className={`cursor-pointer font-medium text-[#6b6960] underline-offset-4 transition-colors duration-100 hover:text-[#1c1b18] hover:underline ${FOCUS_RING} rounded`}
                  >
                    {showTokenInput
                      ? "Use email sign-in code instead"
                      : "Paste an existing SPRITES_TOKEN"}
                  </button>

                  <a
                    href="https://fly.io/app/sign-up?s=sprites"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#0064d4] hover:underline"
                  >
                    New to Fly.io?
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                </div>
              </div>

              {/* Unblocking Action */}
              <button
                type="button"
                onClick={() => setStep(2)}
                className={`min-h-[40px] cursor-pointer rounded-full px-4 text-[13.5px] font-medium text-[#6b6960] transition-colors duration-100 hover:text-[#1c1b18] ${FOCUS_RING}`}
              >
                {step1Done
                  ? "Next: Choose agents →"
                  : "I'll connect Fly.io later in Settings"}
              </button>
            </motion.section>
          )}

          {/* =================================================================
              STEP 2 — CHOOSE AGENTS (Cursor / Notion Preset Picker)
             ================================================================= */}
          {step === 2 && (
            <motion.section
              key="step-2"
              initial={prefersReduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
              transition={STEP_TRANSITION}
              className="flex w-full max-w-[680px] flex-col items-center gap-6"
            >
              <div className="flex flex-col items-center gap-3 text-center">
                <img
                  src="/assets/onboarding-stack-icon.jpg"
                  alt="Agent stack"
                  width={52}
                  height={52}
                  className="size-[52px] rounded-[14px] border border-[#e5e2d9] object-cover shadow-[0_2px_10px_rgba(28,27,24,0.06)]"
                />
                <h1 className="text-[28px] font-normal leading-[1.15] tracking-[-0.026em] text-[#1c1b18] sm:text-[34px]">
                  Choose your agent stack
                </h1>
                <p className="max-w-[480px] text-[14.5px] leading-[1.58] text-[#6b6960]">
                  Pick the tools you want pre-installed on{" "}
                  <span className="font-mono text-[13px] text-[#1c1b18]">
                    {connectedSprite}
                  </span>
                  . You can change them anytime.
                </p>
              </div>

              {/* Quick Presets (Notion / Cursor pattern) */}
              <div className="flex flex-wrap items-center justify-center gap-2">
                {AGENT_PRESETS.map((preset) => {
                  const active =
                    preset.agents.length === selectedAgents.length &&
                    preset.agents.every((a) => selectedAgents.includes(a));
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setSelectedAgents(preset.agents)}
                      className={`min-h-[34px] cursor-pointer rounded-full border px-3.5 text-[12.5px] font-medium transition-colors duration-100 ${FOCUS_RING} ${
                        active
                          ? "border-[#1c1b18] bg-[#1c1b18] text-[#f7f6f2]"
                          : "border-[#e2dfd5] bg-[#efede7] text-[#57544c] hover:border-[#cfcbb8] hover:text-[#1c1b18]"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {/* Compact 2-Column Agent Grid */}
              <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                {AGENT_CATALOG.map((agent) => {
                  const picked = selectedAgents.includes(agent.id);
                  return (
                    <button
                      key={agent.id}
                      type="button"
                      onClick={() => toggleAgent(agent.id)}
                      aria-pressed={picked}
                      className={`flex min-h-[76px] cursor-pointer items-center justify-between gap-3 rounded-[14px] border px-4 py-3.5 text-left transition-[background-color,border-color,transform] duration-100 active:scale-[0.99] ${FOCUS_RING} ${
                        picked
                          ? "border-[#1c1b18] bg-white shadow-[0_6px_18px_-12px_rgba(28,27,24,0.2)]"
                          : "border-[#e5e2d9] bg-[#efede7]/75 hover:border-[#cfcbb8] hover:bg-white"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <AgentBrandTile id={agent.id} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[14px] font-semibold text-[#1c1b18]">
                              {agent.name}
                            </span>
                            <span className="shrink-0 font-mono text-[10.5px] text-[#8c897e]">
                              {agent.kind}
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-1 text-[12.5px] text-[#6b6960]">
                            {agent.desc}
                          </p>
                        </div>
                      </div>
                      <span
                        aria-hidden="true"
                        className={`flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors duration-100 ${
                          picked
                            ? "border-[#1c1b18] bg-[#1c1b18] text-white"
                            : "border-[#cfcbb8] bg-white text-transparent"
                        }`}
                      >
                        <Check className="size-3" strokeWidth={2.5} />
                      </span>
                    </button>
                  );
                })}
              </div>

              {step2Error && (
                <div
                  role="alert"
                  className="w-full rounded-[12px] border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-[13px] text-[#991b1b]"
                >
                  {step2Error}
                </div>
              )}

              <div className="flex w-full flex-col items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={installingAgents}
                  aria-busy={installingAgents}
                  onClick={() => void handleSaveAgents()}
                  className={`inline-flex h-[44px] w-full max-w-[340px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1c1b18] px-6 text-[14px] font-medium text-[#f7f6f2] shadow-[0_2px_10px_rgba(28,27,24,0.14)] transition-[background-color,transform] duration-100 hover:bg-[#32302a] active:scale-[0.99] disabled:opacity-60 ${FOCUS_RING}`}
                >
                  {installingAgents
                    ? "Saving agents..."
                    : selectedAgents.length > 0
                      ? `Continue with ${selectedAgents.length} agent${selectedAgents.length === 1 ? "" : "s"}`
                      : "Continue"}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className={`min-h-[38px] cursor-pointer rounded-full px-4 text-[13px] font-medium text-[#6b6960] transition-colors duration-100 hover:text-[#1c1b18] ${FOCUS_RING}`}
                >
                  Skip for now
                </button>
              </div>
            </motion.section>
          )}

          {/* =================================================================
              STEP 3 — MODEL & API KEY (Vercel / Cursor Clean Picker)
             ================================================================= */}
          {step === 3 && (
            <motion.section
              key="step-3"
              initial={prefersReduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
              transition={STEP_TRANSITION}
              className="flex w-full max-w-[520px] flex-col items-center gap-6"
            >
              <div className="flex flex-col items-center gap-3 text-center">
                <img
                  src="/assets/onboarding-model-icon.jpg"
                  alt="Default model"
                  width={52}
                  height={52}
                  className="size-[52px] rounded-[14px] border border-[#e5e2d9] object-cover shadow-[0_2px_10px_rgba(28,27,24,0.06)]"
                />
                <h1 className="text-[28px] font-normal leading-[1.15] tracking-[-0.026em] text-[#1c1b18] sm:text-[34px]">
                  Pick your default model
                </h1>
                <p className="max-w-[440px] text-[14.5px] leading-[1.58] text-[#6b6960]">
                  Bring your own key or skip now. Keys stay on the Control Plane
                  proxy with a $5.00 default spend cap.
                </p>
              </div>

              <div className={`flex w-full flex-col gap-5 p-6 sm:p-7 ${CARD_SURFACE}`}>
                {/* Searchable Provider Combobox */}
                <SearchableCombobox
                  id="onboarding-provider"
                  label="Provider"
                  value={coreProvider}
                  options={providerOptions}
                  onSelect={(nextId) => selectProvider(nextId)}
                  placeholder="Type or select a provider..."
                  emptyText="No matching providers"
                />

                {/* Searchable Model Combobox (scoped to selected provider) */}
                <SearchableCombobox
                  id="onboarding-model"
                  label="Model"
                  value={coreModel}
                  options={modelOptions}
                  onSelect={(nextModel) => setCoreModel(nextModel)}
                  placeholder="Type or select a model..."
                  allowCustom
                  emptyText="No matching models — type a custom model ID"
                />

                {/* Optional API Key */}
                <label className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-medium text-[#1c1b18]">
                      API key{" "}
                      <span className="font-normal text-[#8c897e]">
                        (optional)
                      </span>
                    </span>
                    {apiKeyConfigured && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#ecfdf3] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#16803c]">
                        <Check className="size-3" aria-hidden="true" />
                        Saved{apiKeyHint ? ` · ${apiKeyHint}` : ""}
                      </span>
                    )}
                  </div>
                  <input
                    type="password"
                    autoComplete="off"
                    value={coreApiKey}
                    onChange={(e) => setCoreApiKey(e.target.value)}
                    placeholder={
                      apiKeyConfigured
                        ? "Paste a new key to replace the saved one"
                        : "Add now or configure later in Settings"
                    }
                    className={`h-[44px] w-full rounded-[12px] border border-[#dcd8cc] bg-[#f7f6f2] px-4 text-[14px] text-[#1c1b18] placeholder:text-[#8c897e] transition-colors duration-100 focus:border-[#1c1b18] focus:bg-white ${FOCUS_RING}`}
                  />
                </label>

                {step3Error && (
                  <div
                    role="alert"
                    className="rounded-[12px] border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-[13px] text-[#991b1b]"
                  >
                    {step3Error}
                  </div>
                )}

                <button
                  type="button"
                  disabled={savingModel}
                  aria-busy={savingModel}
                  onClick={() => void handleSaveModel()}
                  className={`inline-flex h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1c1b18] px-5 text-[14px] font-medium text-[#f7f6f2] shadow-[0_2px_10px_rgba(28,27,24,0.14)] transition-[background-color,transform] duration-100 hover:bg-[#32302a] active:scale-[0.99] disabled:opacity-60 ${FOCUS_RING}`}
                >
                  {savingModel ? "Saving..." : "Save & continue"}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setStep(4)}
                className={`min-h-[38px] cursor-pointer rounded-full px-4 text-[13.5px] font-medium text-[#6b6960] transition-colors duration-100 hover:text-[#1c1b18] ${FOCUS_RING}`}
              >
                I&apos;ll add my API key later
              </button>
            </motion.section>
          )}

          {/* =================================================================
              STEP 4 — APPROVAL CHANNELS (Linear Integrations List Pattern)
             ================================================================= */}
          {step === 4 && (
            <motion.section
              key="step-4"
              initial={prefersReduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
              transition={STEP_TRANSITION}
              className="flex w-full max-w-[520px] flex-col items-center gap-6"
            >
              <div className="flex flex-col items-center gap-3 text-center">
                <h1 className="text-[28px] font-normal leading-[1.15] tracking-[-0.026em] text-[#1c1b18] sm:text-[34px]">
                  Approve runs from anywhere
                </h1>
                <p className="max-w-[440px] text-[14.5px] leading-[1.58] text-[#6b6960]">
                  Optional. Connect Telegram or Slack to approve deploys and
                  receive progress updates away from the browser.
                </p>
              </div>

              {/* Stacked Integration Rows (Linear Style) */}
              <div className={`w-full divide-y divide-[#efede7] overflow-hidden ${CARD_SURFACE}`}>
                {(
                  [
                    {
                      id: "telegram" as const,
                      title: "Telegram",
                      subtitle: telegramHandle,
                      desc: "Mobile Approval Firewall & 80% budget alerts",
                      paired: telegramPaired,
                      pairing: telegramPairing,
                    },
                    {
                      id: "slack" as const,
                      title: "Slack",
                      subtitle: slackChannelName,
                      desc: "Team deploy approvals & Box Proof Receipts",
                      paired: slackPaired,
                      pairing: slackPairing,
                    },
                  ] as const
                ).map((ch) => {
                  const pairCmd = ch.pairing ? `/pair ${ch.pairing.code}` : "";
                  return (
                    <div key={ch.id} className="flex flex-col gap-3 p-5 sm:p-6">
                      <div className="flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h2 className="text-[15px] font-semibold text-[#1c1b18]">
                              {ch.title}
                            </h2>
                            <span className="font-mono text-[11.5px] text-[#8c897e]">
                              {ch.subtitle}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[13px] text-[#6b6960]">
                            {ch.desc}
                          </p>
                        </div>

                        {ch.paired ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#ecfdf3] px-3 py-1 font-mono text-[11.5px] font-medium text-[#16803c]">
                            <Check className="size-3" aria-hidden="true" />
                            Paired
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={creatingPairFor === ch.id}
                            aria-busy={creatingPairFor === ch.id}
                            onClick={() => void handleCreatePairingCode(ch.id)}
                            className={`inline-flex min-h-[38px] shrink-0 cursor-pointer items-center rounded-full border border-[#dcd8cc] bg-[#f7f6f2] px-4 text-[13px] font-medium text-[#1c1b18] transition-colors duration-100 hover:bg-[#efede7] disabled:opacity-60 ${FOCUS_RING}`}
                          >
                            {creatingPairFor === ch.id
                              ? "Generating..."
                              : ch.pairing
                                ? "New code"
                                : "Connect"}
                          </button>
                        )}
                      </div>

                      {ch.pairing && !ch.paired && (
                        <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[#e5e2d9] bg-[#f7f6f2] px-3.5 py-2.5">
                          <code className="font-mono text-[13px] font-semibold text-[#1c1b18]">
                            {pairCmd}
                          </code>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(pairCmd);
                              setCopiedPairChannel(ch.id);
                              window.setTimeout(
                                () => setCopiedPairChannel(null),
                                1600
                              );
                            }}
                            className={`inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-full border border-[#dcd8cc] bg-white px-3 text-[12px] font-medium text-[#1c1b18] hover:bg-[#efede7] ${FOCUS_RING}`}
                          >
                            {copiedPairChannel === ch.id ? (
                              <>
                                <Check className="size-3 text-[#16803c]" aria-hidden="true" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="size-3 text-[#6b6960]" aria-hidden="true" />
                                Copy
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {step4Error && (
                <div
                  role="alert"
                  className="w-full rounded-[12px] border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-[13px] text-[#991b1b]"
                >
                  {step4Error}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  if (telegramPaired || slackPaired) setStep4Done(true);
                  setStep(5);
                }}
                className={`inline-flex h-[44px] w-full max-w-[340px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1c1b18] px-6 text-[14px] font-medium text-[#f7f6f2] shadow-[0_2px_10px_rgba(28,27,24,0.14)] transition-[background-color,transform] duration-100 hover:bg-[#32302a] active:scale-[0.99] ${FOCUS_RING}`}
              >
                <span>
                  {telegramPaired || slackPaired
                    ? "Continue"
                    : "Skip & continue"}
                </span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>
            </motion.section>
          )}

          {/* =================================================================
              STEP 5 — FLY.IO CONNECTORS & SERVICES (Linear Clean Rows)
             ================================================================= */}
          {step === 5 && (
            <motion.section
              key="step-5"
              initial={prefersReduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
              transition={STEP_TRANSITION}
              className="flex w-full max-w-[520px] flex-col items-center gap-6"
            >
              <div className="flex flex-col items-center gap-3 text-center">
                <h1 className="text-[28px] font-normal leading-[1.15] tracking-[-0.026em] text-[#1c1b18] sm:text-[34px]">
                  Fly.io connectors &amp; plugins
                </h1>
                <p className="max-w-[440px] text-[14.5px] leading-[1.58] text-[#6b6960]">
                  Optional. Sync your Sprite&apos;s built-in connectors or
                  attach extra Fly.io services anytime.
                </p>
              </div>

              {/* Single Clean Stacked List (matches Step 4 Linear pattern) */}
              <div className={`w-full divide-y divide-[#efede7] overflow-hidden ${CARD_SURFACE}`}>
                {/* Built-in Sprite Connectors sync row */}
                <div className="flex items-center justify-between gap-4 p-5 sm:p-6">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-[15px] font-semibold text-[#1c1b18]">
                        Sprite Connectors
                      </h2>
                      <span className="font-mono text-[11.5px] text-[#8c897e]">
                        {connectedSprite}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[13px] text-[#6b6960]">
                      {spriteConnectors.filter((c) => c.status === "connected")
                        .length > 0
                        ? `${spriteConnectors.filter((c) => c.status === "connected").length} connected · zero raw keys in VM`
                        : "Zero-key gateway for deploy, AI, memory & proof"}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={syncingConnectors}
                    aria-busy={syncingConnectors}
                    onClick={() => void handleSyncSpriteConnectors()}
                    className={`inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#dcd8cc] bg-[#f7f6f2] px-4 text-[13px] font-medium text-[#1c1b18] transition-colors duration-100 hover:bg-[#efede7] disabled:opacity-60 ${FOCUS_RING}`}
                  >
                    {syncingConnectors ? (
                      "Syncing..."
                    ) : step5Done ? (
                      <>
                        <Check className="size-3.5 text-[#16803c]" aria-hidden="true" />
                        Synced
                      </>
                    ) : (
                      "Sync"
                    )}
                  </button>
                </div>

                {/* Fly.io Other Services */}
                {FLY_SERVICES_CATALOG.map((svc) => (
                  <div
                    key={svc.id}
                    className="flex items-center justify-between gap-4 p-5 sm:p-6"
                  >
                    <div className="min-w-0">
                      <h2 className="text-[15px] font-semibold text-[#1c1b18]">
                        {svc.title}
                      </h2>
                      <p className="mt-0.5 text-[13px] text-[#6b6960]">
                        {svc.desc}
                      </p>
                    </div>
                    <a
                      href={svc.href}
                      target="_blank"
                      rel="noreferrer"
                      className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-[#dcd8cc] bg-[#f7f6f2] px-3.5 text-[13px] font-medium text-[#1c1b18] transition-colors duration-100 hover:bg-[#efede7] ${FOCUS_RING}`}
                    >
                      <span>{svc.cta}</span>
                      <ExternalLink className="size-3 text-[#6b6960]" aria-hidden="true" />
                    </a>
                  </div>
                ))}
              </div>

              {step5Error && (
                <div
                  role="alert"
                  className="w-full rounded-[12px] border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-[13px] text-[#991b1b]"
                >
                  {step5Error}
                </div>
              )}

              {!step5Error && step5Feedback && (
                <div className="w-full rounded-[12px] border border-[#bbf7d0] bg-[#ecfdf3] px-4 py-3 text-[13px] text-[#166534]">
                  {step5Feedback}
                </div>
              )}

              <button
                type="button"
                onClick={() => setStep(6)}
                className={`inline-flex h-[44px] w-full max-w-[340px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1c1b18] px-6 text-[14px] font-medium text-[#f7f6f2] shadow-[0_2px_10px_rgba(28,27,24,0.14)] transition-[background-color,transform] duration-100 hover:bg-[#32302a] active:scale-[0.99] ${FOCUS_RING}`}
              >
                <span>{step5Done ? "Continue" : "Skip & finish setup"}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>
            </motion.section>
          )}

          {/* =================================================================
              STEP 6 — LAUNCH (Linear / Vercel Activation Screen)
             ================================================================= */}
          {step === 6 && (
            <motion.section
              key="step-6"
              initial={prefersReduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
              transition={STEP_TRANSITION}
              className="flex w-full max-w-[580px] flex-col items-center gap-6"
            >
              <div className="flex flex-col items-center gap-3 text-center">
                <h1 className="text-[28px] font-normal leading-[1.15] tracking-[-0.026em] text-[#1c1b18] sm:text-[34px]">
                  You&apos;re ready to ship
                </h1>
                <p className="max-w-[460px] text-[14.5px] leading-[1.58] text-[#6b6960]">
                  Your Infinite workspace is live. Anything you skipped can be
                  adjusted anytime in Settings.
                </p>
              </div>

              {/* Main Obsidian Launch Card */}
              <div className="flex w-full flex-col gap-5 rounded-[18px] border border-[#2c2b28] bg-[#141413] p-6 text-[#f4f4f2] shadow-[0_24px_56px_-20px_rgba(28,27,24,0.4)]">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <AgentBrandTile id="infinite" dark />
                    <div className="flex flex-col">
                      <span className="text-[16px] font-semibold">
                        Infinite Command Center
                      </span>
                      <span className="font-mono text-[11.5px] text-[#9d9a92]">
                        {step1Done ? connectedSprite : "Fly.io optional"} ·{" "}
                        {checkpointLabel}
                        {installMode === "live_sprite" ? " · synced" : ""}
                      </span>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1e2922] px-2.5 py-1 font-mono text-[10.5px] font-medium text-[#4ade80]">
                    <span className="size-1.5 rounded-full bg-[#4ade80]" />
                    Ready
                  </span>
                </div>

                <a
                  href={dashboardHref}
                  className={`inline-flex h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#f7f6f2] px-6 text-[14px] font-semibold text-[#1c1b18] transition-[background-color,transform] duration-100 hover:bg-white active:scale-[0.99] ${FOCUS_RING}`}
                >
                  <span>Open Infinite Dashboard</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
              </div>

              {/* Compact Editable Summary List */}
              <div className={`w-full divide-y divide-[#efede7] px-5 ${CARD_SURFACE}`}>
                {[
                  {
                    label: "Fly.io Sprite",
                    value: step1Done ? connectedSprite : "Configure later",
                    done: step1Done,
                    target: 1 as StepNumber,
                  },
                  {
                    label: "Agents",
                    value:
                      selectedAgents.length > 0
                        ? `${selectedAgents.length} selected`
                        : "Configure later",
                    done: step2Done,
                    target: 2 as StepNumber,
                  },
                  {
                    label: "Model",
                    value: `${coreProvider} / ${coreModel}`,
                    done: step3Done,
                    target: 3 as StepNumber,
                  },
                  {
                    label: "Channels",
                    value:
                      telegramPaired || slackPaired
                        ? [telegramPaired ? "Telegram" : null, slackPaired ? "Slack" : null]
                            .filter(Boolean)
                            .join(" & ")
                        : "Not paired",
                    done: telegramPaired || slackPaired,
                    target: 4 as StepNumber,
                  },
                  {
                    label: "Fly.io Connectors",
                    value:
                      spriteConnectors.filter((c) => c.status === "connected")
                        .length > 0
                        ? `${spriteConnectors.filter((c) => c.status === "connected").length} connected`
                        : "Configure in Settings",
                    done: step5Done,
                    target: 5 as StepNumber,
                  },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-3 py-3.5 text-[13.5px]"
                  >
                    <span className="text-[#6b6960]">{row.label}</span>
                    <div className="flex items-center gap-3">
                      <span
                        className={`font-mono text-[12px] font-medium ${
                          row.done ? "text-[#16803c]" : "text-[#6b6960]"
                        }`}
                      >
                        {row.value}
                      </span>
                      <button
                        type="button"
                        onClick={() => setStep(row.target)}
                        className={`cursor-pointer text-[12px] font-medium text-[#0064d4] hover:underline ${FOCUS_RING} rounded px-1`}
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {launchFeedback && (
                <div className="w-full rounded-[12px] border border-[#dbeafe] bg-[#eff6ff] px-4 py-3 text-[13px] text-[#1e40af]">
                  {launchFeedback}
                </div>
              )}

              {/* Quick Standalone Tools + Shell Copy */}
              <div className="flex w-full flex-col gap-3">
                {separateWebServices.length > 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {separateWebServices.map((svc) => (
                      <button
                        key={svc.id}
                        type="button"
                        disabled={launchingId === svc.id}
                        onClick={() => void handleOpenPrivateService(svc)}
                        className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-[#e5e2d9] bg-white px-3.5 text-[12.5px] font-medium text-[#1c1b18] transition-colors duration-100 hover:bg-[#efede7] disabled:opacity-50 ${FOCUS_RING}`}
                      >
                        <span>
                          {launchingId === svc.id ? "Opening..." : svc.name}
                        </span>
                        <ExternalLink className="size-3 text-[#6b6960]" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 rounded-full border border-[#e5e2d9] bg-[#efede7] py-1.5 pl-4 pr-1.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <Terminal className="size-3.5 shrink-0 text-[#6b6960]" aria-hidden="true" />
                    <code className="truncate font-mono text-[12px] text-[#1c1b18]">
                      {consoleCommand}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(consoleCommand);
                      setCliCopied(true);
                      window.setTimeout(() => setCliCopied(false), 1600);
                    }}
                    className={`inline-flex min-h-[32px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#dcd8cc] bg-white px-3 text-[12px] font-medium text-[#1c1b18] transition-colors duration-100 hover:bg-[#f7f6f2] ${FOCUS_RING}`}
                  >
                    {cliCopied ? (
                      <>
                        <Check className="size-3 text-[#16803c]" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="size-3 text-[#6b6960]" aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </main>

      {/* Bottom Linear-Style Progress Dots & Back Control */}
      <footer className="w-full px-5 py-6 sm:px-8 lg:px-12">
        <div className="mx-auto flex max-w-[580px] items-center justify-between gap-4">
          <div className="w-[80px]">
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((step - 1) as StepNumber)}
                className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-[#6b6960] transition-colors duration-100 hover:text-[#1c1b18] ${FOCUS_RING}`}
              >
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                Back
              </button>
            )}
          </div>

          <nav
            aria-label="Onboarding progress"
            className="flex items-center gap-2"
          >
            {STEPS.map((s) => {
              const active = step === s.n;
              const done = isStepDone(s.n);
              return (
                <button
                  key={s.n}
                  type="button"
                  onClick={() => setStep(s.n)}
                  aria-label={`Step ${s.n}: ${s.label}`}
                  aria-current={active ? "step" : undefined}
                  title={`Step ${s.n}: ${s.label}`}
                  className={`group flex min-h-[32px] cursor-pointer items-center justify-center px-1 ${FOCUS_RING} rounded-full`}
                >
                  <span
                    className={`block h-[7px] rounded-full transition-[width,background-color] duration-200 ${
                      active
                        ? "w-6 bg-[#1c1b18]"
                        : done
                          ? "w-[7px] bg-[#16803c] group-hover:bg-[#15803d]"
                          : "w-[7px] bg-[#d6d2c4] group-hover:bg-[#8c897e]"
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          <div className="w-[80px] text-right font-mono text-[11.5px] tabular-nums text-[#8c897e]">
            {step} / 6
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f7f6f2] text-[14px] text-[#6b6960]">
          Loading onboarding...
        </div>
      }
    >
      <OnboardingFlowInner />
    </Suspense>
  );
}
