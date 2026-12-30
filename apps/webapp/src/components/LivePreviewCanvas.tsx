"use client";

import { useCallback, useEffect, useState } from "react";
import type { AgentTask } from "@infinite/shared";
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  ExternalLink,
  FileCode2,
  Monitor,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Terminal,
} from "lucide-react";
import {
  API_URL,
  fetchTaskSpritePreview,
  type TaskSpritePreviewData,
} from "@/lib/api";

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

function resolveApiAssetUrl(relPath: string | null | undefined): string | null {
  if (!relPath) return null;
  if (relPath.startsWith("http://") || relPath.startsWith("https://")) {
    return relPath;
  }
  return `${API_URL}${relPath.startsWith("/") ? relPath : `/${relPath}`}`;
}

export function LivePreviewCanvas({ task, onRestore }: Props) {
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [surfaceMode, setSurfaceMode] = useState<"live_html" | "blood_png">(
    "live_html"
  );
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [spritePreview, setSpritePreview] =
    useState<TaskSpritePreviewData | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [cacheBust, setCacheBust] = useState<number>(() => Date.now());

  const previewCheck = validateSafePreviewUrl(task.previewUrl);
  const safePreviewUrl = previewCheck.url;
  const blockedPreviewReason = previewCheck.blockedReason;
  const latestQuality = task.qualityReports?.[0] ?? null;
  const latestRun = task.workerRuns?.[0] ?? null;

  const workerRunsCount = task.workerRuns?.length ?? 0;
  const qualityCount = task.qualityReports?.length ?? 0;

  const loadSpritePreview = useCallback(async () => {
    setLoadingPreview(true);
    try {
      const data = await fetchTaskSpritePreview(task.id);
      setSpritePreview(data);
      setCacheBust(Date.now());
    } catch {
      // Keep existing state if Control Plane is offline
    } finally {
      setLoadingPreview(false);
    }
  }, [task.id]);

  useEffect(() => {
    void loadSpritePreview();
  }, [loadSpritePreview, workerRunsCount, qualityCount, task.activeCheckpointId]);

  const spriteHtml = spritePreview?.html || null;
  const desktopPng = resolveApiAssetUrl(spritePreview?.desktopScreenshotUrl);
  const mobilePng = resolveApiAssetUrl(spritePreview?.mobileScreenshotUrl);
  const hasBloodPngs = Boolean(desktopPng || mobilePng);
  const hasLiveHtml = Boolean(safePreviewUrl || spriteHtml);

  const activePngUrl =
    viewport === "mobile"
      ? mobilePng || desktopPng
      : desktopPng || mobilePng;
  const activePngLabel =
    viewport === "mobile" && mobilePng
      ? "Mobile 390×844 PNG"
      : desktopPng
        ? "Desktop 1440×900 PNG"
        : "Blood Browser PNG";

  const showBloodView =
    surfaceMode === "blood_png" || (!hasLiveHtml && hasBloodPngs);

  return (
    <div className="flex h-full flex-col">
      {/* Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--ink-secondary)]">
          <span
            className={`inline-block h-2 w-2 shrink-0 rounded-full ${
              hasLiveHtml || hasBloodPngs ? "bg-emerald-600" : "bg-amber-500"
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
              : spritePreview?.htmlFile
                ? `${spritePreview.htmlFile} (Sandboxed Sprite)`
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
          {/* Live HTML vs Blood Browser PNG Switcher */}
          {(hasLiveHtml || hasBloodPngs) && (
            <div
              className="inline-flex rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
              role="group"
              aria-label="Preview render mode"
            >
              <button
                type="button"
                onClick={() => setSurfaceMode("live_html")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                  !showBloodView
                    ? "bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-xs"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                Live HTML
              </button>
              <button
                type="button"
                onClick={() => setSurfaceMode("blood_png")}
                disabled={!hasBloodPngs}
                title={
                  hasBloodPngs
                    ? "View Blood Browser 1440×900 & 390×844 PNG captures"
                    : "Blood Browser PNGs appear after NOCA Quality Gate runs"
                }
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  showBloodView
                    ? "bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-xs"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                Blood PNG
              </button>
            </div>
          )}

          {/* Desktop vs Mobile Viewport */}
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
            onClick={() => void loadSpritePreview()}
            disabled={loadingPreview}
            title="Refresh live Sprite HTML & Blood Browser screenshots"
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingPreview ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
          </button>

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
          {showBloodView && activePngUrl ? (
            <div className="flex flex-col bg-[#0f172a]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2 text-[11px] text-slate-300">
                <span className="inline-flex items-center gap-1.5 font-medium text-white">
                  <Camera className="h-3.5 w-3.5 text-emerald-400" />
                  Blood Browser · {activePngLabel}
                </span>
                <div className="flex items-center gap-2">
                  {latestQuality && (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">
                      NOCA {latestQuality.finalScore}/100
                    </span>
                  )}
                  <a
                    href={`${activePngUrl}?t=${cacheBust}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                  >
                    Open PNG
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
              <div className="flex max-h-[500px] items-start justify-center overflow-auto bg-[#0b1120] p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`${activePngUrl}?t=${cacheBust}`}
                  alt={`Blood Browser ${activePngLabel} capture for ${task.title}`}
                  className="h-auto max-w-full rounded-lg border border-white/10 shadow-lg"
                />
              </div>
            </div>
          ) : safePreviewUrl ? (
            <iframe
              title={`Sandboxed preview for ${task.title}`}
              src={safePreviewUrl}
              sandbox="allow-scripts allow-forms"
              allow=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-[460px] w-full border-0 bg-white"
            />
          ) : spriteHtml ? (
            <div className="flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-1.5 text-[11px] text-[var(--ink-secondary)]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-primary)]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-green)]" />
                  Live Sandboxed Sprite HTML ({spritePreview?.htmlFile || "index.html"})
                </span>
                {hasBloodPngs && (
                  <button
                    type="button"
                    onClick={() => setSurfaceMode("blood_png")}
                    className="cursor-pointer font-semibold text-[var(--accent-blue)] hover:underline"
                  >
                    View Blood Browser PNGs →
                  </button>
                )}
              </div>
              <iframe
                title={`Sandboxed Sprite HTML preview for ${task.title}`}
                srcDoc={spriteHtml}
                sandbox="allow-scripts allow-forms"
                allow=""
                referrerPolicy="no-referrer"
                className="h-[460px] w-full border-0 bg-white"
              />
            </div>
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
                  {(spritePreview?.files?.length || latestRun.filesTouched.length) > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {(spritePreview?.files?.length
                        ? spritePreview.files
                        : latestRun.filesTouched
                      ).map((file) => (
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
                  No live HTML deliverable or Blood Browser screenshot has been
                  captured on the Fly.io Sprite yet. As soon as a worker writes
                  HTML or NOCA Quality Gate runs, it will render right here
                  inside a sandboxed viewport.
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
