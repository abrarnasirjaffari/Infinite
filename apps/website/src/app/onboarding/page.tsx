"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Terminal,
} from "lucide-react";
import { AgentBrandTile, type AgentBrandId } from "@/components/AgentIcons";
import { LogoOrb } from "@/components/LogoOrb";
import { SPRING_SMOOTH, SPRING_SNAPPY } from "@/components/MotionPrimitives";
import { FlyIoIcon } from "@/components/ProviderIcons";
import { API_URL, WEBAPP_URL } from "@/components/SiteHeader";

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

const AGENT_CATALOG: Array<{
  id: AgentBrandId;
  name: string;
  tag: string;
  desc: string;
  defaultSelected: boolean;
  webSubdomain?: string;
  webLabel?: string;
}> = [
  {
    id: "claude",
    name: "Claude Code",
    tag: "PRE-INSTALLED · CLI",
    desc: "Deep multi-file coding, architecture refactors & automated fixes.",
    defaultSelected: true,
  },
  {
    id: "opencode",
    name: "OpenCode",
    tag: "PRE-INSTALLED · LIVE URL",
    desc: "Fast model-agnostic coding agent with standalone Web UI.",
    defaultSelected: true,
    webSubdomain: "opencode",
    webLabel: "OpenCode Web UI",
  },
  {
    id: "openclaw",
    name: "OpenClaw",
    tag: "1-CLICK · LIVE WEBCHAT",
    desc: "Personal assistant with its own live WebChat + channel gateway.",
    defaultSelected: true,
    webSubdomain: "openclaw",
    webLabel: "OpenClaw WebChat",
  },
  {
    id: "hermes",
    name: "Hermes Agent",
    tag: "1-CLICK · LIVE WEB UI",
    desc: "Nous Research self-improving agent with skills & memory.",
    defaultSelected: true,
    webSubdomain: "hermes",
    webLabel: "Hermes Agent Web",
  },
  {
    id: "codex",
    name: "Codex",
    tag: "PRE-INSTALLED · CLI",
    desc: "OpenAI Codex CLI for code generation, tests & existing-repo fixes.",
    defaultSelected: true,
  },
  {
    id: "antigravity",
    name: "Antigravity",
    tag: "PRE-INSTALLED · AGENT",
    desc: "Google's agent-first workspace for visual builds, browser QA & multi-step runs.",
    defaultSelected: true,
  },
  {
    id: "cursor",
    name: "Cursor",
    tag: "PRE-INSTALLED · AGENT",
    desc: "Cursor Agent CLI ready inside your persistent Fly.io Sprite shell.",
    defaultSelected: false,
  },
  {
    id: "vscode",
    name: "VS Code Web",
    tag: "1-CLICK · BROWSER IDE",
    desc: "Full VS Code in your browser connected to Sprite workspace.",
    defaultSelected: true,
    webSubdomain: "code",
    webLabel: "VS Code Web (IDE)",
  },
];

