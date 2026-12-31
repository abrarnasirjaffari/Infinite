"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Search } from "lucide-react";
import {
  HeroEntrance,
  Reveal,
  SPRING_SNAPPY,
} from "@/components/MotionPrimitives";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

const SIDEBAR_GROUPS = [
  {
    heading: "GETTING STARTED",
    items: [
      "Quickstart",
      "Free Fly.io Onboarding",
      "Agents & Models (320+ Providers)",
      "Standalone Chat & Project Modes",
      "Desktop App (Tauri v2)",
    ],
  },
  {
    heading: "CORE ARCHITECTURE",
    items: [
      "Multi-Agent Sprite Workers",
      "Build, Test & Quality Gate",
      "Zero-Key Sprites Connectors",
      "Approval Firewall & RBAC",
      "SQLite State & 48h+ Horizon",
    ],
  },
  {
    heading: "INTEGRATIONS",
    items: [
      "Box Proof Vault",
      "Pinecone Editable Memory",
      "WorkOS & Agent Identity",
      "Deepgram Voice & Live Call",
      "Telegram & Slack Channels",
    ],
  },
] as const;

const ON_THIS_PAGE = [
  { id: "quickstart-cli", label: "1. Run locally or with Docker" },
  { id: "architecture", label: "2. Four-layer architecture" },
  { id: "agents-models", label: "3. Agents & Models" },
  { id: "connectors", label: "4. Zero-key Connectors" },
  { id: "guardrails", label: "5. Safety & verification" },
] as const;

interface DocEntry {
  headline: string;
  intro: string;
  bullets: string[];
  command: string;
  note: string;
}

