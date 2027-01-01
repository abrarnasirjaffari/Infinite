# Infinite — Never-Stop Agent + Approval Firewall

> Built for **Fly.io Hack-mas 2026** · Autonomous multi-agent delivery with zero-key **Fly.io Sprites**, **320+ model providers**, and a human-in-the-loop **Approval Firewall**.
>
> **Live in Production:** [Website](https://infiniteagent.site) · [Web Command Center](https://app.infiniteagent.site) · [Desktop Downloads (v0.1.0 — Win/macOS/Linux)](https://infiniteagent.site/download) · [Live Deployed Example](https://api.infiniteagent.site/live-apps/task_vg6g50-b3f44de4/)

<p align="center">
  <video
    src="https://github.com/abrarnasirjaffari/Infinite/raw/main/apps/website/public/videos/infinite-explainer.mp4"
    poster="https://github.com/abrarnasirjaffari/Infinite/raw/main/apps/website/public/videos/infinite-explainer-poster.jpg"
    controls
    width="100%"
  >
    <a href="https://github.com/abrarnasirjaffari/Infinite/raw/main/apps/website/public/videos/infinite-explainer.mp4">
      <img
        src="apps/website/public/videos/infinite-explainer-poster.jpg"
        alt="Watch the Infinite Explainer Video"
        width="100%"
      />
    </a>
  </video>
</p>

<p align="center">
  <em>Infinite Explainer Video — Autonomous multi-agent delivery on zero-key Fly.io Sprites, 320+ model providers, and the Approval Firewall · <a href="https://github.com/abrarnasirjaffari/Infinite/raw/main/apps/website/public/videos/infinite-explainer.mp4">Watch / Download Explainer MP4</a></em>
</p>

---

## What Is Infinite?

**Infinite** is an autonomous, Paperclip-inspired AI agent company with a built-in **Approval Firewall**, running on persistent **Fly.io Sprites**. Give Infinite **one instruction + one hard budget cap**—via the Web App, Deepgram Live Voice Call, Desktop App, Telegram, or Slack—and Infinite forms a specialist crew, delegates parallel multi-file work across 8 coding/agent platforms, verifies real builds/tests/UI, pauses before risky actions, and archives verifiable proof in Box.

Unlike single-shot agents that stop after sloppy drafts or act without oversight, **Infinite never stops on fake-done work** and **never crosses your safety or spend boundaries**.

---

## How Infinite Works (6-Step Never-Stop Loop)

1. **1 Instruction + 1 Hard Budget Cap** — Submit a goal via text, **Deepgram Flux v2 Live Voice Call** (full-stage reactive voice orb + synced captions), **Nova-3 Voice Input**, Telegram, or Slack (authenticated with **WorkOS**). Set your exact cap with the interactive **Hard Budget Cap** slider & numeric input.
2. **Infinite Plans & Spawns Specialist Crew** — Infinite classifies the task (**Quick** vs. **Standard / 48h+ Enterprise**), recalls long-horizon context from **Pinecone**, builds a milestone plan, and assigns specialist roles (**CEO, CTO, CMO, CFO** + domain specialists).
3. **Parallel Multi-Platform Execution on Fly.io Sprites** — Persistent Sprite sandboxes run real multi-file edits across **8 agentic platforms** in parallel with **One-Owner Step Locks** while **zero raw API keys** ever enter the Sprite.
4. **Never-Stop Quality Gate & Fix Loop** — Infinite auto-detects the stack (`Rust/Cargo`, `Node/TS`, `Go`, `Python`, `Web HTML`), runs real builds/tests + **Blood Browser** visual checks, and feeds failures back to the worker until green (budget-gated with stuck-loop escalation).
5. **Approval Firewall, 1-Click Undo & Live Deploy** — Before any risky action (`deploy`, `send`, `pay`, `delete`, `submit`), Infinite auto-snapshots the Fly.io Sprite, locks the command with a SHA-256 hash + one-time confirm token, and pauses for tap or voice sign-off in the Web App, Tauri Desktop tray, Telegram, or Slack. On approval, `deployPublisher.ts` publishes the Sprite deliverable to a real shareable URL (`/live-apps/:deployId/`).
6. **Immutable Box Proof Receipt** — Final deliverables, live deployment URLs, Blood Browser desktop & mobile screenshots, test logs, and exact spend ledgers are archived to **Box Proof Vault** via Fly.io's auto-refreshed Box OAuth connector.

### When Infinite Continues vs. Stops
- **Keeps working** while open tickets remain or automated build/test/visual checks fail and budget remains (no artificial time wall—quick tasks finish in seconds; enterprise builds run 48h+ with a durable heartbeat watchdog).
- **Stops or pauses ONLY when:** (1) Verified complete, (2) 100% hard budget cap reached (after an 80% warning), (3) Approval Firewall triggered, (4) Repeated stuck failure requiring escalation, or (5) Manual user pause/stop.

---

## Multi-Provider Model Connections (320+ Providers via `models.dev`)

Infinite supports direct streaming & non-streaming connections to **320+ model providers** synced live from OpenCode's **[models.dev](https://models.dev)** registry, alongside native built-in providers and custom OpenAI-compatible endpoints:

| Category | Supported Providers & Protocols |
| :--- | :--- |
| **Native First-Class** | **Google Gemini** (`gemini-4-neon`, `gemini-helium`, `gemini-4-hydrogen`, `gemini-2.5-pro/flash`), **Anthropic Claude** (`claude-opus-4-5`, `claude-sonnet-4-5`, `claude-haiku-4-5`), **OpenAI** (`gpt-5.2`, `gpt-5-mini`, `o4-mini`, `gpt-4.1`) |
| **Featured `models.dev` Providers** | **Moonshot AI (Kimi)**, **DeepSeek**, **OpenRouter**, **Groq**, **xAI (Grok)**, **Mistral**, **Together AI**, **Fireworks AI**, **MiniMax**, **Alibaba (Qwen)**, **Zhipu AI**, **Ollama** (local), plus **300+ additional OpenAI-compatible providers** |
| **Custom Endpoints** | Any custom OpenAI-compatible `baseUrl` + API key + custom model ID |
| **Per-User Key Isolation** | Multi-user API keys are isolated per authenticated user via `AsyncLocalStorage` under `.infinite/users/<hash>/core-brain-secret.json` — users never share or overwrite credentials, and zero raw keys ever enter the Sprite VM |

### 3-Level Model & Agent Flexibility
1. **Dedicated `Agents & Models` Page:** 2-column provider & model picker with official company SVGs, contextual **Thinking Level** (`Low · Med · High · XHigh · 2xHigh`), **Role Defaults**, and live **"Detect from Sprite"** model auto-discovery.
2. **Chat Composer Quick Override:** Keep `Auto` smart routing or pick exact platform(s), model, and thinking effort per conversation.
3. **Live Per-Ticket & Per-Role Swap (`Goals`):** Click any milestone or specialist worker badge mid-run to swap its platform or model on the fly (`--model` passed directly to the CLI runner).

---

## 8 Multi-Platform Agent Runners & Private Direct Access

Infinite orchestrates real multi-file workspaces across **8 agentic coding & ops platforms** inside your Fly.io Sprite:

| Platform | Best Role | Execution & Access |
| :--- | :--- | :--- |
| **Claude Code** | Deep multi-file refactors & backend APIs | Native Sprite CLI / Connector + private signed launch link |
| **OpenCode** | Fast UI, layouts, styling & polish | Native Sprite CLI / Connector + private signed launch link |
| **Antigravity** | Agent-first full-stack builds & browser QA | Zero-Key Gateway + private signed launch link |
| **Codex** | Code generation, tests & verification | Native Sprite CLI / Connector + private signed launch link |
| **Cursor** | Scoped codebase edits | OAuth / Connector + private signed launch link |
| **OpenClaw** | Telegram, Slack & channel operations | Sprite Connector |
| **Hermes Agent** | Long-horizon lessons & continuous ops | Sprite Connector |
| **Gemini** | Core planning, triage, fast checks & fallback | Direct API or Zero-Key Sprite Connector |

- **Owner-Only Private Access:** Direct Sprite workspace URLs are gated behind short-lived signed owner-only launch tokens (`/api/workers/launch-link` & `/api/workers/launch/:engine`) — never exposed publicly.
- **Project Modes:** Supports **Standalone Chat** (no workspace required), **New Project**, **Existing GitHub Repo**, and **Existing Local Folder** with live file diffs streamed over WebSockets.

---

## Fly.io Sprites, Universal Zero-Key Connectors & Multi-Tenant Security

Every Infinite workspace runs on a persistent **Fly.io Sprite** (`infinite-sprite-01`, **8/8 CLIs verified**) with a **deny-by-default egress policy** and **Universal Zero-Key Sprites Connectors** (`connectorGateway.ts`) so raw credentials never exist inside the execution VM:

| Connector | Target API | Purpose & Guardrail |
| :--- | :--- | :--- |
| `infinite-fly-deploy` | `https://api.machines.dev` | Production deploy — **Approval Firewall gated + auto-snapshot** (`/destroy` blocked) |
| `infinite-gemini-brain` | `https://generativelanguage.googleapis.com` | Core planner & Quality Gate routing |
| `infinite-box-proof` / **Box OAuth** | `https://api.box.com` | Auto-refreshed Box OAuth Proof Vault (no 1-hour token expiry), screenshots & audit logs |
| **GitHub OAuth** | `https://api.github.com` | Managed repo access injected automatically into Sprite workers & live Chat probes |
| `infinite-pinecone-memory` | `https://api.pinecone.io` | 48h task recall & reusable bug-fix lessons |
| `infinite-deepgram-voice` | `https://api.deepgram.com` | Voice prompts, live call STT/TTS & voice approvals |

- **Strict Multi-Tenant Isolation & Auth:** Production **WorkOS AuthKit** mandatory login gate (`infiniteagent.authkit.app` — Email+Password, Magic Auth, Passkey) with signed HttpOnly PKCE cookies and strict per-user boundaries across API keys, screenshots, Box Proof Vault, firewall audit logs, agent identity, and GitHub tokens.
- **48-Hour Checkpoint Resilience:** Every milestone writes a native Fly.io Sprite checkpoint, SQLite (`node:sqlite`) control-plane state, pause-proof budget ledger, and Pinecone memory entry. Safe steps auto-resume after crashes while risky actions stay held at the Firewall.

---

## Approval Firewall, Dedicated Agent Identity & Live Voice

- **Approval Firewall (`apps/api/src/firewall/firewallEngine.ts`):**
  - SHA-256 `commandHash` locking + one-time `confirmToken` with TTL
  - Automatic **>20% cost-spike hold** & **80% warning / 100% hard budget stop**
  - Pre-action **Fly.io Sprite Snapshot** + **1-Click OS Undo**
  - **WorkOS AuthKit** RBAC policy toggles (locked cleanly when signed out)
- **Dedicated Agent Identity:**
  - **AgentMail** inbox (`infinite@agentmail.to`) with automatic OTP stripping
  - **`infinite[bot]` GitHub App** with 1-hour repo-scoped tokens & Draft PRs (self-merge blocked)
  - Dedicated **X / social handle** with Firewall preview before any post
- **Deepgram Live Voice Call & Nova-3 Voice Input:**
  - Full-stage **Live Call** view (`/ws/live-call`, Deepgram Flux v2) with a reactive luminous Voice Orb, word-by-word synced captions, live tool execution badges, and hands-free Firewall approval chips
  - **Nova-3 Voice Input** with Freefall partial pre-warming (intent, budget cap, and Pinecone memory pre-loaded while you speak)

---

## Primary Agent Browser — Blood Browser

Infinite uses **[Blood Browser](https://github.com/context-dot-dev/blood-browser)** (MIT, single 26 MB binary, no Chromium required) as its primary headless browser inside the Fly.io Sprite:

- **Ultra-lightweight on Sprites:** 26 MB on disk (~10× smaller than Chromium), ~29 MB RAM, and ~20 ms cold launch to PNG screenshot.
- **Built-in Quality Gate Verification:** Desktop (`1440×900`) & mobile (`390×844`) PNG screenshots, DOM overflow & contrast checks, clean Markdown extraction, CDP (`blood-browser serve --cdp`), and native MCP (`blood-browser mcp`).

```bash
# Install Blood Browser into your Fly.io Sprite (also runs automatically on pnpm sprite:provision)
pnpm browser:install

# Verify live desktop + mobile PNG screenshots, JS DOM checks & Markdown extraction
pnpm browser:verify
```

---

## Full Integration & Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Sandboxed Compute** | Fly.io Sprites (`@fly/sprites`), Sprites Connectors, Native Snapshot/Restore |
| **Core Models** | Google Gemini, Anthropic Claude, OpenAI + 320+ `models.dev` providers |
| **Control Plane API** | Node.js, Express, WebSockets (`/ws`, `/ws/live-call`), SQLite (`node:sqlite`), Heartbeat Watchdog |
| **Web Command Center** | Next.js 15, React 19, Tailwind CSS v4, Live Sandboxed `srcDoc` Preview + Blood Browser viewer |
| **Desktop App** | Tauri v2 (`apps/desktop`) — signed-ready `v0.1.0` releases for Windows (`.exe`/`.msi`), macOS (Universal `.dmg`), Linux (`.AppImage`/`.deb`/`.rpm`) with system tray & native OS approval alerts |
| **Auth & Identity** | Production WorkOS AuthKit + RBAC, strict multi-tenant isolation, AgentMail, `infinite[bot]` GitHub App |
| **Voice** | Deepgram Flux v2 Voice Agent + Nova-3 streaming transcription |
| **Memory & Proof** | Pinecone vector memory + Box Proof Vault (auto-refreshed Fly.io Box OAuth) + live `/live-apps/:deployId/` deploy publisher |
| **Channels & Telemetry** | Telegram Bot, Slack Bot, PostHog analytics |

---

## Quick Start

### 1. Local Development

```bash
# Install workspace dependencies
pnpm install

# Copy environment template and fill in your keys (keys stay outside the Sprite)
cp .env.example .env

# Provision Fly.io Sprite & sync Zero-Key Connectors (optional for local-only UI testing)
pnpm sprite:provision
pnpm sprite:sync-connectors

# Run Control Plane API (port 4000) and WebApp Command Center (port 3001)
pnpm dev:api
pnpm dev:webapp

# Optional: run public marketing site (port 3000) or Tauri v2 desktop app
pnpm dev:website
pnpm dev:desktop
```

### 2. Docker Self-Host

```bash
docker compose up --build
```

### 3. Live Verification Suite

```bash
pnpm doctor                 # Full environment & connector health check
pnpm brain:verify           # Verify Core Brain planning & model transport
pnpm workers:verify         # Verify multi-platform Sprite worker runners
pnpm quality:verify         # Verify stack-aware Quality Gate & Blood Browser
pnpm firewall:verify        # Verify Approval Firewall SHA-256 lock & undo
pnpm resilience:verify      # Verify SQLite ledger, checkpoints & crash recovery
pnpm voice:verify           # Verify Deepgram Nova-3 & Flux v2 Live Call
pnpm box:verify             # Verify Box Proof Vault archiving
pnpm memory:verify          # Verify Pinecone long-horizon memory
pnpm auth:verify-workos     # Verify WorkOS AuthKit session & RBAC
```

---

## Project Structure

```text
HackMas/
├── apps/
│   ├── api/                        # Control Plane, Orchestrator & Approval Firewall (Express + WS + SQLite)
│   │   ├── Dockerfile
│   │   └── src/
│   │       ├── index.ts            # Main server, WS hub & task runner
│   │       ├── routes/             # Modular REST routers (auth/identity, proof/budget, sprite/fly, voice/telemetry)
│   │       ├── planner/            # pmBrain.ts, geminiClient.ts (multi-provider), providerCatalog.ts (models.dev), fastDecision.ts, projectInspector.ts
│   │       ├── workers/            # cliRunner.ts, modelConfig.ts, parallelScheduler.ts, stepLock.ts, playbooks.ts, instantCommands.ts, workspace.ts
│   │       ├── quality/            # qualityGate.ts, stackVerifier.ts, evidenceCollector.ts, lessonStore.ts
│   │       ├── deploy/             # deployPublisher.ts (real multi-tenant /live-apps/:deployId/ publishing)
│   │       ├── firewall/           # firewallEngine.ts (SHA-256 commandHash, confirmToken, >20% spike hold, auto-snapshot)
│   │       ├── resilience/         # sqliteStore.ts, stateStore.ts, recovery.ts, watchdog.ts
│   │       ├── sprites/            # service.ts (@fly/sprites), connectors.ts, connectorGateway.ts, agentInstaller.ts, flyAuth.ts
│   │       ├── browser/            # bloodBrowser.ts (26 MB headless browser, CDP + MCP)
│   │       ├── voice/              # deepgramVoice.ts, liveCallAgent.ts (/ws/live-call)
│   │       ├── channels/           # channelManager.ts (Telegram & Slack 1-tap approvals)
│   │       ├── box/                # boxProofVault.ts (immutable proof receipts & token health)
│   │       ├── memory/             # pineconeMemory.ts (48h recall & lessons)
│   │       ├── auth/               # workos.ts, agentIdentity.ts
│   │       ├── identity/           # agentIdentityRuntime.ts (AgentMail, GitHub App, X)
│   │       ├── speed/              # doctor.ts, speedClocks.ts
│   │       └── telemetry/          # posthog.ts
│   ├── webapp/                     # Next.js 15 Command Center (port 3001)
│   │   ├── Dockerfile
│   │   └── src/components/
│   │       ├── InfiniteWorkspace.tsx
│   │       ├── WorkOSLoginGate.tsx         # Mandatory Production WorkOS AuthKit login gate
│   │       ├── VoiceAssistantBar.tsx       # Deepgram Flux v2 Live Call Orb Stage & Nova-3 Voice Input
│   │       ├── LivePreviewCanvas.tsx       # Sandboxed HTML preview & Blood Browser screenshots
│   │       ├── AvatarActivityDrawer.tsx    # Live activity, Pinecone memory & instant pause
│   │       ├── BoxTokenHealthBar.tsx       # Box token health & 1-click refresh
│   │       ├── TimeHorizonBar.tsx          # Smart Time Window & +24h Extend
│   │       └── views/                      # ChatView, GoalsView, AgentsModelsView, ApprovalsView, LibraryView, SettingsView
│   ├── desktop/                    # Tauri v2 Desktop App (v0.1.0 Win/macOS/Linux + system tray & OS approval alerts)
│   └── website/                    # Next.js Public Marketing Site, Docs, Onboarding & Desktop Downloads (port 3000)
│
├── packages/
│   └── shared/                     # Shared TypeScript types, provider/model contracts & WS event schemas
│
├── sprite/                         # Runs INSIDE the Fly.io Sprite sandbox (0 raw API keys)
│   ├── connectors.json             # Zero-Key Sprites Connectors & deny-by-default egress policy
│   ├── browser/install-blood-browser.sh
│   └── checkpoints/checkpoint.sh
│
├── docs/                           # Architecture guide & walkthrough assets
├── .env.example                    # Environment variable template
├── docker-compose.yml              # 1-command Docker self-host
├── fly.toml                        # Fly.io deployment config
├── package.json                    # Monorepo scripts & verification CLIs
└── LICENSE
```

---

## License

This project is licensed under the [MIT License](LICENSE).
