"use client";

import { useEffect, useState } from "react";
import {
  ArrowUp,
  CheckCircle2,
  Clock,
  Folder,
  MessageCircle,
  Mic,
  PanelRight,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Shield,
  Sparkles,
} from "lucide-react";
import { LogoOrb } from "./LogoOrb";

type SceneIndex = 0 | 1 | 2 | 3 | 4 | 5;

const SCENES: Array<{
  id: SceneIndex;
  label: string;
  durationMs: number;
  budget: string;
  budgetPct: number;
  headerStatus: string;
  sidebarStatus: string;
}> = [
  {
    id: 0,
    label: "1. Goal",
    durationMs: 1800,
    budget: "$0.14 / $15",
    budgetPct: 6,
    headerStatus: "Planning on Fly.io Sprite...",
    sidebarStatus: "Planning 4 pages",
  },
  {
    id: 1,
    label: "2. Build",
    durationMs: 2000,
    budget: "$3.40 / $15",
    budgetPct: 26,
    headerStatus: "Building Home, Pricing, Docs & Contact",
    sidebarStatus: "Building on Sprite",
  },
  {
    id: 2,
    label: "3. Quality Fix",
    durationMs: 2100,
    budget: "$5.84 / $15",
    budgetPct: 40,
    headerStatus: "Quality Gate fixed Pricing automatically",
    sidebarStatus: "14 / 14 checks passed",
  },
  {
    id: 3,
    label: "4. Preview",
    durationMs: 1800,
    budget: "$6.82 / $15",
    budgetPct: 46,
    headerStatus: "Verified mobile & desktop layouts",
    sidebarStatus: "Preview ready",
  },
  {
    id: 4,
    label: "5. Firewall",
    durationMs: 2600,
    budget: "$6.82 / $15",
    budgetPct: 46,
    headerStatus: "Waiting for your approval",
    sidebarStatus: "Ready to publish",
  },
  {
    id: 5,
    label: "6. Proof",
    durationMs: 3400,
    budget: "$7.00 / $15",
    budgetPct: 48,
    headerStatus: "Published live · Box receipt archived",
    sidebarStatus: "Published · $7.00",
  },
];

