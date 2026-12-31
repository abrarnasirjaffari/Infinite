# GOALS.md — Infinite Product & Engineering Goals

> Shared roadmap and decision document for **Infinite** (`f:\HackMas`). We will align on each goal here before implementing changes phase by phase.

---

## 1. North Star Vision

Build **Infinite** as a **Paperclip-inspired autonomous agent company** that delivers enterprise-grade work from a **single prompt + budget**, while keeping the user safely in the loop.

- **Single Prompt, Real Delivery:** Give one goal (e.g., *"Build a full TradingView-grade chart engine in Rust"*) and a budget cap — Infinite forms a team, assigns roles, delegates across multiple agent platforms, and delivers a real, working result.
- **No Fake Done:** Unlike agents that stop after sloppy drafts, Infinite verifies real outputs (builds, tests, visual checks) and keeps fixing until the goal is genuinely complete.
- **Multi-Platform Speed:** Delegate work across **Antigravity, Claude Code, OpenCode, Codex, Cursor, OpenClaw, Hermes Agent, and Gemini** in parallel.
- **Human-in-the-Loop Safety:** Always show what is done, what is remaining, and current spend — and pause at the **Approval Firewall** before risky actions (`deploy`, `send`, `pay`, `delete`, `submit`).

---

## 2. Task Horizon Rules (No Artificial Time Wall)

Not every task needs a 48-hour run. Execution length should match the task:

- **Quick Tasks** *(e.g., "Go to Hacker News and tell me today's top stories")*:
  - Finish in seconds / 1–2 steps and stop immediately.
  - No unnecessary multi-day overhead or fake deploy gates.
- **Standard & Long-Horizon Enterprise Tasks** *(e.g., "Build a TradingView chart engine in Rust")*:
  - Break into small Paperclip-style tickets and run continuously across waves/heartbeats for as long as needed (**up to 48+ hours**, with **no artificial time boundary** cutting off active work while budget and open tickets remain).

---

## 3. When Infinite Continues vs. Stops

**Keeps Working When:**
- Open tickets remain in the queue.
- Automated checks (compiler, tests, visual checks) fail and budget remains.

**Stops or Pauses ONLY When:**
1. **Verified Complete:** All tickets are done and real checks pass.
2. **Budget Cap Reached:** Hits 100% of the user's hard budget cap (with an 80% warning first).
3. **Approval Firewall Triggered:** A risky action needs explicit human sign-off.
4. **Stuck / Repeated Failure:** Same error repeats without progress — escalates to a stronger agent or pauses for user input instead of wasting budget.
5. **User Pause / Stop:** User manually pauses or stops the task.

---

## 4. Multi-Agent & Model Selection (Paperclip Comparison + Upgrade Plan)

### How Paperclip Does It
- Every hired agent has its own **`adapterType`** (platform like `claude_local`, `codex_local`, `opencode`, `cursor`, `hermes_gateway`) and **`adapterConfig`** (including its own **`model`**, working directory, and thinking effort).
- Users can pick a model from a dropdown, type any custom model ID, or click **"Detect model"** to auto-discover models available in that runtime.
- Each role in the org chart runs on its own platform + model independently (e.g., Core Engineer on Claude Code + Opus, UI Dev on OpenCode + Sonnet, QA on Codex + o4-mini).

### What Infinite Has Today vs. What's Missing
- **Already built:** Conversation-level `Auto` vs. `Custom` platform picker (`Claude Code`, `OpenCode`, `Antigravity`, `Codex`, `Cursor`, `OpenClaw`, `Hermes`, `Gemini`) plus domain-based auto-routing in `pmBrain.ts`.
- **Missing:**
  - **No model selection in UI or CLI runner** — models are fixed in `.env`, and `cliRunner.ts` does not pass `--model <id>` to worker CLIs.
  - **No per-agent / per-role platform + model binding** — users can't assign different platform + model pairs to different team roles or individual tickets.
  - **No model auto-detection** from installed Sprite CLIs.

