"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Folder,
  Hash,
  KeyRound,
  Lock,
  MessageCircle,
  Mic,
  Moon,
  MoreVertical,
  Paperclip,
  Play,
  RotateCcw,
  Search,
  SendHorizontal,
  Settings,
  Shield,
  Smile,
  Users,
} from "lucide-react";
import { LogoOrb } from "./LogoOrb";

type ChannelTab = "webapp" | "telegram" | "slack";
type DecisionState = "pending" | "approved_once" | "approved_task" | "undone";

const CHANNEL_TABS: Array<{ id: ChannelTab; label: string; caption: string }> =
  [
    {
      id: "webapp",
      label: "WebApp",
      caption: "Full command center + native desktop tray alerts.",
    },
    {
      id: "telegram",
      label: "Telegram",
      caption: "Voice notes, 1 live-edited message, 1-tap phone approvals.",
    },
    {
      id: "slack",
      label: "Slack",
      caption: "Live progress cards and Block Kit sign-off in #launches.",
    },
  ];

const VOICE_WAVEFORM = [
  4, 9, 6, 13, 10, 16, 11, 7, 15, 12, 8, 14, 16, 9, 6, 11, 13, 7, 10, 5, 8, 12,
  6, 4,
];

export function ChannelsShowcase() {
  const [active, setActive] = useState<ChannelTab>("webapp");
  const [decision, setDecision] = useState<Record<ChannelTab, DecisionState>>({
    webapp: "pending",
    telegram: "pending",
    slack: "pending",
  });
  const prefersReduced = useReducedMotion();

  const currentDecision = decision[active];
  const currentTab =
    CHANNEL_TABS.find((t) => t.id === active) ?? CHANNEL_TABS[0];

  function setChannelDecision(state: DecisionState) {
    setDecision((prev) => ({ ...prev, [active]: state }));
  }

  return (
    <section className="px-4 py-8 sm:px-6 lg:px-20">
      <div className="flex flex-col items-center gap-6 rounded-[14px] bg-[#efede7] p-4 sm:gap-8 sm:p-6 lg:flex-row lg:p-7">
        {/* Left Minimal Editorial Column */}
        <div className="flex w-full shrink-0 flex-col items-start gap-5 lg:w-[350px] lg:pl-4">
          <h2 className="text-[26px] font-medium leading-[1.18] tracking-[-0.02em] text-[#1c1b18] sm:text-[30px]">
            WebApp, Telegram &amp; Slack.
          </h2>
          <p className="text-[15px] leading-[1.55] text-[#6b6960]">
            Start a goal at your desk and approve from your phone. One agent,
            one memory, zero chat spam.
          </p>

          {/* Clean Capsule Channel Switcher with Spring Sliding Pill */}
          <div
            role="tablist"
            aria-label="Choose channel"
            className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-full border border-[#dedbd0] bg-[#e5e2d9]/70 p-1"
          >
            {CHANNEL_TABS.map((tab) => {
              const selected = tab.id === active;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActive(tab.id)}
                  className={`relative cursor-pointer rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-colors sm:px-4 sm:text-[13px] ${
                    selected
                      ? "text-[#1c1b18]"
                      : "text-[#6b6960] hover:text-[#1c1b18]"
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="channel-tab-pill"
                      transition={
                        prefersReduced
                          ? { duration: 0 }
                          : { type: "spring", stiffness: 460, damping: 34 }
                      }
                      className="absolute inset-0 rounded-full bg-white shadow-[0_1px_3px_rgba(24,23,20,0.1)]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait">
            <motion.p
              key={currentTab.id}
              initial={prefersReduced ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className="text-[13.5px] text-[#6b6960]"
            >
              {currentTab.caption}
            </motion.p>
          </AnimatePresence>
        </div>

        {/* Right Authentic Channel Preview with Smooth Spring Swap */}
        <div className="w-full min-w-0 flex-1 font-[family-name:var(--font-inter)]">
          <AnimatePresence mode="wait">
            <motion.div
              key={active}
              initial={prefersReduced ? false : { opacity: 0, y: 10, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -8, scale: 0.99 }}
              transition={{
                type: "spring",
                stiffness: 340,
                damping: 30,
                mass: 0.75,
              }}
            >
              {active === "webapp" && (
                <OriginalWebAppPreview
                  state={currentDecision}
                  onDecide={setChannelDecision}
                />
              )}
              {active === "telegram" && (
                <OriginalTelegramPreview
                  state={currentDecision}
                  onDecide={setChannelDecision}
                />
              )}
              {active === "slack" && (
                <OriginalSlackPreview
                  state={currentDecision}
                  onDecide={setChannelDecision}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. ORIGINAL INFINITE WEBAPP (Matches apps/webapp MuseDock + ApprovalsView) */
/* -------------------------------------------------------------------------- */
function OriginalWebAppPreview({
  state,
  onDecide,
}: {
  state: DecisionState;
  onDecide: (next: DecisionState) => void;
}) {
  return (
    <div className="flex min-h-[430px] w-full overflow-hidden rounded-[16px] border border-[#dcdde0] bg-[#fcfcfc] text-[#111112] shadow-[0_20px_50px_-14px_rgba(20,20,18,0.18)]">
      {/* Original MuseDock (Light Theme) */}
      <div className="hidden w-[54px] shrink-0 flex-col items-center justify-between border-r border-[#eaecef] bg-[#fcfcfc] py-4 sm:flex">
        <LogoOrb size={28} />

        <div className="flex flex-col items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-[34px] items-center justify-center rounded-[10px] text-[#65686d]"
          >
            <MessageCircle className="size-[16px]" strokeWidth={1.8} />
          </span>
          <span
            aria-hidden="true"
            className="flex size-[34px] items-center justify-center rounded-[10px] text-[#65686d]"
          >
            <CheckCircle2 className="size-[16px]" strokeWidth={1.8} />
          </span>
          <span
            aria-hidden="true"
            className="flex size-[34px] items-center justify-center rounded-[10px] text-[#65686d]"
          >
            <Cpu className="size-[16px]" strokeWidth={1.8} />
          </span>
          <span
            aria-hidden="true"
            className="relative flex size-[34px] items-center justify-center rounded-[10px] bg-[#ebf4ff] text-[#0064d4]"
          >
            <Shield className="size-[16px]" strokeWidth={1.9} />
          </span>
          <span
            aria-hidden="true"
            className="flex size-[34px] items-center justify-center rounded-[10px] text-[#65686d]"
          >
            <Folder className="size-[16px]" strokeWidth={1.8} />
          </span>
        </div>

        <div className="flex flex-col items-center gap-2">
          <span
            aria-hidden="true"
            className="flex size-[30px] items-center justify-center rounded-[9px] text-[#65686d]"
          >
            <Moon className="size-[14px]" strokeWidth={1.8} />
          </span>
          <span
            aria-hidden="true"
            className="flex size-[30px] items-center justify-center rounded-[9px] text-[#65686d]"
          >
            <Settings className="size-[14px]" strokeWidth={1.8} />
          </span>
          <div className="relative flex size-[30px] items-center justify-center rounded-full border border-[#eaecef] bg-[#f3f4f5] text-[10px] font-semibold text-[#111112]">
            AJ
            <span className="absolute -right-0.5 -top-0.5 size-[7px] rounded-full bg-[#16803c] ring-2 ring-[#fcfcfc]" />
          </div>
        </div>
      </div>

      {/* Original Approvals Queue Sidebar (#f3f4f5) */}
      <div className="hidden w-[186px] shrink-0 flex-col gap-3 border-r border-[#eaecef] bg-[#f3f4f5] p-3.5 sm:flex">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[15px] font-semibold tracking-[-0.01em] text-[#111112]">
            Approvals
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              state === "pending"
                ? "bg-[#ebf4ff] text-[#0064d4]"
                : "bg-[#ecfdf3] text-[#16803c]"
            }`}
          >
            {state === "pending" ? "1 pending" : "0 pending"}
          </span>
        </div>

        <span className="text-[10.5px] font-medium text-[#0064d4]">
          Waiting for you
        </span>

        <div className="flex flex-col gap-1 rounded-[12px] border-[1.5px] border-[#0064d4] bg-white p-2.5 text-left">
          <span className="truncate text-[12px] font-semibold text-[#111112]">
            Publish live site
          </span>
          <span className="truncate text-[10.5px] text-[#65686d]">
            acme-cloud.fly.dev · $0.18
          </span>
          <span className="mt-0.5 inline-flex items-center gap-1 font-mono text-[9.5px] text-[#65686d]">
            <Lock className="size-2.5 text-[#0064d4]" />
            sha256:8f3c91a4
          </span>
        </div>

        <span className="mt-1 text-[10.5px] font-medium text-[#65686d]">
          History
        </span>

        <div className="flex flex-col gap-1">
          <div className="flex flex-col gap-0.5 rounded-[10px] px-2.5 py-2">
            <span className="truncate text-[11.5px] font-medium text-[#111112]">
              Open Draft PR #18
            </span>
            <span className="text-[10.5px] text-[#16803c]">
              Approved · Web
            </span>
          </div>
          <div className="flex flex-col gap-0.5 rounded-[10px] px-2.5 py-2">
            <span className="truncate text-[11.5px] font-medium text-[#111112]">
              Send Slack summary
            </span>
            <span className="text-[10.5px] text-[#16803c]">
              Approved · Slack
            </span>
          </div>
        </div>
      </div>

      {/* Original Main Approval Detail Canvas (#fcfcfc + crisp white card) */}
      <div className="flex min-w-0 flex-1 flex-col justify-center bg-[#fcfcfc] p-4 sm:p-5">
        <div className="flex flex-col gap-3.5 rounded-[20px] border border-[#eaecef] bg-white p-4 shadow-[0_6px_18px_rgba(0,0,0,0.05)] sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="size-[17px] text-[#0064d4]" />
              <span className="text-[16px] font-semibold tracking-[-0.01em] text-[#111112]">
                Publish live site
              </span>
            </div>
            <span className="text-[11.5px] font-medium text-[#16803c]">
              Pre-deploy snapshot armed
            </span>
          </div>

          <p className="text-[12.5px] leading-[1.5] text-[#65686d]">
            Deploy the verified build after real compiler, test &amp; Blood
            Browser QA via Zero-Key Sprites Connector.
          </p>

          {/* Cryptographic Command Lock Strip */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[11px] border border-[#eaecef] bg-[#f3f4f5] px-3 py-2 text-[10.5px]">
            <span className="inline-flex items-center gap-1 font-mono text-[#111112]">
              <Lock className="size-3 text-[#0064d4]" />
              sha256:8f3c91a4
            </span>
            <span className="text-[#65686d]">·</span>
            <span className="inline-flex items-center gap-1 font-mono text-[#65686d]">
              <KeyRound className="size-3 text-[#0064d4]" />
              {state === "pending"
                ? "ct_9f2a… (1-time)"
                : "confirmToken consumed"}
            </span>
            <span className="text-[#65686d]">·</span>
            <span className="text-[#65686d]">
              Cards:{" "}
              <strong className="font-medium text-[#111112]">
                Web, Telegram, Slack
              </strong>
            </span>
          </div>

          {/* Exact Key-Value Details */}
          <div className="flex flex-col gap-2 border-y border-[#eaecef] py-3 text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="text-[#65686d]">Destination</span>
              <span className="font-medium text-[#111112]">
                acme-cloud.fly.dev
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="text-[#65686d]">Checks passed</span>
              <span className="font-medium text-[#111112]">
                14 / 14 visual &amp; link checks
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="text-[#65686d]">Estimated cost</span>
              <span className="font-medium text-[#111112]">
                $0.18 ($6.82 of $15.00 budget)
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="text-[#65686d]">Locked command</span>
              <code className="max-w-full truncate font-mono text-[11px] font-medium text-[#111112]">
                fly deploy --app acme-cloud
              </code>
            </div>
          </div>

          {/* Original ApprovalsView Pill Buttons */}
          {state === "pending" ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onDecide("approved_once")}
                className="cursor-pointer rounded-full bg-[#0064d4] px-4 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-[#0054b5]"
              >
                Approve Once
              </button>
              <button
                type="button"
                onClick={() => onDecide("approved_task")}
                className="cursor-pointer rounded-full border border-[#eaecef] bg-[#f3f4f5] px-3.5 py-2 text-[12px] font-semibold text-[#111112] transition-colors hover:bg-[#e7e9ec]"
              >
                Approve for Task
              </button>
              <button
                type="button"
                onClick={() => onDecide("undone")}
                className="cursor-pointer rounded-full bg-[#fef2f2] px-3.5 py-2 text-[12px] font-semibold text-[#c01f37] transition-opacity hover:opacity-85"
              >
                Reject &amp; Undo
              </button>
              <button
                type="button"
                onClick={() => onDecide("approved_once")}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#f3f4f5] px-3 py-2 text-[12px] font-medium text-[#111112] transition-colors hover:bg-[#e7e9ec]"
              >
                <Mic className="size-3.5" />
                Voice
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold ${
                  state === "undone"
                    ? "bg-[#fef2f2] text-[#c01f37]"
                    : "bg-[#ecfdf3] text-[#16803c]"
                }`}
              >
                <CheckCircle2 className="size-3.5" />
                {state === "undone"
                  ? "Rejected · rolled back to pre-deploy snapshot"
                  : state === "approved_task"
                    ? "Approved (for task) via Web · Sealed in Box"
                    : "Approved (once) via Web · Sealed in Box"}
              </div>
              <button
                type="button"
                onClick={() => onDecide("pending")}
                className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] font-medium text-[#65686d] hover:text-[#111112]"
              >
                <RotateCcw className="size-3" />
                Reset
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. ORIGINAL TELEGRAM DESKTOP UI (Classic Light Chat + Inline Keyboard)     */
/* -------------------------------------------------------------------------- */
function OriginalTelegramPreview({
  state,
  onDecide,
}: {
  state: DecisionState;
  onDecide: (next: DecisionState) => void;
}) {
  return (
    <div className="flex min-h-[430px] w-full overflow-hidden rounded-[16px] border border-[#d6d9dc] bg-white text-[#000000] shadow-[0_20px_50px_-14px_rgba(20,20,18,0.18)]">
      {/* Authentic Telegram Left Chat List */}
      <div className="hidden w-[196px] shrink-0 flex-col border-r border-[#e4e6e8] bg-white sm:flex">
        <div className="px-3 py-2.5">
          <div className="flex items-center gap-2 rounded-full bg-[#f1f3f4] px-3 py-1.5 text-[11.5px] text-[#707579]">
            <Search className="size-3.5 shrink-0" />
            <span>Search</span>
          </div>
        </div>

        <div className="flex flex-col gap-0.5 px-2">
          {/* Active Telegram Chat Row (#3390ec) */}
          <div className="flex items-center gap-2.5 rounded-[10px] bg-[#3390ec] px-2.5 py-2 text-white">
            <div className="shrink-0">
              <LogoOrb size={30} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[12.5px] font-semibold">
                  Infinite
                </span>
                <span className="text-[10px] text-white/80">14:22</span>
              </div>
              <p className="truncate text-[11px] text-white/85">
                🛡️ Approval Firewall…
              </p>
            </div>
          </div>

          {/* Secondary Chat Rows */}
          <div className="flex items-center gap-2.5 rounded-[10px] px-2.5 py-2">
            <div className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-[#5ca8e6] text-[12px] font-semibold text-white">
              HM
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[12.5px] font-medium text-[#111112]">
                  Hack-mas Team
                </span>
                <span className="text-[10px] text-[#707579]">13:40</span>
              </div>
              <p className="truncate text-[11px] text-[#707579]">
                Demo build is live on Fly
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 rounded-[10px] px-2.5 py-2">
            <div className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-[#72a957] text-[12px] font-semibold text-white">
              S
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[12.5px] font-medium text-[#111112]">
                  Saved Messages
                </span>
                <span className="text-[10px] text-[#707579]">Tue</span>
              </div>
              <p className="truncate text-[11px] text-[#707579]">
                /pair INF-8421
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Authentic Telegram Right Chat Pane */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Telegram Top Header */}
        <div className="flex items-center justify-between border-b border-[#e4e6e8] bg-white px-4 py-2">
          <div className="flex items-center gap-2.5">
            <LogoOrb size={30} />
            <div className="leading-tight">
              <div className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#000000]">
                <span>Infinite</span>
                <span
                  aria-label="Verified bot"
                  className="inline-flex size-[14px] items-center justify-center rounded-full bg-[#3390ec] text-white"
                >
                  <Check className="size-2.5" strokeWidth={3} />
                </span>
              </div>
              <span className="text-[11.5px] text-[#707579]">bot</span>
            </div>
          </div>
          <div className="flex items-center gap-3 text-[#707579]">
            <Search className="size-[16px]" />
            <MoreVertical className="size-[16px]" />
          </div>
        </div>

        {/* Classic Telegram Sage/Mint Wallpaper */}
        <div
          className="flex flex-1 flex-col justify-between gap-3 px-4 py-3"
          style={{
            backgroundColor: "#d3e2c6",
            backgroundImage:
              "radial-gradient(circle at 18% 22%, rgba(255,255,255,0.34) 0%, transparent 45%), radial-gradient(circle at 82% 76%, rgba(133,173,124,0.28) 0%, transparent 50%), radial-gradient(rgba(79,112,73,0.11) 1px, transparent 1px)",
            backgroundSize: "100% 100%, 100% 100%, 18px 18px",
          }}
        >
          {/* Date Separator */}
          <div className="flex justify-center">
            <span className="rounded-full bg-[#3b523e]/45 px-2.5 py-0.5 text-[10.5px] font-medium text-white">
              Today
            </span>
          </div>

          <div className="flex flex-col gap-2.5">
            {/* Outgoing Telegram Voice Note Bubble (#eeffde) */}
            <div className="flex justify-end">
              <div className="max-w-[310px] rounded-[12px] rounded-br-[4px] bg-[#eeffde] px-3 py-2 shadow-[0_1px_2px_rgba(0,0,0,0.12)]">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-[32px] shrink-0 items-center justify-center rounded-full bg-[#4fae4e] text-white">
                    <Play className="ml-0.5 size-3.5 fill-current" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <div className="flex h-[18px] items-end gap-[2px]">
                      {VOICE_WAVEFORM.map((h, i) => (
                        <span
                          key={i}
                          style={{ height: `${h}px` }}
                          className={`w-[2.5px] rounded-full ${
                            i < 15 ? "bg-[#4fae4e]" : "bg-[#9fd19c]"
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-[10px] text-[#4fae4e]">
                      0:06 · Deepgram Nova-3
                    </span>
                  </div>
                </div>
                <p className="mt-1.5 border-t border-[#d8efc4] pt-1 text-[11.5px] leading-[1.38] text-[#111112]">
                  &ldquo;Fix the pricing toggle on Acme Cloud, $15 cap, ask
                  before deploying.&rdquo;
                </p>
                <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-[#599c58]">
                  <span>14:21</span>
                  <CheckCheck className="size-3.5" />
                </div>
              </div>
            </div>

            {/* Incoming Bot Message Bubble (#ffffff) + Native Inline Keyboard */}
            <div className="flex max-w-[368px] flex-col">
              <div className="rounded-[12px] rounded-bl-[4px] bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.12)]">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[#3390ec]">
                    Infinite
                  </span>
                  <span className="text-[10px] text-[#707579]">
                    edited 14:22
                  </span>
                </div>

                <div className="space-y-1 text-[12px] leading-[1.45] text-[#111112]">
                  <p className="font-semibold">
                    🛡️ Approval Firewall — Publish live site
                  </p>
                  <p className="text-[#3b3d40]">
                    ✓ Pricing toggle &amp; 390px layout fixed
                    <br />✓ 14/14 Blood Browser checks passed
                  </p>
                  <p className="text-[11px] text-[#55585c]">
                    Command:{" "}
                    <code className="rounded bg-[#f1f3f4] px-1 py-0.5 font-mono text-[10.5px] text-[#111112]">
                      fly deploy --app acme-cloud
                    </code>
                    <br />
                    Lock:{" "}
                    <span className="font-mono text-[10.5px]">
                      sha256:8f3c91a4
                    </span>{" "}
                    · Snapshot: v14 · Cost: $0.18
                  </p>
                </div>

                {state !== "pending" && (
                  <div
                    className={`mt-2 flex items-center justify-between rounded-[8px] px-2.5 py-1.5 text-[11px] font-medium ${
                      state === "undone"
                        ? "bg-[#fef2f2] text-[#c01f37]"
                        : "bg-[#ecfdf3] text-[#16803c]"
                    }`}
                  >
                    <span>
                      {state === "undone"
                        ? "↩️ Rejected · Snapshot v14 restored"
                        : state === "approved_task"
                          ? "⚡ Approved for task · Box Proof #0042"
                          : "✅ Approved once · Box Proof #0042"}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDecide("pending")}
                      className="ml-2 inline-flex cursor-pointer items-center gap-0.5 text-[10.5px] underline"
                    >
                      Reset
                    </button>
                  </div>
                )}
              </div>

              {/* Authentic Translucent Telegram reply_markup.inline_keyboard */}
              {state === "pending" && (
                <div className="mt-1.5 flex flex-col gap-1.5">
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => onDecide("approved_once")}
                      className="cursor-pointer rounded-[8px] bg-[#2b402e]/60 px-2.5 py-2 text-[11.5px] font-medium text-white backdrop-blur-sm transition-colors hover:bg-[#2b402e]/75"
                    >
                      ✅ Approve Once
                    </button>
                    <button
                      type="button"
                      onClick={() => onDecide("approved_task")}
                      className="cursor-pointer rounded-[8px] bg-[#2b402e]/60 px-2.5 py-2 text-[11.5px] font-medium text-white backdrop-blur-sm transition-colors hover:bg-[#2b402e]/75"
                    >
                      ⚡ Approve for Task
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDecide("undone")}
                    className="w-full cursor-pointer rounded-[8px] bg-[#2b402e]/60 px-2.5 py-2 text-[11.5px] font-medium text-white backdrop-blur-sm transition-colors hover:bg-[#2b402e]/75"
                  >
                    ↩️ Reject &amp; Undo
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Authentic Telegram Input Bar */}
        <div className="flex items-center gap-3 border-t border-[#e4e6e8] bg-white px-3.5 py-2 text-[#707579]">
          <Paperclip className="size-[16px]" />
          <span className="flex-1 text-[12.5px] text-[#9aa0a6]">Message</span>
          <Smile className="size-[16px]" />
          <Mic className="size-[16px]" />
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. ORIGINAL SLACK DESKTOP UI (Aubergine Sidebar + Block Kit Canvas)        */
/* -------------------------------------------------------------------------- */
function OriginalSlackPreview({
  state,
  onDecide,
}: {
  state: DecisionState;
  onDecide: (next: DecisionState) => void;
}) {
  return (
    <div className="flex min-h-[430px] w-full flex-col overflow-hidden rounded-[16px] border border-[#350d36] bg-white text-[#1d1c1d] shadow-[0_20px_50px_-14px_rgba(20,20,18,0.22)]">
      {/* Authentic Slack Top Aubergine Bar (#350d36) */}
      <div className="flex items-center justify-between bg-[#350d36] px-3 py-1.5 text-white">
        <div className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-[#ff5f56]" />
          <span className="size-2.5 rounded-full bg-[#ffbd2e]" />
          <span className="size-2.5 rounded-full bg-[#27c93f]" />
        </div>
        <div className="mx-2 flex min-w-0 max-w-[220px] flex-1 items-center justify-center gap-1.5 rounded-[5px] bg-white/15 px-2.5 py-1 text-[11px] text-white/85">
          <Search className="size-3 shrink-0" />
          <span className="truncate">Search Infinite HQ</span>
        </div>
        <div className="flex size-5 items-center justify-center rounded-[4px] bg-[#2bac76] text-[10px] font-bold text-white">
          A
        </div>
      </div>

      {/* Slack Body: Sidebar + Channel Canvas */}
      <div className="flex min-h-0 flex-1">
        {/* Authentic Slack Workspace Sidebar (#3f0e40) */}
        <div className="hidden w-[176px] shrink-0 flex-col bg-[#3f0e40] px-2.5 py-3 text-[#cfc3cf] sm:flex">
          <div className="mb-3 flex items-center justify-between px-1.5">
            <span className="text-[13.5px] font-bold text-white">
              Infinite HQ
            </span>
            <ChevronDown className="size-3.5 text-white/75" />
          </div>

          <div className="mb-1 px-1.5 text-[11px] font-medium text-[#bcabbc]">
            Channels
          </div>
          <div className="flex flex-col gap-0.5 text-[12.5px]">
            <div className="flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-[#cfc3cf]">
              <Hash className="size-3.5 opacity-75" />
              <span>general</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-[6px] bg-[#1164a3] px-2 py-1 font-semibold text-white">
              <Hash className="size-3.5" />
              <span>launches</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-[#cfc3cf]">
              <Hash className="size-3.5 opacity-75" />
              <span>approvals</span>
            </div>
          </div>

          <div className="mb-1 mt-4 px-1.5 text-[11px] font-medium text-[#bcabbc]">
            Apps
          </div>
          <div className="flex items-center gap-2 rounded-[6px] px-2 py-1 text-[12.5px] text-[#cfc3cf]">
            <span className="size-2 rounded-full bg-[#2bac76]" />
            <span>Infinite</span>
          </div>
        </div>

        {/* Authentic Slack Channel Canvas (White) */}
        <div className="flex min-w-0 flex-1 flex-col justify-between bg-white">
          {/* Channel Header */}
          <div className="flex items-center justify-between border-b border-[#e2e2e2] px-4 py-2.5">
            <div className="flex items-center gap-1.5">
              <Hash className="size-4 text-[#1d1c1d]" strokeWidth={2.2} />
              <span className="text-[14px] font-bold text-[#1d1c1d]">
                launches
              </span>
              <span className="hidden text-[11.5px] text-[#616061] md:inline">
                · Approval Firewall &amp; live releases
              </span>
            </div>
            <div className="inline-flex items-center gap-1 rounded-[5px] border border-[#dddddd] px-2 py-0.5 text-[11px] font-medium text-[#616061]">
              <Users className="size-3" />
              <span>4</span>
            </div>
          </div>

          {/* Slack Block Kit Message */}
          <div className="flex flex-1 flex-col justify-center px-4 py-3.5">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex size-[34px] shrink-0 items-center justify-center rounded-[7px] bg-[#f4f5f7] ring-1 ring-[#e2e2e2]">
                <LogoOrb size={28} />
              </div>

              <div className="min-w-0 flex-1">
                {/* Sender + Official Slack APP Badge + Time */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[13.5px] font-bold text-[#1d1c1d]">
                    Infinite
                  </span>
                  <span className="rounded-[3px] bg-[#e8e8e8] px-1 py-[1px] text-[9.5px] font-bold uppercase tracking-wide text-[#616061]">
                    APP
                  </span>
                  <span className="text-[11px] text-[#616061]">2:22 PM</span>
                </div>

                {/* Block Kit Header */}
                <p className="mt-1 text-[13.5px] font-bold text-[#1d1c1d]">
                  🛡️ Approval Firewall: Post Q1 Pricing Brief PDF to #launches
                </p>

                {/* Block Kit Section with Left Accent Bar */}
                <div className="mt-1.5 border-l-[3.5px] border-l-[#1264a3] pl-3 text-[12px] leading-[1.55] text-[#1d1c1d]">
                  <p>
                    12 / 12 competitor pricing pages verified. Executive PDF
                    archived in Box.
                  </p>
                  <p className="mt-1">
                    <strong>Command:</strong>{" "}
                    <code className="rounded-[3px] border border-[#dddddd] bg-[#f8f8f8] px-1 py-[1px] font-mono text-[10.5px] text-[#e01e5a]">
                      slack.postMessage --channel #launches
                    </code>
                  </p>
                  <p className="mt-0.5">
                    <strong>Lock:</strong>{" "}
                    <code className="rounded-[3px] border border-[#dddddd] bg-[#f8f8f8] px-1 py-[1px] font-mono text-[10.5px] text-[#e01e5a]">
                      sha256:4d7a109c
                    </code>{" "}
                    · <strong>Snapshot:</strong>{" "}
                    <code className="rounded-[3px] border border-[#dddddd] bg-[#f8f8f8] px-1 py-[1px] font-mono text-[10.5px] text-[#e01e5a]">
                      v09
                    </code>{" "}
                    · <strong>Cost:</strong>{" "}
                    <code className="rounded-[3px] border border-[#dddddd] bg-[#f8f8f8] px-1 py-[1px] font-mono text-[10.5px] text-[#e01e5a]">
                      $0.05
                    </code>
                  </p>

                  {/* Authentic Slack Block Kit Buttons */}
                  {state === "pending" ? (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onDecide("approved_once")}
                        className="cursor-pointer rounded-[4px] bg-[#007a5a] px-3 py-1.5 text-[12px] font-bold text-white transition-colors hover:bg-[#148567]"
                      >
                        Approve Once
                      </button>
                      <button
                        type="button"
                        onClick={() => onDecide("approved_task")}
                        className="cursor-pointer rounded-[4px] border border-[#bababa] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#1d1c1d] transition-colors hover:bg-[#f8f8f8]"
                      >
                        Approve for Task
                      </button>
                      <button
                        type="button"
                        onClick={() => onDecide("undone")}
                        className="cursor-pointer rounded-[4px] border border-[#e01e5a] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#e01e5a] transition-colors hover:bg-[#fdf2f5]"
                      >
                        Reject &amp; Undo
                      </button>
                    </div>
                  ) : (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-[11.5px] font-semibold ${
                          state === "undone"
                            ? "bg-[#fdf2f5] text-[#e01e5a]"
                            : "bg-[#e8f5ef] text-[#007a5a]"
                        }`}
                      >
                        {state === "undone"
                          ? "Cancelled · Snapshot v09 restored"
                          : state === "approved_task"
                            ? "Approved for task · Posted to #launches · Box #0051"
                            : "Approved once · Posted to #launches · Box #0051"}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDecide("pending")}
                        className="cursor-pointer text-[11px] font-medium text-[#1264a3] hover:underline"
                      >
                        Reset
                      </button>
                    </div>
                  )}
                </div>

                {/* Slack Reaction Pills */}
                <div className="mt-2 flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#1264a3]/40 bg-[#e8f5fa] px-2 py-0.5 text-[10.5px] font-semibold text-[#1264a3]">
                    🛡️ <span>2</span>
                  </span>
                  {state !== "pending" && state !== "undone" && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#007a5a]/40 bg-[#e8f5ef] px-2 py-0.5 text-[10.5px] font-semibold text-[#007a5a]">
                      ✅ <span>1</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Authentic Slack Message Composer */}
          <div className="mx-3.5 mb-3 flex items-center justify-between rounded-[8px] border border-[#c7c7c7] bg-white px-3 py-2 text-[12px] text-[#616061]">
            <span>Message #launches</span>
            <SendHorizontal className="size-3.5 text-[#616061]" />
          </div>
        </div>
      </div>
    </div>
  );
}
