import type {
  AgentTask,
  WatchdogEventRecord,
  WatchdogStatusSummary,
} from "@infinite/shared";
import {
  listActiveStepLocks,
  releaseAllTaskLocksInstant,
} from "../workers/stepLock.js";
import { analyzeCrashRecovery, recoverTaskAfterCrash } from "./recovery.js";
import {
  getRecentWatchdogEventsFromSqlite,
  recordWatchdogEventInSqlite,
} from "./sqliteStore.js";
import { ensureTaskResilience, persistTaskState } from "./stateStore.js";

export interface HeartbeatWatchdogOptions {
  intervalMs?: number;
  stallThresholdMs?: number;
  getTasks: () => AgentTask[];
  resumeTask: (task: AgentTask, startStepIndex: number) => Promise<void>;
  onEvent?: (
    event: WatchdogEventRecord,
    summary: WatchdogStatusSummary
  ) => void;
  onTaskUpdated?: (task: AgentTask) => void;
}

const DEFAULT_INTERVAL_MS = 60_000;
const DEFAULT_STALL_THRESHOLD_MS = 3 * 60_000; // 3 minutes without progress

export class HeartbeatWatchdog {
  private timer: NodeJS.Timeout | null = null;
  private tickRunning = false;
  private readonly intervalMs: number;
  private readonly stallThresholdMs: number;
  private readonly options: HeartbeatWatchdogOptions;

  private tickCount = 0;
  private stalledWakesCount = 0;
  private locksReapedCount = 0;
  private lastTickAt: string | undefined;
  private recentEvents: WatchdogEventRecord[] = [];
  private wakingTaskIds = new Set<string>();