const DOC_ENTRIES: Record<string, DocEntry> = {
  Quickstart: {
    headline: "Run Infinite locally or in Docker in 3 minutes.",
    intro:
      "Infinite separates the WebApp, Control Plane API, and your API keys from the persistent Fly.io Sprite sandbox. Start all services locally with pnpm or Docker Compose.",
    bullets: [
      "Control Plane API runs on :4000 with SQLite persistence (node:sqlite) and WebSocket streaming.",
      "WebApp Command Center runs on :3001; Marketing Website & Docs run on :3000.",
      "Run pnpm infinite:doctor to verify Fly.io Sprites, connectors, and model connectivity.",
    ],
    command: `git clone https://github.com/abrarnasirjaffari/Infinite.git && cd Infinite
cp .env.example .env
pnpm install && pnpm infinite:doctor
pnpm dev:api & pnpm dev:webapp & pnpm dev:website`,
    note: "Prefer containers? Run `docker compose up --build` using the Dockerfiles in apps/api, apps/webapp, and apps/website.",
  },
  "Free Fly.io Onboarding": {
    headline: "Connect a free Fly.io Sprite in under 60 seconds.",
    intro:
      "Guided 3-step onboarding (/onboarding) pairs your Fly.io account using 6-digit Agentic Auth, provisions a persistent Linux Sprite, and configures your Core Brain key outside the VM.",
    bullets: [
      "Fly.io Free Plan includes up to 3 Sprites, $5/mo credit ($1 trial without card), 100 GB disk, and $0/hr sleep when idle.",
      "5 coding agents come pre-installed: Claude Code, OpenCode, Codex, Antigravity, and Cursor.",
      "3 additional web tools install in 1 click: OpenClaw, Hermes Agent, and VS Code Web.",
    ],
    command: "pnpm sprite:sync-connectors",
    note: "All direct Sprite agent URLs are protected by short-lived signed owner-only launch tokens.",
  },
  "Agents & Models (320+ Providers)": {
    headline: "Pick any provider, model, and thinking level per role or ticket.",
    intro:
      "Infinite supports direct API calls to Gemini, Anthropic, OpenAI, and 320+ OpenAI-compatible providers from the OpenCode models.dev registry (OpenRouter, Groq, DeepSeek, Kimi, Mistral, Ollama, and custom endpoints).",
    bullets: [
      "Per-user isolated API key storage under .infinite/users/<hash>/ — keys never enter the Sprite.",
      "Configure default models & contextual Thinking Levels (Low · Med · High · XHigh · 2xHigh) in the Agents & Models rail tab.",
      "Map Role Defaults (Architect, Core/Backend, UI/Design, QA/Review) or swap a ticket's platform and model mid-run in Goals.",
    ],
    command: "pnpm brain:verify",
    note: "Auto-detect installed models on your Sprite via GET /api/workers/models?engine=...",
  },
  "Standalone Chat & Project Modes": {
    headline: "Four workspace modes right from the Chat composer.",
    intro:
      "Switch cleanly between simple direct conversations and full autonomous engineering runs without extra setup.",
    bullets: [
      "Chat (Standalone): Fast direct Q&A, research, and brainstorming with no project workspace required.",
      "New Project: Spins up a fresh repository on your Fly.io Sprite and builds end-to-end.",
      "GitHub Repo: Clones any repo, inspects the stack, saves a pre-edit Sprite snapshot, and opens Draft PRs via infinite[bot].",
      "Local Folder: Attaches a local workspace with full file diff streaming and verification.",
    ],
    command: "pnpm dev:webapp",
    note: "Includes XSS-safe full Markdown rendering, keyboard hints (Enter / Shift+Enter), and instant conversation switching.",
  },
  "Desktop App (Tauri v2)": {
    headline: "Lightweight Rust + Tauri v2 tray wrapper for native OS alerts.",
    intro:
      "Located in apps/desktop, the thin Tauri v2 shell wraps the live WebApp without duplicating UI code and keeps your system tray alive even when the window is closed.",
    bullets: [
      "Live system tray status showing active runs, pending approvals, and budget usage.",
      "Native macOS, Windows, and Linux notifications for Approval Firewall gates and 80% budget warnings.",
      "1-click tray Emergency Stop freezes all active workers immediately.",
    ],
    command: `pnpm desktop:check   # Verify Rust + Tauri v2 build
pnpm dev:desktop     # Launch tray + native OS alerts`,
    note: "Works alongside the hosted WebApp or a local Control Plane instance.",
  },
  "Multi-Agent Sprite Workers": {
    headline: "Parallel multi-file execution across 8 agent platforms.",
    intro:
      "Every milestone runs a real agent inside your persistent Fly.io Sprite workspace with One-Owner Step Locks, streaming stdout/stderr logs, and live file diffs.",
    bullets: [
      "Dispatches real multi-file edits across Claude Code, OpenCode, Codex, Antigravity, Cursor, OpenClaw, Hermes Agent, and Gemini.",
      "Chunked temp-script staging handles arbitrarily large prompts cleanly over Sprite WebSockets.",
      "1-click Open Antigravity / Open OpenCode buttons launch private owner-only Sprite sessions directly from Goals or Chat.",
    ],
    command: "pnpm infinite:doctor",
    note: "Quick tasks finish in 1–2 steps; complex builds run continuously across waves until verified complete.",
  },
  "Build, Test & Quality Gate": {
    headline: "Stack-aware build/test loops + 26 MB Blood Browser QA.",
    intro:
      "Infinite refuses to stop on broken drafts. Every milestone auto-detects the project stack, runs real compilers and tests, and feeds failures back to the worker until green.",
    bullets: [
      "Auto-detects Rust (cargo check/test), Node & TypeScript (pnpm build/test/tsc), Go (go test), Python (pytest), and Web HTML.",
      "Blood Browser (26 MB headless binary) captures 1440×900 desktop and 390×844 mobile PNGs in ~20ms and checks DOM overflow.",
      "Live Sandboxed HTML Preview and Blood Browser screenshots stream directly into the Right Inspector.",
    ],
    command: "pnpm browser:install && pnpm browser:verify",
    note: "Budget-gated with stuck-loop detection so repeated failures escalate instead of wasting spend.",
  },
  "Zero-Key Sprites Connectors": {
    headline: "Zero raw API keys inside the agent sandbox.",
    intro:
      "Your Fly.io Sprite runs with a deny-by-default egress policy. External API calls pass through 5 Zero-Key Sprites Connectors outside the VM.",
    bullets: [
      "fly-deploy-token (requires Approval Firewall sign-off + pre-action OS snapshot).",
      "infinite-gemini-brain, infinite-pinecone-memory, infinite-deepgram-voice, and box-proof-vault.",
      "Prompt injection inside the sandbox cannot read or exfiltrate raw API credentials.",
    ],
    command: "pnpm sprite:sync-connectors",
    note: "Connector definitions live in sprite/connectors.json.",
  },
  "Approval Firewall & RBAC": {
    headline: "Cryptographic command locks, >20% spike holds, and WorkOS RBAC.",
    intro:
      "Every irreversible action (deploy, send, pay, delete, submit) halts deterministically, saves a pre-action Fly.io Sprite snapshot, and waits for your verified sign-off.",
    bullets: [
      "Locks a SHA-256 commandHash with a single-use confirmToken (tampering or replay returns HTTP 409).",
      "Any >20% cost spike automatically re-locks the Firewall even on approved tasks.",
      "WorkOS 3-way policy switches (Allowed / Ask first / Off) with clear auth-lock indicators when signed out.",
    ],
    command: "pnpm firewall:verify",
    note: "Approve or reject from WebApp, Tauri Desktop Tray, Telegram, Slack, or Voice.",
  },
  "SQLite State & 48h+ Horizon": {
    headline: "Durable SQLite control plane, 60s watchdog, and smart time budgets.",
    intro:
      "Tasks, ticket queues, spend ledgers, and approval histories persist in an embedded SQLite database (node:sqlite) with no artificial time wall cutting off long builds.",
    bullets: [
      "60-second Paperclip-style heartbeat watchdog detects and wakes stalled tasks across 48h+ horizons.",
      "Time Window selector (Auto / 1h / 12h / 48h / 48h+) with live elapsed bar and 1-click +24h Extend.",
      "Pause-proof budget ledger warns at 80% and hard-stops at 100% with zero active workers.",
    ],
    command: "pnpm --filter @infinite/api exec tsc --noEmit",
    note: "Crash recovery resumes safe coding steps automatically while holding risky side effects at the Firewall.",
  },
  "Box Proof Vault": {
    headline: "Immutable signed proof receipts + live token health.",
    intro:
      "Every approved action and completed milestone archives a signed Proof Receipt bundle in Box (command preview, diff summary, Blood Browser screenshots, and spend ledger).",
    bullets: [
      "Live Box 60-min Developer Token health badge in Settings and Proof & Budget (LibraryView).",
      "1-click token paste/refresh plus Client Credentials Grant auto-refresh when configured.",
      "Emergency budget stop receipts are also archived for audit trails.",
    ],
    command: "pnpm infinite:doctor",
    note: "View and download archived receipts directly from the Proof & Budget tab.",
  },
  "Pinecone Editable Memory": {
    headline: "Long-horizon semantic memory you can inspect, edit, or delete.",
    intro:
      "Infinite stores preferences, multi-day project context, and bug-fix lessons in Pinecone serverless (768-dim cosine) through a zero-key Sprite Connector.",
    bullets: [
      "Full View, semantic Search, Add, Inline Edit, and Delete inside Proof, Budget & Memory.",
      "Scoped per project and user so lessons from one fix prevent repeat bugs on future runs.",
      "Pre-warms relevant context automatically during live voice sessions.",
    ],
    command: "pnpm memory:verify",
    note: "Zero opaque memory — delete or edit any entry in one click.",
  },
  "WorkOS & Agent Identity": {
    headline: "Enterprise SSO + dedicated infinite[bot] & OTP-scrubbed AgentMail.",
    intro:
      "Never hand an agent your personal GitHub token or personal inbox. Infinite runs under its own scoped identity backed by WorkOS authentication.",
    bullets: [
      "infinite[bot] mints 1-hour repo-scoped tokens that open Draft PRs while self-merge stays hard-blocked.",
      "AgentMail automatically scrubs 6-digit OTP codes and password-reset links before agents see mail.",
      "1-click token revoke cuts active agent access immediately.",
    ],
    command: "pnpm identity:verify",
    note: "WorkOS RBAC gates sensitive firewall policy switches behind authenticated sessions.",
  },
  "Deepgram Voice & Live Call": {
    headline: "Talk to Infinite live or approve actions by voice.",
    intro:
      "Powered by Deepgram Nova-3 over WebSockets (/ws/live-call), you can dictate goals, ask for live progress updates, or review pending Approval Firewall requests hands-free.",
    bullets: [
      "Low-latency streaming transcription and natural spoken status updates.",
      "Voice approvals still enforce the exact same SHA-256 commandHash and confirmToken checks.",
      "Runs through the infinite-deepgram-voice zero-key connector.",
    ],
    command: "pnpm dev:api",
    note: "Configure DEEPGRAM_API_KEY in .env to enable live voice calls.",
  },
  "Telegram & Slack Channels": {
    headline: "Monitor progress and approve gates from Telegram or Slack.",
    intro:
      "Infinite mirrors live run updates, 80% budget warnings, and interactive Approve / Reject buttons directly to your Telegram bot or Slack workspace.",
    bullets: [
      "Every approval click validates the same single-use confirmToken as the WebApp.",
      "Send quick follow-up instructions or trigger Pause / Emergency Stop from your phone.",
      "Configure TELEGRAM_BOT_TOKEN or SLACK_BOT_TOKEN in .env.",
    ],
    command: "pnpm dev:api",
    note: "Webhooks wire automatically once your Control Plane is deployed on HTTPS.",
  },
};

