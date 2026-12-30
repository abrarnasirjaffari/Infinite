import { createHash } from "node:crypto";
import type {
  DetectedProjectStack,
  QualityCheckItem,
  StackCommandResult,
} from "@infinite/shared";
import { spriteRuntime } from "../sprites/service.js";

export interface StackVerificationSummary {
  detectedStacks: DetectedProjectStack[];
  commandResults: StackCommandResult[];
  checks: QualityCheckItem[];
  compilerErrorSummary: string;
  errorSignature?: string;
  toolchainNotes: string[];
}

function shellEscapeSingle(value: string): string {
  return value.replace(/'/g, `'\\''`);
}

/**
 * Normalizes compiler/test error output into a stable short SHA-256 signature
 * so repeated identical errors across fix attempts can be detected reliably
 * (ignoring timestamps, durations, hex addresses, and temp paths).
 */
export function computeErrorSignature(rawErrorText: string): string {
  const normalized = rawErrorText
    .toLowerCase()
    .replace(/\b\d+(\.\d+)?\s*(ms|s|sec|seconds|bytes|kb|mb)\b/g, "<dur>")
    .replace(/0x[0-9a-f]+/g, "<hex>")
    .replace(/\d{4}-\d{2}-\d{2}[t ]\d{2}:\d{2}:\d{2}(\.\d+)?z?/g, "<ts>")
    .replace(/\b\d{2}:\d{2}:\d{2}\b/g, "<time>")
    .replace(/\/tmp\/[^\s'"]+/g, "<tmp>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1200);

  if (!normalized) return "";
  return createHash("sha256").update(normalized).digest("hex").slice(0, 16);
}

/**
 * Detects which engineering stacks exist in a workspace from its file list.
 */
export function detectProjectStacks(
  workspaceFiles: string[]
): DetectedProjectStack[] {
  const lower = workspaceFiles.map((f) => f.replace(/^\.\//, "").toLowerCase());
  const stacks: DetectedProjectStack[] = [];

  const has = (pred: (f: string) => boolean) => lower.some(pred);

  if (has((f) => f === "cargo.toml" || f.endsWith("/cargo.toml") || f.endsWith(".rs"))) {
    stacks.push("rust");
  }
  if (
    has(
      (f) =>
        f === "package.json" ||
        f.endsWith("/package.json") ||
        f === "tsconfig.json" ||
        f.endsWith("/tsconfig.json")
    )
  ) {
    stacks.push("node_ts");
  }
  if (has((f) => f === "go.mod" || f.endsWith("/go.mod") || f.endsWith(".go"))) {
    stacks.push("go");
  }
  if (
    has(
      (f) =>
        f === "pyproject.toml" ||
        f === "requirements.txt" ||
        f === "setup.py" ||
        f.endsWith(".py")
    )
  ) {
    stacks.push("python");
  }
  if (has((f) => f === "index.html" || /\.html?$/i.test(f))) {
    stacks.push("web_html");
  }

  return stacks.length > 0 ? stacks : ["generic"];
}

function findManifestDir(
  workspaceFiles: string[],
  manifestName: string
): string | null {
  const normalized = workspaceFiles.map((f) => f.replace(/^\.\//, ""));
  // Prefer root manifest first, then shallowest nested manifest
  const matches = normalized
    .filter((f) => {
      const lower = f.toLowerCase();
      return lower === manifestName || lower.endsWith(`/${manifestName}`);
    })
    .sort((a, b) => a.split("/").length - b.split("/").length);

  if (matches.length === 0) return null;
  const best = matches[0];
  const lastSlash = best.lastIndexOf("/");
  return lastSlash === -1 ? "." : best.slice(0, lastSlash);
}

async function runSpriteCheckCommand(input: {
  workspaceDir: string;
  subDir?: string;
  stack: DetectedProjectStack;
  kind: StackCommandResult["kind"];
  command: string;
  timeoutSec?: number;
}): Promise<StackCommandResult> {
  const started = Date.now();
  const cwd =
    input.subDir && input.subDir !== "."
      ? `${input.workspaceDir}/${input.subDir}`
      : input.workspaceDir;
  const timeoutSec = Math.max(15, Math.min(input.timeoutSec ?? 90, 180));

  const shellCmd = [
    `cd '${shellEscapeSingle(cwd)}'`,
    `if command -v timeout >/dev/null 2>&1; then`,
    `  timeout ${timeoutSec}s bash -lc '${shellEscapeSingle(input.command)}' 2>&1`,
    `else`,
    `  bash -lc '${shellEscapeSingle(input.command)}' 2>&1`,
    `fi`,
    `RC=$?`,
    `printf '\\n__INFINITE_EXIT_CODE__=%s\\n' "$RC"`,
  ].join("\n");

  const res = await spriteRuntime.execCommand(shellCmd);
  const combined = `${res.stdout || ""}${res.stderr ? `\n${res.stderr}` : ""}`;

  let exitCode = res.exitCode;
  const markerMatches = [...combined.matchAll(/__INFINITE_EXIT_CODE__=(\d+)/g)];
  if (markerMatches.length > 0) {
    exitCode = Number(markerMatches[markerMatches.length - 1][1]);
  }

  const cleanedOutput = combined
    .replace(/\r?\n?__INFINITE_EXIT_CODE__=\d+\s*$/m, "")
    .trim();
  const outputTail =
    cleanedOutput.length > 3200
      ? `...[truncated]\n${cleanedOutput.slice(-3200)}`
      : cleanedOutput;

  const passed = exitCode === 0;
  return {
    stack: input.stack,
    kind: input.kind,
    command: input.command,
    exitCode,
    passed,
    durationMs: Date.now() - started,
    outputTail,
    errorSignature: passed ? undefined : computeErrorSignature(outputTail || `exit_${exitCode}`),
  };
}

async function isBinaryAvailableOnSprite(binary: string): Promise<boolean> {
  const res = await spriteRuntime
    .execCommand(`command -v ${binary} >/dev/null 2>&1 && echo YES || echo NO`)
    .catch(() => ({ stdout: "NO", stderr: "", exitCode: 1 }));
  return res.stdout.trim().includes("YES");
}

/**
 * Runs real compiler, typecheck, and test commands inside the Fly.io Sprite
 * based on the auto-detected project stack(s).
 */
export async function runStackVerificationChecks(input: {
  workspaceDir: string;
  workspaceFiles: string[];
}): Promise<StackVerificationSummary> {
  const detectedStacks = detectProjectStacks(input.workspaceFiles);
  const commandResults: StackCommandResult[] = [];
  const checks: QualityCheckItem[] = [];
  const toolchainNotes: string[] = [];

  if (!spriteRuntime.isLive) {
    return {
      detectedStacks,
      commandResults: [],
      checks: [
        {
          id: "chk_stack_detect",
          label: `Detected stack: ${detectedStacks.join(", ")}`,
          category: "build",
          passed: true,
          evidence: "Local fallback mode (Sprite offline); skipped remote compiler execution.",
        },
      ],
      compilerErrorSummary: "",
      toolchainNotes: ["Sprite offline; remote build/test commands skipped."],
    };
  }

  // 1. Rust (`Cargo.toml`)
  if (detectedStacks.includes("rust")) {
    const cargoDir = findManifestDir(input.workspaceFiles, "cargo.toml");
    const hasCargo = await isBinaryAvailableOnSprite("cargo");
    if (!hasCargo) {
      toolchainNotes.push("Rust detected (Cargo.toml), but `cargo` is not installed on Sprite.");
    } else if (cargoDir) {
      const checkRes = await runSpriteCheckCommand({
        workspaceDir: input.workspaceDir,
        subDir: cargoDir,
        stack: "rust",
        kind: "build",
        command: "cargo check --message-format=short",
        timeoutSec: 120,
      });
      commandResults.push(checkRes);
      checks.push({
        id: "chk_rust_cargo_check",
        label: "Rust compiler check (cargo check)",
        category: "build",
        passed: checkRes.passed,
        evidence: checkRes.passed
          ? `cargo check passed in ${checkRes.durationMs}ms`
          : `cargo check failed (exit ${checkRes.exitCode}): ${checkRes.outputTail.slice(-320)}`,
      });

      if (checkRes.passed) {
        const testRes = await runSpriteCheckCommand({
          workspaceDir: input.workspaceDir,
          subDir: cargoDir,
          stack: "rust",
          kind: "test",
          command: "cargo test --no-fail-fast",
          timeoutSec: 120,
        });
        commandResults.push(testRes);
        checks.push({
          id: "chk_rust_cargo_test",
          label: "Rust test suite (cargo test)",
          category: "functional",
          passed: testRes.passed,
          evidence: testRes.passed
            ? `cargo test passed in ${testRes.durationMs}ms`
            : `cargo test failed (exit ${testRes.exitCode}): ${testRes.outputTail.slice(-320)}`,
        });
      }
    }
  }

  // 2. Node / TypeScript (`package.json` / `tsconfig.json`)
  if (detectedStacks.includes("node_ts")) {
    const pkgDir = findManifestDir(input.workspaceFiles, "package.json");
    const tsconfigDir = findManifestDir(input.workspaceFiles, "tsconfig.json");
    const hasNode = await isBinaryAvailableOnSprite("node");

    if (!hasNode) {
      toolchainNotes.push("Node/TS detected, but `node` is not installed on Sprite.");
    } else if (pkgDir) {
      const targetCwd =
        pkgDir === "." ? input.workspaceDir : `${input.workspaceDir}/${pkgDir}`;
      const pkgProbe = await spriteRuntime
        .execCommand(
          `cd '${shellEscapeSingle(targetCwd)}' && node -e 'const fs=require("fs"); const p=JSON.parse(fs.readFileSync("package.json","utf8")); const s=p.scripts||{}; const deps=Object.keys(p.dependencies||{}).length+Object.keys(p.devDependencies||{}).length; console.log(JSON.stringify({hasDeps:deps>0, hasNodeModules:fs.existsSync("node_modules"), hasTsConfig:fs.existsSync("tsconfig.json"), typecheck:s.typecheck||"", build:s.build||"", test:s.test||""}));' 2>/dev/null || echo '{}'`
        )
        .catch(() => ({ stdout: "{}", stderr: "", exitCode: 1 }));

      let pkgMeta: {
        hasDeps?: boolean;
        hasNodeModules?: boolean;
        hasTsConfig?: boolean;
        typecheck?: string;
        build?: string;
        test?: string;
      } = {};
      try {
        pkgMeta = JSON.parse(pkgProbe.stdout.trim() || "{}");
      } catch {
        pkgMeta = {};
      }

      // Install dependencies once if package.json declares deps and node_modules is absent
      let nodeInstallFailed = false;
      if (pkgMeta.hasDeps && !pkgMeta.hasNodeModules) {
        const hasPnpm = await isBinaryAvailableOnSprite("pnpm");
        const installCmd = hasPnpm
          ? "pnpm install --no-frozen-lockfile"
          : "npm install --no-audit --no-fund";
        const installRes = await runSpriteCheckCommand({
          workspaceDir: input.workspaceDir,
          subDir: pkgDir,
          stack: "node_ts",
          kind: "build",
          command: installCmd,
          timeoutSec: 120,
        });
        if (!installRes.passed) {
          nodeInstallFailed = true;
          commandResults.push(installRes);
          checks.push({
            id: "chk_node_install",
            label: "Node dependency install",
            category: "build",
            passed: false,
            evidence: `${installCmd} failed (exit ${installRes.exitCode}): ${installRes.outputTail.slice(-300)}`,
          });
        }
      }

      // TypeScript typecheck
      if (!nodeInstallFailed && pkgMeta.typecheck) {
        const tcRes = await runSpriteCheckCommand({
          workspaceDir: input.workspaceDir,
          subDir: pkgDir,
          stack: "node_ts",
          kind: "typecheck",
          command: "npm run typecheck",
          timeoutSec: 90,
        });
        commandResults.push(tcRes);
        checks.push({
          id: "chk_node_typecheck",
          label: "TypeScript typecheck (npm run typecheck)",
          category: "build",
          passed: tcRes.passed,
          evidence: tcRes.passed
            ? `Typecheck passed in ${tcRes.durationMs}ms`
            : `Typecheck failed (exit ${tcRes.exitCode}): ${tcRes.outputTail.slice(-320)}`,
        });
      } else if (!nodeInstallFailed && (pkgMeta.hasTsConfig || tsconfigDir)) {
        const tcRes = await runSpriteCheckCommand({
          workspaceDir: input.workspaceDir,
          subDir: pkgDir,
          stack: "node_ts",
          kind: "typecheck",
          command: "npx --no-install tsc --noEmit",
          timeoutSec: 90,
        });
        // Only treat as real failure if tsc was actually available (not exit 127 / missing binary)
        if (tcRes.exitCode !== 127 && !/could not determine executable/i.test(tcRes.outputTail)) {
          commandResults.push(tcRes);
          checks.push({
            id: "chk_ts_noemit",
            label: "TypeScript compiler check (tsc --noEmit)",
            category: "build",
            passed: tcRes.passed,
            evidence: tcRes.passed
              ? `tsc --noEmit passed in ${tcRes.durationMs}ms`
              : `tsc --noEmit failed (exit ${tcRes.exitCode}): ${tcRes.outputTail.slice(-320)}`,
          });
        } else {
          toolchainNotes.push("tsconfig.json found, but `tsc` is not installed in workspace.");
        }
      }

      // Build script
      if (!nodeInstallFailed && pkgMeta.build) {
        const buildRes = await runSpriteCheckCommand({
          workspaceDir: input.workspaceDir,
          subDir: pkgDir,
          stack: "node_ts",
          kind: "build",
          command: "npm run build",
          timeoutSec: 120,
        });
        commandResults.push(buildRes);
        checks.push({
          id: "chk_node_build",
          label: "Node/TS build (npm run build)",
          category: "build",
          passed: buildRes.passed,
          evidence: buildRes.passed
            ? `npm run build passed in ${buildRes.durationMs}ms`
            : `npm run build failed (exit ${buildRes.exitCode}): ${buildRes.outputTail.slice(-320)}`,
        });
      }

      // Test script (skip npm's default placeholder error script)
      if (
        !nodeInstallFailed &&
        pkgMeta.test &&
        !/no test specified/i.test(pkgMeta.test)
      ) {
        const testRes = await runSpriteCheckCommand({
          workspaceDir: input.workspaceDir,
          subDir: pkgDir,
          stack: "node_ts",
          kind: "test",
          command: "npm test",
          timeoutSec: 120,
        });
        commandResults.push(testRes);
        checks.push({
          id: "chk_node_test",
          label: "Node/TS test suite (npm test)",
          category: "functional",
          passed: testRes.passed,
          evidence: testRes.passed
            ? `npm test passed in ${testRes.durationMs}ms`
            : `npm test failed (exit ${testRes.exitCode}): ${testRes.outputTail.slice(-320)}`,
        });
      }
    }
  }

  // 3. Go (`go.mod`)
  if (detectedStacks.includes("go")) {
    const goDir = findManifestDir(input.workspaceFiles, "go.mod");
    const hasGo = await isBinaryAvailableOnSprite("go");
    if (!hasGo) {
      toolchainNotes.push("Go detected (go.mod), but `go` is not installed on Sprite.");
    } else if (goDir) {
      const buildRes = await runSpriteCheckCommand({
        workspaceDir: input.workspaceDir,
        subDir: goDir,
        stack: "go",
        kind: "build",
        command: "go build ./...",
        timeoutSec: 90,
      });
      commandResults.push(buildRes);
      checks.push({
        id: "chk_go_build",
        label: "Go compiler check (go build ./...)",
        category: "build",
        passed: buildRes.passed,
        evidence: buildRes.passed
          ? `go build ./... passed in ${buildRes.durationMs}ms`
          : `go build failed (exit ${buildRes.exitCode}): ${buildRes.outputTail.slice(-320)}`,
      });

      if (buildRes.passed) {
        const testRes = await runSpriteCheckCommand({
          workspaceDir: input.workspaceDir,
          subDir: goDir,
          stack: "go",
          kind: "test",
          command: "go test ./...",
          timeoutSec: 90,
        });
        commandResults.push(testRes);
        checks.push({
          id: "chk_go_test",
          label: "Go test suite (go test ./...)",
          category: "functional",
          passed: testRes.passed,
          evidence: testRes.passed
            ? `go test ./... passed in ${testRes.durationMs}ms`
            : `go test failed (exit ${testRes.exitCode}): ${testRes.outputTail.slice(-320)}`,
        });
      }
    }
  }

  // 4. Python (`pyproject.toml`, `requirements.txt`, `*.py`)
  if (detectedStacks.includes("python")) {
    const hasPython = await isBinaryAvailableOnSprite("python3");
    if (!hasPython) {
      toolchainNotes.push("Python detected, but `python3` is not installed on Sprite.");
    } else {
      const compileRes = await runSpriteCheckCommand({
        workspaceDir: input.workspaceDir,
        stack: "python",
        kind: "build",
        command:
          "python3 -m compileall -q -x '(^|/)(\\.git|\\.venv|venv|__pycache__|node_modules)(/|$)' .",
        timeoutSec: 60,
      });
      commandResults.push(compileRes);
      checks.push({
        id: "chk_python_syntax",
        label: "Python syntax check (compileall)",
        category: "build",
        passed: compileRes.passed,
        evidence: compileRes.passed
          ? `Python compileall passed in ${compileRes.durationMs}ms`
          : `Python syntax error (exit ${compileRes.exitCode}): ${compileRes.outputTail.slice(-320)}`,
      });

      const hasPyTests = input.workspaceFiles.some((f) =>
        /(^|\/)(test_[^/]+\.py|[^/]+_test\.py)$/i.test(f)
      );
      if (compileRes.passed && hasPyTests) {
        const hasPytest = await isBinaryAvailableOnSprite("pytest");
        const testCmd = hasPytest
          ? "pytest -q --tb=short"
          : "python3 -m unittest discover -q";
        const testRes = await runSpriteCheckCommand({
          workspaceDir: input.workspaceDir,
          stack: "python",
          kind: "test",
          command: testCmd,
          timeoutSec: 90,
        });
        commandResults.push(testRes);
        checks.push({
          id: "chk_python_tests",
          label: `Python test suite (${hasPytest ? "pytest" : "unittest"})`,
          category: "functional",
          passed: testRes.passed,
          evidence: testRes.passed
            ? `${testCmd} passed in ${testRes.durationMs}ms`
            : `${testCmd} failed (exit ${testRes.exitCode}): ${testRes.outputTail.slice(-320)}`,
        });
      }
    }
  }

  // 5. Web HTML inline JS syntax check (when node is available)
  if (detectedStacks.includes("web_html")) {
    const htmlFile = input.workspaceFiles.find((f) => /\.html?$/i.test(f));
    const hasNode = await isBinaryAvailableOnSprite("node");
    if (htmlFile && hasNode) {
      const jsSyntaxRes = await runSpriteCheckCommand({
        workspaceDir: input.workspaceDir,
        stack: "web_html",
        kind: "lint",
        command: `node -e 'const fs=require("fs"); const vm=require("vm"); const html=fs.readFileSync(${JSON.stringify(htmlFile)},"utf8"); const scripts=[...html.matchAll(/<script(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/script>/gi)]; let idx=0, checked=0; for(const m of scripts){ idx++; const openTag=m[0].slice(0, m[0].indexOf(">")+1); if(/\\bsrc\\s*=|type\\s*=\\s*["\\x27](?:module|importmap|application\\/ld\\+json|application\\/json|text\\/template|text\\/plain)/i.test(openTag)) continue; const code=m[1].trim(); if(!code) continue; checked++; new vm.Script(code, {filename: "inline-script-"+idx+".js"}); } console.log("Validated "+checked+" classic inline script block(s) in "+${JSON.stringify(htmlFile)});'`,
        timeoutSec: 20,
      });
      commandResults.push(jsSyntaxRes);
      checks.push({
        id: "chk_web_inline_js",
        label: "Web HTML inline script syntax check",
        category: "build",
        passed: jsSyntaxRes.passed,
        evidence: jsSyntaxRes.passed
          ? jsSyntaxRes.outputTail || "Inline JS syntax valid"
          : `Inline JS syntax error in ${htmlFile}: ${jsSyntaxRes.outputTail.slice(-320)}`,
      });
    }
  }

  const failedResults = commandResults.filter((r) => !r.passed);
  const compilerErrorSummary = failedResults
    .map(
      (r) =>
        `[${r.stack.toUpperCase()} ${r.kind.toUpperCase()} FAILED · exit ${r.exitCode}] $ ${r.command}\n${r.outputTail}`
    )
    .join("\n\n");

  const errorSignature =
    failedResults.length > 0
      ? computeErrorSignature(
          failedResults
            .map((r) => `${r.stack}:${r.kind}:${r.command}:${r.outputTail}`)
            .join("\n")
        )
      : undefined;

  return {
    detectedStacks,
    commandResults,
    checks,
    compilerErrorSummary,
    errorSignature,
    toolchainNotes,
  };
}