### Target Design: 3-Level Flexibility & Dedicated UI *(Locked Decision)*
1. **Dedicated "Agents & Models" Page in Left Navigation Rail (Paperclip Style):**
   - Lives directly in the main left navigation rail alongside *Chats, Goals, Approvals, Proof & Budget* (keeping general Settings clean).
   - Displays all 8 agentic platforms (**Claude Code, OpenCode, Antigravity, Codex, Cursor, OpenClaw, Hermes Agent, Gemini**) as cards with live Sprite install status and zero-key connector status.
   - Clicking any platform card configures its **Default Model** (curated dropdown + custom model ID input + **"Detect from Sprite"** auto-discovery via `GET /api/workers/models?engine=...`) and **Thinking Effort** (`Low` / `Medium` / `High`).
   - Includes **Role Defaults** so users can map which platform + model handles *Planning/Architect*, *Core/Backend*, *UI/Design*, and *QA/Review* by default.
2. **Chat Composer Quick Override (`ChatView`):**
   - Upgrades the existing `Auto` pill next to `$15` Budget so users can stay on **Auto (Smart Route)** or pick specific **Platform(s) + Model + Thinking Effort** for that goal in 2 clicks.
3. **Per-Role & Per-Ticket Live Swap (`GoalsView`):**
   - Clicking any worker or ticket badge inside a running goal lets the user swap its platform or model on the fly (e.g., move a hard Rust ticket to Claude Code + Opus), passed directly to the CLI via `--model`.

---

## 5. Fly.io Onboarding & Private Direct Agent Access *(Locked Requirement — ~80% Core Done, ~20% Remaining)*

Because Hack-mas is hosted by Fly.io, the Fly.io Sprite experience must feel effortless, native, and completely private:

- **Already Built (~80%):** Persistent Fly.io Sprite (`infinite-sprite-01`), deny-by-default egress policy, 5 Zero-Key Sprites Connectors (`sprite/connectors.json`), native Sprite Checkpoint & Restore, and Fly.io 6-digit auth backend.
- **Remaining (~10% — Live Hosting & Final Wiring):**
  - [x] **Zero-Mess Fly.io Onboarding + Core Model & API Key Setup:** Guided 3-step onboarding (`/onboarding`) connects Fly.io Sprite via 6-digit Agentic Auth and lets users pick **Infinite's Core Brain model** + API key (stored securely outside the Sprite).
  - [x] **Direct Access to Every Installed Agent on the Sprite:** Users can launch installed Sprite agents (**Antigravity, OpenCode, Claude Code, Codex, Cursor, OpenClaw, Hermes Agent, VS Code Web**) from the **Agents & Models** page or launcher.
  - [x] **Strictly Private (Owner-Only, Never Public):** Direct Sprite agent URLs are gated behind short-lived signed owner-only launch tokens (`/api/workers/launch-link` & `/api/workers/launch/:engine`).
  - [x] **Dockerfiles Created:** Added `apps/api/Dockerfile`, `apps/webapp/Dockerfile`, and `apps/website/Dockerfile`.
  - [ ] **Public Deploy on AWS / GCP & Live Deploy on Approve (Do Last):** Deploy all 3 apps (`api`, `webapp`, `website`) live on **AWS or GCP** (instead of Fly.io) with HTTPS/WSS, WorkOS redirect URIs, and webhooks, and wire real live deploy execution on Approval Firewall sign-off.

---

## 6. Standalone Chat Mode & WebApp UX Polish *(Spotted in Live Testing)*

