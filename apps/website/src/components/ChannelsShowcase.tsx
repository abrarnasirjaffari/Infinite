"use client";

import { useState } from "react";
import {
  Bell,
  CheckCircle2,
  Hash,
  Mic,
  Monitor,
  RotateCcw,
  Send,
  Shield,
} from "lucide-react";
import { LogoOrb } from "./LogoOrb";

type ChannelTab = "webapp" | "telegram" | "slack";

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

export function ChannelsShowcase() {
  const [active, setActive] = useState<ChannelTab>("telegram");
  const [decision, setDecision] = useState<
    Record<ChannelTab, "pending" | "approved" | "undone">
  >({
    webapp: "pending",
    telegram: "pending",
    slack: "pending",
  });

  const currentDecision = decision[active];
  const currentTab =
    CHANNEL_TABS.find((t) => t.id === active) ?? CHANNEL_TABS[0];

  function setChannelDecision(state: "pending" | "approved" | "undone") {
    setDecision((prev) => ({ ...prev, [active]: state }));
  }

  return (
    <section className="px-6 py-8 lg:px-20">
      <div className="flex flex-col items-center gap-8 rounded-[14px] bg-[#efede7] p-6 lg:flex-row lg:p-7">
        {/* Left Minimal Editorial Column */}
        <div className="flex w-full shrink-0 flex-col items-start gap-5 lg:w-[370px] lg:pl-4">
          <h2 className="text-[26px] font-medium leading-[1.18] tracking-[-0.02em] text-[#1c1b18] sm:text-[30px]">
            WebApp, Telegram &amp; Slack.
          </h2>
          <p className="text-[15px] leading-[1.55] text-[#6b6960]">
            Start a goal at your desk and approve from your phone. One agent,
            one memory, zero chat spam.
          </p>

          {/* Clean Capsule Channel Switcher */}
          <div
            role="tablist"
            aria-label="Choose channel"
            className="inline-flex items-center gap-1 rounded-full border border-[#dedbd0] bg-[#e5e2d9]/70 p-1"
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
                  className={`cursor-pointer rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors ${
                    selected
                      ? "bg-white text-[#1c1b18] shadow-[0_1px_2px_rgba(24,23,20,0.08)]"
                      : "text-[#6b6960] hover:text-[#1c1b18]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <p className="text-[13.5px] text-[#6b6960]">{currentTab.caption}</p>
        </div>

        {/* Right Crisp Surface Frame */}
        <div className="w-full flex-1">
          <div className="flex min-h-[380px] flex-col overflow-hidden rounded-[14px] border border-[#2c2b28] bg-[#141413] text-[#f4f4f2] shadow-[0_24px_56px_-14px_rgba(24,23,20,0.34)]">
            <div className="flex items-center justify-between border-b border-[#252421] bg-[#181816] px-4 py-2.5 font-mono text-[11px] text-[#c4c2ba]">
              <span className="inline-flex items-center gap-2">
                {active === "webapp" && (
                  <>
                    <Monitor className="size-3.5 text-[#60a5fa]" />
                    WebApp + Desktop Tray
                  </>
                )}
                {active === "telegram" && (
                  <>
                    <Send className="size-3.5 text-[#38bdf8]" />
                    Telegram · @InfiniteAgentBot
                  </>
                )}
                {active === "slack" && (
                  <>
                    <Hash className="size-3.5 text-[#a78bfa]" />
                    Slack · #launches
                  </>
                )}
              </span>
              <span className="text-[#4ade80]">Approval Firewall</span>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-4 p-5">
              {active === "webapp" && (
                <>
                  <div className="flex items-start gap-3 rounded-xl border border-[#2e2d29] bg-[#1c1b19] p-4">
                    <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#2563eb]/15 text-[#60a5fa]">
                      <Bell className="size-4" />
                    </div>
                    <div>
                      <div className="text-[13px] font-semibold">
                        Publish acme-cloud.fly.dev? ($0.18)
                      </div>
                      <p className="mt-1 text-[12px] text-[#a8a59e]">
                        Snapshot #14 saved · 14/14 checks passed · Native OS
                        notification.
                      </p>
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#272623] bg-[#181816] p-4">
                    <div className="mb-3 flex items-center justify-between text-[12px]">
                      <span className="font-semibold">Approval Firewall</span>
                      <span className="font-mono text-[10.5px] text-[#8c897e]">
                        $6.82 / $15.00
                      </span>
                    </div>
                    <DecisionRow
                      state={currentDecision}
                      approvedText="Published live · Box Proof #0042"
                      undoneText="Restored Snapshot #14"
                      onDecide={setChannelDecision}
                    />
                  </div>
                </>
              )}

              {active === "telegram" && (
                <>
                  <div className="flex justify-end">
                    <div className="flex max-w-[340px] flex-col gap-1.5 rounded-2xl rounded-br-sm bg-[#1d4ed8] px-4 py-2.5 text-white">
                      <div className="flex items-center gap-2">
                        <Mic className="size-3.5" />
                        <span className="font-mono text-[10.5px] text-white/85">
                          Voice note · 0:06
                        </span>
                      </div>
                      <p className="text-[12px] text-white/95">
                        &ldquo;Fix the pricing toggle on Acme Cloud, $15 cap,
                        ask before deploying.&rdquo;
                      </p>
                    </div>
                  </div>

                  <div className="flex max-w-[430px] flex-col gap-2.5 rounded-2xl rounded-bl-sm border border-[#2c2b28] bg-[#1c1b19] p-4">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="inline-flex items-center gap-2 font-semibold">
                        <LogoOrb size={20} />
                        Infinite · 1 live message
                      </span>
                      <span className="font-mono text-[10px] text-[#8c897e]">
                        /pair INF-8421
                      </span>
                    </div>
                    <div className="font-mono text-[11.5px] leading-[1.6] text-[#c4c2ba]">
                      <div>✓ Pricing toggle &amp; 390px layout fixed</div>
                      <div>✓ 14/14 visual checks passed</div>
                      <div className="text-[#93c5fd]">
                        Ready to deploy acme-cloud.fly.dev ($0.18)
                      </div>
                    </div>
                    <DecisionRow
                      state={currentDecision}
                      approvedText="Approved on Telegram · Box #0042"
                      undoneText="Undone · Snapshot #14 restored"
                      onDecide={setChannelDecision}
                    />
                  </div>
                </>
              )}

              {active === "slack" && (
                <div className="flex flex-1 flex-col justify-center gap-4">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 shrink-0">
                      <LogoOrb size={30} />
                    </div>
                    <div className="flex-1 rounded-xl border border-[#2c2b28] border-l-[3px] border-l-[#2563eb] bg-[#1c1b19] p-4">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="font-semibold">
                          Infinite{" "}
                          <span className="ml-1 rounded bg-[#2b2a26] px-1.5 py-0.5 font-mono text-[9.5px] text-[#a8a59e]">
                            APP
                          </span>
                        </span>
                        <span className="font-mono text-[10.5px] text-[#4ade80]">
                          12 / 12 sources verified
                        </span>
                      </div>
                      <div className="mt-2.5 flex items-center gap-2 text-[13px] font-semibold">
                        <Shield className="size-4 text-[#60a5fa]" />
                        Post Q1 Pricing Brief PDF to #launches?
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-[#a8a59e]">
                        $1.85 / $5.00 · Snapshot #09 · Box #0051 attached
                      </p>
                      <div className="mt-3">
                        <DecisionRow
                          state={currentDecision}
                          approvedText="Posted to #launches · Box #0051"
                          undoneText="Cancelled · Snapshot #09 restored"
                          onDecide={setChannelDecision}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function DecisionRow({
  state,
  approvedText,
  undoneText,
  onDecide,
}: {
  state: "pending" | "approved" | "undone";
  approvedText: string;
  undoneText: string;
  onDecide: (next: "pending" | "approved" | "undone") => void;
}) {
  if (state === "approved") {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg bg-[#16a34a]/15 px-3 py-2 text-[12px] font-medium text-[#86efac]">
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="size-3.5" />
          {approvedText}
        </span>
        <button
          type="button"
          onClick={() => onDecide("pending")}
          className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#e4e3de] hover:underline"
        >
          <RotateCcw className="size-3" />
          Reset
        </button>
      </div>
    );
  }

  if (state === "undone") {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg bg-[#ef4444]/15 px-3 py-2 text-[12px] font-medium text-[#fca5a5]">
        <span>{undoneText}</span>
        <button
          type="button"
          onClick={() => onDecide("pending")}
          className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#e4e3de] hover:underline"
        >
          <RotateCcw className="size-3" />
          Reset
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => onDecide("approved")}
        className="cursor-pointer rounded-full bg-[#2563eb] px-3.5 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#1d4ed8]"
      >
        Approve Once
      </button>
      <button
        type="button"
        onClick={() => onDecide("undone")}
        className="cursor-pointer rounded-full border border-[#3a3936] bg-[#242320] px-3.5 py-1.5 text-[12px] font-medium text-[#fca5a5] transition-colors hover:bg-[#2f2e2a]"
      >
        Reject &amp; Undo
      </button>
    </div>
  );
}
