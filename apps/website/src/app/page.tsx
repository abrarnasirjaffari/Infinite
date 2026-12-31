import Link from "next/link";
import { AgentBrandTile, type AgentBrandId } from "@/components/AgentIcons";
import { ChannelsShowcase } from "@/components/ChannelsShowcase";
import { HeroAppWalkthrough } from "@/components/HeroAppWalkthrough";
import {
  CompetitorResearchInteractiveCard,
  ProofReceiptInteractiveCard,
} from "@/components/InteractiveHomepageCards";
import {
  HeroEntrance,
  MOTION_TIMING,
  Reveal,
  StaggerCard,
} from "@/components/MotionPrimitives";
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
    title: "Ship a full multi-file app from one prompt",
    body: "Parallel agents across Claude Code, OpenCode, and Antigravity build the codebase, pass real compiler/test checks plus Blood Browser QA, and pause at the Approval Firewall before deploy.",
    meta: "Real build & test gate · 0 keys in Sprite",
  },
  {
    title: "Fix an existing GitHub repo & Draft PR",
    body: "Pick any GitHub URL or local folder, save a pre-edit Sprite snapshot, run automated tests and Blood Browser QA, and open a Draft PR via infinite[bot] with 1-hour scoped tokens.",
    meta: "Draft PR via infinite[bot] · 1-click rollback",
  },
  {
    title: "Standalone chat or deep competitor brief",
    body: "Use Standalone Chat for instant Q&A, or let agents browse live sites in Blood Browser on your Sprite, write an executive brief, and ask approval before posting to Slack.",
    meta: "Chat + autonomous research · Box Proof Receipt",
  },
] as const;