const LAYERS = [
  {
    name: "WebApp & Tauri v2 Desktop",
    path: "apps/webapp · apps/desktop",
    desc: "Chat (Standalone + Project modes), Goals with live elapsed/budget bars, Agents & Models (320+ providers), Approvals, Live Sandboxed HTML Preview, Blood Browser screenshots, and Tauri v2 tray alerts.",
  },
  {
    name: "Control Plane & Firewall",
    path: "apps/api",
    desc: "Modular Express + WebSocket API, embedded SQLite (node:sqlite), 60s heartbeat watchdog, SHA-256 Approval Firewall, per-user isolated API keys, and WorkOS RBAC.",
  },
  {
    name: "Fly.io Sprite Sandbox",
    path: "sprite/",
    desc: "Persistent Linux Sprites running Claude Code, OpenCode, Codex, Antigravity, Cursor, OpenClaw, Hermes, VS Code Web & Blood Browser — with zero raw API keys inside the VM.",
  },
  {
    name: "Proof, Memory & Voice",
    path: "Box · Pinecone · Deepgram · PostHog",
    desc: "Signed Box Proof Receipts with live token health, editable Pinecone memory, Deepgram Nova-3 live call, and PostHog telemetry.",
  },
] as const;

export default function DocsPage() {
  const [query, setQuery] = useState("");
  const [activeDoc, setActiveDoc] = useState<string>("Quickstart");
  const [activeAnchor, setActiveAnchor] = useState("quickstart-cli");
  const prefersReduced = useReducedMotion();

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SIDEBAR_GROUPS;
    return SIDEBAR_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((item) => item.toLowerCase().includes(q)),
    })).filter((g) => g.items.length > 0);
  }, [query]);

  const doc = DOC_ENTRIES[activeDoc] ?? DOC_ENTRIES.Quickstart;

  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#1c1b18]">
      <SiteHeader active="docs" />

      <main className="relative z-0 mx-auto max-w-[1440px]">
        <div className="flex flex-col gap-[44px] px-6 py-[52px] lg:flex-row lg:items-start lg:px-[80px]">
          {/* Left 250px Docs Sidebar */}
          <HeroEntrance
            delay={0.04}
            y={14}
            className="flex w-full shrink-0 flex-col gap-[22px] lg:sticky lg:top-[28px] lg:w-[250px]"
          >
            <label className="flex items-center gap-[8px] rounded-full border border-[#e5e2d9] bg-white px-[13px] py-[9px] transition-colors focus-within:border-[#1c1b18]">
              <Search className="size-[14px] shrink-0 text-[#6b6960]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter docs..."
                className="w-full bg-transparent text-[12.5px] text-[#1c1b18] placeholder:text-[#6b6960] focus:outline-none"
              />
            </label>

            {filteredGroups.map((group) => (
              <div key={group.heading} className="flex flex-col gap-[6px]">
                <span className="font-mono text-[10.5px] font-medium text-[#8c897e]">
                  {group.heading}
                </span>
                {group.items.map((item) => {
                  const isSelected = item === activeDoc;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setActiveDoc(item)}
                      className={`relative w-full cursor-pointer rounded-[8px] px-[10px] py-[6px] text-left text-[13.5px] transition-colors ${
                        isSelected
                          ? "font-medium text-[#1c1b18]"
                          : "font-normal text-[#6b6960] hover:bg-[#efede7]/60 hover:text-[#1c1b18]"
                      }`}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="docs-sidebar-active"
                          transition={
                            prefersReduced ? { duration: 0 } : SPRING_SNAPPY
                          }
                          className="absolute inset-0 rounded-[8px] bg-[#efede7]"
                        />
                      )}
                      <span className="relative z-10">{item}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </HeroEntrance>

          {/* Center Content */}
          <article className="flex min-w-0 flex-1 flex-col gap-[28px]">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeDoc}
                initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="flex flex-col gap-[14px]"
              >
                <span className="font-mono text-[11px] font-medium text-[#0064d4]">
                  DOCS &nbsp;/&nbsp; {activeDoc.toUpperCase()}
                </span>
                <h1 className="max-w-[720px] text-[34px] font-normal leading-[1.12] tracking-[-0.024em] text-[#1c1b18] sm:text-[40px]">
                  {doc.headline}
                </h1>
                <p className="max-w-[720px] text-[15.5px] leading-[1.6] text-[#59574f]">
                  {doc.intro}
                </p>

                <ul className="mt-1 flex flex-col gap-2 rounded-[12px] border border-[#e5e2d9] bg-white p-5 text-[14px] leading-[1.58] text-[#45433d]">
                  {doc.bullets.map((b) => (
                    <li key={b} className="flex gap-2.5">
                      <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-[#0064d4]" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-col gap-[8px] rounded-[12px] bg-[#1b1a17] p-[18px] font-mono text-[12px] text-[#f7f6f2]">
                  <pre className="m-0 overflow-x-auto whitespace-pre-wrap leading-[1.7]">
                    {doc.command}
                  </pre>
                  <span className="font-sans text-[12px] text-[#9b978c]">
                    {doc.note}
                  </span>
                </div>
              </motion.div>
            </AnimatePresence>

            {/* 1. Run locally or with Docker */}
            <Reveal y={18}>
              <section
                id="quickstart-cli"
                className="flex flex-col gap-[14px] rounded-[14px] bg-[#efede7] p-[26px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[18px] font-medium text-[#1c1b18]">
                    1. Run locally or with Docker
                  </h2>
                  <Link
                    href="/blog/how-to-use-infinite-for-free"
                    className="group inline-flex items-center gap-1 text-[13px] font-medium text-[#0064d4] hover:underline"
                  >
                    <span>Free Fly.io + API guide</span>
                    <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </Link>
                </div>
                <div className="flex flex-col gap-[7px] overflow-x-auto rounded-[10px] bg-[#1b1a17] p-[18px] font-mono text-[12px]">
                  <span className="text-[#8a877e]">
                    # Clone repository and configure secrets (kept outside
                    Sprite)
                  </span>
                  <span className="font-medium text-[#f7f6f2]">
                    $ git clone
                    https://github.com/abrarnasirjaffari/Infinite.git &amp;&amp;
                    cd Infinite
                  </span>
                  <span className="font-medium text-[#f7f6f2]">
                    $ cp .env.example .env
                  </span>
                  <span className="text-[#8a877e]">
                    # Start Control Plane (:4000), WebApp (:3001), and Website
                    (:3000)
                  </span>
                  <span className="font-medium text-[#f7f6f2]">
                    $ docker compose up --build
                  </span>
                </div>
              </section>
            </Reveal>

            {/* 2. Four-layer architecture */}
            <Reveal y={18}>
              <section
                id="architecture"
                className="flex flex-col gap-[14px] rounded-[14px] border border-[#e5e2d9] bg-white p-[26px]"
              >
                <h2 className="text-[18px] font-medium text-[#1c1b18]">
                  2. Four-layer architecture
                </h2>
                <div className="flex flex-col">
                  {LAYERS.map((layer, index) => (
                    <div
                      key={layer.name}
                      className={`flex flex-col justify-between gap-2 rounded-[8px] px-2 py-[12px] transition-colors hover:bg-[#faf9f6] sm:flex-row sm:items-start ${
                        index < LAYERS.length - 1
                          ? "border-b border-[#eae8e1]"
                          : ""
                      }`}
                    >
                      <div className="flex w-[200px] shrink-0 flex-col gap-[2px]">
                        <span className="text-[14px] font-medium text-[#1c1b18]">
                          {layer.name}
                        </span>
                        <span className="font-mono text-[11px] text-[#0064d4]">
                          {layer.path}
                        </span>
                      </div>
                      <p className="max-w-[480px] flex-1 text-[14px] leading-[1.55] text-[#59574f]">
                        {layer.desc}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </Reveal>

            {/* 3. Agents & Models */}
            <Reveal y={18}>
              <section
                id="agents-models"
                className="flex flex-col gap-[12px] rounded-[14px] border border-[#e5e2d9] bg-white p-[26px]"
              >
                <h2 className="text-[18px] font-medium text-[#1c1b18]">
                  3. Agents &amp; Models (320+ Providers)
                </h2>
                <p className="text-[14px] leading-[1.6] text-[#59574f]">
                  Configure your Core Brain and every worker CLI from the{" "}
                  <strong className="text-[#1c1b18]">Agents &amp; Models</strong>{" "}
                  tab. Direct API calls support Gemini, Anthropic, OpenAI, and
                  the full OpenCode{" "}
                  <code className="font-mono text-[12.5px] text-[#1c1b18]">
                    models.dev
                  </code>{" "}
                  catalog (OpenRouter, Groq, DeepSeek, Kimi, Mistral, Ollama).
                  Each user&apos;s API keys are isolated on the Control Plane
                  and never touch the Sprite VM.
                </p>
              </section>
            </Reveal>

            {/* 4. Zero-key Sprites Connectors */}
            <Reveal y={18}>
              <section
                id="connectors"
                className="flex flex-col gap-[14px] rounded-[14px] bg-[#efede7] p-[26px]"
              >
                <h2 className="text-[18px] font-medium text-[#1c1b18]">
                  4. Zero-key Sprites Connectors (sprite/connectors.json)
                </h2>
                <pre className="m-0 overflow-x-auto rounded-[10px] bg-[#1b1a17] p-[18px] font-mono text-[12px] leading-[1.7] text-[#f7f6f2]">
                  <code>
                    {`{\n  "egressPolicy": "deny-by-default",\n  "credentialsLocation": "control-plane-only",\n  "connectors": [\n`}
                    <span className="text-[#60a5fa]">
                      {`    { "name": "fly-deploy-token", "requiresApproval": true, "autoSnapshot": true },\n`}
                    </span>
                    {`    { "name": "infinite-gemini-brain", "scope": "gemini-4:generate" },\n`}
                    {`    { "name": "infinite-pinecone-memory", "scope": "index:read-write" },\n`}
                    {`    { "name": "infinite-deepgram-voice", "scope": "nova-3:transcribe" },\n`}
                    {`    { "name": "box-proof-vault", "scope": "proof-receipts:write" }\n  ]\n}`}
                  </code>
                </pre>
              </section>
            </Reveal>

            {/* 5. Safety & Verification */}
            <Reveal y={18}>
              <section
                id="guardrails"
                className="flex flex-col gap-[12px] rounded-[14px] border border-[#e5e2d9] bg-white p-[26px]"
              >
                <h2 className="text-[18px] font-medium text-[#1c1b18]">
                  5. Safety &amp; Verification Guardrails
                </h2>
                <ul className="grid grid-cols-1 gap-[12px] text-[13.5px] leading-[1.55] text-[#59574f] sm:grid-cols-2">
                  <li>
                    <strong className="text-[#1c1b18]">
                      Real Build &amp; Test Gate:
                    </strong>{" "}
                    Runs cargo, tsc, pytest, go test, and Blood Browser before
                    marking work done.
                  </li>
                  <li>
                    <strong className="text-[#1c1b18]">
                      Approval Firewall:
                    </strong>{" "}
                    SHA-256 commandHash lock, 1-time confirmToken, and pre-action
                    Sprite snapshots.
                  </li>
                  <li>
                    <strong className="text-[#1c1b18]">
                      80% / 100% Budget Cap:
                    </strong>{" "}
                    Pause-proof spend ledger warns at 80% and stops all workers
                    at 100%.
                  </li>
                  <li>
                    <strong className="text-[#1c1b18]">
                      Smart Time Horizon:
                    </strong>{" "}
                    Quick tasks finish in seconds; long builds run 48h+ with
                    1-click +24h Extend.
                  </li>
                  <li>
                    <strong className="text-[#1c1b18]">
                      Private Launch Links:
                    </strong>{" "}
                    Short-lived owner-only signed URLs for every installed
                    Sprite agent.
                  </li>
                  <li>
                    <strong className="text-[#1c1b18]">
                      Box Proof &amp; Pinecone Memory:
                    </strong>{" "}
                    Live Box token health badge plus editable, searchable
                    long-horizon memory.
                  </li>
                </ul>
              </section>
            </Reveal>
          </article>

          {/* Right 190px Table of Contents */}
          <aside className="hidden w-[190px] shrink-0 flex-col gap-[10px] lg:sticky lg:top-[28px] lg:flex">
            <span className="font-mono text-[10.5px] font-medium text-[#8c897e]">
              ON THIS PAGE
            </span>
            {ON_THIS_PAGE.map((item) => {
              const isCurrent = item.id === activeAnchor;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={() => setActiveAnchor(item.id)}
                  className={`text-[13px] transition-colors ${
                    isCurrent
                      ? "font-medium text-[#0064d4]"
                      : "text-[#6b6960] hover:text-[#1c1b18]"
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </aside>
        </div>
      </main>

      <Reveal y={18}>
        <SiteFooter />
      </Reveal>
    </div>
  );
}
