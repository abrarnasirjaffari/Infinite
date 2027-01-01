"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { LogoOrb } from "@/components/LogoOrb";
import { HeroEntrance, SPRING_SMOOTH } from "@/components/MotionPrimitives";
import {
  FlyIoIcon,
  GitHubIcon,
  GoogleIcon,
  WorkOSIcon,
} from "@/components/ProviderIcons";
import { API_URL, WEBAPP_URL } from "@/components/SiteHeader";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";

const FREE_PERKS = [
  {
    title: "01 · Free Fly.io Computer",
    desc: "$1 trial without a card, or $5/mo credit with a card. Sleeps automatically at $0/hr.",
  },
  {
    title: "02 · Bring Your Own AI Credits",
    desc: "Plug in Google AI Studio free tier, OpenRouter, Claude, or OpenAI via zero-key Connectors.",
  },
  {
    title: "03 · Approval Firewall + Undo",
    desc: "Auto-snapshots before deploy, send, pay, delete, or submit. Approve from Web, Telegram, or Slack.",
  },
  {
    title: "04 · Verifiable Box Receipts",
    desc: "Every completed task stores screenshots, test logs, and a signed SHA-256 receipt.",
  },
] as const;

function isSafeHttpRedirect(url: unknown): url is string {
  if (typeof url !== "string") return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export default function SignUpPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [authPending, setAuthPending] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const prefersReduced = useReducedMotion();

  async function handleWorkOSSignUp(loginHint?: string) {
    if (authPending) return;
    setAuthPending(true);
    setAuthError(null);
    try {
      const onboardingDest =
        typeof window !== "undefined"
          ? `${window.location.origin}/onboarding${
              loginHint && loginHint.includes("@")
                ? `?email=${encodeURIComponent(loginHint)}`
                : ""
            }`
          : WEBAPP_URL;
      const qs = new URLSearchParams({
        format: "json",
        returnTo: onboardingDest,
        screenHint: "sign-up",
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
        window.location.href = data.url;
        return;
      }
      setAuthError(
        data?.error ||
          `Could not start sign-up (HTTP ${res.status}). Check that the Control Plane API and WorkOS are running.`
      );
    } catch {
      setAuthError(
        "Could not reach the Control Plane API. Make sure the API server is running and try again."
      );
    } finally {
      setAuthPending(false);
    }
  }

  function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = email.trim();
    if (!clean) return;
    void handleWorkOSSignUp(clean);
  }

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[#f7f6f2] text-[#1c1b18] lg:grid-cols-2">
      {/* Left Form Column */}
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
          <h1 className="anim-hero-title text-[32px] font-normal leading-[1.12] tracking-[-0.028em] text-[#1c1b18]">
            Create your free workspace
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
              Never used Fly.io? Creating a free account gives you up to 3
              private Linux computers (8 CPUs · 8 GB RAM · 100 GB) that sleep at
              $0/hr so Infinite runs 24/7.
            </p>

            <Link
              href={`/onboarding?provider=fly${email.trim() ? `&email=${encodeURIComponent(email.trim())}` : ""}${name.trim() ? `&name=${encodeURIComponent(name.trim())}` : ""}`}
              className="inline-flex h-[42px] w-full items-center justify-center gap-2.5 rounded-full bg-[#1c1b18] px-4 text-[13.5px] font-semibold text-[#f7f6f2] transition-all duration-150 hover:-translate-y-[1px] hover:bg-[#312f2a] hover:shadow-[0_6px_16px_rgba(28,27,24,0.2)] active:translate-y-0"
            >
              <FlyIoIcon size={17} color="#F7F6F2" />
              Sign up with Fly.io — Claim Free PC &rarr;
            </Link>
          </div>

          <div className="flex items-center gap-3 py-0.5">
            <span className="h-px flex-1 bg-[#e2dfd5]" />
            <span className="font-mono text-[11px] text-[#8c897e]">
              or sign up with email
            </span>
            <span className="h-px flex-1 bg-[#e2dfd5]" />
          </div>

          <form onSubmit={handleEmailSubmit} className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12.5px] font-medium text-[#1c1b18]">
                  Full name
                </span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Abrar Nasir"
                  className="h-[40px] rounded-[10px] border border-[#dcd8cc] bg-white px-3.5 text-[13.5px] text-[#1c1b18] placeholder:text-[#8c897e] transition-colors focus:border-[#1c1b18] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[12.5px] font-medium text-[#1c1b18]">
                  Email
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="abrar@company.com"
                  className="h-[40px] rounded-[10px] border border-[#dcd8cc] bg-white px-3.5 text-[13.5px] text-[#1c1b18] placeholder:text-[#8c897e] transition-colors focus:border-[#1c1b18] focus:outline-none"
                />
              </label>
            </div>

            <motion.button
              type="submit"
              whileTap={prefersReduced ? undefined : { scale: 0.98 }}
              className="h-[42px] w-full cursor-pointer rounded-full border border-[#dcd8cc] bg-white text-[13.5px] font-medium text-[#1c1b18] transition-colors hover:bg-[#efede7]"
            >
              Continue with email &rarr;
            </motion.button>
          </form>

          {/* 3 Official SVG-Only Provider Buttons (Google · WorkOS · GitHub) */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Sign up with Google", icon: <GoogleIcon size={18} /> },
              { label: "Sign up with WorkOS", icon: <WorkOSIcon size={20} /> },
              { label: "Sign up with GitHub", icon: <GitHubIcon size={18} /> },
            ].map((provider) => (
              <motion.button
                key={provider.label}
                type="button"
                whileHover={prefersReduced ? undefined : { y: -1.5 }}
                whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                onClick={() => void handleWorkOSSignUp()}
                title={provider.label}
                aria-label={provider.label}
                className="flex h-[44px] cursor-pointer items-center justify-center rounded-full border border-[#dcd8cc] bg-white transition-colors hover:border-[#1c1b18]/40 hover:bg-[#faf9f6]"
              >
                {provider.icon}
              </motion.button>
            ))}
          </div>

          {authError && (
            <p
              role="alert"
              className="rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[12.5px] font-medium text-[#991b1b]"
            >
              {authError}
            </p>
          )}

          <p className="text-[13.5px] text-[#6b6960]">
            Already have a workspace?{" "}
            <Link
              href="/login"
              className="font-medium text-[#0064d4] hover:underline"
            >
              Sign in &rarr;
            </Link>
          </p>
        </HeroEntrance>

        <p className="font-mono text-[11px] text-[#8c897e]">
          MIT Open Source · Self-host anytime · Cancel or revoke tokens in 1
          click
        </p>
      </div>

      {/* Right Obsidian Value Panel */}
      <div className="flex flex-col justify-center gap-6 bg-[#141413] px-8 py-14 text-[#f4f4f2] lg:px-16">
        <HeroEntrance delay={0.12} y={14} className="flex flex-col gap-3">
          <span className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-wider text-[#4ade80]">
            <span className="relative flex size-2">
              <span className="anim-live-ring absolute inline-flex size-full rounded-full bg-[#4ade80]/60" />
              <span className="relative inline-flex size-2 rounded-full bg-[#4ade80]" />
            </span>
            Included on Fly.io Free Plan
          </span>
          <h2 className="max-w-[540px] text-[28px] font-normal leading-[1.2] tracking-[-0.024em] text-[#f4f4f2] sm:text-[32px]">
            Up to 3 persistent Linux computers.
            <br />
            ~80+ active agent hours every month.
          </h2>
        </HeroEntrance>

        <div className="flex flex-col gap-3.5">
          {FREE_PERKS.map((perk, idx) => (
            <motion.div
              key={perk.title}
              initial={prefersReduced ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              whileHover={prefersReduced ? undefined : { x: 4 }}
              transition={{ ...SPRING_SMOOTH, delay: 0.2 + idx * 0.065 }}
              className="flex flex-col gap-1 rounded-[12px] border border-[#2b2a26] bg-[#1b1a18] px-5 py-4 transition-colors hover:border-[#3e3d38]"
            >
              <div className="text-[14.5px] font-semibold text-[#f4f4f2]">
                {perk.title}
              </div>
              <p className="text-[13px] leading-[1.5] text-[#a8a59e]">
                {perk.desc}
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}
