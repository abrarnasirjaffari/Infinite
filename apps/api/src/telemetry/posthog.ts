import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  PostHogEventRecord,
  PostHogTelemetrySummary,
} from "@infinite/shared";
import { scrubSecrets } from "../firewall/firewallEngine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(__dirname, "../../../..");
export const POSTHOG_LOCAL_PATH = path.join(
  WORKSPACE_ROOT,
  ".infinite",
  "posthog-events.json"
);

const MAX_STORED_EVENTS = 150;

function getPostHogConfig() {
  const apiKey = (
    process.env.POSTHOG_API_KEY ||
    process.env.NEXT_PUBLIC_POSTHOG_KEY ||
    ""
  ).trim();
  const host = (
    process.env.POSTHOG_HOST ||
    process.env.NEXT_PUBLIC_POSTHOG_HOST ||
    "https://us.i.posthog.com"
  )
    .trim()
    .replace(/\/+$/, "");

  return {
    apiKey,
    host,
    configured: apiKey.length > 0,
  };
}

const SENSITIVE_PROP_KEY_RE =
  /(?:secret|token|password|passwd|api[_-]?key|auth|cookie|credential|private[_-]?key)/i;

function scrubProperties(
  raw: Record<string, string | number | boolean | undefined>
): Record<string, string | number | boolean | undefined> {
  const clean: Record<string, string | number | boolean | undefined> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= 20) break;
    if (v === undefined) continue;
    const safeKey = k.replace(/[\u0000-\u001F\u007F-\u009F]/g, "").trim().slice(0, 64);
    if (!safeKey) continue;
    if (SENSITIVE_PROP_KEY_RE.test(safeKey)) {
      clean[safeKey] = "[REDACTED]";
    } else if (typeof v === "string") {
      clean[safeKey] = scrubSecrets(v).slice(0, 300);
    } else if (typeof v === "number" && Number.isFinite(v)) {
      clean[safeKey] = v;
    } else if (typeof v === "boolean") {
      clean[safeKey] = v;
    }
    count += 1;
  }
  return clean;
}

class PostHogTelemetryService {
  private events: PostHogEventRecord[] = [];
  private liveDeliveredCount = 0;

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk() {
    try {
      if (!fs.existsSync(POSTHOG_LOCAL_PATH)) return;
      const raw = JSON.parse(
        fs.readFileSync(POSTHOG_LOCAL_PATH, "utf8")
      ) as {
        events?: PostHogEventRecord[];
        liveDeliveredCount?: number;
      };
      if (Array.isArray(raw.events)) {
        this.events = raw.events.slice(0, MAX_STORED_EVENTS);
      }
      if (typeof raw.liveDeliveredCount === "number") {
        this.liveDeliveredCount = raw.liveDeliveredCount;
      }
    } catch {
      // keep clean defaults
    }
  }

  private persistToDisk() {
    let tmp = "";
    try {
      fs.mkdirSync(path.dirname(POSTHOG_LOCAL_PATH), { recursive: true });
      tmp = `${POSTHOG_LOCAL_PATH}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
      fs.writeFileSync(
        tmp,
        JSON.stringify(
          {
            events: this.events.slice(0, MAX_STORED_EVENTS),
            liveDeliveredCount: this.liveDeliveredCount,
          },
          null,
          2
        ),
        "utf8"
      );
      fs.renameSync(tmp, POSTHOG_LOCAL_PATH);
    } catch {
      // non-fatal
    }
  }

  async track(input: {
    event: string;
    distinctId?: string;
    properties?: Record<string, string | number | boolean | undefined>;
  }): Promise<PostHogEventRecord> {
    const cfg = getPostHogConfig();
    const distinctId = input.distinctId || "infinite-workspace-owner";
    const properties = scrubProperties({
      app: "infinite",
      ...(input.properties || {}),
    });

    let deliveredLive = false;
    if (cfg.configured) {
      try {
        const res = await fetch(`${cfg.host}/capture/`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            api_key: cfg.apiKey,
            event: input.event,
            distinct_id: distinctId,
            properties,
            timestamp: new Date().toISOString(),
          }),
        });
        if (res.ok) {
          deliveredLive = true;
          this.liveDeliveredCount += 1;
        }
      } catch {
        deliveredLive = false;
      }
    }

    const record: PostHogEventRecord = {
      id: `ph_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      event: input.event,
      distinctId,
      properties,
      deliveredLive,
      recordedAt: new Date().toISOString(),
    };

    this.events.unshift(record);
    if (this.events.length > MAX_STORED_EVENTS) {
      this.events = this.events.slice(0, MAX_STORED_EVENTS);
    }
    this.persistToDisk();
    return record;
  }

  getSummary(): PostHogTelemetrySummary {
    const cfg = getPostHogConfig();

    const buildSamples = this.events
      .filter(
        (e) =>
          e.event === "infinite_goal_planned" ||
          e.event === "infinite_worker_step_completed"
      )
      .map((e) => Number(e.properties.durationMs || e.properties.planningLatencyMs || 0))
      .filter((n) => n > 0);

    const qgEvents = this.events.filter(
      (e) => e.event === "infinite_quality_gate_loop"
    );
    const fixLoopCounts = qgEvents.map((e) =>
      Math.max(0, Number(e.properties.fixLoops ?? 0))
    );
    const qualityPassCount = qgEvents.filter(
      (e) => e.properties.passed === true
    ).length;

    const approvalEvents = this.events.filter(
      (e) => e.event === "infinite_approval_firewall_decision"
    );
    const approvalLatencies = approvalEvents
      .map((e) => Number(e.properties.approvalLatencyMs || 0))
      .filter((n) => n > 0);

    const avg = (arr: number[], fallback: number) =>
      arr.length > 0
        ? Math.round(arr.reduce((s, x) => s + x, 0) / arr.length)
        : fallback;

    const avgFix =
      fixLoopCounts.length > 0
        ? Number(
            (
              fixLoopCounts.reduce((s, x) => s + x, 0) / fixLoopCounts.length
            ).toFixed(1)
          )
        : 0;

    const taskSuccessRatePct =
      qgEvents.length > 0
        ? Math.round((qualityPassCount / qgEvents.length) * 100)
        : 0;

    return {
      configured: cfg.configured,
      mode: cfg.configured ? "posthog_live" : "local_telemetry",
      host: cfg.host,
      totalEvents: this.events.length,
      liveDeliveredCount: this.liveDeliveredCount,
      kpis: {
        avgBuildSpeedMs: avg(buildSamples, 0),
        avgFixLoopCount: avgFix,
        avgApprovalLatencyMs: avg(approvalLatencies, 0),
        taskSuccessRatePct,
        qualityPassCount,
        approvalCount: approvalEvents.length,
      },
      recentEvents: this.events.slice(0, 15),
      checkedAt: new Date().toISOString(),
    };
  }
}

export const posthogTelemetry = new PostHogTelemetryService();
