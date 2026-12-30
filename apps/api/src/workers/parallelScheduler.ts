import type { ChecklistItem } from "@infinite/shared";

export const MAX_PARALLEL_WORKERS = 3;

const taskGitQueues = new Map<string, Promise<unknown>>();

/**
 * Serializes git add/commit operations per taskId so parallel workers running
 * inside the same Fly.io Sprite workspace never collide on `.git/index.lock`,
 * while their expensive AI/CLI generation runs 100% concurrently.
 */
export async function withTaskGitLock<T>(
  taskId: string,
  fn: () => Promise<T>
): Promise<T> {
  const prev = taskGitQueues.get(taskId) ?? Promise.resolve();
  let releaseNext!: () => void;
  const current = new Promise<void>((resolve) => {
    releaseNext = resolve;
  });
  const chained = prev.then(() => current);
  taskGitQueues.set(taskId, chained);

  await prev;
  try {
    return await fn();
  } finally {
    releaseNext();
    if (taskGitQueues.get(taskId) === chained) {
      taskGitQueues.delete(taskId);
    }
  }
}

export function isQualityMilestone(
  step: ChecklistItem,
  index: number,
  stopBeforeIdx: number
): boolean {
  return (
    index === stopBeforeIdx - 1 ||
    /(quality|test|verify|playwright|check)/i.test(step.title)
  );
}

export function wouldTargetSharedHtml(
  taskTitle: string,
  instruction: string,
  step: ChecklistItem
): boolean {
  const isNonHtmlArtifactStep =
    /\b(spec|plan|architecture|research|audit|report|docs|documentation|readme|copy|marketing|strategy|checklist|brief)\b/i.test(
      step.title
    ) &&
    !/\b(html|page|ui|frontend|landing|layout|component|style|css|build|implement|website|site|app)\b/i.test(
      step.title
    );
  if (isNonHtmlArtifactStep) return false;
  return /(website|landing|pricing|page|html|stripe|homepage|docs|contact)/i.test(
    `${taskTitle} ${step.title} ${instruction}`
  );
}

/**
 * Groups executable checklist indices `[startStepIndex, stopBeforeIdx)` into
 * ordered waves so independent tickets across multiple agent platforms execute
 * concurrently with One-Owner Step Locks, while respecting:
 * - explicit `dependsOn` step IDs
 * - Quality Gate / verification steps running in their own wave
 * - shared `index.html` write safety (at most 1 HTML writer per wave)
 * - `maxParallel` concurrency cap (default 3)
 */
export function buildExecutionWaves(
  checklist: ChecklistItem[],
  startStepIndex: number,
  stopBeforeIdx: number,
  context: {
    taskTitle: string;
    instruction: string;
    maxParallel?: number;
  }
): number[][] {
  const maxParallel = Math.max(
    1,
    Math.min(context.maxParallel ?? MAX_PARALLEL_WORKERS, 6)
  );
  const start = Math.max(0, startStepIndex);
  const end = Math.min(checklist.length, Math.max(start, stopBeforeIdx));

  const doneIds = new Set<string>();
  for (let i = 0; i < checklist.length; i++) {
    if (checklist[i].status === "done" || i < start) {
      doneIds.add(checklist[i].id);
    }
  }

  const remaining: number[] = [];
  for (let i = start; i < end; i++) {
    if (checklist[i].status !== "done") {
      remaining.push(i);
    }
  }

  const waves: number[][] = [];
  const scheduled = new Set<number>();

  while (scheduled.size < remaining.length) {
    const wave: number[] = [];
    let waveHasHtmlWriter = false;

    for (const idx of remaining) {
      if (scheduled.has(idx)) continue;
      if (wave.length >= maxParallel) break;

      const step = checklist[idx];
      const deps = step.dependsOn || [];
      const depsSatisfied = deps.every((depId) => doneIds.has(depId));
      if (!depsSatisfied) continue;

      const isQa = isQualityMilestone(step, idx, stopBeforeIdx);
      if (isQa) {
        // Quality verification always runs alone after preceding build steps
        if (wave.length === 0) {
          wave.push(idx);
        }
        break;
      }

      const writesHtml = wouldTargetSharedHtml(
        context.taskTitle,
        context.instruction,
        step
      );
      if (writesHtml && waveHasHtmlWriter) {
        continue;
      }

      // If this step has an explicit parallelGroup, only batch with matching group
      if (wave.length > 0) {
        const firstStep = checklist[wave[0]];
        if (
          firstStep.parallelGroup &&
          step.parallelGroup &&
          firstStep.parallelGroup !== step.parallelGroup
        ) {
          continue;
        }
      }

      wave.push(idx);
      if (writesHtml) waveHasHtmlWriter = true;
    }

    // Deadlock guard if cyclic/unresolved dependsOn exists: force next unscheduled step
    if (wave.length === 0) {
      const fallbackIdx = remaining.find((idx) => !scheduled.has(idx));
      if (fallbackIdx === undefined) break;
      wave.push(fallbackIdx);
    }

    for (const idx of wave) {
      scheduled.add(idx);
      doneIds.add(checklist[idx].id);
    }
    waves.push(wave);
  }

  return waves;
}
