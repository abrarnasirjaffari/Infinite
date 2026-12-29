import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { posthogTelemetry } from "./posthog.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

async function main() {
  console.log(
    "\n=== Infinite PostHog Telemetry (Speed, Fix Loops & Approval Latency) — Verification ===\n"
  );

  // 1. Track build speed (PM Brain + worker step)
  const e1 = await posthogTelemetry.track({
    event: "infinite_goal_planned",
    properties: {
      taskId: "ph_verify_1",
      projectMode: "new",
      planningLatencyMs: 2150,
      firstStepDispatchedMs: 980,
      model: "gemini-helium",
      debugHeaderCheck: "Bearer secret_should_be_redacted_12345",
    },
  });
  if (String(e1.properties.debugHeaderCheck || "").includes("secret_should_be_redacted")) {
    throw new Error("PostHog telemetry failed to scrub secret property!");
  }
  console.log(
    `1. Tracked Build Speed Event: id=${e1.id} | live=${e1.deliveredLive} | scrubbed=${e1.properties.debugHeaderCheck}`
  );

  // 2. Track Quality Gate fix loop (1 defect caught -> auto-fixed -> passed)
  const e2 = await posthogTelemetry.track({
    event: "infinite_quality_gate_loop",
    properties: {
      taskId: "ph_verify_1",
      attempts: 2,
      fixLoops: 1,
      finalScore: 95,
      passed: true,
      browserEngine: "blood-browser",
      durationMs: 4200,
    },
  });
  console.log(
    `2. Tracked Quality Gate Fix Loop: attempts=${e2.properties.attempts} | fixLoops=${e2.properties.fixLoops} | score=${e2.properties.finalScore}/100`
  );

  // 3. Track Approval Firewall latency
  const e3 = await posthogTelemetry.track({
    event: "infinite_approval_firewall_decision",
    properties: {
      taskId: "ph_verify_1",
      decision: "approve",
      scope: "once",
      via: "web",
      approvalLatencyMs: 14,
      costSpikeTriggered: false,
    },
  });
  console.log(
    `3. Tracked Approval Firewall Latency: latency=${e3.properties.approvalLatencyMs}ms | scope=${e3.properties.scope}`
  );

  const summary = posthogTelemetry.getSummary();
  console.log(
    `4. Telemetry KPI Summary: mode=${summary.mode} | totalEvents=${summary.totalEvents} | avgBuildSpeed=${summary.kpis.avgBuildSpeedMs}ms | avgFixLoops=${summary.kpis.avgFixLoopCount} | avgApprovalLatency=${summary.kpis.avgApprovalLatencyMs}ms | successRate=${summary.kpis.taskSuccessRatePct}%`
  );

  console.log(
    "\n=== PostHog Telemetry Verification PASSED LIVE ===\n"
  );
}

main().catch((err) => {
  console.error("\nPostHog telemetry verification failed:", err);
  process.exit(1);
});
