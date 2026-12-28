"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

const SIDEBAR_GROUPS = [
  {
    heading: "GETTING STARTED",
    items: ["Quickstart", "Self-Host on PC", "Deploy on Fly.io", "Desktop App"],
  },
  {
    heading: "CORE ARCHITECTURE",
    items: [
      "Fly.io Sprites",
      "Sprites Connectors",
      "Approval Firewall",
      "48-Hour Checkpoints",
    ],
  },
  {
    heading: "INTEGRATIONS",
    items: [
      "Google Gemini",
      "Box Proof Receipts",
      "Pinecone Memory",
      "WorkOS Auth",
      "Deepgram Voice",
      "Telegram & Slack",
    ],
  },
] as const;

const ON_THIS_PAGE = [
  { id: "clone-start", label: "1. Clone & start" },
  { id: "architecture", label: "2. Four-layer architecture" },
  { id: "connectors", label: "3. Sprites Connectors" },
  { id: "approval-policy", label: "Approval policy" },
  { id: "channels", label: "Telegram & Slack setup" },
] as const;

const LAYERS = [
  {
    name: "WebApp & Desktop",
    path: "apps/webapp, apps/desktop",
    desc: "Muse.ai-style chat, live previews, Approval Firewall cards & OS tray alerts.",
  },
  {
    name: "Control Plane & Firewall",
    path: "apps/api",
    desc: "Intercepts deploy/send/pay/delete, holds secrets, enforces hard budget cap.",
  },
  {
    name: "Fly.io Sprite Sandbox",
    path: "sprite/",
    desc: "Persistent Firecracker VM running OpenCode, Claude Code & Gemini. Zero raw keys.",
  },
  {
    name: "Proof, Memory & Auth",
    path: "Box · Pinecone · WorkOS",
    desc: "Immutable Proof Receipts in Box, 48h memory in Pinecone, identity via WorkOS.",
  },
] as const;

export default function DocsPage() {
  const [query, setQuery] = useState("");
  const [activeDoc, setActiveDoc] = useState("Quickstart");
  const [activeAnchor, setActiveAnchor] = useState("clone-start");

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SIDEBAR_GROUPS;
    return SIDEBAR_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((item) => item.toLowerCase().includes(q)),
    })).filter((g) => g.items.length > 0);
  }, [query]);

  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#1c1b18]">
      <SiteHeader active="docs" />

      <main className="mx-auto max-w-[1440px]">
        <div className="flex flex-col gap-[44px] px-6 py-[52px] lg:flex-row lg:items-start lg:px-[80px]">
          {/* Left 240px Docs Sidebar */}
          <aside className="flex w-full shrink-0 flex-col gap-[22px] lg:sticky lg:top-[96px] lg:w-[240px]">
            <label className="flex items-center gap-[8px] rounded-full border border-[#e5e2d9] bg-white px-[13px] py-[9px]">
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
                      className={`w-full cursor-pointer rounded-[8px] px-[10px] py-[6px] text-left text-[13.5px] transition-colors ${
                        isSelected
                          ? "bg-[#efede7] font-medium text-[#1c1b18]"
                          : "font-normal text-[#6b6960] hover:bg-[#efede7]/60 hover:text-[#1c1b18]"
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            ))}
          </aside>

          {/* Center Content */}
          <article className="flex min-w-0 flex-1 flex-col gap-[28px]">
            <div className="flex flex-col gap-[12px]">
              <span className="font-mono text-[11px] font-medium text-[#0064d4]">
                GETTING STARTED &nbsp;/&nbsp; {activeDoc.toUpperCase()}
              </span>
              <h1 className="max-w-[700px] text-[34px] font-normal leading-[1.12] tracking-[-0.024em] text-[#1c1b18] sm:text-[40px]">
                Run Infinite locally or on Fly.io in 3 minutes.
              </h1>
              <p className="max-w-[700px] text-[15.5px] leading-[1.58] text-[#6b6960]">
                Infinite separates your user interface and API keys from the
                agent&apos;s execution environment. Start the Web App, Approval
                Firewall API, and persistent Fly.io Sprite with three commands.
              </p>
            </div>

            {/* 1. Clone & start on your PC */}
            <section
              id="clone-start"
              className="flex flex-col gap-[14px] rounded-[14px] bg-[#efede7] p-[26px]"
            >
              <h2 className="text-[18px] font-medium text-[#1c1b18]">
                1. Clone &amp; start on your PC
              </h2>
              <div className="flex flex-col gap-[7px] overflow-x-auto rounded-[10px] bg-[#1b1a17] p-[18px] font-mono text-[12px]">
                <span className="text-[#8a877e]">
                  # Clone repository and configure secrets (kept outside Sprite)
                </span>
                <span className="font-medium text-[#f7f6f2]">
                  $ git clone https://github.com/abrarnasirjaffari/Infinite.git
                  &amp;&amp; cd Infinite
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

            {/* 2. Four-layer architecture */}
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
                    className={`flex flex-col justify-between gap-2 py-[12px] sm:flex-row sm:items-start ${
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

            {/* 3. Zero-trust Sprites Connectors config */}
            <section
              id="connectors"
              className="flex flex-col gap-[14px] rounded-[14px] bg-[#efede7] p-[26px]"
            >
              <h2 className="text-[18px] font-medium text-[#1c1b18]">
                3. Zero-trust Sprites Connectors config (sprite/connectors.json)
              </h2>
              <pre className="m-0 overflow-x-auto rounded-[10px] bg-[#1b1a17] p-[18px] font-mono text-[12px] leading-[1.7] text-[#f7f6f2]">
                <code>
                  {`{\n  "egressPolicy": "deny-by-default",\n  "credentialsLocation": "control-plane-only",\n  "connectors": [\n`}
                  <span className="text-[#60a5fa]">
                    {`    { "name": "fly-deploy-token", "requiresApproval": true, "autoSnapshot": true },\n`}
                  </span>
                  {`    { "name": "box-proof-vault", "scope": "proof-receipts:write" }\n  ]\n}`}
                </code>
              </pre>
            </section>
          </article>

          {/* Right 190px Table of Contents */}
          <aside className="hidden w-[190px] shrink-0 flex-col gap-[10px] lg:sticky lg:top-[96px] lg:flex">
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

      <SiteFooter />
    </div>
  );
}
