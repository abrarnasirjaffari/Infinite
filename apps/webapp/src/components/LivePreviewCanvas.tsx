"use client";

import { useState } from "react";
import type { AgentTask } from "@infinite/shared";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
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

export function LivePreviewCanvas({ task, onRestore }: Props) {
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [billing, setBilling] = useState<"annual" | "monthly">("annual");
  const [showTechDetails, setShowTechDetails] = useState(false);

  const proPrice = billing === "annual" ? 39 : 49;

  return (
    <div className="flex h-full flex-col">
      {/* Minimal pen.dev-style floating canvas toolbar */}
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-white px-5 py-2.5">
        <div className="flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
          <span className="font-medium text-[var(--ink-primary)]">Live Preview</span>
          <span className="text-neutral-300">/</span>
          <span className="font-mono text-[11px]">{task.previewUrl.replace("https://", "")}</span>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5"
            role="group"
            aria-label="Preview viewport size"
          >
            <button
              type="button"
              onClick={() => setViewport("desktop")}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff] ${
                viewport === "desktop"
                  ? "bg-white text-[var(--ink-primary)] shadow-xs"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
              Desktop
            </button>
            <button
              type="button"
              onClick={() => setViewport("mobile")}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff] ${
                viewport === "mobile"
                  ? "bg-white text-[var(--ink-primary)] shadow-xs"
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
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff]"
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

      {/* Visual Deliverable Canvas (pen.dev calm studio surface) */}
      <div className="canvas-dots relative flex flex-1 items-center justify-center overflow-auto p-6">
        <div
          className={`w-full rounded-2xl border border-[var(--border-hairline)] bg-white shadow-sm transition-all duration-200 ${
            viewport === "mobile" ? "max-w-[375px]" : "max-w-[780px]"
          }`}
        >
          {/* Preview App Bar */}
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-6 py-4">
            <span className="text-base font-semibold tracking-tight text-[var(--ink-primary)]">
              Acme Cloud
            </span>
            <div className="flex items-center gap-3 text-xs text-[var(--ink-secondary)]">
              <span className="hidden sm:inline">Features</span>
              <span className="font-medium text-[var(--ink-primary)]">Pricing</span>
              <span className="hidden sm:inline">Docs</span>
              <span className="rounded-full bg-[var(--ink-primary)] px-3 py-1 text-white">
                Get started
              </span>
            </div>
          </div>

          {/* Interactive Deliverable Content */}
          <div className="p-6 sm:p-8">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Verified on desktop &amp; mobile (14/14 checks passed)
                </div>
                <h2 className="mt-3 text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
                  Simple pricing that grows with you
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                  Built and verified automatically for &ldquo;{task.title}&rdquo;.
                </p>
              </div>

              {/* Real interactive toggle that Quality Gate caught & fixed */}
              <div
                className="inline-flex rounded-full bg-[var(--bg-subtle)] p-1 text-xs"
                role="group"
                aria-label="Billing period"
              >
                <button
                  type="button"
                  onClick={() => setBilling("monthly")}
                  className={`rounded-full px-3 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff] ${
                    billing === "monthly"
                      ? "bg-white text-[var(--ink-primary)] shadow-xs"
                      : "text-[var(--ink-secondary)]"
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBilling("annual")}
                  className={`rounded-full px-3 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff] ${
                    billing === "annual"
                      ? "bg-white text-[var(--ink-primary)] shadow-xs"
                      : "text-[var(--ink-secondary)]"
                  }`}
                >
                  Annual <span className="text-emerald-700">-20%</span>
                </button>
              </div>
            </div>

            <div
              className={`mt-6 grid gap-4 ${
                viewport === "mobile" ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-3"
              }`}
            >
              {[
                { name: "Starter", price: "$0", note: "Free forever for personal projects" },
                { name: "Growth", price: `$${proPrice}`, note: "Unlimited builds & automated checks", featured: true },
                { name: "Enterprise", price: "Custom", note: "SSO, audit logs & dedicated support" },
              ].map((plan) => (
                <div
                  key={plan.name}
                  className={`rounded-xl border p-4 ${
                    plan.featured
                      ? "border-[var(--ink-primary)] bg-[var(--bg-canvas)]"
                      : "border-[var(--border-hairline)] bg-white"
                  }`}
                >
                  <div className="text-xs font-medium text-[var(--ink-secondary)]">
                    {plan.name}
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1">
                    <span className="text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
                      {plan.price}
                    </span>
                    {plan.price.startsWith("$") && (
                      <span className="text-xs text-[var(--ink-secondary)]">/mo</span>
                    )}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {plan.note}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Technical Drawer — Hidden by default so non-technical users stay calm */}
      {showTechDetails && (
        <div className="border-t border-[var(--border-hairline)] bg-[#141416] text-neutral-200">
          <div className="grid grid-cols-1 divide-y divide-neutral-800 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
            <div className="p-4">
              <div className="mb-2 flex items-center justify-between text-[11px] font-mono text-neutral-400">
                <span>LIVE FLY.IO SPRITE ({task.spriteName})</span>
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />0 raw keys in VM
                </span>
              </div>
              <div className="max-h-36 space-y-1.5 overflow-y-auto font-mono text-xs">
                {task.logs.map((log) => (
                  <div key={log.id} className="flex gap-2 leading-relaxed">
                    <span className="shrink-0 text-neutral-500">{log.timestamp}</span>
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
                ))}
              </div>
            </div>

            <div className="p-4">
              <div className="mb-2 flex items-center justify-between text-[11px] font-mono text-neutral-400">
                <span>48H SPRITE SNAPSHOTS (1-CLICK OS UNDO)</span>
                <span>Active: {task.activeCheckpointId}</span>
              </div>
              <div className="max-h-36 space-y-1.5 overflow-y-auto">
                {task.checkpoints.map((ck) => (
                  <div
                    key={ck.id}
                    className="flex items-center justify-between rounded-lg bg-neutral-900 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <span className="font-mono font-medium text-white">{ck.label}</span>
                      <span className="ml-2 text-neutral-400">{ck.note}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRestore(ck.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-neutral-700 bg-neutral-800 px-2.5 py-1 text-[11px] font-medium text-neutral-200 hover:bg-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066ff]"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