export function HeroAppWalkthrough() {
  const [scene, setScene] = useState<SceneIndex>(4);
  const [playing, setPlaying] = useState(true);
  const [manualOverride, setManualOverride] = useState<
    null | "approved" | "undone"
  >(null);
  const [previewHighlighted, setPreviewHighlighted] = useState(false);

  // Start smoothly from Scene 0 on mount and cycle cleanly through all 6 scenes
  useEffect(() => {
    setScene(0);
  }, []);

  useEffect(() => {
    if (!playing || manualOverride !== null) return;
    const current = SCENES[scene];
    const timer = window.setTimeout(() => {
      setScene((prev) => ((prev + 1) % SCENES.length) as SceneIndex);
    }, current.durationMs);
    return () => window.clearTimeout(timer);
  }, [scene, playing, manualOverride]);

  const effectiveScene: SceneIndex =
    manualOverride === "approved"
      ? 5
      : manualOverride === "undone"
        ? 4
        : scene;

  const meta = SCENES[effectiveScene];
  const isApproved =
    manualOverride === "approved" ||
    (manualOverride === null && effectiveScene === 5);
  const isUndone = manualOverride === "undone";

  function handleSelectScene(idx: SceneIndex) {
    setManualOverride(null);
    setScene(idx);
  }

  function handleApprove() {
    setPlaying(false);
    setManualOverride("approved");
  }

  function handleUndo() {
    setPlaying(false);
    setManualOverride("undone");
  }

  function handleReplay() {
    setManualOverride(null);
    setScene(0);
    setPlaying(true);
  }

  return (
    <div className="relative flex w-full flex-col items-center justify-center overflow-hidden rounded-[16px] px-4 pb-16 pt-6 sm:px-8 sm:pb-16 sm:pt-10 lg:min-h-[720px] lg:px-[56px] lg:pb-[64px] lg:pt-[44px]">
      {/* High-res painting backdrop */}
      <img
        alt="Alpine lake painting backdrop"
        src="/assets/295b33304f8e2442.png"
        className="pointer-events-none absolute inset-0 size-full object-cover"
      />
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/[0.04] via-transparent to-black/[0.16]"
        aria-hidden="true"
      />

      {/* Crisp Centered Muse.ai Desktop App Window — zero clipping at any viewport */}
      <div className="relative z-10 flex w-full max-w-[1140px] flex-col overflow-hidden rounded-[16px] border border-white/80 bg-[#fcfcfc] font-[family-name:var(--font-inter)] shadow-[0_32px_70px_-14px_rgba(20,20,18,0.42),0_0_0_1px_rgba(20,20,18,0.08)] lg:h-[612px] lg:flex-row">
        {/* 58px Dock */}
        <div className="hidden h-full w-[58px] shrink-0 flex-col items-center justify-between border-r border-[#eaecef] bg-[#fcfcfc] py-[18px] sm:flex">
          <LogoOrb size={30} />
          <div className="flex flex-col items-center gap-[12px]">
            <div className="flex size-[36px] items-center justify-center rounded-[11px] bg-[#ebf4ff] text-[#0064d4]">
              <MessageCircle className="size-[17px]" strokeWidth={1.8} />
            </div>
            <div className="flex size-[36px] items-center justify-center rounded-[11px] text-[#65686d]">
              <CheckCircle2 className="size-[17px]" strokeWidth={1.8} />
            </div>
            <div className="relative size-[36px] shrink-0">
              <img
                alt="Approvals"
                src="/assets/83c373107234763b.svg"
                width={36}
                height={36}
                className="block size-full"
              />
            </div>
            <div className="flex size-[36px] items-center justify-center rounded-[11px] text-[#65686d]">
              <Folder className="size-[17px]" strokeWidth={1.8} />
            </div>
          </div>
          <div className="flex size-[36px] items-center justify-center rounded-[11px] text-[#65686d]">
            <Settings className="size-[17px]" strokeWidth={1.8} />
          </div>
        </div>

        {/* 222px Chats Sidebar */}
        <div className="hidden h-full w-[222px] shrink-0 flex-col gap-[10px] border-r border-[#eaecef] bg-[#f3f4f5] p-[14px] md:flex">
          <div className="flex items-center justify-between px-[2px]">
            <span className="text-[16px] font-semibold tracking-[-0.01em] text-[#111112]">
              Chats
            </span>
            <span className="flex size-[28px] items-center justify-center rounded-full border border-[#eaecef] bg-white text-[#111112]">
              <Plus className="size-[14px]" />
            </span>
          </div>

          <div className="flex items-center gap-[9px] rounded-[12px] border border-[#eaecef] bg-white p-[9px] shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <LogoOrb size={30} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-[#111112]">
                  Infinite
                </span>
                <span
                  className={`size-[7px] rounded-full transition-colors duration-300 ${
                    isApproved
                      ? "bg-[#16803c]"
                      : isUndone
                        ? "bg-[#c01f37]"
                        : "bg-[#0064d4]"
                  }`}
                />
              </div>
              <div
                className={`truncate text-[11px] font-medium transition-colors duration-300 ${
                  isApproved
                    ? "text-[#16803c]"
                    : isUndone
                      ? "text-[#c01f37]"
                      : "text-[#0064d4]"
                }`}
              >
                {isUndone ? "Restored Snapshot #14" : meta.sidebarStatus}
              </div>
            </div>
          </div>

          <div className="pt-1 text-[11px] font-medium text-[#65686d]">
            Side chats
          </div>

          {[
            {
              title: "Startup website",
              sub: isApproved
                ? "Live · $7.00"
                : effectiveScene >= 3
                  ? "Ready · $6.82"
                  : `Working · ${meta.budget.split(" /")[0]}`,
              active: true,
            },
            { title: "Competitor pricing", sub: "Saved in Box", active: false },
            { title: "Launch post", sub: "Draft in Slack", active: false },
            { title: "Checkout audit", sub: "2 links fixed", active: false },
          ].map((chat) => (
            <div
              key={chat.title}
              className={`flex flex-col gap-[2px] rounded-[10px] px-[10px] py-[8px] transition-colors ${
                chat.active ? "bg-[#e7e9ec]" : ""
              }`}
            >
              <div
                className={`text-[12.5px] text-[#111112] ${
                  chat.active ? "font-semibold" : "font-medium"
                }`}
              >
                {chat.title}
              </div>
              <div className="text-[11px] text-[#65686d]">{chat.sub}</div>
            </div>
          ))}
        </div>

        {/* Center Chat Stream */}
        <div className="flex min-w-0 flex-1 flex-col bg-[#fcfcfc]">
          <div className="flex items-center justify-between border-b border-[#eaecef] px-[20px] py-[11px]">
            <div className="flex items-center gap-[9px]">
              <LogoOrb size={28} />
              <div>
                <div className="text-[13.5px] font-semibold text-[#111112]">
                  Infinite
                </div>
                <div className="flex items-center gap-[6px] text-[11px] text-[#65686d]">
                  <span
                    className={`size-[6.5px] rounded-full transition-colors duration-300 ${
                      isApproved
                        ? "bg-[#16803c]"
                        : isUndone
                          ? "bg-[#c01f37]"
                          : "bg-[#0064d4]"
                    }`}
                  />
                  <span>
                    {isUndone
                      ? "Rolled back cleanly to Snapshot #14"
                      : meta.headerStatus}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-[6px]">
              <span className="flex size-[28px] items-center justify-center rounded-full bg-[#f3f4f5] text-[#111112]">
                <Mic className="size-[13px]" />
              </span>
              <span className="flex size-[28px] items-center justify-center rounded-full bg-[#f3f4f5] text-[#111112]">
                <PanelRight className="size-[13px]" />
              </span>
            </div>
          </div>

          {/* Smooth Choreographed Message Stream */}
          <div className="flex flex-1 flex-col gap-[10px] overflow-hidden px-4 py-[15px] sm:px-[24px]">
            {/* Step 0: User Prompt */}
            <div className="flex justify-end">
              <div className="max-w-[400px] rounded-[18px] rounded-br-[5px] bg-[#cbe5ff] px-[14px] py-[9.5px] text-[12.5px] leading-[1.45] text-[#111112] transition-all duration-500">
                Build my startup website like Stripe — Home, Pricing with annual
                toggle, Docs &amp; Contact. Cap at $15 and ask before
                publishing.
              </div>
            </div>

            {/* Live Typing Indicator (Scene 0 only) */}
            {effectiveScene === 0 && (
              <div className="inline-flex w-fit items-center gap-2 rounded-[18px] rounded-bl-[5px] bg-[#e9eaeb] px-[14px] py-[10px] text-[12px] text-[#65686d]">
                <Sparkles className="size-[13px] text-[#0064d4]" />
                <span>Planning 4 pages on Fly.io Sprite</span>
                <span className="inline-flex gap-1">
                  <span className="size-1.5 animate-bounce rounded-full bg-[#65686d] [animation-delay:0ms]" />
                  <span className="size-1.5 animate-bounce rounded-full bg-[#65686d] [animation-delay:140ms]" />
                  <span className="size-1.5 animate-bounce rounded-full bg-[#65686d] [animation-delay:280ms]" />
                </span>
              </div>
            )}

            {/* Step 1: Agent Plan Reply */}
            <div
              className={`max-w-[424px] rounded-[18px] rounded-bl-[5px] bg-[#e9eaeb] px-[14px] py-[9.5px] text-[12.5px] leading-[1.45] text-[#111112] transition-all duration-500 ease-out ${
                effectiveScene >= 1
                  ? "translate-y-0 opacity-100"
                  : "pointer-events-none hidden translate-y-3 opacity-0"
              }`}
            >
              On it. I&apos;ll plan all four pages, build on your Fly.io Sprite,
              and check phone + desktop layouts before asking to publish.
            </div>

            {/* Step 2: Quality Gate Auto-Fix */}
            <div
              className={`max-w-[424px] rounded-[18px] rounded-bl-[5px] bg-[#e9eaeb] px-[14px] py-[9.5px] text-[12.5px] leading-[1.45] text-[#111112] transition-all duration-500 ease-out ${
                effectiveScene >= 2
                  ? "translate-y-0 opacity-100"
                  : "pointer-events-none hidden translate-y-3 opacity-0"
              }`}
            >
              Caught a missing annual toggle and tight mobile layout on Pricing
              — rebuilt it automatically. All 14 checks pass now.
            </div>

            {/* Step 3: Preview Artifact Card */}
            <div
              className={`flex items-center justify-between gap-3 rounded-[16px] border bg-white py-[10px] pl-[11px] pr-[14px] transition-all duration-500 ease-out ${
                previewHighlighted
                  ? "border-[#0064d4] shadow-[0_6px_18px_rgba(0,100,212,0.12)]"
                  : "border-[#eaecef] shadow-[0_2px_8px_rgba(0,0,0,0.03)]"
              } ${
                effectiveScene >= 3
                  ? "translate-y-0 opacity-100"
                  : "pointer-events-none hidden translate-y-3 opacity-0"
              }`}
            >
              <div className="flex min-w-0 items-center gap-[10px]">
                <div className="flex h-[48px] w-[76px] shrink-0 flex-col justify-between rounded-[9px] border border-[#e2e4e8] bg-white p-[6px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[8px] font-semibold text-[#111112]">
                      Acme
                    </span>
                    <span className="rounded-sm bg-[#ebf4ff] px-1 text-[6.5px] font-semibold text-[#0064d4]">
                      Annual
                    </span>
                  </div>
                  <div className="flex gap-[3px]">
                    {["$0", "$39", "Pro"].map((t) => (
                      <span
                        key={t}
                        className="flex-1 rounded-[3px] bg-[#f3f4f5] py-[2.5px] text-center text-[7px] font-semibold text-[#111112]"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-semibold text-[#111112]">
                      Acme Cloud
                    </span>
                    <span className="rounded-full bg-[#ecfdf3] px-1.5 py-0.5 text-[10px] font-semibold text-[#16803c]">
                      14/14
                    </span>
                  </div>
                  <div className="truncate text-[11.5px] text-[#65686d]">
                    4 pages verified · Mobile &amp; desktop ready
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewHighlighted((v) => !v)}
                className="shrink-0 cursor-pointer rounded-full bg-[#f3f4f5] px-[12px] py-[6px] text-[11.5px] font-medium text-[#111112] transition-colors hover:bg-[#e7e9ec]"
              >
                {previewHighlighted ? "Verified ✓" : "Preview"}
              </button>
            </div>

            {/* Step 4 & 5: Approval Firewall Card -> Live Proof Payoff */}
            <div
              className={`flex flex-col gap-[10px] rounded-[18px] border bg-white p-[14px] transition-all duration-500 ease-out ${
                isApproved
                  ? "border-[#bbf7d0] shadow-[0_8px_24px_rgba(22,128,60,0.08)]"
                  : "border-[#eaecef] shadow-[0_8px_22px_rgba(0,0,0,0.06)]"
              } ${
                effectiveScene >= 4
                  ? "translate-y-0 opacity-100"
                  : "pointer-events-none hidden translate-y-3 opacity-0"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-[6px]">
                  {isApproved ? (
                    <CheckCircle2 className="size-[15px] text-[#16803c]" />
                  ) : (
                    <Shield className="size-[15px] text-[#0064d4]" />
                  )}
                  <span className="text-[13.5px] font-semibold text-[#111112]">
                    {isApproved
                      ? "Published live to acme-cloud.fly.dev"
                      : "Publish to acme-cloud.fly.dev?"}
                  </span>
                </div>
                <span
                  className={`text-[11px] font-medium ${
                    isApproved ? "text-[#16803c]" : "text-[#0064d4]"
                  }`}
                >
                  {isApproved ? "Box Proof #0042 saved" : "Snapshot #14 saved"}
                </span>
              </div>

              {isApproved ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-[#ecfdf3] px-[12px] py-[9px] text-[12px] font-medium text-[#16803c]">
                  <span>
                    Published via Fly.io Sprites Connector · 0 raw keys in VM ·
                    $7.00 / $15
                  </span>
                  <button
                    type="button"
                    onClick={handleReplay}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111112] shadow-2xs hover:bg-[#f3f4f5]"
                  >
                    <RotateCcw className="size-3" />
                    Replay
                  </button>
                </div>
              ) : isUndone ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-[#fef2f2] px-[12px] py-[9px] text-[12px] font-medium text-[#c01f37]">
                  <span>
                    Blocked &amp; rolled back to OS Snapshot #14 — zero changes
                    published
                  </span>
                  <button
                    type="button"
                    onClick={handleReplay}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111112] shadow-2xs hover:bg-[#f3f4f5]"
                  >
                    <RotateCcw className="size-3" />
                    Replay
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-[8px]">
                  <button
                    type="button"
                    onClick={handleApprove}
                    className="cursor-pointer rounded-full bg-[#0064d4] px-[18px] py-[8px] text-[12.5px] font-semibold text-white ring-2 ring-[#0064d4]/25 ring-offset-1 transition-all hover:bg-[#0055b8]"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={handleUndo}
                    className="cursor-pointer rounded-full bg-[#f3f4f5] px-[16px] py-[8px] text-[12.5px] font-medium text-[#c01f37] transition-colors hover:bg-[#eaecef]"
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={handleApprove}
                    className="inline-flex cursor-pointer items-center gap-[5px] rounded-full bg-[#f3f4f5] px-[14px] py-[8px] text-[12.5px] font-medium text-[#111112] transition-colors hover:bg-[#eaecef]"
                  >
                    <Mic className="size-[13px]" />
                    Voice
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Composer */}
          <div className="px-4 pb-[14px] pt-[2px] sm:px-[24px]">
            <div className="flex h-[44px] items-center justify-between rounded-full border border-[#eaecef] bg-[#f3f4f5] px-[10px]">
              <div className="flex items-center gap-[9px]">
                <span className="flex size-[28px] items-center justify-center rounded-full border border-[#eaecef] bg-white text-[#111112]">
                  <Plus className="size-[14px]" />
                </span>
                <span className="text-[13px] text-[#65686d]">
                  Message Infinite...
                </span>
              </div>
              <div className="flex items-center gap-[6px]">
                <span className="rounded-full border border-[#eaecef] bg-white px-2.5 py-1 text-[11px] font-medium text-[#65686d]">
                  $15
                </span>
                <span className="flex size-[28px] items-center justify-center rounded-full border border-[#eaecef] bg-white text-[#111112]">
                  <Mic className="size-[13px]" />
                </span>
                <span className="flex size-[28px] items-center justify-center rounded-full bg-[#0064d4] text-white">
                  <ArrowUp className="size-[14px]" />
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 252px Right Inspector — synced live to walkthrough scene */}
        <div className="hidden h-full w-[252px] shrink-0 flex-col gap-[18px] border-l border-[#eaecef] bg-[#fcfcfc] p-[18px] lg:flex">
          <div className="flex flex-col gap-[8px]">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[#111112]">
                Budget
              </span>
              <span className="font-mono text-[11.5px] font-medium text-[#65686d]">
                {meta.budget}
              </span>
            </div>
            <div className="h-[6px] w-full overflow-hidden rounded-full bg-[#f3f4f5]">
              <div
                className="h-[6px] rounded-full bg-[#0064d4] transition-all duration-700 ease-out"
                style={{ width: `${meta.budgetPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-[9px]">
            <span className="text-[13px] font-semibold text-[#111112]">
              Progress
            </span>
            {[
              {
                label: "Plan 4 pages",
                state: effectiveScene >= 1 ? "done" : "active",
              },
              {
                label: "Build Home & Docs",
                state: effectiveScene >= 1 ? "done" : "clock",
              },
              {
                label: "Auto-fix Pricing",
                state: effectiveScene >= 2 ? "done" : "clock",
              },
              {
                label: "Approve publish",
                state: isApproved
                  ? "done"
                  : effectiveScene >= 4
                    ? "shield"
                    : "clock",
              },
              {
                label: "Box Proof Receipt",
                state: isApproved ? "done" : "clock",
              },
            ].map((step) => (
              <div key={step.label} className="flex items-center gap-[8px]">
                {step.state === "done" ? (
                  <CheckCircle2 className="size-[15px] shrink-0 text-[#16803c]" />
                ) : step.state === "shield" ? (
                  <Shield className="size-[15px] shrink-0 text-[#0064d4]" />
                ) : step.state === "active" ? (
                  <span className="size-[15px] shrink-0 rounded-full border-2 border-[#0064d4] border-t-transparent animate-spin" />
                ) : (
                  <Clock className="size-[15px] shrink-0 text-[#65686d]" />
                )}
                <span
                  className={`text-[12.5px] transition-colors ${
                    step.state === "shield" || step.state === "active"
                      ? "font-semibold text-[#111112]"
                      : step.state === "clock"
                        ? "text-[#65686d]"
                        : "text-[#111112]"
                  }`}
                >
                  {step.label}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-[6px]">
            <span className="text-[13px] font-semibold text-[#111112]">
              Workspace
            </span>
            {[
              ["Computer", "Fly.io Sprite"],
              ["Restore", "Snapshot #14"],
              ["Proof", isApproved ? "Box #0042 ✓" : "Box Vault"],
              ["Channels", "Telegram · Slack"],
            ].map(([k, v]) => (
              <div
                key={k}
                className="flex items-center justify-between py-[2px] text-[12px]"
              >
                <span className="text-[#65686d]">{k}</span>
                <span
                  className={`font-medium ${
                    v.includes("✓") ? "text-[#16803c]" : "text-[#111112]"
                  }`}
                >
                  {v}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Video Scrubber Bar — floating cleanly at bottom of painting frame */}
      <div className="relative z-10 mt-4 flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-white/25 bg-[#1c1b18]/80 px-2.5 py-1.5 text-white shadow-lg backdrop-blur-md lg:absolute lg:bottom-[14px] lg:mt-0">
        <button
          type="button"
          onClick={() => {
            if (manualOverride !== null) {
              handleReplay();
            } else {
              setPlaying((p) => !p);
            }
          }}
          aria-label={playing && manualOverride === null ? "Pause demo" : "Play demo"}
          className="flex size-7 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
        >
          {playing && manualOverride === null ? (
            <Pause className="size-3.5" />
          ) : (
            <Play className="size-3.5 translate-x-[0.5px]" />
          )}
        </button>

        {SCENES.map((s) => {
          const isCurrent = s.id === effectiveScene;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => handleSelectScene(s.id)}
              className={`cursor-pointer rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-all ${
                isCurrent
                  ? "bg-white text-[#1c1b18] shadow-xs"
                  : "text-white/80 hover:bg-white/15 hover:text-white"
              }`}
            >
              {s.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
