"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, X } from "lucide-react";
import {
  HeroEntrance,
  Reveal,
  SPRING_SMOOTH,
  SPRING_SNAPPY,
} from "@/components/MotionPrimitives";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

type BlogCategory = "All" | "Engineering" | "Security" | "Changelog";

interface BlogPost {
  id: string;
  tag: string;
  category: Exclude<BlogCategory, "All">;
  date: string;
  readTime: string;
  title: string;
  excerpt: string;
  body: string[];
  snippet?: string;
}

const FEATURED_POST: BlogPost = {
  id: "deterministic-approval-firewall",
  tag: "SECURITY",
  category: "Security",
  date: "Dec 28, 2026",
  readTime: "6 min read",
  title: "Why we built a deterministic Approval Firewall on Fly.io Sprites",
  excerpt:
    "Autonomous agents should work for 48 hours without hand-holding — and stop cold before deploying, paying, emailing, or deleting. Here is how SHA-256 command locks, 1-time tokens, and zero-key Sprites Connectors guarantee it.",
  body: [
    "Most autonomous agents fail at one of two extremes: either they stop after writing a rough draft, or they hold raw API keys inside the execution sandbox and run irreversible actions without human sign-off.",
    "In Infinite, the Fly.io Sprite holds zero raw credentials. Every external call — Fly.io deploy, Google Gemini, Pinecone, Deepgram, and Box — passes through a zero-key Sprites Connector outside the VM.",
    "Before any risky action (deploy, send, pay, delete, submit) runs, our Control Plane computes a canonical SHA-256 commandHash, mints a single-use confirmToken (blocking replays and tampering with HTTP 409), captures a native Fly.io Sprite checkpoint, and pings WebApp, Tauri Desktop, Telegram, and Slack simultaneously.",
  ],
  snippet: `$ env | grep -E 'KEY|TOKEN'        # -> 0 matches in Sprite
$ firewall.lock(fly.deploy)        # -> sha256:8f3c91a4e20b
$ sprite.snapshot('pre-deploy')    # -> Snapshot #14 armed
$ box.archive(proofBundle)         # -> 5 files signed`,
};

