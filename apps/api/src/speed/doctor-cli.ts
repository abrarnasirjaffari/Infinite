import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { runInfiniteDoctor } from "./doctor.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

async function main() {
  console.log("\n=== infinite doctor — Setup, Security & Speed Check ===\n");
  const report = await runInfiniteDoctor();

  for (const chk of report.checks) {
    const badge =
      chk.status === "pass"
        ? "[PASS]"
        : chk.status === "warn"
          ? "[WARN]"
          : "[FAIL]";
    console.log(`  ${badge} ${chk.name} (${chk.durationMs}ms)`);
    console.log(`         ${chk.detail}`);
  }

  console.log("\nSpeed Clocks:");
  console.log(
    `  - Fast Decision Check avg: ${report.speedClocks.avgFastCheckMs}ms`
  );
  console.log(
    `  - Step 1 Streaming Dispatch avg: ${report.speedClocks.avgStep1DispatchMs}ms`
  );
  console.log(
    `  - Instant Zero-AI Command avg: ${report.speedClocks.avgZeroAiCommandMs}ms ($0.00 AI cost)`
  );

  console.log(
    `\nSummary: ${report.passedCount} passed, ${report.warnCount} warnings, ${report.failCount} failed (completed in ${report.totalDurationMs}ms)\n`
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("\ninfinite doctor error:", err);
  process.exit(1);
});