- [x] **Simple Standalone Chat Mode (No Project Required):** Add a **Chat** option alongside *New project*, *GitHub repo*, and *Local folder* so users can have normal, fast conversations with Infinite (questions, brainstorming, research) without creating or attaching any project workspace.
- [x] **Lock Indicators on Auth-Gated Toggles:** Show a subtle lock icon and *"Sign in with WorkOS"* tooltip on Firewall policy switches (`ApprovalsView`) and WorkOS RBAC toggles (`SettingsView`) when signed out, instead of letting them look clickable and fail with `HTTP 401`.
- [x] **Cleaner Settings Density:** Move **Agents & Models** to its own left-rail tab and organize the remaining Settings cards into clean sub-tabs/accordions (especially for narrow screens `< 768px`).
- [x] **Chat Composer & History Polish:** Add keyboard hints (*Enter to send, Shift+Enter for new line*) and a clearer switcher between past conversations and new chats.

---

## 7. Phased Implementation Plan (Step by Step)

### Phase 1 — Paperclip-Style Ticket Queue & Real Execution *(Core Engine — Complete)*
- [x] Replace simulated milestone `sleep(1200)` steps with real worker execution on every ticket.
- [x] Classify tasks into **Quick** vs. **Standard / Long-Horizon** so simple tasks finish fast and complex tasks run as long as needed (remove artificial 48h hard expiry).
- [x] Add **Standalone Chat Mode** (no project required) for simple direct conversations with Infinite.
- [x] Support parallel ticket execution across multiple agent platforms with One-Owner Step Locks.

### Phase 2 — Real Multi-File Workers, Core Model Onboarding & Full Agent/Model Flexibility *(Complete)*
- [x] Upgrade onboarding so users choose **Infinite's own core brain model + API key** (stored securely outside the Sprite) right at the start alongside simple Fly.io Sprite setup.
- [x] Upgrade CLI runners (`Claude Code`, `OpenCode`, `Codex`, `Antigravity`, `Cursor`, `OpenClaw`, `Hermes`, `Gemini`) to edit full multi-file workspaces inside the Sprite instead of redirecting stdout to one file.
- [x] Add Paperclip-style per-agent `adapterConfig` (`platform`, `model`, `thinkingEffort`, custom model ID, and Sprite model auto-detect) and pass `--model` flags to every CLI runner.
- [x] Add dedicated **Agents & Models** page in the left navigation rail (8 platform cards, model dropdown + custom ID + Sprite model auto-detect, thinking effort, role defaults, and private owner-only Sprite agent launch links), plus upgraded Chat composer override and per-role/per-ticket swap in `GoalsView`.
- [x] Upgrade the Zero-Key Gemini Connector fallback to generate/update multi-file projects cleanly.
- [x] Stream live worker progress and file diffs to the user.

### Phase 3 — Real Build, Test & Never-Stop Quality Gate *(Complete)*
- [x] Auto-detect project stack (`Cargo.toml` / Rust, `package.json` / Node & TS, `go.mod`, Python, Web HTML) and run real compiler/test/browser checks.
- [x] Feed real compiler and test errors back to the worker until green (budget-gated, with stuck-loop detection).

### Phase 4 — Durable Control Plane, UX Polish & Deployment Readiness *(Complete)*
- [x] Upgrade the 60s heartbeat into a true Paperclip-style watchdog that detects and wakes stalled tasks.
- [x] Move task/ticket state from flat JSON to an embedded database (SQLite via `node:sqlite`).
- [x] Add missing `Dockerfile`s (`api`, `webapp`, `website`) for `docker-compose` and Fly.io deployment.
- [x] **Box Token Health Badge & 1-Click Refresh:** Add a live Box 60-min Developer Token health indicator + 1-click paste/refresh control in Settings & `LibraryView` (plus seamless Client Credentials Grant auto-refresh when configured) so Box Proof Receipt archiving never silently falls back during the live demo.
- [x] Apply live-tested UX polish (auth lock indicators on Firewall/RBAC toggles, tabbed/accordion Settings, Chat keyboard hints & conversation switcher).
- [x] Split monolithic `apps/api/src/index.ts` into clean modular services.

---

## 8. Remaining Items Synced from Miro Task Board (`09. 4-Day Sprint Task Board`)