const POSTS: BlogPost[] = [
  {
    id: "sign-in-with-fly-free-pc",
    tag: "ENGINEERING",
    category: "Engineering",
    date: "Dec 28, 2026",
    readTime: "4 min read",
    title: "Sign in with Fly.io: give every user a free 8-vCPU cloud PC",
    excerpt:
      "Using official fly.io/auth.md registration so users bring their own free Fly.io Sprite — cutting SaaS compute bills by 99%.",
    body: [
      "Fly.io's Free Plan includes $5/month of usage across up to 3 persistent Linux Sprites (8 vCPUs, 8 GB RAM, 100 GB disk each) that sleep automatically at $0/hr when idle.",
      "By integrating Fly.io's official agentic registration (fly.io/auth.md, powered by WorkOS), anyone can sign in from a browser, claim their free Fly.io computer in 10 seconds, and run Infinite on the web with zero local setup.",
    ],
  },
  {
    id: "blood-browser-26mb",
    tag: "PERFORMANCE",
    category: "Engineering",
    date: "Dec 27, 2026",
    readTime: "5 min read",
    title: "Replacing Chromium with 26 MB Blood Browser inside Sprites",
    excerpt:
      "How we dropped browser RAM from 980 MB to 29 MB and captured 1440×900 + 390×844 QA screenshots in 20ms.",
    body: [
      "Headless Chromium consumes ~300 MB on disk and nearly 1 GB of RAM per session inside a sandbox. Swapping to Blood Browser (MIT, single 26 MB binary) let our 3-role Quality Gate verify both desktop (1440×900) and mobile (390×844) layouts in ~20ms.",
      "Blood Browser also exposes a native MCP server and CDP endpoint so Claude Code, Codex, and our Proof Checker inspect real DOM overflow and broken links before any deliverable is marked complete.",
    ],
  },
  {
    id: "dedicated-agent-identity",
    tag: "SECURITY",
    category: "Security",
    date: "Dec 26, 2026",
    readTime: "5 min read",
    title: "Dedicated Agent Identity: infinite[bot] & OTP-scrubbed AgentMail",
    excerpt:
      "Why agents should never touch personal passwords: 1-hour repo-scoped tokens, hard-blocked self-merge, and 1-click revoke.",
    body: [
      "Giving an AI agent your personal GitHub PAT or personal inbox is an unnecessary blast radius. Infinite acts as its own teammate: infinite[bot] mints 1-hour repo-scoped tokens that can open Draft PRs while self-merge stays hard-blocked.",
      "Meanwhile, AgentMail automatically scrubs 6-digit OTP codes and password-reset links before the agent ever sees incoming mail, and a 1-click revoke button invalidates active tokens immediately.",
    ],
  },
  {
    id: "48h-crash-recovery",
    tag: "ARCHITECTURE",
    category: "Engineering",
    date: "Dec 25, 2026",
    readTime: "4 min read",
    title: "48-Hour crash recovery without blindly retrying risky actions",
    excerpt:
      "Atomic milestone checkpoints resume safe coding steps automatically while holding deploys safely at the Approval Firewall.",
    body: [
      "Every milestone writes atomic state JSON to both the Control Plane and /home/sprite/workspace/.infinite/state/ alongside a native Fly.io Sprite checkpoint.",
      "On restart or crash recovery, safe coding/QA steps resume from the exact last milestone while risky side effects (deploy, pay, send, delete) are never blindly retried — they hold safely for human review.",
    ],
  },
  {
    id: "thin-tauri-v2-desktop",
    tag: "DESKTOP",
    category: "Changelog",
    date: "Dec 24, 2026",
    readTime: "3 min read",
    title: "Building a thin Tauri v2 tray wrapper for native OS alerts",
    excerpt:
      "Why we shipped a lightweight Rust desktop shell for live system tray status, 80% budget warnings, and instant Esc×2 stop.",
    body: [
      "Our thin Tauri v2 shell (apps/desktop) wraps the live WebApp without duplicating UI code. Closing the window keeps the tray alive so Approval Firewall alerts and 80% budget warnings arrive as native macOS, Windows, and Linux notifications.",
      "Right from the tray menu, you can jump straight to Approvals, Proof & Budget, or trigger a verified 0-worker Emergency Stop.",
    ],
  },
  {
    id: "editable-pinecone-memory",
    tag: "MEMORY",
    category: "Changelog",
    date: "Dec 23, 2026",
    readTime: "4 min read",
    title: "Editable long-horizon memory with Pinecone & zero-key Connectors",
    excerpt:
      "Letting users inspect, search by meaning, edit, and delete what their autonomous agent remembers across runs.",
    body: [
      "Opaque AI memory frustrates users when an agent remembers stale preferences. Infinite indexes preferences, 48-hour task context, and Hermes bug-fix lessons in Pinecone serverless (768-dim cosine) through a zero-key Sprite Connector.",
      "Inside Proof, Budget & Memory, you can view every stored memory, search semantically, add notes, inline-edit, or delete entries in one click.",
    ],
  },
];

const FILTERS: BlogCategory[] = ["All", "Engineering", "Security", "Changelog"];

