"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CheckCircle2, RotateCcw } from "lucide-react";
import { LogoOrb } from "@/components/LogoOrb";
import {
  HeroEntrance,
  SPRING_SMOOTH,
  SPRING_SNAPPY,
} from "@/components/MotionPrimitives";
import {
  FlyIoIcon,
  GitHubIcon,
  GoogleIcon,
  WorkOSIcon,
} from "@/components/ProviderIcons";
import { API_URL, WEBAPP_URL } from "@/components/SiteHeader";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";

function isSafeHttpRedirect(url: unknown): url is string {
  if (typeof url !== "string") return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [authPending, setAuthPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [previewDecision, setPreviewDecision] = useState<
    "pending" | "approved" | "undone"
  >("pending");
  const prefersReduced = useReducedMotion();

  async function handleWorkOSLogin(loginHint?: string) {
    if (authPending) return;
    setAuthPending(true);
    setAuthError(null);
    setNotice(null);
    try {
      const qs = new URLSearchParams({
        format: "json",
        returnTo: WEBAPP_URL,
        screenHint: "sign-in",
      });
      if (loginHint && loginHint.includes("@")) {
        qs.set("loginHint", loginHint);
      }
      const res = await fetchWithTimeout(
        `${API_URL}/api/auth/login?${qs.toString()}`,
        { credentials: "include" },
        12_000
      );
      const data = (await res.json().catch(() => null)) as {
        url?: string;
        error?: string;
      } | null;
      if (res.ok && isSafeHttpRedirect(data?.url)) {
        setNotice("Redirecting to secure sign-in...");
        window.location.href = data.url;
        return;
      }
      setAuthError(
        data?.error ||
          `Could not start sign-in (HTTP ${res.status}). Check that the Control Plane API and WorkOS are running.`
      );
    } catch {
      setAuthError(
        "Could not reach the Control Plane API. Make sure the API server is running and try again."
      );
    } finally {
      setAuthPending(false);
    }
  }

  function handleMagicLink(e: React.FormEvent) {
    e.preventDefault();
    const clean = email.trim();
    if (!clean) return;
    void handleWorkOSLogin(clean);
  }

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[#f7f6f2] text-[#1c1b18] lg:grid-cols-2">
      {/* Left Auth Column */}
      <div className="flex flex-col justify-between px-6 py-10 sm:px-14 lg:px-24 lg:py-12">
        <Link
          href="/"
          className="group inline-flex w-fit items-center gap-2.5"
        >
          <span className="transition-transform duration-300 group-hover:rotate-12 group-hover:scale-105">
            <LogoOrb size={30} />
          </span>
          <span className="text-[17px] font-semibold tracking-[-0.015em] text-[#1c1b18]">
            Infinite
          </span>
        </Link>

        <HeroEntrance
          delay={0.05}
          y={18}
          className="mx-auto my-10 flex w-full max-w-[440px] flex-col gap-4"
        >
          <h1 className="anim-hero-title text-[34px] font-normal leading-[1.12] tracking-[-0.028em] text-[#1c1b18]">
            Welcome back
          </h1>

          {/* Dedicated Fly.io Free Dedicated Cloud PC Section */}
          <div className="flex flex-col gap-3 rounded-[14px] border border-[#dcd8cc] bg-[#efede7] p-4 shadow-[0_6px_20px_-12px_rgba(28,27,24,0.12)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FlyIoIcon size={18} color="#7C3AED" />
                <span className="text-[13px] font-semibold text-[#1c1b18]">
                  Fly.io · Free Dedicated Cloud PC
                </span>
              </div>
              <span className="rounded-full bg-[#dcfce7] px-2.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#15803d]">
                FREE 8 vCPU
              </span>
            </div>

            <p className="text-[12.5px] leading-[1.52] text-[#57544c]">
              New to Fly.io? Connect your free Fly.io cloud computer (8 CPUs · 8
              GB RAM · 100 GB) — Infinite runs code &amp; browses on it
              privately, never touching your laptop.
            </p>

            <Link
              href={`/onboarding?provider=fly${email.trim() ? `&email=${encodeURIComponent(email.trim())}` : ""}`}
              className="inline-flex h-[42px] w-full items-center justify-center gap-2.5 rounded-full bg-[#1c1b18] px-4 text-[13.5px] font-semibold text-[#f7f6f2] transition-all duration-150 hover:-translate-y-[1px] hover:bg-[#312f2a] hover:shadow-[0_6px_16px_rgba(28,27,24,0.2)] active:translate-y-0"
            >
              <FlyIoIcon size={17} color="#F7F6F2" />
              Sign in with Fly.io — Connect Free PC
            </Link>
          </div>

          {/* Hairline Divider */}
          <div className="flex items-center gap-3 py-0.5">
            <span className="h-px flex-1 bg-[#e2dfd5]" />
            <span className="font-mono text-[11px] text-[#8c897e]">
              or sign in with
            </span>
            <span className="h-px flex-1 bg-[#e2dfd5]" />
          </div>

          {/* 3 Official SVG-Only Provider Buttons (Google · WorkOS · GitHub) */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Sign in with Google", icon: <GoogleIcon size={18} /> },
              { label: "Sign in with WorkOS", icon: <WorkOSIcon size={20} /> },
              { label: "Sign in with GitHub", icon: <GitHubIcon size={18} /> },
            ].map((provider) => (
              <motion.button
                key={provider.label}
                type="button"
                whileHover={prefersReduced ? undefined : { y: -1.5 }}
                whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                onClick={() => void handleWorkOSLogin()}
                title={provider.label}
                aria-label={provider.label}
                className="flex h-[44px] cursor-pointer items-center justify-center rounded-full border border-[#dcd8cc] bg-white transition-colors hover:border-[#1c1b18]/40 hover:bg-[#faf9f6]"
              >
                {provider.icon}
              </motion.button>
            ))}
          </div>

          {/* Email Magic Link Form */}
          <form onSubmit={handleMagicLink} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12.5px] font-medium text-[#1c1b18]">
                Work email
              </span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="abrar@company.com"
                className="h-[42px] rounded-[10px] border border-[#dcd8cc] bg-white px-3.5 text-[13.5px] text-[#1c1b18] placeholder:text-[#8c897e] transition-colors focus:border-[#1c1b18] focus:outline-none"
              />
            </label>

            <motion.button
              type="submit"
              whileTap={prefersReduced ? undefined : { scale: 0.98 }}
              className="h-[42px] w-full cursor-pointer rounded-full border border-[#dcd8cc] bg-white text-[13.5px] font-medium text-[#1c1b18] transition-colors hover:bg-[#efede7]"
            >
              Send magic link
            </motion.button>
          </form>

          <AnimatePresence>
            {authError && (
              <motion.p
                role="alert"
                initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[12.5px] font-medium text-[#991b1b]"
              >
                {authError}
              </motion.p>
            )}
            {!authError && notice && (
              <motion.p
                initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="rounded-lg bg-[#eff6ff] px-3 py-2 text-[12.5px] font-medium text-[#0064d4]"
              >
                {notice}
              </motion.p>
            )}
          </AnimatePresence>

          <p className="text-[13.5px] text-[#6b6960]">
            New to Infinite?{" "}
            <Link
              href="/signup"
              className="font-medium text-[#0064d4] hover:underline"
            >
              Create a free workspace &rarr;
            </Link>
          </p>
        </HeroEntrance>

        <p className="font-mono text-[11px] text-[#8c897e]">
          0 raw API keys inside Sprites · Protected by WorkOS &amp; Approval
          Firewall
        </p>
      </div>

      {/* Right Obsidian Live Studio Showcase */}
      <div className="flex flex-col justify-between gap-8 bg-[#141413] px-8 py-12 text-[#f4f4f2] lg:px-14 lg:py-14">
        <HeroEntrance delay={0.12} y={16} className="flex flex-col gap-3">
          <span className="font-mono text-[10.5px] font-medium uppercase tracking-wider text-[#60a5fa]">
            Your Dedicated Cloud Computer · Ready in 10 Seconds
          </span>
          <h2 className="max-w-[540px] text-[28px] font-normal leading-[1.18] tracking-[-0.024em] text-[#f4f4f2] sm:text-[32px]">
            Your AI team, running on your own private computer.
          </h2>
          <p className="max-w-[540px] text-[14px] leading-[1.58] text-[#9d9a92]">
            Keep your laptop closed. Infinite plans, builds, tests in Blood
            Browser, and pauses at the Approval Firewall before anything ships.
          </p>
        </HeroEntrance>

        {/* Live Workspace Card */}
        <HeroEntrance
          delay={0.2}
          y={20}
          className="overflow-hidden rounded-[16px] border border-[#2d2c28] bg-[#1a1917] shadow-[0_24px_56px_-14px_rgba(0,0,0,0.55)]"
        >
          <div className="flex items-center justify-between border-b border-[#282724] bg-[#151413] px-4 py-2.5 font-mono text-[11px]">
            <span className="inline-flex items-center gap-2 font-semibold text-[#4ade80]">
              <span className="relative flex size-2">
                <span className="anim-live-ring absolute inline-flex size-full rounded-full bg-[#4ade80]/60" />
                <span className="relative inline-flex size-2 rounded-full bg-[#4ade80]" />
              </span>
              infinite-sprite-01 · Virginia (iad)
            </span>
            <span className="text-[#a8a59e]">0 raw keys in VM</span>
          </div>

          <div className="flex flex-col gap-4 p-5">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { k: "CPU", v: "8 vCPUs", green: false },
                { k: "MEMORY", v: "8 GB RAM", green: false },
                { k: "STORAGE", v: "100 GB", green: false },
                { k: "FREE PLAN", v: "$5/mo · $0 idle", green: true },
              ].map((stat, idx) => (
                <motion.div
                  key={stat.k}
                  initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...SPRING_SMOOTH, delay: 0.26 + idx * 0.05 }}
                  className="rounded-[10px] border border-[#272622] bg-[#131211] px-3 py-2.5"
                >
                  <div className="font-mono text-[9.5px] text-[#8c897e]">
                    {stat.k}
                  </div>
                  <div
                    className={`mt-0.5 text-[13.5px] font-semibold ${
                      stat.green ? "text-[#4ade80]" : "text-[#f4f4f2]"
                    }`}
                  >
                    {stat.v}
                  </div>
                </motion.div>
              ))}
            </div>

            <div className="flex flex-col gap-2 rounded-[12px] border border-[#272622] bg-[#131211] p-4">
              <span className="font-mono text-[10px] uppercase tracking-wide text-[#8c897e]">
                Recent Autonomous Run · Acme Cloud ($6.82 / $15)
              </span>
              {[
                {
                  mark: "✓",
                  text: "CEO planned 4 pages (Home, Pricing, Docs, Contact) in 310ms",
                  cls: "text-[#d6d3cb]",
                },
                {
                  mark: "✓",
                  text: "CTO auto-fixed missing annual toggle & 390px mobile overflow",
                  cls: "text-[#d6d3cb]",
                },
                {
                  mark: "✓",
                  text: "Blood Browser verified 14 / 14 visual & link checks (0px overflow)",
                  cls: "text-[#86efac]",
                },
                {
                  mark: "●",
                  text: "CFO paused at Approval Firewall · Snapshot #14 armed",
                  cls: "text-[#93c5fd]",
                },
              ].map((row, idx) => (
                <motion.div
                  key={row.text}
                  initial={prefersReduced ? false : { opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ ...SPRING_SMOOTH, delay: 0.34 + idx * 0.06 }}
                  className={`flex items-start gap-2 text-[12.5px] ${row.cls}`}
                >
                  <span className="font-mono font-semibold">{row.mark}</span>
                  <span>{row.text}</span>
                </motion.div>
              ))}
            </div>

            {/* Interactive Approval Firewall Card */}
            <div className="flex flex-col gap-2.5 rounded-[12px] border border-[#2563eb] bg-[#131211] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-[#f4f4f2]">
                  Approval Firewall · Publish to acme-cloud.fly.dev?
                </span>
                <span className="font-mono text-[10.5px] font-medium text-[#60a5fa]">
                  Snapshot #14 · $0.18
                </span>
              </div>

              <AnimatePresence mode="wait">
                {previewDecision === "pending" ? (
                  <motion.div
                    key="pending"
                    initial={prefersReduced ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={SPRING_SNAPPY}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="text-[12px] text-[#8c897e]">
                      Pinged WebApp, Tauri Tray, Telegram &amp; Slack
                    </span>
                    <div className="flex items-center gap-2">
                      <motion.button
                        type="button"
                        whileTap={prefersReduced ? undefined : { scale: 0.95 }}
                        onClick={() => setPreviewDecision("approved")}
                        className="cursor-pointer rounded-full bg-[#2563eb] px-3.5 py-1.5 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#1d4ed8]"
                      >
                        Approve Once
                      </motion.button>
                      <motion.button
                        type="button"
                        whileTap={prefersReduced ? undefined : { scale: 0.95 }}
                        onClick={() => setPreviewDecision("undone")}
                        className="cursor-pointer rounded-full border border-[#383733] bg-[#22211e] px-3 py-1.5 text-[11.5px] font-medium text-[#fca5a5] transition-colors hover:bg-[#2c2b27]"
                      >
                        Undo
                      </motion.button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="decided"
                    initial={prefersReduced ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={SPRING_SNAPPY}
                    className="flex items-center justify-between gap-2 text-[12px]"
                  >
                    <span
                      className={`inline-flex items-center gap-1.5 font-medium ${
                        previewDecision === "approved"
                          ? "text-[#86efac]"
                          : "text-[#fca5a5]"
                      }`}
                    >
                      <CheckCircle2 className="size-3.5" />
                      {previewDecision === "approved"
                        ? "Published live · Box Proof Receipt #0042 saved"
                        : "Halted · Rolled back cleanly to Snapshot #14"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewDecision("pending")}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#c4c2ba] hover:text-white"
                    >
                      <RotateCcw className="size-3" />
                      Reset
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </HeroEntrance>

        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#8c897e]">
          <span>WebApp · Tauri v2 Desktop · Telegram · Slack</span>
          <span>Box Proof Receipts · Pinecone 48h Memory</span>
        </div>
      </div>
    </div>
  );
}
