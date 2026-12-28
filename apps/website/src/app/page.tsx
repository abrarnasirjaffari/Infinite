import Link from "next/link";
import { CheckCircle2, Shield } from "lucide-react";
import { AntigravityIcon } from "@/components/AntigravityIcon";
import { HeroAppWalkthrough } from "@/components/HeroAppWalkthrough";
import { LogoOrb } from "@/components/LogoOrb";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader, WEBAPP_URL } from "@/components/SiteHeader";

const PARTNERS = [
  {
    name: "Fly.io Sprites",
    src: "/assets/670618e5da12cdd5.svg",
    w: 20,
    h: 20,
  },
  {
    name: "Google Gemini",
    src: "/assets/20e04f3a7bb9afd5.svg",
    w: 20,
    h: 20,
  },
  {
    name: "Box",
    src: "/assets/c8476536fcf789b3.svg",
    w: 20,
    h: 20,
  },
  {
    name: "Pinecone",
    src: "/assets/20dba93b86b749be.svg",
    w: 18,
    h: 20,
  },
  {
    name: "WorkOS",
    src: "/assets/a704a71739165d52.svg",
    w: 23,
    h: 20,
  },
  {
    name: "Deepgram",
    src: "/assets/104251ef69ee67d5.svg",
    w: 20,
    h: 20,
  },
  {
    name: "PostHog",
    src: "/assets/100d34cfa29a9127.svg",
    w: 28,
    h: 16,
  },
] as const;

