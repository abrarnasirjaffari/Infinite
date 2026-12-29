# Infinite — Never-Stop Agent + Approval Firewall

> Built for **Fly.io Hack-mas 2026**

<p align="center">
  <a href="docs/assets/infinite-webapp-demo.mp4">
    <img src="docs/assets/infinite-webapp-demo.gif" alt="Infinite WebApp Walkthrough — Chat (Light & Dark), Goals & Undo Points, Approval Firewall, Box Proof Receipts & Budget, and Settings" width="100%" />
  </a>
</p>

<p align="center">
  <em>Live 6-screen Infinite WebApp walkthrough: Chat (Light &amp; Dark), Goals &amp; 48h Undo Points, Approval Firewall, Box Proof &amp; Budget, and Channels &amp; Sprites Connectors · <a href="docs/assets/infinite-webapp-demo.mp4">Watch HD MP4 (1440×900)</a></em>
</p>

## What Is Infinite?

**Infinite** is an autonomous, end-to-end Product Manager agent with a built-in **Approval Firewall**, running on persistent **Fly.io Sprites**. Given a single instruction and a budget (via the Web App, voice, Telegram, or Slack), Infinite plans the entire deliverable, spawns specialized workers on its own Sprite computer, verifies quality, pauses for human approval on risky actions, and delivers verifiable proof.

## What Does It Do?

Most AI agents stop at a rough draft or act without oversight. Infinite runs a continuous **6-step loop** with 48-hour checkpoint resilience:

1. **1 Instruction + Budget** — Users submit a goal via text, Deepgram voice on the Web App, Telegram, or Slack (authenticated via WorkOS).
2. **PM Brain Plans & Forms Team** — Gemini breaks the goal into a complete checklist, recalls context from Pinecone memory, and assigns specialist roles.
3. **Workers Execute on Fly.io Sprite** — Persistent Sprite computers run coding and non-technical workers while API keys stay outside the Sprite via Sprites Connectors.
4. **Quality Gate & Fix Loop** — The PM Brain inspects every output against the user's goal, rejecting weak or incomplete work until it passes.
5. **Approval Firewall (Safety Gate)** — Before any risky action (send, pay, delete, deploy, or submit), Infinite auto-snapshots the Sprite, pauses, and sends an exact preview to the Web App, Telegram, or Slack for tap or voice approval.
6. **Verified Proof Receipt** — Final files, live screenshots, test logs, and a cost summary are saved to Box, with a 100% completion receipt sent back to the user.

## Key Guardrails

- **No Fake Done** — Every deliverable requires verifiable proof before completion.
- **Keys Stay Outside the Sprite** — Credentials are managed via Sprites Connectors, never exposed inside the execution environment.
- **48-Hour Resilience & Budget Cap** — Every step writes a checkpoint (git snapshot, state JSON, and Pinecone memory) and enforces a hard budget cap.

## Primary Agent Browser — Blood Browser

Infinite uses **[Blood Browser](https://github.com/context-dot-dev/blood-browser)** (MIT, single 26 MB binary, no Chromium required) as its primary headless browser inside the Fly.io Sprite:

- **Fast & lightweight on Sprites:** 26 MB on disk (~10× smaller than Chromium), ~29 MB RAM (34× less), and ~20 ms cold launch to PNG screenshot.
- **Built-in Agent Tools:** Clean Markdown extraction, link/DOM evaluation, desktop (`1440×900`) & mobile (`390×844`) PNG screenshots, Playwright/Puppeteer CDP (`blood-browser serve --cdp`), and a native MCP server (`blood-browser mcp`) auto-registered for Claude Code & Codex.
- **Zero-Key Sprite Isolation:** Runs inside the persistent Fly.io Sprite sandbox where zero raw API keys exist.

```bash
# Install Blood Browser into your Fly.io Sprite (also runs automatically on pnpm sprite:provision)
pnpm browser:install

# Verify live desktop + mobile PNG screenshots, JS DOM checks & Markdown extraction
pnpm browser:verify
```

## Project Structure

Infinite is structured as a clean monorepo separating the **public website**, the **hosted Web App** (live for judges on Fly.io), a lightweight **Desktop App** shell wrapping the same Web App, the **Control Plane & Approval Firewall API**, and the isolated **Fly.io Sprite** runtime:

```text
HackMas/
├── apps/
│   ├── website/                      # Public landing website (pitch, live demo CTA, desktop download & self-host docs)
│   ├── webapp/                       # 7-view Infinite Command Center Web App (Next.js — hosted live for judges)
│   │   └── src/app/
│   │       ├── (auth)/               # WorkOS login & callback
│   │       ├── page.tsx              # 1. Home / Command Center
│   │       ├── new/                  # 2. New Task (prompt + Deepgram voice + budget cap)
│   │       ├── live/                 # 3. Team & Live Work (Sprite stream + QA checks)
│   │       ├── tasks/                # 4. Done / Remaining checklist
│   │       ├── firewall/             # 5. Approval Firewall (exact preview + Approve/Reject/Undo)
│   │       ├── proof/                # 6. Proof & Budget (Box receipts + spend cap)
│   │       └── profile/              # 7. Agent Profile & Channels (Telegram / Slack connect)
│   ├── desktop/                      # Thin Desktop App wrapper (Tauri/Electron) around apps/webapp (tray + OS approval alerts)
│   └── api/                          # Control Plane & Approval Firewall (Node.js/TS on Fly.io or local self-host)
│       └── src/
│           ├── routes/               # REST + WebSocket live stream endpoints
│           ├── pm-brain/             # Gemini planner, team spawner & Quality Gate fix loop
│           ├── firewall/             # Risky-action policy interceptor, approval state & Sprite undo
│           ├── budget/               # Real-time spend tracker & hard budget cap
│           ├── sprite/               # Fly.io Sprite lifecycle, Sprites Connectors & Checkpoint/Restore
│           ├── channels/             # Telegram & Slack bots (start tasks, 1-tap approvals)
│           └── integrations/         # Box (proof receipts), Pinecone, Deepgram, WorkOS, PostHog
│
├── sprite/                           # Runs INSIDE the Fly.io Sprite sandbox (zero raw API keys)
│   ├── browser/                      # Primary agent browser installer (Blood Browser — 26 MB, CDP + MCP)
│   ├── runner/                       # Worker harness & CLI adapters (OpenCode / Claude Code / Gemini)
│   ├── checkpoints/                  # Git + state JSON checkpoint & crash auto-resume scripts
│   └── connectors.json               # Sprites Connectors & egress policy config
│
├── packages/
│   └── shared/                       # Shared TypeScript types, Zod schemas & WebSocket event contracts
│
├── docs/                             # Architecture, self-host guide & demo script
├── .env.example                      # Environment variable template
├── docker-compose.yml                # 1-command local PC self-host
├── fly.toml                          # Fly.io deployment config
├── package.json                      # Workspace root scripts
├── README.md
└── LICENSE
```

## License

This project is licensed under the [MIT License](LICENSE).