export default function BlogPage() {
  const [filter, setFilter] = useState<BlogCategory>("All");
  const [readingPost, setReadingPost] = useState<BlogPost | null>(null);
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (!readingPost) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setReadingPost(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [readingPost]);

  const visiblePosts =
    filter === "All"
      ? POSTS
      : POSTS.filter((p) => p.category === filter);

  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#1c1b18]">
      <SiteHeader active="blog" />

      <main className="relative z-0 mx-auto max-w-[1440px] px-6 py-14 lg:px-20">
        {/* Header + Filter Capsule */}
        <div className="flex flex-col justify-between gap-6 pb-10 sm:flex-row sm:items-end">
          <div className="flex flex-col gap-2">
            <h1 className="anim-hero-title text-[38px] font-normal leading-[1.1] tracking-[-0.03em] text-[#1c1b18] sm:text-[48px]">
              Blog
            </h1>
            <HeroEntrance delay={0.1} y={12}>
              <p className="text-[15.5px] text-[#6b6960]">
                Engineering notes on Fly.io Sprites, zero-key security, and
                autonomous QA.
              </p>
            </HeroEntrance>
          </div>

          <HeroEntrance delay={0.14} y={12}>
            <div
              role="tablist"
              aria-label="Filter blog posts"
              className="inline-flex w-fit items-center gap-1 rounded-full border border-[#e2dfd5] bg-[#efede7] p-1"
            >
              {FILTERS.map((cat) => {
                const active = filter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(cat)}
                    className={`relative cursor-pointer rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors ${
                      active
                        ? "text-[#1c1b18]"
                        : "text-[#6b6960] hover:text-[#1c1b18]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="blog-filter-pill"
                        transition={
                          prefersReduced ? { duration: 0 } : SPRING_SNAPPY
                        }
                        className="absolute inset-0 rounded-full bg-white shadow-[0_1px_3px_rgba(24,23,20,0.1)]"
                      />
                    )}
                    <span className="relative z-10">{cat}</span>
                  </button>
                );
              })}
            </div>
          </HeroEntrance>
        </div>

        {/* Featured Editorial Card */}
        <AnimatePresence mode="wait">
          {(filter === "All" || filter === "Security") && (
            <motion.section
              key="featured-post"
              initial={prefersReduced ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -10 }}
              transition={SPRING_SMOOTH}
              className="mb-10 flex flex-col items-center gap-8 rounded-[16px] bg-[#efede7] p-6 lg:flex-row lg:p-7"
            >
              <div className="flex w-full flex-col gap-4 rounded-[12px] border border-[#2c2b28] bg-[#141413] p-6 text-[#f4f4f2] lg:w-[54%]">
                <span className="font-mono text-[10.5px] font-medium uppercase tracking-wider text-[#60a5fa]">
                  Featured Architecture · {FEATURED_POST.date}
                </span>
                <div className="text-[19px] font-medium tracking-[-0.015em] text-[#f4f4f2]">
                  Sprite VM (0 Keys) &rarr; Approval Firewall &rarr; Box Proof
                </div>
                <pre className="m-0 overflow-x-auto rounded-[10px] border border-[#2b2a27] bg-[#1c1b19] p-4 font-mono text-[11.5px] leading-[1.7] text-[#d4d4d8]">
                  <code>
                    <span className="text-[#4ade80]">
                      {
                        "$ env | grep -E 'KEY|TOKEN'        # -> 0 matches in Sprite\n"
                      }
                    </span>
                    <span className="text-[#93c5fd]">
                      {
                        "$ firewall.lock(fly.deploy)        # -> sha256:8f3c91a4e20b\n"
                      }
                    </span>
                    {
                      "$ sprite.snapshot('pre-deploy')    # -> Snapshot #14 armed\n"
                    }
                    <span className="text-[#fcd34d]">
                      {"$ box.archive(proofBundle)         # -> 5 files signed"}
                    </span>
                  </code>
                </pre>
                <span className="font-mono text-[11px] text-[#8c897e]">
                  Zero prompt-injection key exfiltration · 1-click OS rollback
                </span>
              </div>

              <div className="flex flex-1 flex-col items-start gap-3.5 lg:pr-4">
                <span className="font-mono text-[11px] font-medium uppercase tracking-wide text-[#0064d4]">
                  {FEATURED_POST.tag} · {FEATURED_POST.date} ·{" "}
                  {FEATURED_POST.readTime}
                </span>
                <h2 className="text-[26px] font-medium leading-[1.18] tracking-[-0.02em] text-[#1c1b18] sm:text-[29px]">
                  {FEATURED_POST.title}
                </h2>
                <p className="text-[15px] leading-[1.58] text-[#6b6960]">
                  {FEATURED_POST.excerpt}
                </p>
                <button
                  type="button"
                  onClick={() => setReadingPost(FEATURED_POST)}
                  className="group inline-flex cursor-pointer items-center gap-1.5 text-[14.5px] font-medium text-[#0064d4] hover:underline"
                >
                  Read post
                  <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                </button>
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* 3-Column Article Grid */}
        <AnimatePresence mode="wait">
          <motion.section
            key={filter}
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReduced ? undefined : { opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
          >
            {visiblePosts.map((post, idx) => (
              <motion.article
                key={post.id}
                onClick={() => setReadingPost(post)}
                initial={prefersReduced ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={prefersReduced ? undefined : { y: -4 }}
                transition={{
                  ...SPRING_SMOOTH,
                  delay: idx * 0.045,
                }}
                className="group flex cursor-pointer flex-col gap-3 rounded-[14px] border border-[#e5e2d9] bg-white p-6 shadow-[0_2px_8px_rgba(28,27,24,0.03)] transition-all duration-200 hover:border-[#cfcbb8] hover:shadow-[0_14px_30px_-14px_rgba(28,27,24,0.16)]"
              >
                <span className="font-mono text-[10.5px] font-medium uppercase tracking-wide text-[#0064d4]">
                  {post.tag} · {post.date}
                </span>
                <h3 className="text-[18px] font-medium leading-[1.3] tracking-[-0.012em] text-[#1c1b18] transition-colors group-hover:text-[#0064d4]">
                  {post.title}
                </h3>
                <p className="text-[13.5px] leading-[1.56] text-[#6b6960]">
                  {post.excerpt}
                </p>
                <span className="mt-auto inline-flex items-center gap-1 pt-2 text-[13px] font-medium text-[#1c1b18]">
                  <span>Read</span>
                  <span className="transition-transform duration-150 group-hover:translate-x-0.5">
                    &rarr;
                  </span>
                </span>
              </motion.article>
            ))}
          </motion.section>
        </AnimatePresence>
      </main>

      {/* Three-Layer Animated Editorial Article Reader Modal */}
      <AnimatePresence>
        {readingPost && (
          <motion.div
            key="blog-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={readingPost.title}
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReduced ? undefined : { opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setReadingPost(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1b18]/50 p-4 backdrop-blur-xs"
          >
            <motion.div
              key="blog-modal-panel"
              initial={
                prefersReduced ? false : { opacity: 0, y: 18, scale: 0.97 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                prefersReduced ? undefined : { opacity: 0, y: 12, scale: 0.98 }
              }
              transition={SPRING_SNAPPY}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[85vh] w-full max-w-[680px] flex-col gap-5 overflow-y-auto rounded-[18px] border border-[#e5e2d9] bg-[#f7f6f2] p-7 shadow-2xl sm:p-9"
            >
              <div className="flex items-start justify-between gap-4">
                <span className="font-mono text-[11px] font-medium uppercase tracking-wide text-[#0064d4]">
                  {readingPost.tag} · {readingPost.date} ·{" "}
                  {readingPost.readTime}
                </span>
                <button
                  type="button"
                  onClick={() => setReadingPost(null)}
                  aria-label="Close article"
                  className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-[#efede7] text-[#1c1b18] transition-colors hover:bg-[#e5e2d9]"
                >
                  <X className="size-4" />
                </button>
              </div>
              <h2 className="text-[26px] font-medium leading-[1.2] tracking-[-0.02em] text-[#1c1b18]">
                {readingPost.title}
              </h2>
              {readingPost.snippet && (
                <pre className="m-0 overflow-x-auto rounded-[12px] bg-[#141413] p-4 font-mono text-[12px] leading-[1.7] text-[#e4e3de]">
                  <code>{readingPost.snippet}</code>
                </pre>
              )}
              <div className="flex flex-col gap-4 text-[15px] leading-[1.65] text-[#45433d]">
                {readingPost.body.map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <Reveal y={18}>
        <SiteFooter />
      </Reveal>
    </div>
  );
}
