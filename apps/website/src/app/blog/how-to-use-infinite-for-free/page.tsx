"use client";

import Link from "next/link";
import { motion, useReducedMotion, useScroll, useSpring } from "framer-motion";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { AgentBrandTile, type AgentBrandId } from "@/components/AgentIcons";
import { HeroEntrance, Reveal } from "@/components/MotionPrimitives";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

const FLY_NUMBERS = [
  { value: "3", label: "Free cloud computers" },
  { value: "$5 / mo", label: "Free usage credit" },
  { value: "100 GB", label: "Storage per computer" },
  { value: "$0 / hr", label: "While sleeping" },
] as const;

const PREINSTALLED_AGENTS: Array<{
  id: AgentBrandId;
  name: string;
  note: string;
}> = [
  { id: "claude", name: "Claude Code", note: "Writes and edits code across files" },
  { id: "opencode", name: "OpenCode", note: "Coding agent with its own web UI" },
  { id: "codex", name: "Codex", note: "Code generation and bug fixes" },
  { id: "antigravity", name: "Antigravity", note: "Builds apps and checks them in a browser" },
  { id: "cursor", name: "Cursor", note: "Cursor agent CLI inside your Sprite" },
];

const ONE_CLICK_AGENTS: Array<{
  id: AgentBrandId;
  name: string;
  note: string;
}> = [
  { id: "openclaw", name: "OpenClaw", note: "Personal assistant with live web chat" },
  { id: "hermes", name: "Hermes Agent", note: "Self-improving agent with memory" },
  { id: "vscode", name: "VS Code Web", note: "Full VS Code editor in your browser" },
];

const FREE_PROVIDERS = [
  {
    name: "Google AI Studio",
    tag: "Best place to start",
    summary:
      "No credit card needed. Gives you a free key for Gemini 4 Hydrogen, Gemini 3.8 Flash, and Gemma 4.",
    url: "https://aistudio.google.com/apikey",
  },
  {
    name: "OpenRouter",
    tag: "14+ free models",
    summary:
      "No credit card needed. Pick any model ending in :free (~50 free requests/day on new accounts).",
    url: "https://openrouter.ai/keys",
  },
  {
    name: "OpenCode Zen",
    tag: "Built into OpenCode",
    summary:
      "Includes free-tier coding models directly inside the OpenCode Console.",
    url: "https://opencode.ai",
  },
  {
    name: "Groq",
    tag: "Fast for quick tasks",
    summary:
      "No credit card needed. Free tier for open models like Qwen and GPT-OSS (100 requests/day).",
    url: "https://console.groq.com/keys",
  },
] as const;