  constructor(options: HeartbeatWatchdogOptions) {
    this.options = options;
    this.intervalMs = Math.max(5_000, options.intervalMs ?? DEFAULT_INTERVAL_MS);
    this.stallThresholdMs = Math.max(
      15_000,
      options.stallThresholdMs ?? DEFAULT_STALL_THRESHOLD_MS
    );
    this.recentEvents = getRecentWatchdogEventsFromSqlite(25);
  }

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);
    this.timer.unref();
  }

  public stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  public getStatus(): WatchdogStatusSummary {
    return {
      running: Boolean(this.timer),
      intervalSec: Math.round(this.intervalMs / 1000),
      stallThresholdSec: Math.round(this.stallThresholdMs / 1000),
      tickCount: this.tickCount,
      stalledWakesCount: this.stalledWakesCount,
      locksReapedCount: this.locksReapedCount,
      lastTickAt: this.lastTickAt,
      recentEvents: this.recentEvents.slice(0, 20),
    };
  }

  private pushEvent(
    taskId: string,
    eventType: WatchdogEventRecord["eventType"],
    detail: string
  ): WatchdogEventRecord {
    const evt: WatchdogEventRecord = {
      id: `wd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      taskId,
      eventType,
      detail,
      createdAt: new Date().toISOString(),
    };
    this.recentEvents.unshift(evt);
    if (this.recentEvents.length > 50) {
      this.recentEvents.length = 50;
    }
    recordWatchdogEventInSqlite(evt);
    this.options.onEvent?.(evt, this.getStatus());
    return evt;
  }

  /**
   * Executes one Paperclip-style heartbeat watchdog sweep:
   * 1. Persists active tasks to SQLite.
   * 2. Reaps expired step locks on stalled tasks.
   * 3. Detects stalled active tasks (no progress beyond stallThresholdMs with zero active locks)
   *    and wakes them via NOCA safe crash recovery (never blindly retrying risky side-effect steps).
   */
  public async tick(opts?: {
    forceStallCheckMs?: number;
  }): Promise<{
    tickCount: number;
    checkedTasks: number;
    stalledTasksFound: number;
    wokenTasks: string[];
    heldRiskyTasks: string[];
  }> {
    if (this.tickRunning) {
      return {
        tickCount: this.tickCount,
        checkedTasks: 0,
        stalledTasksFound: 0,
        wokenTasks: [],
        heldRiskyTasks: [],
      };
    }

    this.tickRunning = true;
    this.tickCount += 1;
    this.lastTickAt = new Date().toISOString();

    const stallThreshold = opts?.forceStallCheckMs ?? this.stallThresholdMs;
    const nowMs = Date.now();
    const tasks = this.options.getTasks();
    const wokenTasks: string[] = [];
    const heldRiskyTasks: string[] = [];
    let checkedTasks = 0;
    let stalledTasksFound = 0;

    try {
      for (const task of tasks) {
        if (task.projectContext?.mode === "chat") continue;
        if (
          task.status !== "working" &&
          task.status !== "quality_fixing" &&
          task.status !== "awaiting_approval"
        ) {
          continue;
        }

        checkedTasks += 1;
        const res = ensureTaskResilience(task);

        // Always persist awaiting_approval tasks cleanly without disturbing them
        if (task.status === "awaiting_approval" || task.paused) {
          await persistTaskState(task, { mirrorToSprite: false }).catch(
            () => undefined
          );
          continue;
        }

        // Check hard budget cap enforcement
        const ledger = res.budgetLedger;
        if (ledger.hardCapTripped || ledger.spentUsd >= ledger.budgetCapUsd) {
          const released = releaseAllTaskLocksInstant(task.id);
          if (released > 0) this.locksReapedCount += released;
          task.status = "stopped";
          task.activeLocks = [];
          task.statusHeadline = `Watchdog enforced 100% hard budget cap ($${ledger.spentUsd.toFixed(2)} / $${ledger.budgetCapUsd.toFixed(2)})`;
          await persistTaskState(task, { mirrorToSprite: false }).catch(
            () => undefined
          );
          this.pushEvent(
            task.id,
            "budget_stopped",
            `Stopped task at hard cap $${ledger.spentUsd.toFixed(2)}/$${ledger.budgetCapUsd.toFixed(2)}.`
          );
          this.options.onTaskUpdated?.(task);
          continue;
        }

        // Check if active locks are holding this task cleanly or if it is stalled
        const activeLocks = listActiveStepLocks(task.id);
        const lastActivityMs = Date.parse(res.lastPersistedAt || "");
        const idleMs = Number.isFinite(lastActivityMs)
          ? Math.max(0, nowMs - lastActivityMs)
          : stallThreshold + 1;

        const isStalled =
          !this.wakingTaskIds.has(task.id) &&
          activeLocks.length === 0 &&
          idleMs >= stallThreshold;

        if (isStalled) {
          stalledTasksFound += 1;
          const analysis = analyzeCrashRecovery(task);
          this.pushEvent(
            task.id,
            "stalled_detected",
            `Task "${task.title}" idle for ${Math.round(idleMs / 1000)}s with 0 active locks -> ${analysis.decision}`
          );

          if (analysis.decision === "auto_resumed") {
            this.wakingTaskIds.add(task.id);
            this.stalledWakesCount += 1;
            try {
              await recoverTaskAfterCrash(task, {
                resumeRunner: (t, idx) =>
                  this.options.resumeTask(t, idx).finally(() => {
                    this.wakingTaskIds.delete(t.id);
                  }),
              });
              wokenTasks.push(task.id);
              this.pushEvent(
                task.id,
                "task_woken",
                `Watchdog woke stalled task at Step #${analysis.resumeStepIndex + 1} (${analysis.interruptedStep?.title || "next step"}).`
              );
              this.options.onTaskUpdated?.(task);
            } catch {
              this.wakingTaskIds.delete(task.id);
            }
          } else if (analysis.decision === "held_risky_action") {
            await recoverTaskAfterCrash(task);
            heldRiskyTasks.push(task.id);
            this.pushEvent(
              task.id,
              "risky_held",
              `Watchdog held stalled risky step "${analysis.interruptedStep?.title || "risky step"}" at Approval Firewall.`
            );
            this.options.onTaskUpdated?.(task);
          } else if (analysis.decision === "completed") {
            task.status = "completed";
            await persistTaskState(task, { mirrorToSprite: false }).catch(
              () => undefined
            );
            this.options.onTaskUpdated?.(task);
          }
          continue;
        }

        // Healthy active task: persist checkpoint & budget ledger to SQLite
        await persistTaskState(task, { mirrorToSprite: false }).catch(
          () => undefined
        );
      }

      return {
        tickCount: this.tickCount,
        checkedTasks,
        stalledTasksFound,
        wokenTasks,
        heldRiskyTasks,
      };
    } finally {
      this.tickRunning = false;
    }
  }
}