> Checked live from Miro (`uXjVE_EEjBc=`): **24 / 32 cards Done** (including 100/100 Chaos & Security QA). Below are the **8 remaining items** to track alongside Phases 1–4:

### P0 — Core Product & Launch
- [x] **Run ALL Build Steps Live on Fly.io Sprite (No Simulated Sleep Steps)** *(covered in Phase 1)*
- [x] **Smart Time Budget, Live Timer & 48h+ Horizon Extend** — PM Brain estimates realistic per-step/total duration; add Time Window selector (`Auto / 1h / 12h / 48h / 48h+`) next to Budget; live Elapsed vs. Time Window bar in Right Inspector & `GoalsView`; 1-click `+24h Extend` (`POST /api/tasks/:id/extend-horizon`).
- [x] **Live Sandboxed Sprite HTML Preview & Blood Browser Screenshots** — Upgrade `LivePreviewCanvas.tsx` to render real Sprite HTML via safe sandboxed `srcDoc` AND display live Blood Browser desktop (`1440×900`) & mobile (`390×844`) PNG screenshots from NOCA Quality Gate.
- [ ] **Record 3-min Demo Video & Submit** *(In Progress — 45s motion-graphic intro done; 2m 15s remaining for live Infinite interface & working demo tomorrow)* — Deadline: **Jan 2, 2027 12:59 PM PKT** (only submit after explicit user approval).

### P1 — Polish & Reliability
- [ ] **Box Token Health Badge, 1-Click Refresh & Real Live Deploy on Approve** — Live Box 60-min Developer Token health indicator + 1-click refresh in Settings/`LibraryView`, plus make **Approve** on deploy actually publish the Sprite build to a real shareable URL surfaced in Chat, Approvals, and Box Proof Receipt.
- [ ] **Update GitHub README, Architecture Docs & Walkthrough Assets** — Sync `README.md` & `docs/architecture.md` to the real shipped codebase and refresh walkthrough GIF/MP4.
- [x] **Upgrade Website Hero Demo to 1 Motion-Graphic Explainer Video** — Replaced the 3 temporary WebApp recordings in `HeroAppWalkthrough.tsx` with the web-optimized `infinite-explainer.mp4` motion-graphic explainer video (`apps/website/public/videos/infinite-explainer.mp4`).

### Final Step (Do Last) — Public Cloud Deployment
- [ ] **Deploy Website, WebApp & Control Plane API Live on AWS or GCP (`infiniteagent.site`)** — Publicly deploy `apps/website`, `apps/webapp`, and `apps/api` to **AWS or GCP** (instead of Fly.io) using the purchased custom domain **`infiniteagent.site`** (e.g., `infiniteagent.site`, `app.infiniteagent.site`, `api.infiniteagent.site`), wire HTTPS URLs, WorkOS redirect URI, WSS `/ws` & `/ws/live-call`, and Telegram/Slack webhooks.

---

## 9. Current Readiness Audit (~85% Ready) & 4 Remaining Production Gaps

> Verified against the live codebase (`main` @ `b121d30`): all 4 TypeScript packages (`@infinite/shared`, `@infinite/api`, `@infinite/webapp`, `@infinite/website`) pass `tsc --noEmit` with zero errors, and Phases 1–4 are shipped.

### What Is Genuinely Ready
- **Full WebApp UI & Real-Time Streaming:** Chat (including Standalone Chat Mode), Goals, Agents & Models, Approvals, Library, Settings, Live Sandboxed HTML Preview, Blood Browser screenshots, Time Horizon bar, and Box Token Health are wired to real API endpoints and WebSockets.
- **Core Autonomous Engine & Safety:** Real parallel Sprite workers, multi-file editing, stack-aware build/test fix loops, SQLite state persistence, heartbeat watchdog, private signed agent launch links, and the Approval Firewall with Sprite auto-snapshots are all implemented.