function OnboardingFlowInner() {
  const searchParams = useSearchParams();
  const rawEmail = (searchParams.get("email") || "")
    .replace(/[\u0000-\u001F\u007F-\u009F<>]/g, "")
    .trim()
    .slice(0, 120);
  const initialEmail = rawEmail.includes("@") ? rawEmail : "abrar@company.com";
  const rawAgent = (searchParams.get("agent") || "").trim().slice(0, 32);
  const preselectAgent = AGENT_CATALOG.some((a) => a.id === rawAgent)
    ? (rawAgent as AgentBrandId)
    : null;

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [email, setEmail] = useState(initialEmail);
  const [claim, setClaim] = useState<ClaimState | null>(null);
  const [starting, setStarting] = useState(false);
  const [polling, setPolling] = useState(false);
  const [connectedSprite, setConnectedSprite] = useState("infinite-sprite-01");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [showTokenInput, setShowTokenInput] = useState(false);
  const [manualToken, setManualToken] = useState("");

  // Step 2: Core Brain Model + API Key (stored outside Sprite) & Agent Picker
  const [coreProvider, setCoreProvider] = useState<"gemini" | "anthropic" | "openai">("gemini");
  const [coreModel, setCoreModel] = useState("gemini-4-neon");
  const [coreApiKey, setCoreApiKey] = useState("");
  const [goalPrompt, setGoalPrompt] = useState("");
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
  const [installing, setInstalling] = useState(false);

  // Step 3: Live Launcher State
  const [checkpointLabel, setCheckpointLabel] = useState("Snapshot #1");
  const [liveServices, setLiveServices] = useState<InstalledService[]>([]);
  const [sshCopied, setSshCopied] = useState(false);
  const prefersReduced = useReducedMotion();

  async function initiateFlyClaim(targetEmail: string) {
    if (starting) return;
    const cleanEmail = targetEmail.trim().slice(0, 254);
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setStatusMessage("Enter a valid email address to generate a Fly.io code.");
      return;
    }
    setStarting(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`${API_URL}/api/fly/agent-auth/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail }),
        signal: AbortSignal.timeout(10_000),
      });
      const data = (await res.json().catch(() => null)) as
        | (ClaimState & { error?: string })
        | null;
      if (res.ok && data?.claimToken) {
        setClaim(data);
        return;
      }
      if (data?.error) {
        setStatusMessage(data.error);
      }
    } catch {
      // Fallback preview if API isn't running
    } finally {
      setStarting(false);
    }
    setClaim({
      mode: "demo_preview",
      email: cleanEmail,
      claimToken: "clm_preview_482917",
      userCode: "482-917",
      verificationUri: "https://fly.io/app/sign-up?s=sprites",
      tokenEndpoint: "https://fly.io/oauth2/token",
      note: "Control Plane offline — showing interactive preview code.",
    });
  }

  useEffect(() => {
    void initiateFlyClaim(initialEmail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEmail]);

  async function handleCheckFlyApproval() {
    if (!claim || polling) return;
    setPolling(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`${API_URL}/api/fly/agent-auth/poll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          claimToken: claim.claimToken,
          tokenEndpoint: claim.tokenEndpoint,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const data = (await res.json().catch(() => null)) as {
        status?: string;
        spriteName?: string;
        message?: string;
        error?: string;
      } | null;
      if (res.ok && data) {
        setStatusMessage(data.message || null);
        if (data.status === "connected") {
          setConnectedSprite(data.spriteName || "infinite-sprite-01");
          setStep(2);
        }
        return;
      }
      setStatusMessage(
        data?.error ||
          data?.message ||
          `Control Plane returned HTTP ${res.status}.`
      );
    } catch {
      setStatusMessage(
        "Could not reach Control Plane API — start `pnpm dev:api` and retry."
      );
    } finally {
      setPolling(false);
    }
  }

  async function handleManualTokenConnect(e: React.FormEvent) {
    e.preventDefault();
    if (polling) return;
    const trimmed = manualToken.trim();
    if (!trimmed) {
      setStatusMessage("Paste a Fly.io Sprites token (fm2_...) first.");
      return;
    }
    setPolling(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`${API_URL}/api/fly/connect-token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: trimmed }),
        signal: AbortSignal.timeout(10_000),
      });
      const data = (await res.json().catch(() => null)) as {
        status?: string;
        spriteName?: string;
        message?: string;
        error?: string;
      } | null;
      if (res.ok && data?.status === "connected") {
        setConnectedSprite(data.spriteName || "infinite-sprite-01");
        setStatusMessage(data.message || "Connected live Fly.io Sprite!");
        setStep(2);
      } else {
        setStatusMessage(
          data?.message ||
            data?.error ||
            `Invalid token (HTTP ${res.status}).`
        );
      }
    } catch {
      setStatusMessage("Start Control Plane API (pnpm dev:api) to verify token.");
    } finally {
      setPolling(false);
    }
  }

  function toggleAgent(id: AgentBrandId) {
    setSelectedAgents((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function applyQuickPrompt(text: string) {
    setGoalPrompt(text);
    const low = text.toLowerCase();
    const next = new Set<AgentBrandId>();
    if (/code|saas|app|web|pr|bug|repo|next|react/.test(low)) {
      next.add("claude");
      next.add("opencode");
      next.add("codex");
      next.add("antigravity");
      next.add("vscode");
    }
    if (/antigravity|google|browser|qa|visual|multi-step/.test(low)) {
      next.add("antigravity");
    }
    if (/cursor/.test(low)) next.add("cursor");
    if (/chat|telegram|slack|whatsapp|assistant|claw/.test(low)) {
      next.add("openclaw");
    }
    if (/research|brief|memory|skill|hermes|learn/.test(low)) {
      next.add("hermes");
    }
    if (next.size === 0) {
      for (const a of AGENT_CATALOG) {
        if (a.defaultSelected) next.add(a.id);
      }
    }
    setSelectedAgents(Array.from(next));
  }

  function buildFallbackServices(picked: AgentBrandId[]): InstalledService[] {
    const slug = connectedSprite.toLowerCase().replace(/[^a-z0-9-]/g, "-");
    return [
      {
        id: "infinite",
        name: "Infinite Command Center (Muse-Style Workspace)",
        status: "live",
        serviceUrl: `https://app-${slug}.sprites.app`,
        note: "PM Brain + Approval Firewall + Box Proof",
      },
      ...AGENT_CATALOG.filter(
        (a) => a.webSubdomain && picked.includes(a.id)
      ).map((a) => ({
        id: a.id,
        name: a.webLabel || a.name,
        status: "wakes_on_click" as const,
        serviceUrl: `https://${a.webSubdomain}-${slug}.sprites.app`,
        note: "Wakes on click · $0 idle",
      })),
    ];
  }

  async function handleInstallAgents() {
    if (installing) return;
    setInstalling(true);
    setStatusMessage(null);
    try {
      // Save Infinite's Core Brain Model + API Key (stored securely outside Sprite)
      await fetch(`${API_URL}/api/brain/config`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: coreProvider,
          model: coreModel,
          apiKey: coreApiKey.trim() || undefined,
        }),
        signal: AbortSignal.timeout(10_000),
      }).catch(() => undefined);

      const res = await fetch(`${API_URL}/api/fly/agents/install`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agents: ["infinite", ...selectedAgents],
          spriteName: connectedSprite,
        }),
        signal: AbortSignal.timeout(20_000),
      });
      const data = (await res.json().catch(() => null)) as {
        checkpointId?: string;
        services?: InstalledService[];
        error?: string;
      } | null;
      if (res.ok && data) {
        if (data.checkpointId) setCheckpointLabel(data.checkpointId);
        if (Array.isArray(data.services) && data.services.length > 0) {
          setLiveServices(data.services);
          setStep(3);
          return;
        }
      } else if (data?.error) {
        setStatusMessage(data.error);
        return;
      }
    } catch {
      setStatusMessage(
        "Control Plane offline — showing local preview services."
      );
    } finally {
      setInstalling(false);
    }
    setLiveServices(buildFallbackServices(selectedAgents));
    setStep(3);
  }

  const displayedServices =
    liveServices.length > 0
      ? liveServices
      : buildFallbackServices(selectedAgents);
  const separateWebServices = displayedServices.filter(
    (s) => s.id !== "infinite"
  );

  return (
    <div className="min-h-screen bg-[#f7f6f2] px-6 py-8 text-[#1c1b18] lg:px-20 lg:py-10">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-8">
        {/* Top 3-Step Capsule Stepper Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="group inline-flex items-center gap-2.5">
            <span className="transition-transform duration-300 group-hover:rotate-12 group-hover:scale-105">
              <LogoOrb size={30} />
            </span>
            <span className="text-[17px] font-semibold tracking-[-0.015em]">
              Infinite
            </span>
          </Link>

          <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[#e2dfd5] bg-[#efede7] p-1">
            {[
              { n: 1 as const, label: "1. Connect Fly.io PC" },
              { n: 2 as const, label: "2. Pick Your Agents" },
              { n: 3 as const, label: "3. Live Launcher" },
            ].map((s) => (
              <button
                key={s.n}
                type="button"
                onClick={() => setStep(s.n)}
                className={`relative cursor-pointer rounded-full px-4 py-1.5 text-[12.5px] font-medium transition-colors ${
                  step === s.n
                    ? "text-[#1c1b18]"
                    : "text-[#6b6960] hover:text-[#1c1b18]"
                }`}
              >
                {step === s.n && (
                  <motion.span
                    layoutId="onboarding-step-pill"
                    transition={prefersReduced ? { duration: 0 } : SPRING_SNAPPY}
                    className="absolute inset-0 rounded-full bg-white shadow-[0_1px_3px_rgba(24,23,20,0.1)]"
                  />
                )}
                <span className="relative z-10">{s.label}</span>
              </button>
            ))}
          </div>

          <span className="inline-flex items-center gap-2 font-mono text-[11.5px] font-medium text-[#16803c]">
            <span className="relative flex size-2">
              <span className="anim-live-ring absolute inline-flex size-full rounded-full bg-[#16803c]/60" />
              <span className="relative inline-flex size-2 rounded-full bg-[#16803c]" />
            </span>
            {connectedSprite} · 8 vCPU
          </span>
        </header>

        <AnimatePresence mode="wait">
        {/* STEP 1 — CONNECT FREE FLY.IO PC */}
        {step === 1 && (
          <motion.div
            key="onboarding-step-1"
            initial={prefersReduced ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: -10 }}
            transition={SPRING_SMOOTH}
            className="flex flex-col gap-8"
          >
            <div className="flex flex-col gap-2">
              <h1 className="text-[34px] font-normal leading-[1.12] tracking-[-0.028em] sm:text-[40px]">
                Connect your free Fly.io computer
              </h1>
              <p className="max-w-[740px] text-[15px] leading-[1.55] text-[#6b6960]">
                Confirm the 6-digit code on fly.io — Infinite will link your
                personal organization and provision your persistent 8-vCPU Linux
                Sprite.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-7 lg:grid-cols-2">
              <div className="flex flex-col gap-5 rounded-[18px] border border-[#e5e2d9] bg-white p-7 sm:p-8">
                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#0064d4]">
                  Official Fly.io Agentic Auth · fly.io/auth.md
                </span>
                <h2 className="text-[22px] font-medium tracking-[-0.015em]">
                  Step 1 — Confirm this code on Fly.io
                </h2>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void initiateFlyClaim(email);
                  }}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-label="Fly.io email"
                    className="h-[38px] min-w-[210px] flex-1 rounded-full border border-[#dcd8cc] bg-[#f7f6f2] px-4 text-[13px] text-[#1c1b18] focus:border-[#1c1b18] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={starting}
                    className="h-[38px] cursor-pointer rounded-full border border-[#dcd8cc] bg-white px-4 text-[12.5px] font-medium text-[#1c1b18] hover:bg-[#efede7]"
                  >
                    {starting ? "Generating..." : "Refresh code"}
                  </button>
                </form>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#dcd8cc] bg-[#f7f6f2] px-6 py-5">
                  <span className="font-mono text-[30px] font-semibold tracking-[0.2em] text-[#1c1b18] sm:text-[34px]">
                    {claim?.userCode || "482-917"}
                  </span>
                  <span className="font-mono text-[12px] font-medium text-[#0064d4]">
                    {claim?.mode === "fly_live"
                      ? "Live Fly.io code"
                      : "Expires in 09:42"}
                  </span>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <a
                    href={
                      claim?.verificationUri ||
                      "https://fly.io/app/sign-up?s=sprites"
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-[44px] flex-1 items-center justify-center gap-2.5 rounded-full bg-[#1c1b18] px-5 text-[13.5px] font-semibold text-[#f7f6f2] transition-colors hover:bg-[#312f2a]"
                  >
                    <FlyIoIcon size={17} color="#F7F6F2" />
                    Open Fly.io to Confirm Code
                    <ExternalLink className="size-3.5" />
                  </a>
                  <button
                    type="button"
                    disabled={polling}
                    onClick={() => void handleCheckFlyApproval()}
                    className="h-[44px] cursor-pointer rounded-full border border-[#dcd8cc] bg-white px-5 text-[13.5px] font-medium text-[#1c1b18] transition-colors hover:bg-[#efede7]"
                  >
                    {polling ? "Checking..." : "I confirmed →"}
                  </button>
                </div>

                <div className="rounded-[10px] bg-[#eff6ff] px-3.5 py-2.5 font-mono text-[11.5px] font-medium text-[#0064d4]">
                  ●{" "}
                  {statusMessage ||
                    claim?.note ||
                    "Listening for Fly.io approval · 24h auto-refreshing scoped Sprites token"}
                </div>

                <div className="border-t border-[#efede7] pt-3">
                  <button
                    type="button"
                    onClick={() => setShowTokenInput((v) => !v)}
                    className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-[#6b6960] hover:text-[#1c1b18]"
                  >
                    <KeyRound className="size-3.5" />
                    Or paste an existing restricted SPRITES_TOKEN (fm2_...)
                  </button>

                  {showTokenInput && (
                    <form
                      onSubmit={handleManualTokenConnect}
                      className="mt-3 flex gap-2"
                    >
                      <input
                        type="password"
                        value={manualToken}
                        onChange={(e) => setManualToken(e.target.value)}
                        placeholder="fm2_..."
                        className="h-[38px] flex-1 rounded-full border border-[#dcd8cc] bg-[#f7f6f2] px-4 font-mono text-[12.5px] focus:border-[#1c1b18] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={polling}
                        className="h-[38px] cursor-pointer rounded-full bg-[#0064d4] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0055b8]"
                      >
                        Connect
                      </button>
                    </form>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-5 rounded-[18px] border border-[#2c2b28] bg-[#141413] p-7 text-[#f4f4f2] sm:p-8">
                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#4ade80]">
                  Provisioning Target · Fly.io Sprites 2
                </span>
                <h2 className="text-[22px] font-medium">
                  {connectedSprite} (Virginia · iad)
                </h2>

                <div className="flex flex-col divide-y divide-[#242320]">
                  {[
                    ["Hardware Specs", "8 vCPUs · 8 GB RAM · 100 GB durable disk"],
                    [
                      "Free Plan Allowance",
                      "$5/mo credit · ~80+ active hours · $0 while asleep",
                    ],
                    [
                      "Pre-installed Agents",
                      "Claude Code · Codex · Antigravity · Cursor · OpenCode",
                    ],
                    [
                      "Headless Browser",
                      "Blood Browser (26 MB · 1440×900 & 390×844 PNG)",
                    ],
                    [
                      "Secret Isolation",
                      "Deny-by-default egress · 0 raw API keys inside VM",
                    ],
                    [
                      "Rollback Safety",
                      "Native checkpoints (last 100 kept) · 1-click undo",
                    ],
                  ].map(([k, v]) => (
                    <div
                      key={k}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 text-[12.5px]"
                    >
                      <span className="font-mono text-[11.5px] text-[#8c897e]">
                        {k}
                      </span>
                      <span className="font-medium text-[#f4f4f2]">{v}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* STEP 2 — SMOOTH 1-CLICK AGENT PICKER */}
        {step === 2 && (
          <motion.div
            key="onboarding-step-2"
            initial={prefersReduced ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: -10 }}
            transition={SPRING_SMOOTH}
            className="flex flex-col gap-8"
          >
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
              <div className="flex flex-col gap-1.5">
                <div className="inline-flex w-fit items-center gap-2 rounded-full border border-[#e2dfd5] bg-white px-3 py-1 text-[11.5px] font-medium text-[#1c1b18]">
                  <span className="size-2 rounded-full bg-[#16a34a]" />
                  Infinite Command Center is always included
                </div>
                <h1 className="text-[32px] font-normal leading-[1.12] tracking-[-0.028em] sm:text-[36px]">
                  Which agents do you want on your cloud PC?
                </h1>
                <p className="max-w-[740px] text-[14.5px] leading-[1.55] text-[#6b6960]">
                  One-time default setup — pick any 1, 2, 3, or all platforms.
                  You can always switch platforms per conversation inside Infinite.
                </p>
              </div>

              <input
                type="text"
                value={goalPrompt}
                onChange={(e) => applyQuickPrompt(e.target.value)}
                placeholder='Or describe: "SaaS apps, PRs & research"'
                aria-label="Describe what you build to auto-pick agents"
                className="h-[42px] w-full rounded-full border border-[#dcd8cc] bg-white px-4 text-[13px] text-[#1c1b18] placeholder:text-[#8c897e] focus:border-[#1c1b18] focus:outline-none lg:w-[360px]"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {AGENT_CATALOG.map((agent, idx) => {
                const picked = selectedAgents.includes(agent.id);
                return (
                  <motion.button
                    key={agent.id}
                    type="button"
                    initial={prefersReduced ? false : { opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    whileHover={prefersReduced ? undefined : { y: -3 }}
                    whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                    transition={{ ...SPRING_SMOOTH, delay: idx * 0.035 }}
                    onClick={() => toggleAgent(agent.id)}
                    aria-pressed={picked}
                    className={`flex cursor-pointer flex-col gap-2.5 rounded-[14px] border p-5 text-left transition-colors ${
                      picked
                        ? "border-[#1c1b18] bg-white shadow-[0_10px_24px_-12px_rgba(28,27,24,0.16)]"
                        : "border-[#e2dfd5] bg-[#f2f0ea] hover:border-[#cfcbb8]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono text-[9.5px] font-semibold uppercase tracking-wide ${
                          picked ? "text-[#0064d4]" : "text-[#8c897e]"
                        }`}
                      >
                        {agent.tag}
                      </span>
                      <span
                        className={`flex size-5 items-center justify-center rounded-full border ${
                          picked
                            ? "border-[#1c1b18] bg-[#1c1b18] text-white"
                            : "border-[#cfcbb8] bg-white text-transparent"
                        }`}
                      >
                        <Check className="size-3" />
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <AgentBrandTile id={agent.id} />
                      <span className="text-[15.5px] font-semibold text-[#1c1b18]">
                        {agent.name}
                      </span>
                    </div>

                    <p className="text-[13px] leading-[1.48] text-[#6b6960]">
                      {agent.desc}
                    </p>
                  </motion.button>
                );
              })}
            </div>

            {/* Core Brain Model & API Key (Stored Securely Outside Sprite) */}
            <div className="flex flex-col gap-4 rounded-[16px] border border-[#e2dfd5] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="size-4 text-[#2563eb]" />
                  <h2 className="text-[15px] font-semibold text-[#1c1b18]">
                    Infinite Core Brain Model &amp; API Key
                  </h2>
                </div>
                <span className="rounded-full bg-[#dcfce7] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#15803d]">
                  Stored outside Sprite · 0 raw keys in VM
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <select
                  aria-label="Core Brain Provider"
                  value={coreProvider}
                  onChange={(e) => {
                    const next = e.target.value as "gemini" | "anthropic" | "openai";
                    setCoreProvider(next);
                    setCoreModel(
                      next === "gemini"
                        ? "gemini-4-neon"
                        : next === "anthropic"
                          ? "claude-sonnet-4-5"
                          : "gpt-5.2"
                    );
                  }}
                  className="h-[40px] rounded-[10px] border border-[#dcd8cc] bg-[#f7f6f2] px-3 text-[13px] text-[#1c1b18] focus:border-[#1c1b18] focus:outline-none"
                >
                  <option value="gemini">Google Gemini (Recommended)</option>
                  <option value="anthropic">Anthropic Claude</option>
                  <option value="openai">OpenAI</option>
                </select>
                <select
                  aria-label="Core Brain Model"
                  value={coreModel}
                  onChange={(e) => setCoreModel(e.target.value)}
                  className="h-[40px] rounded-[10px] border border-[#dcd8cc] bg-[#f7f6f2] px-3 text-[13px] text-[#1c1b18] focus:border-[#1c1b18] focus:outline-none"
                >
                  {(coreProvider === "gemini"
                    ? ["gemini-4-neon", "gemini-helium", "gemini-4-hydrogen", "gemini-2.5-pro", "gemini-2.5-flash"]
                    : coreProvider === "anthropic"
                      ? ["claude-opus-4-5", "claude-sonnet-4-5", "claude-haiku-4-5"]
                      : ["gpt-5.2", "gpt-5-mini", "o4-mini"]
                  ).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <input
                  type="password"
                  value={coreApiKey}
                  onChange={(e) => setCoreApiKey(e.target.value)}
                  placeholder="API Key (optional — or use Zero-Key Connector)"
                  aria-label="Core Brain API Key"
                  className="h-[40px] rounded-[10px] border border-[#dcd8cc] bg-[#f7f6f2] px-3 text-[13px] text-[#1c1b18] placeholder:text-[#8c897e] focus:border-[#1c1b18] focus:outline-none"
                />
              </div>
            </div>

            {/* Compact Obsidian Zero-Key AI Credits + Install Bar */}
            <div className="flex flex-col items-start justify-between gap-5 rounded-[16px] border border-[#2c2b28] bg-[#141413] p-6 text-[#f4f4f2] lg:flex-row lg:items-center">
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[10.5px] font-medium uppercase tracking-wide text-[#4ade80]">
                  AI Credits (Zero-Key Connector) · $5.00 Free Tier Cap
                </span>
                <p className="text-[13.5px] text-[#d6d3cb]">
                  Google AI Studio (Free Tier) · OpenRouter · Anthropic · OpenAI
                  — keys stay outside your Sprite VM
                </p>
                <span className="font-mono text-[11px] text-[#8c897e]">
                  Default Firewall: Deploy &amp; Send = Ask first · Draft PRs =
                  Allowed · Delete = Off · 80% warning at $4.00
                </span>
              </div>

              <button
                type="button"
                disabled={installing}
                onClick={() => void handleInstallAgents()}
                className="shrink-0 cursor-pointer rounded-full bg-[#2563eb] px-6 py-3 text-[14px] font-semibold text-white transition-colors hover:bg-[#1d4ed8] disabled:opacity-60"
              >
                {installing
                  ? "Installing on Sprite..."
                  : selectedAgents.length === 0
                    ? "Launch Infinite (Built-In Gemini) →"
                    : `Install ${selectedAgents.length} Agent${selectedAgents.length === 1 ? "" : "s"} & Launch →`}
              </button>
            </div>
          </motion.div>
        )}

        {/* STEP 3 — LIVE INSTALLED AGENTS LAUNCHER */}
        {step === 3 && (
          <motion.div
            key="onboarding-step-3"
            initial={prefersReduced ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: -10 }}
            transition={SPRING_SMOOTH}
            className="flex flex-col gap-8"
          >
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <h1 className="text-[32px] font-normal leading-[1.12] tracking-[-0.028em] sm:text-[38px]">
                  Your cloud PC is ready — every agent is live
                </h1>
                <p className="text-[15px] text-[#6b6960]">
                  Orchestrate all agents together inside Infinite, or click Open
                  Live on any service to use it separately in its own tab.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#dcfce7] px-3.5 py-1.5 font-mono text-[11.5px] font-semibold text-[#15803d]">
                <CheckCircle2 className="size-3.5" />
                {checkpointLabel} saved · $0/hr while idle
              </span>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
              {/* Left 8 Cols: Primary Infinite + Separate Live Per-Service Agent Cards */}
              <div className="flex flex-col gap-4 lg:col-span-8">
                {/* Dark Primary Orchestrator Card */}
                <div className="flex flex-col justify-between gap-4 rounded-[16px] border border-[#2c2b28] bg-[#141413] p-6 text-[#f4f4f2] sm:flex-row sm:items-center">
                  <div className="flex flex-col gap-1.5">
                    <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wide text-[#4ade80]">
                      ● Live · Primary Orchestrator
                    </span>
                    <div className="flex items-center gap-2.5">
                      <AgentBrandTile id="infinite" dark />
                      <span className="text-[18px] font-semibold">
                        Infinite Command Center (Muse-Style Workspace)
                      </span>
                    </div>
                    <span className="font-mono text-[11.5px] text-[#9d9a92]">
                      https://app-{connectedSprite}.sprites.app · PM Brain +
                      Approval Firewall + Box Proof
                    </span>
                  </div>
                  <a
                    href={`${WEBAPP_URL}?agents=${encodeURIComponent(
                      selectedAgents
                        .filter((a) => a !== "infinite" && a !== "vscode")
                        .join(",")
                    )}`}
                    className="inline-flex h-[42px] shrink-0 items-center justify-center rounded-full bg-[#2563eb] px-5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#1d4ed8]"
                  >
                    Open Infinite &rarr;
                  </a>
                </div>

                {/* Separate Live Web Agents (Per-Service HTTPS Sprite URLs) */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {separateWebServices.map((svc, idx) => (
                    <motion.div
                      key={svc.id}
                      initial={prefersReduced ? false : { opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      whileHover={prefersReduced ? undefined : { y: -3 }}
                      transition={{ ...SPRING_SMOOTH, delay: idx * 0.05 }}
                      className="flex flex-col gap-2.5 rounded-[14px] border border-[#e5e2d9] bg-white p-5 shadow-[0_2px_8px_rgba(28,27,24,0.03)] transition-shadow hover:shadow-[0_12px_26px_-12px_rgba(28,27,24,0.14)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <AgentBrandTile id={svc.id} />
                          <span className="truncate text-[15.5px] font-semibold text-[#1c1b18]">
                            {svc.name}
                          </span>
                        </div>
                        <a
                          href={svc.serviceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 rounded-full bg-[#efede7] px-3 py-1 text-[12px] font-medium text-[#1c1b18] transition-colors hover:bg-[#e5e2d9]"
                        >
                          Open Live &#8599;
                        </a>
                      </div>
                      <span className="truncate font-mono text-[11.5px] font-medium text-[#0064d4]">
                        {svc.serviceUrl}
                      </span>
                      <span className="font-mono text-[11px] text-[#16803c]">
                        ● {svc.note}
                      </span>
                    </motion.div>
                  ))}
                </div>

                {/* Pre-installed CLI Agents Strip */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#e2dfd5] bg-[#efede7] px-5 py-4">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[13.5px] font-semibold text-[#1c1b18]">
                      Pre-installed CLI Agents · Claude Code · Codex ·
                      Antigravity · Cursor · Blood Browser
                    </span>
                    <span className="text-[12.5px] text-[#6b6960]">
                      Run inside Infinite workers or connect directly via SSH
                      terminal
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(
                        `ssh ${connectedSprite}@sprites.dev`
                      );
                      setSshCopied(true);
                      window.setTimeout(() => setSshCopied(false), 2000);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#dcd8cc] bg-white px-4 py-1.5 text-[12px] font-medium text-[#1c1b18] hover:bg-[#f7f6f2]"
                  >
                    {sshCopied ? (
                      <>
                        <Check className="size-3.5 text-[#16803c]" />
                        Copied ssh command
                      </>
                    ) : (
                      <>
                        <Terminal className="size-3.5" />
                        Copy SSH Shell
                        <Copy className="size-3 text-[#8c897e]" />
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Right 4 Cols: Channels & Safety Armed */}
              <div className="flex flex-col gap-3.5 rounded-[16px] border border-[#e5e2d9] bg-white p-6 lg:col-span-4">
                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wide text-[#0064d4]">
                  Channels &amp; Safety Armed
                </span>
                <h2 className="text-[18px] font-medium text-[#1c1b18]">
                  Control from phone or desktop
                </h2>

                {[
                  {
                    k: "Telegram Bot",
                    v: "/pair INF-8421 · 1-tap approvals",
                    action: "Pair",
                    href: WEBAPP_URL,
                    ok: false,
                  },
                  {
                    k: "Slack Workspace",
                    v: "#launches · Block Kit Firewall",
                    action: "Connect",
                    href: WEBAPP_URL,
                    ok: false,
                  },
                  {
                    k: "Tauri v2 Desktop",
                    v: "System tray + OS alerts",
                    action: "Download",
                    href: "/download",
                    ok: false,
                  },
                  {
                    k: "Hard Budget Cap",
                    v: "$5.00 Free Guard (80% @ $4)",
                    action: "Armed",
                    href: WEBAPP_URL,
                    ok: true,
                  },
                  {
                    k: "Zero-Key Connectors",
                    v: "0 raw keys inside Sprite VM",
                    action: "Verified",
                    href: WEBAPP_URL,
                    ok: true,
                  },
                ].map((item) => (
                  <Link
                    key={item.k}
                    href={item.href}
                    className="flex items-center justify-between gap-2 rounded-[10px] bg-[#f7f6f2] px-3.5 py-3 transition-colors hover:bg-[#efede7]"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[#1c1b18]">
                        {item.k}
                      </div>
                      <div className="truncate font-mono text-[10.5px] text-[#6b6960]">
                        {item.v}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-[11.5px] font-semibold ${
                        item.ok ? "text-[#16803c]" : "text-[#0064d4]"
                      }`}
                    >
                      {item.action}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </motion.div>
        )}
        </AnimatePresence>
      </div>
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