const EXAMPLES = [
  {
    title: "Launch a full product website",
    body: "Plans every page, catches broken mobile layouts automatically, pauses before Fly.io deploy, and saves screenshots in Box.",
    meta: "$6.82 spent · 4 pages verified",
  },
  {
    title: "Weekly competitor pricing brief",
    body: "Browses competitor sites on a persistent Sprite, writes a clean executive PDF, and asks approval before posting to Slack.",
    meta: "$1.85 spent · 12 sources cited",
  },
  {
    title: "Fix checkout bugs & open a PR",
    body: "Reproduces the bug, runs Playwright tests inside the Sprite, saves an undo snapshot, and asks sign-off before opening the PR.",
    meta: "$4.10 spent · 22 tests passed",
  },
] as const;

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#1c1b18]">
      <SiteHeader active="home" />

      <main className="mx-auto max-w-[1440px]">
        {/* Section — Hero + Live App Walkthrough */}
        <section className="flex flex-col gap-[36px] px-6 pb-[48px] pt-[60px] lg:px-[80px]">
          <div className="flex flex-col items-start gap-[20px]">
            <h1 className="anim-hero-title max-w-[760px] text-[36px] font-normal leading-[1.12] tracking-[-0.028em] text-[#1c1b18] sm:text-[48px]">
              Give one goal and a budget.
              <br />
              Infinite ships verified work.
            </h1>

            <div className="flex flex-wrap items-center gap-[12px]">
              <a
                href={WEBAPP_URL}
                className="inline-flex items-center justify-center rounded-full bg-[#23221d] px-[22px] py-[12px] text-[14.5px] font-medium text-[#f7f6f2] transition-colors hover:bg-[#34322b]"
              >
                Open Live Web App
              </a>
              <Link
                href="/download"
                className="inline-flex items-center justify-center rounded-full bg-[#eae8e1] px-[20px] py-[12px] text-[14.5px] font-medium text-[#1c1b18] transition-colors hover:bg-[#e1ded5]"
              >
                Download Desktop App
              </Link>
              <Link
                href="/docs"
                className="pl-2 text-[14px] font-medium text-[#6b6960] transition-colors hover:text-[#1c1b18]"
              >
                Self-host in 3 commands -&gt;
              </Link>
            </div>
          </div>

          <HeroAppWalkthrough />
        </section>

        {/* Partner Brand Logos Row */}
        <section className="flex flex-col items-center gap-[18px] px-6 py-[36px] lg:px-[80px]">
          <p className="text-center text-[14px] font-normal text-[#6b6960]">
            Powered by persistent Fly.io Sprites and open infrastructure
          </p>
          <div className="grid w-full grid-cols-2 gap-[12px] sm:grid-cols-4 lg:grid-cols-7">
            {PARTNERS.map((partner) => (
              <div
                key={partner.name}
                className="flex items-center justify-center gap-[9px] rounded-[10px] bg-[#efede7] px-[14px] py-[16px]"
              >
                <img
                  alt={partner.name}
                  src={partner.src}
                  width={partner.w}
                  height={partner.h}
                  className="shrink-0"
                />
                <span className="whitespace-nowrap text-[13.5px] font-medium text-[#1c1b18]">
                  {partner.name}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Example 1 — Competitor Research (Non-Technical) */}
        <section className="px-6 py-[32px] lg:px-[80px]">
          <div className="flex flex-col items-center gap-[36px] rounded-[14px] bg-[#efede7] p-6 lg:flex-row lg:p-[28px]">
            <div className="flex w-full shrink-0 flex-col items-start gap-[14px] lg:w-[390px] lg:pl-[16px]">
              <h2 className="text-[26px] font-medium leading-[1.2] tracking-[-0.018em] text-[#1c1b18] sm:text-[28px]">
                Research, write, and deliver — not just code
              </h2>
              <p className="text-[15px] leading-[1.58] text-[#6b6960]">
                Ask Infinite to compare 12 competitors, prepare a pricing brief,
                and draft your launch message. It browses on its own Sprite,
                checks every citation, asks before posting to Slack, and
                archives the PDF in Box.
              </p>
              <a
                href={WEBAPP_URL}
                className="text-[14.5px] font-medium text-[#0064d4] hover:underline"
              >
                Try this example in Live App -&gt;
              </a>
            </div>

            <div className="relative flex w-full items-center justify-center overflow-hidden rounded-[10px] p-4 sm:p-8 lg:min-h-[468px] lg:flex-1 lg:p-11">
              <img
                alt="Coastal hills painting backdrop"
                src="/assets/97d357e16513e08f.png"
                className="pointer-events-none absolute inset-0 size-full rounded-[10px] object-cover"
              />
              <div className="relative z-10 flex w-full max-w-[678px] flex-col gap-[14px] rounded-[14px] border border-white/80 bg-[#fcfcfc] p-5 font-[family-name:var(--font-inter)] shadow-[0_24px_60px_-8px_rgba(20,20,18,0.28)] sm:p-[24px]">
                <div className="flex items-center justify-between border-b border-[#eaecef] pb-[10px]">
                  <div className="flex items-center gap-[10px]">
                    <LogoOrb size={28} />
                    <span className="text-[14.5px] font-semibold text-[#111112]">
                      Competitor pricing brief
                    </span>
                  </div>
                  <span className="text-[12px] font-medium text-[#65686d]">
                    $1.85 of $5.00 budget
                  </span>
                </div>

                <div className="flex justify-end">
                  <div className="max-w-[452px] rounded-[20px] rounded-br-[5px] bg-[#cbe5ff] px-[16px] py-[10px] text-[13px] leading-[1.45] text-[#111112]">
                    Compare pricing across our top 12 competitors, write a
                    1-page summary PDF, and ask me before posting it to
                    #launches in Slack.
                  </div>
                </div>

                <div className="max-w-[482px] rounded-[20px] rounded-bl-[5px] bg-[#e9eaeb] px-[16px] py-[10px] text-[13px] leading-[1.45] text-[#111112]">
                  Done — I verified all 12 pricing pages live, caught 2 outdated
                  tiers from last quarter, and saved the finished PDF +
                  citations in Box.
                </div>

                <div className="mt-auto flex flex-col justify-between gap-3 rounded-[18px] border border-[#eaecef] bg-white p-[16px] sm:flex-row sm:items-center">
                  <div className="flex flex-col gap-[3px]">
                    <div className="flex items-center gap-[7px]">
                      <Shield className="size-[16px] text-[#0064d4]" />
                      <span className="text-[14px] font-semibold text-[#111112]">
                        Post summary to #launches on Slack?
                      </span>
                    </div>
                    <span className="text-[12px] text-[#65686d]">
                      Includes Box PDF link · 12 verified sources · $1.85 total
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-[8px]">
                    <a
                      href={WEBAPP_URL}
                      className="rounded-full bg-[#0064d4] px-[18px] py-[9px] text-[13px] font-semibold text-white hover:bg-[#0055b8]"
                    >
                      Approve
                    </a>
                    <a
                      href={WEBAPP_URL}
                      className="rounded-full bg-[#f3f4f5] px-[16px] py-[9px] text-[13px] font-medium text-[#111112] hover:bg-[#e7e9ec]"
                    >
                      Edit
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Example 2 — Proof Receipt & Safety Firewall */}
        <section className="px-6 py-[24px] lg:px-[80px]">
          <div className="flex flex-col-reverse items-center gap-[36px] rounded-[14px] bg-[#efede7] p-6 lg:flex-row lg:p-[28px]">
            <div className="relative flex w-full items-center justify-center overflow-hidden rounded-[10px] p-4 sm:p-8 lg:min-h-[468px] lg:flex-1 lg:p-11">
              <img
                alt="Pine sunset painting backdrop"
                src="/assets/5311c4f14cc46699.png"
                className="pointer-events-none absolute inset-0 size-full rounded-[10px] object-cover"
              />
              <div className="relative z-10 flex w-full max-w-[678px] flex-col gap-[12px] rounded-[14px] border border-white/80 bg-[#fcfcfc] p-5 font-[family-name:var(--font-inter)] shadow-[0_24px_60px_-8px_rgba(20,20,18,0.3)] sm:p-[26px]">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[17px] font-semibold text-[#111112]">
                      Proof Receipt #0042 · Acme Cloud
                    </div>
                    <div className="text-[12.5px] text-[#65686d]">
                      Archived immutably in Box · Keys stayed outside Sprite
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-[5px] rounded-full bg-[#ecfdf3] px-[12px] py-[5px] text-[12px] font-semibold text-[#16803c]">
                    <CheckCircle2 className="size-[14px]" />
                    Verified
                  </span>
                </div>

                {[
                  ["Homepage & responsive navigation", "3 viewport screenshots"],
                  [
                    "Pricing page (auto-fixed annual toggle)",
                    "Passed mobile & desktop",
                  ],
                  ["Automated Playwright checks", "14 / 14 passed"],
                  [
                    "Approval Firewall sign-off",
                    "Approved by Abrar · Snapshot #14",
                  ],
                ].map(([label, result]) => (
                  <div
                    key={label}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eaecef] py-[9px]"
                  >
                    <span className="text-[13.5px] font-medium text-[#111112]">
                      {label}
                    </span>
                    <span className="text-[12.5px] text-[#16803c]">
                      {result}
                    </span>
                  </div>
                ))}

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-[4px]">
                  <span className="text-[14px] font-semibold text-[#111112]">
                    Total spent: $7.00 of $15.00 budget cap
                  </span>
                  <a
                    href={WEBAPP_URL}
                    className="rounded-full bg-[#0064d4] px-[16px] py-[9px] text-[13px] font-semibold text-white hover:bg-[#0055b8]"
                  >
                    Open in Box
                  </a>
                </div>
              </div>
            </div>

            <div className="flex w-full shrink-0 flex-col items-start gap-[14px] lg:w-[390px] lg:pr-[12px]">
              <h2 className="text-[26px] font-medium leading-[1.2] tracking-[-0.018em] text-[#1c1b18] sm:text-[28px]">
                Keys stay outside.
                <br />
                Proof lands in Box.
              </h2>
              <p className="text-[15px] leading-[1.58] text-[#6b6960]">
                API credentials never enter the agent&apos;s Sprite computer.
                Every risky action saves an undo snapshot and pauses for your
                approval on Web, Desktop, Telegram, Slack, or voice — ending
                with a verified Box Proof Receipt.
              </p>
              <Link
                href="/firewall"
                className="text-[14.5px] font-medium text-[#0064d4] hover:underline"
              >
                See how Approval Firewall works -&gt;
              </Link>
            </div>
          </div>
        </section>

        {/* Section — What people run on Infinite */}
        <section className="flex flex-col gap-[24px] px-6 pb-[16px] pt-[56px] lg:px-[80px]">
          <h2 className="text-[28px] font-normal tracking-[-0.02em] text-[#1c1b18] sm:text-[34px]">
            What people run on Infinite.
          </h2>
          <div className="grid grid-cols-1 gap-[16px] md:grid-cols-3">
            {EXAMPLES.map((item) => (
              <div
                key={item.title}
                className="flex flex-col gap-[12px] rounded-[12px] bg-[#efede7] p-[28px]"
              >
                <h3 className="text-[18px] font-medium tracking-[-0.008em] text-[#1c1b18]">
                  {item.title}
                </h3>
                <p className="text-[14.5px] leading-[1.55] text-[#6b6960]">
                  {item.body}
                </p>
                <span className="mt-auto font-[family-name:var(--font-inter)] text-[13px] font-medium text-[#0064d4]">
                  {item.meta}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Section — Works With Your Favorite Agentic Platforms */}
        <section className="flex flex-col gap-[28px] px-6 py-[56px] lg:px-[80px]">
          <div className="flex flex-col items-start justify-between gap-4 lg:flex-row lg:items-end">
            <div className="flex flex-col gap-[10px]">
              <h2 className="text-[28px] font-normal tracking-[-0.02em] text-[#1c1b18] sm:text-[34px]">
                Works with your favorite agentic platforms.
              </h2>
              <p className="max-w-[680px] text-[15.5px] leading-[1.55] text-[#6b6960]">
                Infinite leads the coding agents you already love inside its
                persistent Fly.io Sprite — adding long-horizon planning,
                automated quality checks, and the Approval Firewall to every
                run.
              </p>
            </div>
            <span className="shrink-0 font-[family-name:var(--font-inter)] text-[13px] font-medium text-[#0064d4]">
              Pre-installed inside Fly.io Sprites
            </span>
          </div>

          <div className="grid grid-cols-1 gap-[16px] sm:grid-cols-2 lg:grid-cols-4">
            {/* Claude Code */}
            <div className="flex flex-col gap-[14px] rounded-[14px] border border-[#e5e2d9] bg-white p-[24px]">
              <div className="flex items-center gap-[12px]">
                <div className="flex size-[42px] shrink-0 items-center justify-center rounded-[10px] border border-[#eae8e1] bg-[#f7f6f2]">
                  <img
                    alt="Claude Code"
                    src="/assets/42f9607ebbcefd60.svg"
                    width={24}
                    height={24}
                  />
                </div>
                <div>
                  <div className="text-[16.5px] font-semibold text-[#1c1b18]">
                    Claude Code
                  </div>
                  <div className="font-[family-name:var(--font-inter)] text-[12px] text-[#6b6960]">
                    Anthropic
                  </div>
                </div>
              </div>
              <p className="text-[13.5px] leading-[1.52] text-[#6b6960]">
                Deep multi-file edits, refactors, and complex feature builds
                inside your Sprite.
              </p>
            </div>

            {/* OpenCode */}
            <div className="flex flex-col gap-[14px] rounded-[14px] border border-[#e5e2d9] bg-white p-[24px]">
              <div className="flex items-center gap-[12px]">
                <div className="flex size-[42px] shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-[#eae8e1] bg-[#f7f6f2]">
                  <img
                    alt="OpenCode"
                    src="/assets/167f74be9d8fe53a.svg"
                    width={42}
                    height={42}
                  />
                </div>
                <div>
                  <div className="text-[16.5px] font-semibold text-[#1c1b18]">
                    OpenCode
                  </div>
                  <div className="font-[family-name:var(--font-inter)] text-[12px] text-[#6b6960]">
                    Open Source
                  </div>
                </div>
              </div>
              <p className="text-[13.5px] leading-[1.52] text-[#6b6960]">
                Fast model-agnostic coding &amp; UI execution with clean
                terminal tool orchestration.
              </p>
            </div>

            {/* Codex */}
            <div className="flex flex-col gap-[14px] rounded-[14px] border border-[#e5e2d9] bg-white p-[24px]">
              <div className="flex items-center gap-[12px]">
                <div className="flex size-[42px] shrink-0 items-center justify-center rounded-[10px] border border-[#eae8e1] bg-[#f7f6f2]">
                  <img
                    alt="Codex"
                    src="/assets/4af9df745be732b3.svg"
                    width={24}
                    height={24}
                  />
                </div>
                <div>
                  <div className="text-[16.5px] font-semibold text-[#1c1b18]">
                    Codex
                  </div>
                  <div className="font-[family-name:var(--font-inter)] text-[12px] text-[#6b6960]">
                    OpenAI
                  </div>
                </div>
              </div>
              <p className="text-[13.5px] leading-[1.52] text-[#6b6960]">
                Autonomous cloud-grade code generation, bug fixes, and automated
                test authoring.
              </p>
            </div>

            {/* Antigravity */}
            <div className="flex flex-col gap-[14px] rounded-[14px] border border-[#e5e2d9] bg-white p-[24px]">
              <div className="flex items-center gap-[12px]">
                <div className="flex size-[42px] shrink-0 items-center justify-center rounded-[10px] border border-[#eae8e1] bg-[#f7f6f2]">
                  <AntigravityIcon />
                </div>
                <div>
                  <div className="text-[16.5px] font-semibold text-[#1c1b18]">
                    Antigravity
                  </div>
                  <div className="font-[family-name:var(--font-inter)] text-[12px] text-[#6b6960]">
                    Google
                  </div>
                </div>
              </div>
              <p className="text-[13.5px] leading-[1.52] text-[#6b6960]">
                Agent-first workspace tasks, browser verification, and
                Gemini-native workflows.
              </p>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
