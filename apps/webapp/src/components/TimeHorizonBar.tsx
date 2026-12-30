"use client";

import { useEffect, useState } from "react";
import type { AgentTask } from "@infinite/shared";
import { Clock, Plus } from "lucide-react";

interface TimeHorizonBarProps {
  task: AgentTask;
  compact?: boolean;
  onExtendHorizon?: (taskId: string, hours?: number) => Promise<void>;
}

function formatDurationMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatEstMinutes(mins?: number): string {
  if (!mins || mins <= 0) return "";
  if (mins < 60) return `~${Math.round(mins)}m`;
  const hrs = Math.floor(mins / 60);
  const rem = Math.round(mins % 60);
  return rem > 0 ? `~${hrs}h ${rem}m` : `~${hrs}h`;
}

export function TimeHorizonBar({
  task,
  compact = false,
  onExtendHorizon,
}: TimeHorizonBarProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [extending, setExtending] = useState(false);

  const isLive =
    task.status === "planning" ||
    task.status === "working" ||
    task.status === "quality_fixing" ||
    task.status === "awaiting_approval";

  useEffect(() => {
    setNowMs(Date.now());
    if (!isLive) return;
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [isLive, task.id]);

  const startedMs =
    Date.parse(task.resilience?.startedAtIso || "") ||
    Date.parse(task.createdAt || "") ||
    nowMs;
  const elapsedMs = Math.max(0, nowMs - startedMs);

  const windowHours = Math.max(
    1,
    task.timeBudget?.windowHours ?? task.resilience?.windowHours ?? 48
  );
  const windowMs = windowHours * 60 * 60 * 1000;
  const pct = Math.min(100, Math.round((elapsedMs / windowMs) * 100));
  const nearLimit = pct >= 80;
  const noHardWall = Boolean(
    task.timeBudget?.noHardTimeWall ||
      task.resilience?.noHardTimeWall ||
      task.timeWindow === "48h+"
  );
  const estLabel = formatEstMinutes(
    task.timeBudget?.estimatedTotalMinutes ?? task.plan?.estimatedTotalMinutes
  );
  const horizonCategory =
    task.timeBudget?.horizonCategory ?? task.plan?.horizonCategory;
  const windowLabel = noHardWall ? `${windowHours}h+` : `${windowHours}h`;

  async function handleExtend() {
    if (!onExtendHorizon || extending) return;
    setExtending(true);
    try {
      await onExtendHorizon(task.id, 24);
    } finally {
      setExtending(false);
    }
  }

  return (
    <div
      className={
        compact
          ? "flex flex-col gap-[8px]"
          : "flex flex-col gap-[8px] rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[14px] py-[12px]"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-[6px]">
          <span className="inline-flex items-center gap-[5px] text-[13.5px] font-semibold text-[var(--ink-primary)]">
            <Clock className="size-[13.5px] text-[var(--accent-blue)]" />
            Time Horizon
          </span>
          {horizonCategory && (
            <span className="rounded-full bg-[var(--bg-subtle)] px-[7px] py-[1px] text-[10px] font-semibold uppercase tracking-[0.02em] text-[var(--ink-secondary)]">
              {horizonCategory === "long_horizon"
                ? "48h+ Horizon"
                : horizonCategory === "quick"
                  ? "Quick"
                  : "Standard"}
            </span>
          )}
        </div>
        <span className="text-[12.5px] font-medium tabular-nums text-[var(--ink-secondary)]">
          {formatDurationMs(elapsedMs)} / {windowLabel}
        </span>
      </div>

      <div className="h-[6px] w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
        <div
          className={`h-[6px] rounded-full transition-all duration-300 ${
            nearLimit ? "bg-amber-500" : "bg-[var(--accent-green)]"
          }`}
          style={{ width: `${Math.max(isLive ? 4 : 0, pct)}%` }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-secondary)]">
        <span>
          {estLabel ? `PM Est. ${estLabel}` : `Window: ${windowLabel}`}
          {task.timeBudget?.extensionsCount
            ? ` · Extended ×${task.timeBudget.extensionsCount}`
            : ""}
        </span>
        {onExtendHorizon && (
          <button
            type="button"
            disabled={extending}
            onClick={() => void handleExtend()}
            title="Extend task horizon by +24 hours"
            className="inline-flex cursor-pointer items-center gap-[3px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-[8px] py-[2px] text-[11px] font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-blue)]/40 hover:text-[var(--accent-blue)] disabled:opacity-50"
          >
            <Plus className="size-[11px]" />
            {extending ? "Extending..." : "+24h Extend"}
          </button>
        )}
      </div>
    </div>
  );
}