export default function HowToUseInfiniteForFreePage() {
  const prefersReduced = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 30,
    restDelta: 0.001,
  });

  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#1c1b18]">
      <motion.div
        style={{ scaleX: prefersReduced ? 0 : scaleX }}
        className="fixed left-0 right-0 top-0 z-50 h-[2.5px] origin-left bg-[#0064d4]"
      />

      <SiteHeader active="blog" />

      <article className="relative z-0 mx-auto max-w-[740px] px-6 pb-24 pt-10 sm:pt-14">
        <Link
          href="/blog"
          className="group mb-8 inline-flex items-center gap-1.5 text-[13.5px] text-[#6b6960] transition-colors hover:text-[#1c1b18]"
        >
          <ArrowLeft className="size-3.5 transition-transform duration-150 group-hover:-translate-x-0.5" />
          <span>Blog</span>
        </Link>

        {/* Title & Plain Intro */}
        <header className="mb-10">
          <p className="mb-3 font-mono text-[11.5px] uppercase tracking-wider text-[#6b6960]">
            Guide · 2 min read
          </p>
          <h1 className="anim-hero-title text-[34px] font-normal leading-[1.1] tracking-[-0.03em] text-[#1c1b18] sm:text-[46px]">
            How to use Infinite for free
          </h1>
          <HeroEntrance delay={0.08} y={10}>
            <p className="mt-4 text-[17.5px] leading-[1.6] text-[#59574f]">
              You don&apos;t need a paid server or paid AI subscription to use
              Infinite. Fly.io gives you free cloud computers, and several AI
              platforms give you free API keys. Here is the whole setup.
            </p>
          </HeroEntrance>
        </header>

        {/* Hero Image */}
        <HeroEntrance delay={0.14} y={14}>
          <figure className="mb-14 overflow-hidden rounded-[14px] border border-[#e2dfd5] bg-[#efede7]">
            <img
              src="/blog/free-infinite-hero.jpg"
              alt="Fly.io cloud computer connected to Infinite"
              className="aspect-video w-full object-cover"
            />
          </figure>
        </HeroEntrance>

        {/* Section 1 */}
        <Reveal y={16}>
          <section className="mb-14">
            <h2 className="text-[24px] font-medium tracking-[-0.02em] text-[#1c1b18]">
              1. What Fly.io gives you for free
            </h2>
            <p className="mt-3 text-[16px] leading-[1.68] text-[#45433d]">
              Infinite runs your agents on Fly.io <strong>Sprites</strong> —
              private Linux computers in the cloud. On Fly.io&apos;s Free Plan,
              there is no monthly fee per computer. Your Sprite only uses credit
              while it is actively working, and goes to sleep at{" "}
              <strong>$0/hr</strong> when idle.
            </p>

            <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-[12px] border border-[#e2dfd5] bg-[#e2dfd5] sm:grid-cols-4">
              {FLY_NUMBERS.map((item) => (
                <div key={item.label} className="bg-white px-4 py-5">
                  <div className="font-mono text-[22px] font-semibold tracking-tight text-[#1c1b18]">
                    {item.value}
                  </div>
                  <div className="mt-1 text-[13px] text-[#6b6960]">
                    {item.label}
                  </div>
                </div>
              ))}
            </div>

            <p className="mt-3 text-[13.5px] leading-[1.55] text-[#6b6960]">
              New accounts get a $5/month credit (or a $1 trial with no credit
              card). Your files stay saved on disk even while the computer
              sleeps.
            </p>
          </section>
        </Reveal>

        {/* Section 2 */}
        <Reveal y={16}>
          <section className="mb-14">
            <h2 className="text-[24px] font-medium tracking-[-0.02em] text-[#1c1b18]">
              2. Connect Fly.io to Infinite
            </h2>
            <p className="mt-3 text-[16px] leading-[1.68] text-[#45433d]">
              Setup takes under a minute inside{" "}
              <Link
                href="/onboarding"
                className="font-medium text-[#0064d4] underline decoration-[#0064d4]/30 underline-offset-4 hover:decoration-[#0064d4]"
              >
                Infinite Onboarding
              </Link>
              :
            </p>

            <ol className="mt-6 divide-y divide-[#e5e2d9] border-y border-[#e5e2d9]">
              <li className="flex gap-4 py-5">
                <span className="font-mono text-[13px] font-semibold text-[#0064d4]">
                  01
                </span>
                <div>
                  <h3 className="text-[16px] font-medium text-[#1c1b18]">
                    Sign in with Fly.io
                  </h3>
                  <p className="mt-1 text-[15px] leading-[1.6] text-[#59574f]">
                    Click <em>Sign in with Fly.io</em> and confirm the 6-digit
                    code. Infinite automatically creates and connects your free
                    Sprite in about 10 seconds.
                  </p>
                </div>
              </li>
              <li className="flex gap-4 py-5">
                <span className="font-mono text-[13px] font-semibold text-[#0064d4]">
                  02
                </span>
                <div>
                  <h3 className="text-[16px] font-medium text-[#1c1b18]">
                    Paste a free AI API key
                  </h3>
                  <p className="mt-1 text-[15px] leading-[1.6] text-[#59574f]">
                    Pick any free provider from Step 4 below and paste your key.
                    Your key is stored outside the Sprite, so no raw secrets
                    ever sit inside the cloud computer.
                  </p>
                </div>
              </li>
              <li className="flex gap-4 py-5">
                <span className="font-mono text-[13px] font-semibold text-[#0064d4]">
                  03
                </span>
                <div>
                  <h3 className="text-[16px] font-medium text-[#1c1b18]">
                    Pick your agents and start
                  </h3>
                  <p className="mt-1 text-[15px] leading-[1.6] text-[#59574f]">
                    Choose which tools you want active. Infinite gives you
                    private links that only you can open.
                  </p>
                </div>
              </li>
            </ol>
          </section>
        </Reveal>

        {/* Section 3 */}
        <Reveal y={16}>
          <section className="mb-14">
            <h2 className="text-[24px] font-medium tracking-[-0.02em] text-[#1c1b18]">
              3. What&apos;s already installed vs. 1-click install
            </h2>
            <p className="mt-3 text-[16px] leading-[1.68] text-[#45433d]">
              Five coding agents come pre-installed on your Sprite from day one.
              Three more tools can be added in a single click whenever you want
              them.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div className="rounded-[14px] border border-[#e5e2d9] bg-white p-5">
                <div className="mb-4 flex items-center justify-between border-b border-[#efede7] pb-3">
                  <span className="text-[14px] font-medium text-[#1c1b18]">
                    Already installed
                  </span>
                  <span className="font-mono text-[11px] text-[#16803c]">
                    5 ready
                  </span>
                </div>
                <ul className="flex flex-col gap-3.5">
                  {PREINSTALLED_AGENTS.map((agent) => (
                    <li key={agent.id} className="flex items-center gap-3">
                      <AgentBrandTile id={agent.id} />
                      <div className="min-w-0">
                        <div className="text-[14.5px] font-medium text-[#1c1b18]">
                          {agent.name}
                        </div>
                        <div className="text-[12.5px] text-[#6b6960]">
                          {agent.note}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-[14px] border border-[#e5e2d9] bg-white p-5">
                <div className="mb-4 flex items-center justify-between border-b border-[#efede7] pb-3">
                  <span className="text-[14px] font-medium text-[#1c1b18]">
                    1-click install
                  </span>
                  <span className="font-mono text-[11px] text-[#0064d4]">
                    3 optional
                  </span>
                </div>
                <ul className="flex flex-col gap-3.5">
                  {ONE_CLICK_AGENTS.map((agent) => (
                    <li key={agent.id} className="flex items-center gap-3">
                      <AgentBrandTile id={agent.id} />
                      <div className="min-w-0">
                        <div className="text-[14.5px] font-medium text-[#1c1b18]">
                          {agent.name}
                        </div>
                        <div className="text-[12.5px] text-[#6b6960]">
                          {agent.note}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </Reveal>

        {/* Section 4 */}
        <Reveal y={16}>
          <section className="mb-14">
            <h2 className="text-[24px] font-medium tracking-[-0.02em] text-[#1c1b18]">
              4. Where to get free AI API keys
            </h2>
            <p className="mt-3 text-[16px] leading-[1.68] text-[#45433d]">
              Plug any of these free keys into Infinite&apos;s{" "}
              <strong>Agents &amp; Models</strong> tab. You can switch models
              anytime.
            </p>

            <figure className="my-6 overflow-hidden rounded-[14px] border border-[#e2dfd5] bg-[#efede7]">
              <img
                src="/blog/free-api-bridge.jpg"
                alt="Connecting free AI API keys to your Fly.io Sprite"
                className="aspect-video w-full object-cover"
              />
            </figure>

            <div className="divide-y divide-[#e5e2d9] rounded-[14px] border border-[#e5e2d9] bg-white">
              {FREE_PROVIDERS.map((p) => (
                <div
                  key={p.name}
                  className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center"
                >
                  <div className="max-w-[520px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[16px] font-medium text-[#1c1b18]">
                        {p.name}
                      </h3>
                      <span className="rounded-full bg-[#efede7] px-2.5 py-0.5 font-mono text-[11px] text-[#59574f]">
                        {p.tag}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[14px] leading-[1.55] text-[#59574f]">
                      {p.summary}
                    </p>
                  </div>

                  <a
                    href={p.url}
                    target="_blank"
                    rel="noreferrer"
                    className="group inline-flex shrink-0 items-center gap-1 text-[13.5px] font-medium text-[#0064d4] hover:underline"
                  >
                    <span>Get key</span>
                    <ArrowUpRight className="size-3.5 transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </a>
                </div>
              ))}
            </div>
          </section>
        </Reveal>

        {/* Simple Closing CTA */}
        <Reveal y={14}>
          <div className="flex flex-col items-start justify-between gap-4 border-t border-[#dedbd0] pt-8 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-[20px] font-medium text-[#1c1b18]">
                Ready to try it?
              </h2>
              <p className="mt-1 text-[14.5px] text-[#6b6960]">
                Connect your free Fly.io Sprite and start in under a minute.
              </p>
            </div>
            <Link
              href="/onboarding"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1c1b18] px-5 py-2.5 text-[14px] font-medium text-[#f7f6f2] transition-colors hover:bg-[#32302a]"
            >
              <span>Start free setup</span>
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </Reveal>
      </article>

      <SiteFooter />
    </div>
  );
}
