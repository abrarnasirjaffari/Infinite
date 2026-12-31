export type CalloutTone = "info" | "tip" | "security" | "warning";

export interface DocCallout {
  tone: CalloutTone;
  title: string;
  body: string;
}

export interface DocCodeTab {
  label: string;
  language: string;
  filename?: string;
  code: string;
}

export interface DocTable {
  columns: string[];
  rows: string[][];
}

export interface DocStep {
  title: string;
  detail: string;
}

export interface DocSection {
  id: string;
  title: string;
  body: string;
  steps?: DocStep[];
  bullets?: string[];
  codeTabs?: DocCodeTab[];
  table?: DocTable;
  callout?: DocCallout;
}

export interface DocPageData {
  title: string;
  slug: string;
  category: "GETTING STARTED" | "CORE ARCHITECTURE" | "INTEGRATIONS";
  readingTime: string;
  headline: string;
  summary: string;
  badge?: string;
  sections: DocSection[];
  related: string[];
}

export const SIDEBAR_GROUPS = [
  {
    heading: "GETTING STARTED" as const,
    items: [
      "Quickstart",
      "Free Fly.io Onboarding",
      "Agents & Models (320+ Providers)",
      "Standalone Chat & Project Modes",
      "Desktop App (Tauri v2)",
    ],
  },
  {
    heading: "CORE ARCHITECTURE" as const,
    items: [
      "Multi-Agent Sprite Workers",
      "Build, Test & Quality Gate",
      "Zero-Key Sprites Connectors",
      "Approval Firewall & RBAC",
      "SQLite State & 48h+ Horizon",
    ],
  },
  {
    heading: "INTEGRATIONS" as const,
    items: [
      "Box Proof Vault",
      "Pinecone Editable Memory",
      "WorkOS & Agent Identity",
      "Deepgram Voice & Live Call",
      "Telegram & Slack Channels",
    ],
  },
];

export const ALL_DOC_TITLES: string[] = SIDEBAR_GROUPS.flatMap((g) => [
  ...g.items,
]);

