"use client";

import { AlertTriangle, ArrowRight, KeyRound, Lock, ShieldCheck, Sparkles } from "lucide-react";
import { AppLogoOrb } from "./AppLogoOrb";

interface WorkOSLoginGateProps {
  onSignIn: (screenHint?: "sign-in" | "sign-up") => void;
  signingIn?: boolean;
  authError?: string | null;
  onDismissError?: () => void;
}

export function WorkOSLoginGate({
  onSignIn,
  signingIn = false,
  authError = null,
  onDismissError,
}: WorkOSLoginGateProps) {
  return (
    <div className="relative flex min-h-[100dvh] w-full items-center justify-center overflow-hidden bg-[var(--bg-app)] px-4 py-10 text-[var(--ink-primary)]">
      {/* Subtle atmospheric glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          background:
            "radial-gradient(640px circle at 50% 18%, rgba(5, 162, 255, 0.12), transparent 68%)",
        }}
      />

      <div className="relative z-10 w-full max-w-[440px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-[0_24px_64px_-24px_rgba(15,23,42,0.28)] sm:p-8">
        <div className="flex flex-col items-center text-center">
          <AppLogoOrb size={52} />
          <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-1 text-[11px] font-medium tracking-wide text-[var(--ink-secondary)]">
            <Lock className="size-3 text-sky-500" />
            Protected by WorkOS AuthKit
          </div>
          <h1 className="mt-3.5 text-[24px] font-semibold tracking-tight text-[var(--ink-primary)]">
            Sign in to Infinite
          </h1>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--ink-secondary)]">
            Access your private autonomous engineering workspace, Fly.io Sprites, and Approval Firewall.
          </p>
        </div>

        {authError && (
          <div
            role="alert"
            className="mt-5 flex items-start justify-between gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-[12.5px] text-rose-700 dark:text-rose-200"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-500" />
              <span>{authError}</span>
            </div>
            {onDismissError && (
              <button
                type="button"
                onClick={onDismissError}
                className="shrink-0 cursor-pointer text-[11.5px] font-medium underline opacity-80 hover:opacity-100"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        <div className="mt-6 space-y-2.5">
          <button
            type="button"
            disabled={signingIn}
            onClick={() => onSignIn("sign-in")}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-3 text-[14px] font-semibold text-white shadow-sm transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>{signingIn ? "Redirecting to WorkOS..." : "Sign in with WorkOS"}</span>
            <ArrowRight className="size-4" />
          </button>

          <button
            type="button"
            disabled={signingIn}
            onClick={() => onSignIn("sign-up")}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-4 py-2.5 text-[13.5px] font-medium text-[var(--ink-primary)] transition hover:border-sky-500/40 hover:bg-sky-500/5 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Create an account
          </button>
        </div>

        <div className="mt-6 space-y-2.5 border-t border-[var(--border-subtle)] pt-5 text-[12px] text-[var(--ink-secondary)]">
          <div className="flex items-center gap-2.5">
            <Sparkles className="size-3.5 shrink-0 text-sky-500" />
            <span>Isolated per-user Fly.io Sprite workspaces and agent runs</span>
          </div>
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="size-3.5 shrink-0 text-emerald-500" />
            <span>Owner role enforcement on Approval Firewall &amp; live deploys</span>
          </div>
          <div className="flex items-center gap-2.5">
            <KeyRound className="size-3.5 shrink-0 text-amber-500" />
            <span>Zero raw API keys exposed inside sandboxed Sprites</span>
          </div>
        </div>
      </div>
    </div>
  );
}