### 4 Concrete Gaps to Close Before Public Launch
1. [x] **Multi-Provider Core Brain Direct API Calls + OpenCode `models.dev` Registry + Per-User Key Isolation (`apps/api/src/planner/geminiClient.ts`, `providerCatalog.ts`, `modelConfig.ts`):**
   - Direct streaming & non-streaming API calls wired end-to-end for **Gemini, Anthropic, OpenAI, and 320 live OpenCode `models.dev` OpenAI-compatible providers** (Moonshot/Kimi, DeepSeek, OpenRouter, Groq, xAI, Mistral, Together, Fireworks, MiniMax, Qwen, Zhipu, Ollama, and custom endpoints).
   - **Per-user isolated API key storage** via `AsyncLocalStorage` (`runWithUserScope`) under `.infinite/users/<hash>/core-brain-secret.json` so public multi-user accounts on `infiniteagent.site` never share or overwrite keys.
   - **Agents & Models UI Redesign (`AgentsModelsView.tsx`):** OpenCode-style 2-column Provider & Model picker with official `models.dev` company SVGs (Core Brain + Agent CLIs), contextual **Thinking Level** selector (`Low · Med · High · XHigh · 2xHigh`), reduced text clutter, and fixed **Role Defaults** dropdowns (all 3 dropdowns per role working reliably).
   - *Minor morning polish:* Refine remaining Agents & Models visual details & optional dynamic custom role creation when ready.
2. [ ] **Real Live Deploy on Approval Firewall Sign-Off:** Approving a deploy gate currently clears the Firewall and writes the Box Proof Receipt, but does not yet publish the Sprite build to a live shareable URL surfaced in Chat, Approvals, and the Proof Receipt.
3. [x] **Live Model API Key Connection & Live E2E Hardening:** `GEMINI_API_KEY` configured in `.env`, synced to all 5 Fly.io Sprite connectors (`pnpm sprite:sync-connectors`), and verified live via `pnpm brain:verify` (`transport=gemini_direct`, `gemini-4-neon` + `gemini-4-hydrogen` fallback passing). Verified end-to-end across Simple Chat, New Project, and GitHub Repo (`lukeed/clsx`) modes, plus shipped:
   - XSS-safe full Markdown renderer (`MarkdownMessage.tsx`) in ChatView (clean bold, italic, lists, headings, code blocks, links — zero raw `*`).
   - Chunked temp-script staging in `spriteRuntime.execCommand` (>3.5 KB) eliminating `@fly/sprites` WebSocket URL-length errors, plus Gemini model passthrough on the Zero-Key Sprite Connector.
   - Automatic private Sprite workspace URLs for every installed/enabled agent, 1-click **Open Antigravity / Open OpenCode** buttons in `GoalsView` and `ChatView` Inspector, and natural-language chat session link requests (e.g. *"Give me the link for the current Antigravity session"*).
   - Deduplicated `mergedHistory` / `ApprovalsView` approval records to prevent duplicate React key console errors.
4. [ ] **Live Public Hosting on AWS or GCP (`infiniteagent.site`) — Do Last:** `apps/api`, `apps/webapp`, and `apps/website` currently only run on `localhost`. Deploy all three live to **AWS or GCP** (instead of Fly.io) using their Dockerfiles, attach the purchased custom domain **`infiniteagent.site`**, and wire HTTPS/WSS URLs, WorkOS redirect URIs, and Telegram/Slack webhooks.

### Next-Session Execution Plan (Complete Within 2 Days Max)
1. **Close Core Gaps & Polish Locally** (live model API key, real live deploy on Approve, docs/README sync, website hero video, and minor Agents & Models UI polish).
2. **Record Remaining 2m 15s Demo Video** (~1–2 hours) and prepare submission ahead of **Jan 2, 2027 12:59 PM PKT**.
3. **Final Deployment on AWS or GCP (`infiniteagent.site`) & End-to-End Self-Testing** (onboarding → goal → multi-agent build → Approval Firewall → live URL).