export const DOC_PAGES: Record<string, DocPageData> = {
  Quickstart: {
    title: "Quickstart",
    slug: "quickstart",
    category: "GETTING STARTED",
    readingTime: "3 min read",
    badge: "Start here",
    headline: "Run Infinite locally or with Docker in 3 minutes",
    summary:
      "Boot the Control Plane API, Command Center WebApp, and marketing site on your machine—with API keys isolated outside your Fly.io Sprite sandbox.",
    sections: [
      {
        id: "prerequisites",
        title: "Prerequisites & ports",
        body: "Infinite is a pnpm monorepo with three runtime services and a shared types package. Confirm these versions and local ports before starting.",
        table: {
          columns: ["Service", "Port", "Package / Runtime"],
          rows: [
            ["Control Plane API", ":4000", "@infinite/api · Express + WS + node:sqlite"],
            ["Command Center WebApp", ":3001", "@infinite/webapp · Next.js 15"],
            ["Website & Docs", ":3000", "@infinite/website · Next.js 15"],
            ["Desktop Tray (optional)", "Native", "@infinite/desktop · Rust + Tauri v2"],
          ],
        },
      },
      {
        id: "install-and-boot",
        title: "Install and start the stack",
        body: "Choose local hot-reload with pnpm for development, or Docker Compose for an isolated container setup.",
        codeTabs: [
          {
            label: "pnpm (Local)",
            language: "bash",
            code: `git clone https://github.com/abrarnasirjaffari/Infinite.git
cd Infinite
cp .env.example .env
pnpm install
pnpm infinite:doctor

# Start Control Plane (:4000), WebApp (:3001), and Website (:3000)
pnpm dev:api
pnpm dev:webapp
pnpm dev:website`,
          },
          {
            label: "Docker Compose",
            language: "bash",
            code: `git clone https://github.com/abrarnasirjaffari/Infinite.git
cd Infinite
cp .env.example .env

# Builds apps/api, apps/webapp, and apps/website containers
docker compose up --build`,
          },
        ],
        callout: {
          tone: "tip",
          title: "Verify your environment first",
          body: "Run `pnpm infinite:doctor` right after `pnpm install`. It validates Node 22+ `node:sqlite`, Fly.io Sprite connectivity, connector sync status, and model provider reachability.",
        },
      },
      {
        id: "first-run",
        title: "Launch your first verified goal",
        body: "Once the servers are running, open http://localhost:3001 and submit a scoped goal with a dollar budget cap.",
        steps: [
          {
            title: "Set a model provider key",
            detail:
              "Open Agents & Models in the left rail and paste a Gemini, Anthropic, OpenAI, or OpenRouter key. Keys stay on the Control Plane only.",
          },
          {
            title: "Choose a workspace mode",
            detail:
              "Pick Chat for instant Q&A, New Project for a fresh Sprite repo, or GitHub Repo to work on an existing codebase.",
          },
          {
            title: "Set a budget cap and send",
            detail:
              "Infinite creates a task plan, dispatches Sprite workers, verifies builds/tests, and pauses at the Approval Firewall before any risky side effect.",
          },
        ],
      },
    ],
    related: ["Free Fly.io Onboarding", "Agents & Models (320+ Providers)"],
  },

  "Free Fly.io Onboarding": {
    title: "Free Fly.io Onboarding",
    slug: "free-fly-onboarding",
    category: "GETTING STARTED",
    readingTime: "2 min read",
    badge: "$0 idle",
    headline: "Provision a persistent Fly.io Sprite in under 60 seconds",
    summary:
      "Use the guided 3-step onboarding flow at /onboarding to pair your Fly.io account, spin up a persistent Linux Sprite, and sync zero-key connectors.",
    sections: [
      {
        id: "free-tier-limits",
        title: "What the Fly.io Free Plan includes",
        body: "Sprites sleep automatically when no worker is active, so you only consume compute while an agent is actively editing, building, or testing.",
        table: {
          columns: ["Resource", "Included Allowance", "Behavior"],
          rows: [
            ["Persistent Sprites", "Up to 3 Linux VMs", "Retains disk, git repos & toolchains"],
            ["Monthly Credit", "$5/mo ($1 no-card trial)", "Covers hours of active agent builds"],
            ["Disk Storage", "100 GB persistent volume", "Survives sleep/wake & checkpoints"],
            ["Idle Billing", "$0 / hour", "Auto-sleeps between runs; wakes in ~1s"],
          ],
        },
      },
      {
        id: "three-step-pairing",
        title: "3-step Agentic Auth pairing",
        body: "You never have to copy long-lived Fly.io org tokens into the sandbox. Onboarding pairs your machine with a 6-digit device code.",
        steps: [
          {
            title: "1. Pair Fly.io with 6-digit code",
            detail:
              "Open /onboarding and click Pair Fly.io. Confirm the 6-digit Agentic Auth code in your browser to mint a scoped session.",
          },
          {
            title: "2. Provision & verify Sprite",
            detail:
              "Infinite provisions `infinite-sprite-01` with Claude Code, OpenCode, Codex, Antigravity, and Cursor pre-installed.",
          },
          {
            title: "3. Sync Zero-Key Connectors",
            detail:
              "Run connector sync so the Sprite can call Gemini, Pinecone, Box, Deepgram, and Fly Deploy without ever holding raw API keys.",
          },
        ],
        codeTabs: [
          {
            label: "CLI Provision",
            language: "bash",
            code: `pnpm sprite:provision
pnpm sprite:status
pnpm sprite:sync-connectors
pnpm sprite:verify-connectors`,
          },
        ],
      },
      {
        id: "preinstalled-vs-one-click",
        title: "Pre-installed agents & 1-click tools",
        body: "Every Sprite ships with five coding CLIs ready out of the box, plus three web workspaces installable in one click from the Agents store.",
        bullets: [
          "Pre-installed: Claude Code, OpenCode, Codex, Antigravity, and Cursor Agent CLI.",
          "1-Click Install: OpenClaw (WebChat), Hermes Agent (Nous Web UI), and VS Code Web (code-server).",
          "Every direct agent Web UI URL is gated behind a short-lived signed owner-only launch token.",
        ],
        callout: {
          tone: "security",
          title: "Owner-only Sprite URLs",
          body: "Direct HTTPS links to OpenCode, Hermes, OpenClaw, and VS Code Web expire automatically and verify your session before proxying traffic.",
        },
      },
    ],
    related: ["Zero-Key Sprites Connectors", "Multi-Agent Sprite Workers"],
  },

  "Agents & Models (320+ Providers)": {
    title: "Agents & Models (320+ Providers)",
    slug: "agents-and-models",
    category: "GETTING STARTED",
    readingTime: "4 min read",
    headline: "Route any role or ticket to 320+ model providers",
    summary:
      "Mix native Gemini, Anthropic, and OpenAI models with 320+ OpenAI-compatible endpoints from the OpenCode models.dev registry—configured per role or swapped live mid-run.",
    sections: [
      {
        id: "provider-catalog",
        title: "Supported providers & key isolation",
        body: "API keys are stored per user under `.infinite/users/<hash>/` on the Control Plane and are never mounted into the Sprite filesystem.",
        table: {
          columns: ["Provider Tier", "Examples", "Auth Storage"],
          rows: [
            ["First-party Native", "Gemini, Anthropic Claude, OpenAI", "Control Plane encrypted store"],
            ["Aggregator & Fast Inference", "OpenRouter, Groq, Together, Fireworks", "OpenAI-compatible adapter"],
            ["Open-weight & Local", "DeepSeek, Kimi, Mistral, Ollama", "Custom base URL + optional key"],
          ],
        },
      },
      {
        id: "role-defaults-and-thinking",
        title: "Role defaults & contextual Thinking Levels",
        body: "Assign heavier reasoning models to planning and code review while keeping fast, low-cost models on scraping, formatting, and quick iterations.",
        bullets: [
          "Configure defaults for Architect, Core/Backend, UI/Design, and QA/Review in the Agents & Models rail tab.",
          "Set Thinking Levels (Low · Med · High · XHigh · 2xHigh) per role or override them on an individual ticket.",
          "Swap an agent platform (e.g., Claude Code → OpenCode → Codex) mid-run from the Goals board without losing repo state.",
        ],
      },
      {
        id: "model-discovery-api",
        title: "Model tier defaults & live discovery API",
        body: "Configure default Gemini tiers in `.env` (with optional `GEMINI_TRANSPORT=sprite_connector` for zero-key routing), or query the Control Plane's live discovery endpoint for any installed worker engine.",
        codeTabs: [
          {
            label: "REST (cURL)",
            language: "bash",
            code: `# List detected models + current modelSettings for an engine
curl "http://localhost:4000/api/workers/models?engine=opencode"

# Verify Core Brain routing end-to-end
pnpm brain:verify`,
          },
          {
            label: ".env Model Tiers",
            language: "bash",
            code: `GEMINI_PRIMARY_MODEL=gemini-helium
GEMINI_ADVANCED_MODEL=gemini-4-neon
GEMINI_FALLBACK_MODEL=gemini-4-hydrogen
# Optional: force zero-key routing through Fly.io Sprites Connectors
GEMINI_TRANSPORT=sprite_connector`,
          },
        ],
      },
    ],
    related: ["Multi-Agent Sprite Workers", "Standalone Chat & Project Modes"],
  },

  "Standalone Chat & Project Modes": {
    title: "Standalone Chat & Project Modes",
    slug: "chat-and-project-modes",
    category: "GETTING STARTED",
    readingTime: "3 min read",
    headline: "Four workspace modes from one unified composer",
    summary:
      "Move seamlessly from fast standalone Q&A to full autonomous multi-file builds, GitHub PR workflows, or local folder edits without switching tools.",
    sections: [
      {
        id: "mode-comparison",
        title: "Choosing the right workspace mode",
        body: "Select your mode directly in the Chat composer pill before sending a prompt. Each mode tunes workspace provisioning, checkpoints, and verification.",
        table: {
          columns: ["Mode", "Workspace Created", "Best For"],
          rows: [
            ["Chat (Standalone)", "None (zero VM overhead)", "Fast Q&A, architecture brainstorming, research"],
            ["New Project", "Fresh git repo on Sprite", "Greenfield apps, landing pages, microservices"],
            ["GitHub Repo", "Cloned repo + pre-edit snapshot", "Bug fixes, features, Draft PRs via infinite[bot]"],
            ["Local Folder", "Attached local path + diff stream", "Editing existing projects on your workstation"],
          ],
        },
      },
      {
        id: "composer-features",
        title: "Composer ergonomics & Markdown safety",
        body: "The WebApp composer is designed for rapid technical iteration with predictable keyboard shortcuts and instant thread switching.",
        bullets: [
          "Press Enter to send and Shift+Enter for multiline prompts, code snippets, or specs.",
          "XSS-safe Markdown rendering handles tables, fenced code blocks, inline diffs, and clickable artifact links.",
          "Switch between standalone conversations and active autonomous runs in the left rail without interrupting background workers.",
        ],
      },
      {
        id: "github-draft-pr-flow",
        title: "GitHub Repo mode safety flow",
        body: "When you paste a GitHub URL, Infinite never pushes directly to `main`. It follows a strict branch-and-verify sequence.",
        steps: [
          {
            title: "Inspect stack & snapshot",
            detail:
              "Clones the repository into the Sprite, detects package managers and test suites, and saves a pre-edit OS snapshot.",
          },
          {
            title: "Implement & verify on branch",
            detail:
              "Workers edit files on an isolated feature branch and iterate until real compiler/test checks pass.",
          },
          {
            title: "Open Draft PR via infinite[bot]",
            detail:
              "Pauses at the Approval Firewall, then opens a Draft PR using a 1-hour repo-scoped token (self-merge stays hard-blocked).",
          },
        ],
      },
    ],
    related: ["WorkOS & Agent Identity", "Build, Test & Quality Gate"],
  },

  "Desktop App (Tauri v2)": {
    title: "Desktop App (Tauri v2)",
    slug: "desktop-app",
    category: "GETTING STARTED",
    readingTime: "2 min read",
    headline: "Native OS tray alerts and 1-click Emergency Stop",
    summary:
      "Built in Rust with Tauri v2 under apps/desktop, the thin desktop wrapper streams live WebApp state while keeping your system tray alive even when the window is closed.",
    sections: [
      {
        id: "tray-capabilities",
        title: "System tray & native OS notifications",
        body: "You don't need a browser tab pinned open during 48-hour runs. The desktop shell subscribes to Control Plane WebSocket events and surfaces native alerts.",
        bullets: [
          "Live tray indicator displaying active workers, pending Approval Firewall count, and budget utilization.",
          "Native macOS, Windows, and Linux notifications when an approval gate pauses execution or spend hits 80%.",
          "1-click Emergency Stop directly from the tray menu immediately halts all active workers and locks spend.",
        ],
      },
      {
        id: "build-and-run-tauri",
        title: "Verify and run locally",
        body: "Make sure the Rust toolchain (`cargo`) is installed, then run the Tauri verification or dev scripts from the repository root.",
        codeTabs: [
          {
            label: "Commands",
            language: "bash",
            code: `# Verify Rust + Tauri v2 compilation without launching UI
pnpm desktop:check

# Launch the desktop shell + system tray
pnpm dev:desktop`,
          },
        ],
        callout: {
          tone: "info",
          title: "Zero duplicated frontend code",
          body: "The Tauri v2 binary wraps the live `@infinite/webapp` surface (`apps/desktop/src-tauri/src/lib.rs`), so every WebApp update appears automatically in the desktop app.",
        },
      },
    ],
    related: ["Approval Firewall & RBAC", "Telegram & Slack Channels"],
  },

  "Multi-Agent Sprite Workers": {
    title: "Multi-Agent Sprite Workers",
    slug: "multi-agent-workers",
    category: "CORE ARCHITECTURE",
    readingTime: "4 min read",
    headline: "Parallel multi-file execution across 8 agent platforms",
    summary:
      "Infinite dispatches real workspace-editing agent CLIs inside your Fly.io Sprite with One-Owner Step Locks, chunked prompt staging, and live stdout/stderr streaming.",
    sections: [
      {
        id: "execution-lifecycle",
        title: "How a worker executes a milestone",
        body: "Unlike single-shot text completions, Sprite workers edit real files across your repo, run terminal commands, and stream every line of output back to the UI.",
        steps: [
          {
            title: "Acquire One-Owner Step Lock",
            detail:
              "Atomic lock checkout ensures two workers never stomp on the same ticket or git branch simultaneously.",
          },
          {
            title: "Stage prompt via chunked temp script",
            detail:
              "Large context briefs and compiler diagnostics are written in safe chunks over Sprite WebSockets to avoid shell argument limits.",
          },
          {
            title: "Stream logs & git diffs live",
            detail:
              "Stdout, stderr, file diffs, and token spend stream over WebSocket (`worker:run`, `task:update`) into the Right Inspector.",
          },
        ],
      },
      {
        id: "platform-matrix",
        title: "Supported worker platforms",
        body: "Route independent waves to the best tool for each job—or click Open Antigravity / Open OpenCode to jump into a live private session yourself.",
        table: {
          columns: ["Platform", "Interface", "Strength"],
          rows: [
            ["Claude Code", "Headless CLI", "Deep multi-file refactors & complex architecture"],
            ["OpenCode", "CLI + Web UI", "320+ model routing & live browser workspace"],
            ["Codex", "OpenAI CLI", "Fast test authoring & existing-repo bugfixes"],
            ["Antigravity", "Google Agent", "Full-stack builds, browser QA & multi-step runs"],
            ["Cursor / Hermes / OpenClaw", "CLI / Web UI", "Rapid edits, persistent skills & multi-channel ops"],
          ],
        },
      },
      {
        id: "verify-workers",
        title: "Testing worker dispatch",
        body: "Run the worker verification suite to confirm Sprite exec channels, lock release, and live streaming.",
        codeTabs: [
          {
            label: "Verify CLI",
            language: "bash",
            code: `pnpm workers:verify
pnpm infinite:doctor`,
          },
        ],
      },
    ],
    related: ["Build, Test & Quality Gate", "SQLite State & 48h+ Horizon"],
  },

  "Build, Test & Quality Gate": {
    title: "Build, Test & Quality Gate",
    slug: "quality-gate",
    category: "CORE ARCHITECTURE",
    readingTime: "4 min read",
    badge: "Never-stop loop",
    headline: "Stack-aware compiler/test loops + 26 MB Blood Browser QA",
    summary:
      "Infinite never marks sloppy or broken code as done. Every milestone auto-detects the stack, runs real builds and tests, renders visual checks in Blood Browser, and loops fixes back to the worker until green.",
    sections: [
      {
        id: "stack-auto-detection",
        title: "Auto-detected verification commands",
        body: "The Evidence Collector inspects your repository root and executes native build, typecheck, and test suites automatically.",
        table: {
          columns: ["Detected Stack", "Trigger Files", "Verification Commands"],
          rows: [
            ["Rust", "Cargo.toml, *.rs", "cargo check & cargo test"],
            ["Node / TypeScript", "package.json, tsconfig.json", "Typecheck, build & test scripts"],
            ["Python", "pyproject.toml, requirements.txt, setup.py, *.py", "pytest / syntax & test checks"],
            ["Go", "go.mod, *.go", "go vet & go test"],
            ["Web / HTML", "index.html, *.html", "Blood Browser 1440×900 + 390×844 PNG & overflow check"],
          ],
        },
      },
      {
        id: "blood-browser-qa",
        title: "Blood Browser visual & DOM QA",
        body: "Instead of heavy 400 MB headless Chrome installs, Infinite runs Blood Browser—a 26 MB headless binary inside the Sprite that captures desktop and mobile renders in ~20ms.",
        bullets: [
          "Captures both desktop (1440×900) and mobile (390×844) screenshots and streams them into the Right Inspector.",
          "Detects horizontal DOM overflow, broken layout boxes, and placeholder strings (`TODO`, `FIXME`, `PLACEHOLDER`).",
          "Failed checks feed exact stack traces and DOM diagnostics back into the worker for the next fix attempt.",
        ],
        codeTabs: [
          {
            label: "Install & Verify",
            language: "bash",
            code: `pnpm browser:install
pnpm browser:verify
pnpm quality:verify`,
          },
        ],
      },
      {
        id: "stuck-loop-protection",
        title: "Budget-gated stuck-loop protection",
        body: "Fix loops are never capped at an arbitrary 1–2 tries on complex builds, yet they also cannot burn your budget forever.",
        callout: {
          tone: "warning",
          title: "Automatic escalation on repeated errors",
          body: "If the same compiler or test signature repeats without progress, Infinite records the lesson in Pinecone memory, halts the loop, and escalates with a clean diff + error report instead of wasting spend.",
        },
      },
    ],
    related: ["Multi-Agent Sprite Workers", "Pinecone Editable Memory"],
  },

  "Zero-Key Sprites Connectors": {
    title: "Zero-Key Sprites Connectors",
    slug: "zero-key-connectors",
    category: "CORE ARCHITECTURE",
    readingTime: "3 min read",
    badge: "Security",
    headline: "Zero raw API keys inside the agent sandbox",
    summary:
      "Your Fly.io Sprite runs with a deny-by-default egress policy. Every external API call flows through scoped Zero-Key Connectors on the Control Plane so prompt injection can never steal credentials.",
    sections: [
      {
        id: "connector-manifest",
        title: "Connector manifest (sprite/connectors.json)",
        body: "Five org-level connectors handle all external capabilities from inside `infinite-sprite-01`. Notice that `infinite-fly-deploy` enforces both Approval Firewall sign-off and `autoSnapshotBeforeCall`, and blocks `/v1/apps/*/destroy`.",
        codeTabs: [
          {
            label: "sprite/connectors.json",
            language: "json",
            filename: "sprite/connectors.json",
            code: `{
  "sprite": "infinite-sprite-01",
  "egressPolicy": "deny-by-default",
  "credentialsLocation": "fly-org-connectors-only",
  "gatewayBaseUrl": {
    "sprites_2": "http://sprite.internal/v1/gateway",
    "sprites_1": "https://api.sprites.dev/v1/gateway"
  },
  "connectors": [
    {
      "name": "infinite-fly-deploy",
      "requiresApproval": true,
      "autoSnapshotBeforeCall": true
    },
    { "name": "infinite-gemini-brain", "scope": "PM Brain planner & Quality Gate" },
    { "name": "infinite-box-proof", "scope": "Archive receipts, screenshots & audit logs" },
    { "name": "infinite-pinecone-memory", "scope": "48h task recall & bug-fix lessons" },
    { "name": "infinite-deepgram-voice", "scope": "Voice instructions & approval transcription" }
  ]
}`,
          },
          {
            label: "Sync Commands",
            language: "bash",
            code: `# Push connector definitions to your Fly.io Sprite
pnpm sprite:sync-connectors

# Verify zero raw keys exist in Sprite env
pnpm sprite:verify-connectors`,
          },
        ],
      },
      {
        id: "threat-model",
        title: "Why zero-key isolation matters",
        body: "Autonomous coding agents execute untrusted npm packages, third-party repos, and web pages. Keeping secrets out of the VM eliminates the highest-impact exfiltration vector.",
        bullets: [
          "Running `env` or reading `/proc` inside the Sprite reveals zero provider API keys.",
          "Every outbound connector request is scrubbed, logged, and metered against your task budget.",
          "Revoking a connector cuts Sprite access immediately without rotating keys across VMs.",
        ],
      },
    ],
    related: ["Approval Firewall & RBAC", "Free Fly.io Onboarding"],
  },

  "Approval Firewall & RBAC": {
    title: "Approval Firewall & RBAC",
    slug: "approval-firewall",
    category: "CORE ARCHITECTURE",
    readingTime: "4 min read",
    badge: "Cryptographic lock",
    headline: "Deterministic pauses, SHA-256 command locks, and WorkOS RBAC",
    summary:
      "Before any irreversible action executes—deploy, send, pay, delete, or submit—Infinite snapshots the Sprite, hashes the exact command, and waits for your single-use approval token.",
    sections: [
      {
        id: "how-the-lock-works",
        title: "Cryptographic commandHash & confirmToken",
        body: "Approval is bound to the exact command payload you reviewed. If a worker alters a single flag or tries to replay an old token, the Firewall rejects it with HTTP 409.",
        steps: [
          {
            title: "1. Intercept & snapshot",
            detail:
              "Side-effect classifier catches `deploy`, `send`, `pay`, `delete`, or `submit` and triggers an automatic Fly.io Sprite OS snapshot.",
          },
          {
            title: "2. Lock SHA-256 commandHash",
            detail:
              "Computes a deterministic SHA-256 hash of the exact command + target + estimated cost and mints a TTL-bound single-use `confirmToken`.",
          },
          {
            title: "3. Multi-channel sign-off",
            detail:
              "Delivers the approval card to WebApp, Desktop Tray, Telegram, Slack, and Live Voice. Approving consumes the token and seals a Box Proof Receipt.",
          },
        ],
      },
      {
        id: "spike-holds-and-rbac",
        title: "Cost-spike holds & WorkOS policy modes",
        body: "Even when you choose 'Approve for Task', Infinite enforces continuous spend and role guardrails.",
        table: {
          columns: ["Guardrail", "Trigger", "Action Taken"],
          rows: [
            [">20% Cost Spike Hold", "Actual or projected step cost jumps >20%", "Automatically re-locks Firewall for manual re-approval"],
            ["WorkOS 3-Way Policy", "Allowed / Ask first / Off per action class", "Gated behind authenticated WorkOS RBAC session"],
            ["Reject & Undo", "User clicks Reject on any channel", "Restores pre-action Sprite snapshot in 1 click"],
          ],
        },
        codeTabs: [
          {
            label: "Verify Firewall",
            language: "bash",
            code: `pnpm firewall:verify
pnpm auth:verify-workos`,
          },
        ],
      },
    ],
    related: ["Box Proof Vault", "WorkOS & Agent Identity"],
  },

  "SQLite State & 48h+ Horizon": {
    title: "SQLite State & 48h+ Horizon",
    slug: "sqlite-state-horizon",
    category: "CORE ARCHITECTURE",
    readingTime: "4 min read",
    headline: "Durable SQLite control plane, 60s watchdog, and smart time budgets",
    summary:
      "Built for 48+ hour autonomous runs without babysitting. Tasks, spend ledgers, and approval histories persist in embedded SQLite with crash recovery and a 60-second heartbeat watchdog.",
    sections: [
      {
        id: "persistence-and-recovery",
        title: "Embedded SQLite & crash recovery",
        body: "Infinite uses Node's built-in `node:sqlite` for atomic state persistence with zero external database setup required.",
        bullets: [
          "Persists tasks, step locks, monotonic spend ledgers, and firewall audit trails across restarts.",
          "Crash classifier automatically resumes safe coding/testing steps on boot while holding risky side effects at the Approval Firewall.",
          "60-second heartbeat watchdog detects stalled workers, checks Sprite health, and wakes pending work across multi-day horizons.",
        ],
      },
      {
        id: "budget-and-time-controls",
        title: "Pause-proof budget ledger & Time Windows",
        body: "Combine hard dollar caps with flexible time windows so quick tasks finish in seconds while enterprise builds run for days.",
        table: {
          columns: ["Control", "Options / Thresholds", "Behavior"],
          rows: [
            ["Budget Warning", "80% of cap", "Sends alert to WebApp, Tray, Telegram & Slack"],
            ["Budget Hard Stop", "100% of cap", "Stops all workers immediately, releases locks, archives Box receipt"],
            ["Time Window", "Auto / 1h / 12h / 48h / 48h+", "Live elapsed bar in Goals + 1-click +24h Extend"],
          ],
        },
        codeTabs: [
          {
            label: "Verify Resilience",
            language: "bash",
            code: `pnpm resilience:verify
pnpm --filter @infinite/api exec tsc --noEmit`,
          },
        ],
      },
    ],
    related: ["Multi-Agent Sprite Workers", "Approval Firewall & RBAC"],
  },

  "Box Proof Vault": {
    title: "Box Proof Vault",
    slug: "box-proof-vault",
    category: "INTEGRATIONS",
    readingTime: "3 min read",
    headline: "Immutable signed proof receipts with live token health",
    summary:
      "Every approved action, completed milestone, and emergency budget stop archives a tamper-evident Proof Receipt bundle in Box.",
    sections: [
      {
        id: "receipt-contents",
        title: "What goes inside a Proof Receipt",
        body: "Proof Receipts give teams and auditors a permanent record of exactly what an agent changed, what checks passed, and who approved it.",
        bullets: [
          "Locked command preview and SHA-256 `commandHash` plus approver identity and channel (Web, Desktop, Telegram, Slack, or Voice).",
          "Git diff summary, compiler/test pass output, and Blood Browser desktop/mobile verification screenshots.",
          "Exact step cost and cumulative spend ledger snapshot at the moment of execution.",
        ],
      },
      {
        id: "token-health-and-setup",
        title: "Live token health & Client Credentials auto-refresh",
        body: "Box Developer Tokens expire every 60 minutes. Infinite monitors token health live in Settings and Proof & Budget (`LibraryView`) and supports unattended Client Credentials refresh.",
        codeTabs: [
          {
            label: ".env (Developer Token)",
            language: "bash",
            code: `BOX_ACCESS_TOKEN=your_60min_dev_token
BOX_PROOF_FOLDER_ID=0`,
          },
          {
            label: ".env (Auto-Refresh CCG)",
            language: "bash",
            code: `BOX_CLIENT_ID=your_client_id
BOX_CLIENT_SECRET=your_client_secret
BOX_USER_ID=your_user_id
BOX_ENTERPRISE_ID=your_enterprise_id
BOX_PROOF_FOLDER_ID=0`,
          },
          {
            label: "Verify Box",
            language: "bash",
            code: `pnpm box:verify`,
          },
        ],
      },
    ],
    related: ["Approval Firewall & RBAC", "Pinecone Editable Memory"],
  },

  "Pinecone Editable Memory": {
    title: "Pinecone Editable Memory",
    slug: "pinecone-memory",
    category: "INTEGRATIONS",
    readingTime: "3 min read",
    headline: "Long-horizon semantic memory you can inspect, edit, or delete",
    summary:
      "Infinite stores user preferences, multi-day architectural decisions, and bug-fix lessons in Pinecone serverless (768-dim cosine) through a zero-key connector—with full UI transparency.",
    sections: [
      {
        id: "transparent-memory-ui",
        title: "Zero black-box memory",
        body: "Open Proof, Budget & Memory in the WebApp to inspect every vector stored for your workspace. You stay in complete control.",
        bullets: [
          "Semantic Search: Query stored lessons and preferences by natural language.",
          "Add & Inline Edit: Pin architectural conventions or correct outdated project facts directly in the UI.",
          "1-Click Delete: Permanently remove any memory entry immediately.",
        ],
      },
      {
        id: "how-agents-use-memory",
        title: "Cross-run lesson recall & voice pre-warming",
        body: "Memories are scoped per project and user so fixes discovered on day 1 prevent repeat regressions on day 2.",
        codeTabs: [
          {
            label: ".env Config",
            language: "bash",
            code: `PINECONE_API_KEY=pcsk_...
PINECONE_INDEX=infinite-memory`,
          },
          {
            label: "Verify Memory",
            language: "bash",
            code: `pnpm memory:verify`,
          },
        ],
        callout: {
          tone: "tip",
          title: "Voice session pre-warming",
          body: "When you start a Deepgram Live Call, Infinite pre-warms relevant Pinecone memories in parallel so the voice agent knows your active project context immediately.",
        },
      },
    ],
    related: ["Deepgram Voice & Live Call", "Box Proof Vault"],
  },

  "WorkOS & Agent Identity": {
    title: "WorkOS & Agent Identity",
    slug: "workos-agent-identity",
    category: "INTEGRATIONS",
    readingTime: "3 min read",
    headline: "Enterprise SSO, infinite[bot] GitHub identity & OTP-scrubbed AgentMail",
    summary:
      "Never hand an autonomous agent your personal GitHub PAT or personal inbox. Infinite separates human identity (WorkOS) from scoped bot identities.",
    sections: [
      {
        id: "bot-identity-primitives",
        title: "Dedicated agent identity layers",
        body: "Every external identity granted to a worker is short-lived, least-privilege, and revocable in one click.",
        table: {
          columns: ["Identity Layer", "Scope & Lifetime", "Hard Safety Rule"],
          rows: [
            ["WorkOS SSO & RBAC", "Human operator sessions", "Gates sensitive Firewall policy switches"],
            ["infinite[bot] (GitHub)", "1-hour repo-scoped tokens", "Opens Draft PRs only; self-merge is hard-blocked"],
            ["AgentMail Inbox", "Dedicated agent address", "Auto-scrubs 6-digit OTPs & password-reset links"],
          ],
        },
      },
      {
        id: "verify-identity",
        title: "Configure & verify WorkOS and identity runtime",
        body: "Set your WorkOS credentials in `.env` and run the verification scripts to confirm auth-lock indicators and bot token scoping.",
        codeTabs: [
          {
            label: ".env Config",
            language: "bash",
            code: `WORKOS_API_KEY=sk_...
WORKOS_CLIENT_ID=client_...
WORKOS_REDIRECT_URI=http://localhost:3001/auth/callback
WORKOS_COOKIE_PASSWORD=

# Optional dedicated agent identities
AGENTMAIL_ADDRESS=infinite@agentmail.to
AGENTMAIL_API_KEY=
GITHUB_APP_BOT_HANDLE=infinite[bot]
GITHUB_APP_ID=`,
          },
          {
            label: "Verify CLI",
            language: "bash",
            code: `pnpm auth:verify-workos
pnpm identity:verify`,
          },
        ],
      },
    ],
    related: ["Approval Firewall & RBAC", "Zero-Key Sprites Connectors"],
  },

  "Deepgram Voice & Live Call": {
    title: "Deepgram Voice & Live Call",
    slug: "deepgram-voice",
    category: "INTEGRATIONS",
    readingTime: "3 min read",
    headline: "Talk to Infinite live or approve gates hands-free",
    summary:
      "Powered by Deepgram Nova-3 over WebSockets (/ws/live-call), dictate new goals, ask for live milestone status, or review pending Approval Firewall requests by voice.",
    sections: [
      {
        id: "voice-architecture",
        title: "Low-latency streaming voice pipeline",
        body: "Audio streams over `/ws/live-call` to the Control Plane and through the `infinite-deepgram-voice` zero-key connector.",
        bullets: [
          "Real-time Deepgram Nova-3 transcription with natural spoken status summaries.",
          "Voice approvals enforce the exact same SHA-256 `commandHash` and single-use `confirmToken` checks as the WebApp.",
          "Supports Telegram voice notes in addition to browser Live Call.",
        ],
      },
      {
        id: "voice-setup",
        title: "Enable & test Live Call",
        body: "Add your Deepgram API key to `.env` on the Control Plane and run the voice verification scripts.",
        codeTabs: [
          {
            label: ".env & Verify",
            language: "bash",
            code: `# Add to .env (Control Plane only)
DEEPGRAM_API_KEY=your_deepgram_key

# Run voice & live-call smoke checks
pnpm voice:verify
pnpm voice:live-verify`,
          },
        ],
      },
    ],
    related: ["Telegram & Slack Channels", "Pinecone Editable Memory"],
  },

  "Telegram & Slack Channels": {
    title: "Telegram & Slack Channels",
    slug: "telegram-slack-channels",
    category: "INTEGRATIONS",
    readingTime: "3 min read",
    headline: "Monitor runs and approve Firewall gates from Telegram or Slack",
    summary:
      "Start a build at your desk and approve deployments from your phone. Infinite mirrors live progress without chat spam and validates every tap against the Approval Firewall.",
    sections: [
      {
        id: "channel-capabilities",
        title: "What each channel supports",
        body: "Both channels connect directly to the Control Plane's `channelManager` and share the exact same task state and single-use approval tokens.",
        table: {
          columns: ["Channel", "Progress Updates", "Interactive Controls"],
          rows: [
            ["Telegram Bot", "Single live-edited status message + voice notes", "Approve Once · Approve for Task · Reject & Undo"],
            ["Slack App", "Block Kit progress cards in #launches / #approvals", "Interactive Block Kit approve/reject + 80% budget alerts"],
          ],
        },
      },
      {
        id: "channel-setup",
        title: "Connect bot tokens & verify",
        body: "Add either or both bot tokens in `.env`. Webhooks wire automatically once your Control Plane is reachable over HTTPS.",
        codeTabs: [
          {
            label: ".env Config",
            language: "bash",
            code: `TELEGRAM_BOT_TOKEN=123456:ABC-DEF...
TELEGRAM_CHAT_ID=
SLACK_BOT_TOKEN=xoxb-...
SLACK_SIGNING_SECRET=...
SLACK_CHANNEL_ID=`,
          },
          {
            label: "Verify Channels",
            language: "bash",
            code: `pnpm channels:verify`,
          },
        ],
        callout: {
          tone: "info",
          title: "Zero chat spam by design",
          body: "On Telegram, Infinite edits a single live status message in place rather than flooding your phone with dozens of milestone pings.",
        },
      },
    ],
    related: ["Approval Firewall & RBAC", "Desktop App (Tauri v2)"],
  },
};
