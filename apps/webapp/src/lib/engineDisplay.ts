import type {
  ActiveEngineInfo,
  AgentTask,
  WorkerExecutionMode,
} from "@infinite/shared";

export interface ExecutionModeBadgeMeta {
  label: string;
  shortLabel: string;
  dotClass: string;
  pillClass: string;
  isFallback: boolean;
}

export function getExecutionModeMeta(
  mode?: WorkerExecutionMode | "routing",
  fallbackFromNative?: boolean
): ExecutionModeBadgeMeta | null {
  if (!mode) return null;
  switch (mode) {
    case "live_cli":
      return {
        label: "Native CLI",
        shortLabel: "Native CLI",
        dotClass: "bg-[var(--accent-green)]",
        pillClass:
          "bg-[var(--accent-green)]/12 text-[var(--accent-green)] border-[var(--accent-green)]/25",
        isFallback: false,
      };
    case "sprite_gemini_connector":
      return {
        label: fallbackFromNative
          ? "Zero-Key Sprite Connector (fallback)"
          : "Zero-Key Sprite Connector",
        shortLabel: fallbackFromNative
          ? "Connector fallback"
          : "Zero-Key Connector",
        dotClass: "bg-[var(--accent-blue)]",
        pillClass:
          "bg-[var(--accent-blue)]/10 text-[var(--accent-blue)] border-[var(--accent-blue)]/25",
        isFallback: Boolean(fallbackFromNative),
      };
    case "sprite_shell":
      return {
        label: "Sprite Shell",
        shortLabel: "Sprite Shell",
        dotClass: "bg-[var(--ink-secondary)]",
        pillClass:
          "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-subtle)]",
        isFallback: true,
      };
    case "local_fallback":
      return {
        label: "Local Fallback",
        shortLabel: "Local fallback",
        dotClass: "bg-amber-500",
        pillClass:
          "bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25",
        isFallback: true,
      };
    case "routing":
      return {
        label: "Routing to Sprite",
        shortLabel: "Queued",
        dotClass: "bg-[var(--accent-blue)] animate-pulse",
        pillClass:
          "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-subtle)]",
        isFallback: false,
      };
  }
}

export function getActiveEngineSnapshot(
  task: AgentTask | null
): ActiveEngineInfo | null {
  if (!task) return null;
  if (task.activeEngine) return task.activeEngine;

  const activeStep =
    task.checklist.find(
      (s) => s.status === "in_progress" || s.status === "fixing"
    ) ||
    task.checklist.find(
      (s) => s.status === "remaining" && !s.requiresApproval && s.engine
    );

  if (activeStep?.engine) {
    return {
      engine: activeStep.engine,
      label: activeStep.worker || activeStep.engine,
      executionMode: activeStep.executionMode || "routing",
      selectionReason: activeStep.selectionReason,
      fallbackFromNative: activeStep.fallbackFromNative,
      stepId: activeStep.id,
      stepTitle: activeStep.title,
      updatedAt: activeStep.updatedAt,
    };
  }

  const latestRun = task.workerRuns?.[0];
  if (latestRun) {
    const matchedStep = task.checklist.find((s) => s.id === latestRun.stepId);
    return {
      engine: latestRun.engine,
      label: matchedStep?.worker || latestRun.engine,
      executionMode: latestRun.executionMode,
      selectionReason: matchedStep?.selectionReason,
      fallbackFromNative: latestRun.fallbackFromNative,
      stepId: latestRun.stepId,
      stepTitle: latestRun.stepTitle,
      updatedAt: latestRun.finishedAt,
    };
  }

  return null;
}

export function isInfraWorkerLabel(worker?: string): boolean {
  return /^(approval firewall|box vault)$/i.test(String(worker || "").trim());
}
