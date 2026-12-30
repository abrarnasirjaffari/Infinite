"use client";

import { useState } from "react";
import type { BoxVaultStatus } from "@infinite/shared";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";

interface BoxTokenHealthBarProps {
  boxStatus: BoxVaultStatus | null;
  onRefreshBoxToken: (payload: {
    token?: string;
    mode?: "developer_token" | "ccg_refresh";
    persistEnv?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  compact?: boolean;
}

export function BoxTokenHealthBar({
  boxStatus,
  onRefreshBoxToken,
  compact = false,
}: BoxTokenHealthBarProps) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);

  const isLive = boxStatus?.mode === "box_live";
  const health =
    boxStatus?.tokenHealth ||
    (isLive ? "healthy" : boxStatus?.configured ? "expired" : "unconfigured");
  const authMode = boxStatus?.authMode || "unconfigured";
  const mins = boxStatus?.expiresInMinutes;

  const badgeTone =
    health === "healthy"
      ? "bg-[var(--bg-success-soft)] text-[var(--accent-green)]"
      : health === "expiring_soon"
        ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
        : health === "expired"
          ? "bg-[var(--bg-danger-soft)] text-[var(--accent-red)]"
          : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]";

  const badgeText =
    health === "healthy"
      ? authMode === "ccg_auto_refresh"
        ? "Box CCG · Auto-Refresh"
        : typeof mins === "number"
          ? `Box Live · ~${mins}m left`
          : "Box Live · Healthy"
      : health === "expiring_soon"
        ? `Expiring Soon · ${typeof mins === "number" ? `${mins}m` : "<10m"} left`
        : health === "expired"
          ? "Token Expired · Local Fallback"
          : "Local Signed Vault";

  async function submitToken(raw: string) {
    const clean = raw.trim();
    if (!clean) {
      setFeedback({ tone: "error", text: "Paste a Box 60-min Developer Token first." });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await onRefreshBoxToken({
        token: clean,
        mode: "developer_token",
        persistEnv: true,
      });
      if (res.ok) {
        setTokenInput("");
        setPasteOpen(false);
        setFeedback({
          tone: "ok",
          text: "Box Developer Token verified and refreshed (60m window reset).",
        });
      } else {
        setFeedback({
          tone: "error",
          text: res.error || "Box rejected that token.",
        });
      }
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Failed to refresh Box token.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOneClickClipboardRefresh() {
    setFeedback(null);
    if (typeof navigator !== "undefined" && navigator.clipboard?.readText) {
      try {
        const clip = (await navigator.clipboard.readText()).trim();
        if (clip.length >= 16 && clip.length <= 512 && !/\s/.test(clip)) {
          await submitToken(clip);
          return;
        }
      } catch {
        // Fall through to inline input if clipboard permission denied
      }
    }
    setPasteOpen(true);
  }

  async function handleCcgRefresh() {
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await onRefreshBoxToken({ mode: "ccg_refresh" });
      if (res.ok) {
        setFeedback({
          tone: "ok",
          text: "Box CCG OAuth2 token refreshed automatically.",
        });
      } else {
        setFeedback({
          tone: "error",
          text: res.error || "CCG refresh failed.",
        });
      }
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "CCG refresh failed.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className={`flex flex-col gap-2.5 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 ${
        compact ? "p-3" : "p-3.5"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${badgeTone}`}
          >
            {health === "healthy" ? (
              <CheckCircle2 className="size-3.5" />
            ) : health === "expiring_soon" || health === "expired" ? (
              <AlertTriangle className="size-3.5" />
            ) : (
              <ShieldCheck className="size-3.5" />
            )}
            {badgeText}
          </span>
          {boxStatus?.accountName && isLive && (
            <span className="text-[12px] text-[var(--ink-secondary)]">
              {boxStatus.accountName}
              {boxStatus.accountLogin ? ` (${boxStatus.accountLogin})` : ""}
            </span>
          )}
          {!isLive && boxStatus?.error && (
            <span className="text-[11.5px] text-[var(--accent-red)]">
              {boxStatus.error}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {boxStatus?.ccgConfigured && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleCcgRefresh()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1 text-[11.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)] disabled:opacity-50"
            >
              <RefreshCw className={`size-3 ${submitting ? "animate-spin" : ""}`} />
              Refresh CCG
            </button>
          )}
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleOneClickClipboardRefresh()}
            title="Reads a Box 60-min Developer Token from your clipboard or opens a quick paste box"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--accent-blue)] px-3 py-1 text-[11.5px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)] disabled:opacity-50"
          >
            <ClipboardPaste className="size-3" />
            {submitting ? "Verifying..." : "1-Click Token Refresh"}
          </button>
          {!pasteOpen && (
            <button
              type="button"
              onClick={() => setPasteOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              <KeyRound className="size-3" />
              Paste
            </button>
          )}
        </div>
      </div>

      {pasteOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitToken(tokenInput);
          }}
          className="flex flex-wrap items-center gap-2 pt-1"
        >
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Paste Box 60-min Developer Token..."
            autoComplete="off"
            className="min-w-[200px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 font-mono text-[12px] text-[var(--ink-primary)] focus:border-[var(--accent-blue)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={submitting || !tokenInput.trim()}
            className="cursor-pointer rounded-xl bg-[var(--accent-blue)] px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-[var(--accent-blue-hover)] disabled:opacity-50"
          >
            {submitting ? "Checking..." : "Verify & Save"}
          </button>
          <button
            type="button"
            onClick={() => {
              setPasteOpen(false);
              setTokenInput("");
            }}
            aria-label="Close token input"
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-active-row)]"
          >
            <X className="size-3.5" />
          </button>
        </form>
      )}

      {feedback && (
        <div
          className={`text-[11.5px] font-medium ${
            feedback.tone === "ok"
              ? "text-[var(--accent-green)]"
              : "text-[var(--accent-red)]"
          }`}
        >
          {feedback.text}
        </div>
      )}
    </div>
  );
}
