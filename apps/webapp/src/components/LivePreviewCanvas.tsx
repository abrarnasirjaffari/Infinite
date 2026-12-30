"use client";

import { useState } from "react";
import type { AgentTask } from "@infinite/shared";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileCode2,
  Monitor,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Terminal,
} from "lucide-react";

interface Props {
  task: AgentTask;
  onRestore: (checkpointId: string) => void;
}

function isBlockedPreviewHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "::" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  // Block IPv4 loopback, private RFC1918, link-local / cloud metadata (169.254.x.x), and CGNAT
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  // Block IPv6 private/link-local/mapped-v4 ranges
  if (
    host.startsWith("fe80:") ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("::ffff:")
  ) {
    return true;
  }
  return false;
}

function validateSafePreviewUrl(
  url: string | undefined
): { url: string | null; blockedReason: string | null } {
  const raw = typeof url === "string" ? url.trim() : "";
  if (!raw) return { url: null, blockedReason: null };
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        url: null,
        blockedReason: `Blocked unsafe preview protocol "${parsed.protocol}" (only http/https allowed).`,
      };
    }
    if (parsed.username || parsed.password) {
      return {
        url: null,
        blockedReason: "Blocked preview URL containing embedded credentials.",
      };
    }
    if (isBlockedPreviewHost(parsed.hostname)) {
      return {
        url: null,
        blockedReason: `Blocked loopback/private network preview host "${parsed.hostname}" to prevent SSRF and self-framing.`,
      };
    }
    if (
      typeof window !== "undefined" &&
      parsed.origin === window.location.origin
    ) {
      return {
        url: null,
        blockedReason: "Blocked same-origin preview URL to prevent recursive framing.",
      };
    }
    return { url: parsed.toString(), blockedReason: null };
  } catch {
    return {
      url: null,
      blockedReason: "Blocked malformed preview URL.",
    };
  }
}

