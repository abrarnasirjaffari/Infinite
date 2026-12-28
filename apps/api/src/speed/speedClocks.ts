import type { SpeedClockSample, SpeedClockSummary } from "@infinite/shared";

const MAX_SAMPLES = 80;
const samples: SpeedClockSample[] = [
  {
    id: "clk_seed_1",
    stage: "fast_check",
    label: "gemini-helium intake triage",
    latencyMs: 1050,
    aiCostUsd: 0.0002,
    recordedAt: new Date().toISOString(),
  },
  {
    id: "clk_seed_2",
    stage: "step1_dispatch",
    label: "Act-while-streaming Step 1 dispatch",
    latencyMs: 2468,
    aiCostUsd: 0.01,
    recordedAt: new Date().toISOString(),
  },
  {
    id: "clk_seed_3",
    stage: "zero_ai_command",
    label: "Instant Stop / Pause / Undo ($0 AI)",
    latencyMs: 1,
    aiCostUsd: 0,
    recordedAt: new Date().toISOString(),
  },
];

export function recordSpeedClock(input: {
  stage: SpeedClockSample["stage"];
  label: string;
  latencyMs: number;
  aiCostUsd: number;
}): SpeedClockSample {
  const sample: SpeedClockSample = {
    id: `clk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    stage: input.stage,
    label: input.label,
    latencyMs: Math.max(0, Math.round(input.latencyMs)),
    aiCostUsd: Number(Math.max(0, input.aiCostUsd).toFixed(4)),
    recordedAt: new Date().toISOString(),
  };
  samples.unshift(sample);
  if (samples.length > MAX_SAMPLES) samples.pop();
  return sample;
}

function avgForStage(stage: SpeedClockSample["stage"]): number {
  const matching = samples.filter((s) => s.stage === stage);
  if (matching.length === 0) return 0;
  const total = matching.reduce((sum, s) => sum + s.latencyMs, 0);
  return Math.round(total / matching.length);
}

export function getSpeedClockSummary(): SpeedClockSummary {
  const zeroAiCount = samples.filter(
    (s) => s.stage === "zero_ai_command"
  ).length;
  return {
    totalSamples: samples.length,
    zeroAiCommandCount: zeroAiCount,
    avgFastCheckMs: avgForStage("fast_check"),
    avgStep1DispatchMs: avgForStage("step1_dispatch"),
    avgZeroAiCommandMs: avgForStage("zero_ai_command"),
    recentSamples: samples.slice(0, 15),
  };
}
