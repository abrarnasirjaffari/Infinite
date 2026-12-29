"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Search } from "lucide-react";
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
      "Desktop App (Tauri v2)",
      "Existing Repos & Local Picker",
      "1-Command Doctor",
    ],
  },
  {
    heading: "CORE ARCHITECTURE",
    items: [
      "Fly.io Sprites & Blood Browser",
      "Sprites Connectors",
      "Approval Firewall & 3-Way Switches",
      "48-Hour Checkpoints & Budget",
    ],
  },
  {
    heading: "INTEGRATIONS",
    items: [
      "Gemini 4 PM Brain",
      "Box Proof Receipts",
      "Pinecone Editable Memory",
      "WorkOS & Agent Identity",
      "Deepgram Voice",
      "Telegram & Slack",
    ],
  },
] as const;

const ON_THIS_PAGE = [
  { id: "clone-start", label: "1. Clone & start" },
  { id: "architecture", label: "2. Four-layer architecture" },
  { id: "desktop-tauri", label: "3. Thin Tauri v2 Desktop" },
  { id: "connectors", label: "4. Zero-key Connectors" },
  { id: "shipped-controls", label: "5. Safety & UI controls" },
] as const;

const DOC_HIGHLIGHTS: Record<
  string,
  { headline: string; intro: string; command: string; note: string }
> = {
  Quickstart: {
    headline: "Run Infinite locally or on Fly.io in 3 minutes.",
    intro:
      "Infinite separates your WebApp, Tauri v2 Desktop shell, and API keys from the persistent Fly.io Sprite. Start the Control Plane, WebApp, Website, and verify all 14 live health checks in minutes.",
    command:
      "pnpm infinite:doctor && pnpm dev:api\npnpm dev:webapp & pnpm dev:website",
    note: "Runs Control Plane (:4000), WebApp (:3001), Website (:3000), and optional Tauri v2 Desktop.",
  },
  "Desktop App (Tauri v2)": {
    headline: "Thin Tauri v2 Desktop App with system tray & OS approval alerts.",
    intro:
      "Located in apps/desktop, the Rust + Tauri v2 shell wraps the live WebApp with a dynamic system tray (status, Open Approval Firewall, Emergency Stop) and native macOS/Windows/Linux Approval Firewall & 80% budget notifications.",
    command:
      "pnpm desktop:check   # Verify Rust + Tauri v2 build\npnpm dev:desktop     # Launch tray + native OS alerts",
    note: "Closing the window keeps the tray alive so Approval Firewall alerts keep arriving.",
  },
  "Existing Repos & Local Picker": {
    headline:
      "Work on both brand-new projects and existing GitHub or local repos.",
    intro:
      "Pick New project, GitHub repo, or Local folder right above the Chat composer. Infinite inspects the stack, arms a pre-edit Fly.io Sprite snapshot, and opens Draft PRs via infinite[bot] with 1-hour repo-scoped tokens.",
    command: "pnpm brain:verify && pnpm identity:verify",
    note: "Self-merge is hard-blocked at the API layer; human approval is required for merges and deploys.",
  },
  "1-Command Doctor": {
    headline: "Verify every live integration in a single command.",
    intro:
      "Run pnpm infinite:doctor (or click Run Doctor in Goals) to check Fly.io Sprite reachability, 4 Zero-Key Connectors, Gemini 4 PM Brain, Blood Browser, Pinecone serverless memory, WorkOS, Box, Deepgram, and PostHog.",
    command: "pnpm infinite:doctor",
    note: "Reports exact pass/fail latency for all 14 subsystems and live Speed Clocks.",
  },
  "Fly.io Sprites & Blood Browser": {
    headline: "Persistent Firecracker Sprites + 26 MB Blood Browser QA.",
    intro:
      "Workers run Claude Code, OpenCode, Codex CLI, and Gemini CLI inside infinite-sprite-01 with zero raw API keys. Blood Browser captures 1440×900 desktop and 390×844 mobile PNGs in ~20ms for the 3-role Quality Gate.",
    command: "pnpm browser:install && pnpm browser:verify",
    note: "26 MB binary (~10× smaller than Chromium), zero raw secrets inside the VM.",
  },
  "Approval Firewall & 3-Way Switches": {
    headline:
      "Cryptographic command locks, >20% spike holds & WorkOS 3-way switches.",
    intro:
      "Every risky action (deploy, send, pay, delete, submit) locks a SHA-256 commandHash with a one-time confirmToken (HTTP 409 on replay/tamper), auto-snapshots the Sprite, and enforces WorkOS Allowed / Ask first / Off tool permissions.",
    command: "pnpm firewall:verify",
    note: "Even Approve for Task grants pause automatically if estimated cost spikes >20%.",
  },
  "Pinecone Editable Memory": {
    headline: "Long-horizon semantic memory you can inspect, edit, or delete.",
    intro:
      "Infinite recalls preferences, 48-hour task context, and Hermes bug-fix lessons from Pinecone (infinite-memory, 768-dim cosine) via a zero-key Fly.io Sprites Connector — with full View, Search, Add, Edit, and Delete in Proof, Budget & Memory.",
    command: "pnpm memory:verify",
    note: "Deepgram Voice also pre-warms Pinecone recall live while you are still speaking.",
  },
};