export function LivePreviewCanvas({ task, onRestore }: Props) {
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [showTechDetails, setShowTechDetails] = useState(false);

  const previewCheck = validateSafePreviewUrl(task.previewUrl);
  const safePreviewUrl = previewCheck.url;
  const blockedPreviewReason = previewCheck.blockedReason;
  const latestQuality = task.qualityReports?.[0] ?? null;
  const latestRun = task.workerRuns?.[0] ?? null;

  return (
    <div className="flex h-full flex-col">
      {/* Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--ink-secondary)]">
          <span
            className={`inline-block h-2 w-2 shrink-0 rounded-full ${
              safePreviewUrl ? "bg-emerald-600" : "bg-amber-500"
            }`}
            aria-hidden="true"
          />
          <span className="shrink-0 font-medium text-[var(--ink-primary)]">
            Workspace Preview
          </span>
          <span className="text-[var(--ink-secondary)]/50">/</span>
          <span className="truncate font-mono text-[11px]">
            {safePreviewUrl
              ? safePreviewUrl.replace(/^https?:\/\//, "")
              : `${task.spriteName} · ${task.id}`}
          </span>
          {safePreviewUrl && (
            <a
              href={safePreviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-[var(--accent-blue)] hover:underline"
            >
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
            role="group"
            aria-label="Preview viewport size"
          >
            <button
              type="button"
              onClick={() => setViewport("desktop")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                viewport === "desktop"
                  ? "bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-xs"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
              Desktop
            </button>
            <button
              type="button"
              onClick={() => setViewport("mobile")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                viewport === "mobile"
                  ? "bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-xs"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              Mobile
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowTechDetails((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
          >
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
            Inspect Sprite
            {showTechDetails ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Real Task Deliverable Surface */}
      <div className="canvas-dots relative flex flex-1 items-center justify-center overflow-auto p-3 sm:p-6">
        <div
          className={`w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm transition-all duration-200 ${
            viewport === "mobile" ? "max-w-[390px]" : "max-w-[820px]"
          }`}
        >
          {safePreviewUrl ? (
            <iframe
              title={`Sandboxed preview for ${task.title}`}
              src={safePreviewUrl}
              sandbox="allow-scripts allow-forms"
              allow=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-[460px] w-full border-0 bg-white"
            />
          ) : (
            <div className="flex flex-col gap-5 p-4 sm:p-8">
              {blockedPreviewReason && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-[var(--bg-danger-soft)] px-4 py-3 text-xs text-[var(--accent-red)]"
                >
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <strong className="font-semibold">
                      Iframe Sandbox Blocked Unsafe Preview URL:
                    </strong>{" "}
                    {blockedPreviewReason}
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-blue)]/12 px-2.5 py-1 text-[11px] font-medium text-[var(--accent-blue)]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {latestQuality
                    ? `NOCA Quality Gate: ${latestQuality.status} (${latestQuality.finalScore}/100)`
                    : task.statusHeadline || "Workspace active on Fly.io Sprite"}
                </div>
                <span className="font-mono text-[11px] text-[var(--ink-secondary)]">
                  {task.spriteName}
                </span>
              </div>

              <div>
                <h2 className="text-xl font-semibold tracking-tight text-[var(--ink-primary)]">
                  {task.title}
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                  {task.instruction}
                </p>
              </div>

              {latestRun ? (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                  <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[var(--ink-primary)]">
                    <FileCode2 className="h-4 w-4 text-[var(--accent-blue)]" />
                    Latest Sprite Worker Output ({latestRun.engine})
                  </div>
                  <p className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {latestRun.stdoutPreview || "No stdout captured yet."}
                  </p>
                  {latestRun.filesTouched.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {latestRun.filesTouched.map((file) => (
                        <span
                          key={file}
                          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-primary)]"
                        >
                          {file}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-5 text-sm text-[var(--ink-secondary)]">
                  No live preview URL has been published for this task yet. Once
                  the Sprite worker writes files or exposes a preview URL, it
                  will appear here inside a sandboxed viewport.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Technical Drawer */}
      {showTechDetails && (
        <div className="border-t border-[var(--border-hairline)] bg-[#141416] text-neutral-200">
          <div className="grid grid-cols-1 divide-y divide-neutral-800 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
            <div className="p-4">
              <div className="mb-2 flex items-center justify-between text-[11px] font-mono text-neutral-400">
                <span>LIVE FLY.IO SPRITE ({task.spriteName})</span>
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />0 raw
                  keys in VM
                </span>
              </div>
              <div className="max-h-36 space-y-1.5 overflow-y-auto font-mono text-xs">
                {task.logs.length === 0 ? (
                  <div className="text-neutral-500">No logs recorded yet.</div>
                ) : (
                  task.logs.map((log) => (
                    <div key={log.id} className="flex gap-2 leading-relaxed">
                      <span className="shrink-0 text-neutral-500">
                        {log.timestamp}
                      </span>
                      <span
                        className={
                          log.level === "warn"
                            ? "text-amber-400"
                            : log.level === "success"
                              ? "text-emerald-400"
                              : log.level === "firewall"
                                ? "text-orange-400"
                                : "text-neutral-300"
                        }
                      >
                        [{log.actor}] {log.message}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="p-4">
              <div className="mb-2 flex items-center justify-between text-[11px] font-mono text-neutral-400">
                <span>48H SPRITE SNAPSHOTS (1-CLICK OS UNDO)</span>
                <span>Active: {task.activeCheckpointId || "None"}</span>
              </div>
              <div className="max-h-36 space-y-1.5 overflow-y-auto">
                {task.checkpoints.length === 0 ? (
                  <div className="text-xs text-neutral-500">
                    No snapshots saved yet.
                  </div>
                ) : (
                  task.checkpoints.map((ck) => (
                    <div
                      key={ck.id}
                      className="flex items-center justify-between rounded-lg bg-neutral-900 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <span className="font-mono font-medium text-white">
                          {ck.label}
                        </span>
                        <span className="ml-2 text-neutral-400">{ck.note}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRestore(ck.id)}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-neutral-700 bg-neutral-800 px-2.5 py-1 text-[11px] font-medium text-neutral-200 hover:bg-neutral-700"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        Restore
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
