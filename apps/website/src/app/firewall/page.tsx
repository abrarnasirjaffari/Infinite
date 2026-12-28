import { Shield } from "lucide-react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

const FLOW_STEPS = [
  {
    num: "01",
    title: "Action intercepted",
    desc: "Agent attempts deploy, send, pay, delete, or submit.",
    status: "Policy engine halts call",
  },
  {
    num: "02",
    title: "OS Snapshot saved",
    desc: "Fly.io Sprite automatically captures Snapshot #14.",
    status: "1-click OS rollback armed",
  },
  {
    num: "03",
    title: "Exact preview sent",
    desc: "Web App, Desktop Tray, Telegram, Slack & Voice pinged.",
    status: "WorkOS verifies identity",
  },
  {
    num: "04",
    title: "Scoped execution",
    desc: "On Approve, Sprites Connector injects token outside VM.",
    status: "Box archives Proof Receipt",
  },
] as const;

const GATED_ACTIONS = [
  {
    title: "Deploy",
    desc: "Production releases, Fly.io deploys, DNS changes",
  },
  {
    title: "Send",
    desc: "Emails, Slack posts, Telegram broadcasts, updates",
  },
  {
    title: "Pay",
    desc: "Checkouts, subscriptions, cloud billing upgrades",
  },
  {
    title: "Delete",
    desc: "Database drops, repo deletions, file wipes",
  },
  {
    title: "Submit",
    desc: "Forms, hackathon/grant submissions, PR merges",
  },
] as const;

export default function ApprovalFirewallPage() {
  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#1c1b18]">
      <SiteHeader active="firewall" />

      <main className="mx-auto max-w-[1440px]">
        {/* Hero */}
        <section className="flex flex-col gap-[20px] px-6 pb-[40px] pt-[64px] lg:px-[80px]">
          <span className="font-mono text-[11.5px] font-medium text-[#0064d4]">
            APPROVAL FIREWALL &nbsp;·&nbsp; ZERO-TRUST SPRITES
          </span>
          <h1 className="max-w-[820px] text-[36px] font-normal leading-[1.12] tracking-[-0.028em] text-[#1c1b18] sm:text-[48px]">
            Autonomous execution.
            <br />
            Deterministic human control.
          </h1>
          <p className="max-w-[700px] text-[17px] leading-[1.55] text-[#6b6960]">
            Infinite works autonomously for up to 48 hours on its own Fly.io
            Sprite — stopping cold before any irreversible action, saving an OS
            restore point, and waiting for your verified sign-off.
          </p>
        </section>

        {/* Firewall Flow Painting Stage */}
        <section className="px-6 pb-[48px] lg:px-[80px]">
          <div className="relative flex items-center justify-center overflow-hidden rounded-[14px] p-4 sm:p-8 lg:min-h-[460px] lg:px-14 lg:py-14">
            <img
              alt="Pine sunset painting backdrop"
              src="/assets/5311c4f14cc46699.png"
              className="pointer-events-none absolute inset-0 size-full rounded-[14px] object-cover"
            />
            <div className="relative z-10 flex w-full max-w-[1120px] flex-col gap-[24px] rounded-[16px] border border-white/80 bg-[#fcfcfc] p-6 shadow-[0px_24px_60px_-8px_rgba(20,20,18,0.28)] sm:p-[32px]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-[10px]">
                  <Shield className="size-[20px] text-[#0064d4]" />
                  <h2 className="text-[18px] font-medium text-[#111112] sm:text-[20px]">
                    How the Approval Firewall protects every run
                  </h2>
                </div>
                <span className="text-[13px] font-medium text-[#16803c]">
                  0 raw API keys inside Fly.io Sprite
                </span>
              </div>

              <div className="grid grid-cols-1 gap-[16px] sm:grid-cols-2 lg:grid-cols-4">
                {FLOW_STEPS.map((step) => (
                  <div
                    key={step.num}
                    className="flex flex-col gap-[10px] rounded-[14px] bg-[#f3f4f5] p-[20px]"
                  >
                    <span className="font-mono text-[13px] font-medium text-[#0064d4]">
                      {step.num}
                    </span>
                    <h3 className="text-[15.5px] font-medium text-[#111112]">
                      {step.title}
                    </h3>
                    <p className="text-[13px] leading-[1.5] text-[#57544c]">
                      {step.desc}
                    </p>
                    <span className="mt-auto text-[12px] font-medium text-[#16803c]">
                      {step.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Five irreversible actions */}
        <section className="flex flex-col gap-[24px] px-6 pb-[16px] lg:px-[80px]">
          <h2 className="text-[28px] font-normal tracking-[-0.018em] text-[#1c1b18] sm:text-[32px]">
            Five irreversible actions always gated by default.
          </h2>
          <div className="grid grid-cols-1 gap-[14px] sm:grid-cols-2 lg:grid-cols-5">
            {GATED_ACTIONS.map((action) => (
              <div
                key={action.title}
                className="flex flex-col gap-[8px] rounded-[12px] bg-[#efede7] p-[22px]"
              >
                <h3 className="text-[18px] font-medium text-[#1c1b18]">
                  {action.title}
                </h3>
                <p className="text-[13.5px] leading-[1.5] text-[#6b6960]">
                  {action.desc}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