const LAYERS = [
  {
    name: "WebApp & Tauri v2 Desktop",
    path: "apps/webapp, apps/desktop",
    desc: "Muse.ai chat, CEO/CTO/CFO/CMO role badges, Existing Project picker, Editable Memory UI, Tap-Avatar drawer, and Tauri v2 tray + OS approval alerts.",
  },
  {
    name: "Control Plane & Firewall",
    path: "apps/api",
    desc: "SHA-256 commandHash lock, 1-time confirmToken, WorkOS 3-way tool switches, pause-proof 80%/100% budget cap, and Dedicated Agent Identity.",
  },
  {
    name: "Fly.io Sprite Sandbox",
    path: "sprite/",
    desc: "Persistent Firecracker VM running OpenCode, Claude Code, Codex, Gemini CLI & Blood Browser. Zero raw API keys inside the VM.",
  },
  {
    name: "Proof, Memory & Telemetry",
    path: "Box · Pinecone · PostHog · Deepgram",
    desc: "5-file SHA-256 Box Proof Bundles, editable Pinecone memory, Deepgram Nova-3 voice approval, and PostHog speed/fix-loop metrics.",
  },
] as const;

export default function DocsPage() {
  const [query, setQuery] = useState("");
  const [activeDoc, setActiveDoc] = useState("Quickstart");
  const [activeAnchor, setActiveAnchor] = useState("clone-start");
  const prefersReduced = useReducedMotion();

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SIDEBAR_GROUPS;
    return SIDEBAR_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((item) => item.toLowerCase().includes(q)),
    })).filter((g) => g.items.length > 0);
  }, [query]);

  const doc = DOC_HIGHLIGHTS[activeDoc] ?? DOC_HIGHLIGHTS.Quickstart;

  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#1c1b18]">
      <SiteHeader active="docs" />

      <main className="relative z-0 mx-auto max-w-[1440px]">
        <div className="flex flex-col gap-[44px] px-6 py-[52px] lg:flex-row lg:items-start lg:px-[80px]">
          {/* Left 240px Docs Sidebar */}
          <HeroEntrance
            delay={0.04}
            y={14}
            className="flex w-full shrink-0 flex-col gap-[22px] lg:sticky lg:top-[28px] lg:w-[240px]"
          >
            <label className="flex items-center gap-[8px] rounded-full border border-[#e5e2d9] bg-white px-[13px] py-[9px] transition-colors focus-within:border-[#1c1b18]">
              <Search className="size-[14px] shrink-0 text-[#6b6960]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search docs...  ⌘K"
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
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="flex flex-col gap-[12px]"
              >
                <span className="font-mono text-[11px] font-medium text-[#0064d4]">
                  DOCS &nbsp;/&nbsp; {activeDoc.toUpperCase()}
                </span>
                <h1 className="max-w-[720px] text-[34px] font-normal leading-[1.12] tracking-[-0.024em] text-[#1c1b18] sm:text-[40px]">
                  {doc.headline}
                </h1>
                <p className="max-w-[720px] text-[15.5px] leading-[1.58] text-[#6b6960]">
                  {doc.intro}
                </p>
                {activeDoc !== "Quickstart" && (
                  <div className="mt-1 flex flex-col gap-[8px] rounded-[12px] bg-[#1b1a17] p-[16px] font-mono text-[12px] text-[#f7f6f2]">
                    <pre className="m-0 overflow-x-auto whitespace-pre-wrap">
                      {doc.command}
                    </pre>
                    <span className="font-sans text-[12px] text-[#9b978c]">
                      {doc.note}
                    </span>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>

            {/* 1. Clone & start on your PC */}
            <Reveal y={20}>
              <section
                id="clone-start"
                className="flex flex-col gap-[14px] rounded-[14px] bg-[#efede7] p-[26px]"
              >
                <h2 className="text-[18px] font-medium text-[#1c1b18]">
                  1. Clone &amp; start on your PC
                </h2>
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
                    # Launch Control Plane (:4000), WebApp (:3001) and Website
                    (:3000)
                  </span>
                  <span className="font-medium text-[#f7f6f2]">
                    $ docker compose up --build
                  </span>
                </div>
              </section>
            </Reveal>

            {/* 2. Four-layer architecture */}
            <Reveal y={20}>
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
                      <div className="flex w-[190px] shrink-0 flex-col gap-[2px]">
                        <span className="text-[14px] font-medium text-[#1c1b18]">
                          {layer.name}
                        </span>
                        <span className="font-mono text-[11px] text-[#0064d4]">
                          {layer.path}
                        </span>
                      </div>
                      <p className="max-w-[480px] flex-1 text-[14px] leading-[1.5] text-[#6b6960]">
                        {layer.desc}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </Reveal>

            {/* 3. Thin Tauri v2 Desktop App */}
            <Reveal y={20}>
              <section
                id="desktop-tauri"
                className="flex flex-col gap-[14px] rounded-[14px] border border-[#e5e2d9] bg-white p-[26px]"
              >
                <h2 className="text-[18px] font-medium text-[#1c1b18]">
                  3. Thin Tauri v2 Desktop App (Tray + OS Approval Alerts)
                </h2>
                <p className="text-[14px] leading-[1.55] text-[#6b6960]">
                  The lightweight Rust + Tauri v2 wrapper in{" "}
                  <code className="font-mono text-[12.5px] text-[#1c1b18]">
                    apps/desktop
                  </code>{" "}
                  connects directly to the WebApp, keeps system tray status
                  synced with pending approvals and budget usage, fires native
                  OS Approval Firewall &amp; 80% budget alerts, and exposes a
                  1-click tray Emergency Stop.
                </p>
                <div className="flex flex-col gap-[7px] overflow-x-auto rounded-[10px] bg-[#1b1a17] p-[18px] font-mono text-[12px]">
                  <span className="text-[#8a877e]">
                    # Check Tauri v2 Rust crate &amp; launch thin desktop
                    wrapper
                  </span>
                  <span className="font-medium text-[#f7f6f2]">
                    $ pnpm desktop:check &amp;&amp; pnpm dev:desktop
                  </span>
                </div>
              </section>
            </Reveal>

            {/* 4. Zero-trust Sprites Connectors config */}
            <Reveal y={20}>
              <section
                id="connectors"
                className="flex flex-col gap-[14px] rounded-[14px] bg-[#efede7] p-[26px]"
              >
                <h2 className="text-[18px] font-medium text-[#1c1b18]">
                  4. Zero-trust Sprites Connectors config
                  (sprite/connectors.json)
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

            {/* 5. Shipped UI & Safety Controls */}
            <Reveal y={20}>
              <section
                id="shipped-controls"
                className="flex flex-col gap-[12px] rounded-[14px] border border-[#e5e2d9] bg-white p-[26px]"
              >
                <h2 className="text-[18px] font-medium text-[#1c1b18]">
                  5. Shipped WebApp Controls &amp; Guardrails
                </h2>
                <ul className="grid grid-cols-1 gap-[10px] text-[13.5px] leading-[1.5] text-[#6b6960] sm:grid-cols-2">
                  <li>
                    <strong className="text-[#1c1b18]">
                      CEO/CTO/CFO/CMO Badges:
                    </strong>{" "}
                    Color-coded executive roles across Chat, Goals &amp;
                    Inspector.
                  </li>
                  <li>
                    <strong className="text-[#1c1b18]">
                      Existing Project Picker:
                    </strong>{" "}
                    Inspect GitHub repos or local folders with pre-edit Sprite
                    snapshots.
                  </li>
                  <li>
                    <strong className="text-[#1c1b18]">
                      Editable Pinecone Memory:
                    </strong>{" "}
                    View, search by meaning, add, edit, or delete 48h memories.
                  </li>
                  <li>
                    <strong className="text-[#1c1b18]">
                      Tap-Avatar &amp; 3-Way Switches:
                    </strong>{" "}
                    Allowed / Ask first / Off switches + PostHog KPIs + OTP
                    filter.
                  </li>
                  <li>
                    <strong className="text-[#1c1b18]">
                      80% / 100% Budget Warnings:
                    </strong>{" "}
                    Amber warning banner at 80% + verified 0-worker hard stop at
                    100%.
                  </li>
                  <li>
                    <strong className="text-[#1c1b18]">
                      Starter Ideas &amp; Esc Esc:
                    </strong>{" "}
                    1-click goal starters + ~1ms $0 instant Stop/Pause/Undo.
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