const AGENT_STORE_CARDS: Array<{
  id: AgentBrandId;
  name: string;
  meta: string;
  desc: string;
  availability: "Included" | "1-Click Install";
}> = [
  {
    id: "claude",
    name: "Claude Code",
    meta: "CLI",
    desc: "Deep multi-file edits, refactors, and full feature builds inside your Sprite.",
    availability: "Included",
  },
  {
    id: "opencode",
    name: "OpenCode",
    meta: "Web + CLI",
    desc: "Model-agnostic coding agent with standalone Web UI on its own Sprite URL.",
    availability: "Included",
  },
  {
    id: "openclaw",
    name: "OpenClaw",
    meta: "WebChat",
    desc: "Multi-channel personal assistant with its own live WebChat & gateway.",
    availability: "1-Click Install",
  },
  {
    id: "hermes",
    name: "Hermes Agent",
    meta: "Nous · Web UI",
    desc: "Self-improving agent with persistent skills, memory & standalone Web UI.",
    availability: "1-Click Install",
  },
  {
    id: "codex",
    name: "Codex",
    meta: "OpenAI · CLI",
    desc: "Autonomous code generation, test authoring, and existing-repo bugfixes.",
    availability: "Included",
  },
  {
    id: "antigravity",
    name: "Antigravity",
    meta: "Google · Agent",
    desc: "Google's agent-first workspace for browser QA, builds & multi-step runs.",
    availability: "Included",
  },
  {
    id: "cursor",
    name: "Cursor",
    meta: "Agent CLI",
    desc: "Cursor Agent CLI pre-installed inside your Fly.io Sprite for fast codebase edits.",
    availability: "Included",
  },
  {
    id: "vscode",
    name: "VS Code Web",
    meta: "Browser IDE",
    desc: "Full browser IDE (code-server) attached directly to your Sprite files.",
    availability: "1-Click Install",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#1c1b18]">
      <SiteHeader active="home" />

      <main className="relative z-0 mx-auto max-w-[1440px]">
        {/* Section — Hero + Motion-Graphic Explainer Video */}
        <section className="flex flex-col gap-7 px-4 pb-12 pt-10 sm:gap-8 sm:px-6 sm:pt-12 lg:px-20 lg:pt-14">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <h1 className="anim-hero-title max-w-[660px] text-[36px] font-normal leading-[1.09] tracking-[-0.03em] text-[#1c1b18] sm:text-[50px]">
              Give one goal and a budget.
              <br />
              Infinite ships verified work.
            </h1>

            <div className="anim-hero-cta flex flex-wrap items-center gap-x-5 gap-y-2 pb-1">
              <a
                href={WEBAPP_URL}
                className="inline-flex items-center justify-center rounded-full bg-[#1c1b18] px-5 py-2.5 text-[14px] font-medium text-[#f7f6f2] shadow-[0_2px_10px_rgba(28,27,24,0.14)] transition-all duration-200 hover:-translate-y-[1.5px] hover:bg-[#32302a] hover:shadow-[0_8px_20px_rgba(28,27,24,0.2)] active:translate-y-0 active:scale-[0.98]"
              >
                Open Live Web App
              </a>
              <Link
                href="/download"
                className="text-[14px] font-medium text-[#1c1b18] underline decoration-[#cfcbb8] underline-offset-4 transition-colors hover:decoration-[#1c1b18]"
              >
                Desktop App
              </Link>
              <Link
                href="/docs"
                className="group inline-flex items-center gap-1 text-[14px] font-medium text-[#6b6960] transition-colors hover:text-[#1c1b18]"
              >
                <span>Self-host</span>
                <span className="transition-transform duration-150 group-hover:translate-x-0.5">
                  &rarr;
                </span>
              </Link>
            </div>
          </div>

          <HeroEntrance delay={MOTION_TIMING.heroDeckDelay} y={24}>
            <HeroAppWalkthrough />
          </HeroEntrance>
        </section>

        {/* Partner Brand Logos Row */}
        <section className="flex flex-col items-center gap-[18px] px-4 py-[32px] sm:px-6 sm:py-[36px] lg:px-[80px]">
          <Reveal y={12}>
            <p className="text-center text-[14px] font-normal text-[#6b6960]">
              Powered by persistent Fly.io Sprites and open infrastructure
            </p>
          </Reveal>
          <div className="grid w-full grid-cols-2 gap-[12px] sm:grid-cols-3 lg:grid-cols-6">
            {PARTNERS.map((partner, idx) => (
              <StaggerCard
                key={partner.name}
                index={idx}
                stagger={MOTION_TIMING.partnerStagger}
                hoverY={-2}
                className="flex min-w-0 items-center justify-center gap-2 rounded-[10px] border border-transparent bg-[#efede7] px-3 py-[14px] transition-colors duration-200 hover:border-[#dcd8cc] hover:bg-[#eae7df] sm:gap-[9px] sm:px-[14px] sm:py-[16px]"
              >
                <img
                  alt={partner.name}
                  src={partner.src}
                  width={partner.w}
                  height={partner.h}
                  className="shrink-0"
                />
                <span className="truncate text-[12.5px] font-medium text-[#1c1b18] sm:text-[13.5px]">
                  {partner.name}
                </span>
              </StaggerCard>
            ))}
          </div>
        </section>

        {/* Interactive Channels Showcase (WebApp & Desktop, Telegram, Slack) */}
        <Reveal y={24}>
          <ChannelsShowcase />
        </Reveal>

        {/* Example 1 — Competitor Research (Non-Technical) */}
        <Reveal y={26}>
          <section className="px-4 py-[24px] sm:px-6 sm:py-[32px] lg:px-[80px]">
            <div className="flex flex-col items-center gap-[28px] rounded-[14px] bg-[#efede7] p-4 sm:gap-[36px] sm:p-6 lg:flex-row lg:p-[28px]">
              <div className="flex w-full shrink-0 flex-col items-start gap-[14px] lg:w-[390px] lg:pl-[16px]">
                <h2 className="text-[26px] font-medium leading-[1.2] tracking-[-0.018em] text-[#1c1b18] sm:text-[28px]">
                  Research, write, and deliver — not just code
                </h2>
                <p className="text-[15px] leading-[1.58] text-[#6b6960]">
                  Ask Infinite to compare 12 competitors, prepare a pricing
                  brief, and draft your launch message. It browses on its own
                  Sprite, checks every citation, asks before posting to Slack,
                  and archives the PDF in Box.
                </p>
                <a
                  href={WEBAPP_URL}
                  className="group inline-flex items-center gap-1 text-[14.5px] font-medium text-[#0064d4] hover:underline"
                >
                  <span>Try this example in Live App</span>
                  <span className="transition-transform duration-150 group-hover:translate-x-0.5">
                    -&gt;
                  </span>
                </a>
              </div>

              <CompetitorResearchInteractiveCard />
            </div>
          </section>
        </Reveal>

        {/* Example 2 — Proof Receipt & Safety Firewall */}
        <Reveal y={26}>
          <section className="px-4 py-[20px] sm:px-6 sm:py-[24px] lg:px-[80px]">
            <div className="flex flex-col-reverse items-center gap-[28px] rounded-[14px] bg-[#efede7] p-4 sm:gap-[36px] sm:p-6 lg:flex-row lg:p-[28px]">
              <ProofReceiptInteractiveCard />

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
                  className="group inline-flex items-center gap-1 text-[14.5px] font-medium text-[#0064d4] hover:underline"
                >
                  <span>See how Approval Firewall works</span>
                  <span className="transition-transform duration-150 group-hover:translate-x-0.5">
                    -&gt;
                  </span>
                </Link>
              </div>
            </div>
          </section>
        </Reveal>

        {/* Section — What people run on Infinite */}
        <section className="flex flex-col gap-[24px] px-6 pb-[16px] pt-[56px] lg:px-[80px]">
          <Reveal y={16}>
            <h2 className="text-[28px] font-normal tracking-[-0.02em] text-[#1c1b18] sm:text-[34px]">
              What people run on Infinite.
            </h2>
          </Reveal>
          <div className="grid grid-cols-1 gap-[16px] md:grid-cols-3">
            {EXAMPLES.map((item, idx) => (
              <StaggerCard
                key={item.title}
                index={idx}
                stagger={MOTION_TIMING.cardStagger}
                hoverY={-4}
                className="flex flex-col gap-[12px] rounded-[12px] border border-transparent bg-[#efede7] p-[28px] transition-all duration-200 hover:border-[#dcd8cc] hover:bg-[#ebe8e0] hover:shadow-[0_14px_30px_-14px_rgba(28,27,24,0.14)]"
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
              </StaggerCard>
            ))}
          </div>
        </section>

        {/* Section — Included Agents & 1-Click Installs */}
        <section className="flex flex-col gap-7 px-6 py-14 lg:px-20">
          <Reveal y={16}>
            <div className="flex flex-col items-start justify-between gap-4 lg:flex-row lg:items-end">
              <div className="flex flex-col gap-2">
                <h2 className="text-[28px] font-normal tracking-[-0.02em] text-[#1c1b18] sm:text-[34px]">
                  Included in Infinite — plus 1-click installs.
                </h2>
                <p className="max-w-[720px] text-[15px] leading-[1.55] text-[#6b6960]">
                  Claude Code, OpenCode, Codex, Antigravity, and Cursor come
                  included on your Fly.io Sprite. Download and work with
                  OpenClaw, Hermes Agent, or VS Code Web in one click.
                </p>
              </div>
              <Link
                href="/onboarding"
                className="group inline-flex shrink-0 items-center gap-1 font-mono text-[12px] font-medium text-[#0064d4] hover:underline"
              >
                <span>Per-service HTTPS URLs · Fly.io Sprites 2</span>
                <span className="transition-transform duration-150 group-hover:translate-x-0.5">
                  &rarr;
                </span>
              </Link>
            </div>
          </Reveal>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {AGENT_STORE_CARDS.map((agent, idx) => {
              const isIncluded = agent.availability === "Included";
              return (
                <StaggerCard
                  key={agent.id}
                  index={idx}
                  stagger={MOTION_TIMING.agentStagger}
                  hoverY={-4}
                  className="flex"
                >
                  <Link
                    href={`/onboarding?agent=${agent.id}`}
                    className="group flex w-full flex-col gap-2.5 rounded-[14px] border border-[#e5e2d9] bg-white p-5 shadow-[0_2px_8px_rgba(28,27,24,0.03)] transition-all duration-200 hover:border-[#cfcbb8] hover:shadow-[0_14px_30px_-14px_rgba(28,27,24,0.16)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="shrink-0 transition-transform duration-200 group-hover:scale-105">
                          <AgentBrandTile id={agent.id} />
                        </span>
                        <span className="text-[15px] font-semibold text-[#1c1b18]">
                          {agent.name}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[9.5px] font-medium ${
                          isIncluded
                            ? "bg-[#ecfdf3] text-[#16803c]"
                            : "bg-[#efede7] text-[#6b6960]"
                        }`}
                      >
                        {agent.availability}
                      </span>
                    </div>
                    <div className="font-mono text-[10.5px] text-[#8c897e]">
                      {agent.meta}
                    </div>
                    <p className="text-[13px] leading-[1.52] text-[#6b6960]">
                      {agent.desc}
                    </p>
                  </Link>
                </StaggerCard>
              );
            })}
          </div>
        </section>
      </main>

      <Reveal y={18}>
        <SiteFooter />
      </Reveal>
    </div>
  );
}
