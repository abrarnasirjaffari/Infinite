import type {
  ExecutiveRole,
  ProjectContext,
  WorkerCliAvailability,
  WorkerCliEngine,
  WorkerRunRecord,
  WorkerRuntimeStatus,
} from "@infinite/shared";
import { geminiClient } from "../planner/geminiClient.js";
import { spriteRuntime } from "../sprites/service.js";
import {
  listPlaybooks,
  matchPlaybookForGoal,
  syncPlaybookToSprite,
} from "./playbooks.js";
import {
  acquireStepLock,
  listActiveStepLocks,
  releaseStepLock,
} from "./stepLock.js";
import {
  bootstrapSpriteTaskWorkspace,
  getGitBotIdentity,
} from "./workspace.js";

interface CliSpec {
  engine: WorkerCliEngine;
  label: string;
  binary: string;
  installCommand: string;
  authMode: WorkerCliAvailability["authMode"];
}

const CLI_SPECS: CliSpec[] = [
  {
    engine: "opencode",
    label: "OpenCode",
    binary: "opencode",
    installCommand: "npm i -g opencode-ai",
    authMode: "sprite_connector",
  },
  {
    engine: "claude-code",
    label: "Claude Code",
    binary: "claude",
    installCommand: "npm i -g @anthropic-ai/claude-code",
    authMode: "oauth_or_connector",
  },
  {
    engine: "codex",
    label: "Codex CLI",
    binary: "codex",
    installCommand: "npm i -g @openai/codex",
    authMode: "oauth_or_connector",
  },
  {
    engine: "gemini",
    label: "Gemini CLI",
    binary: "gemini",
    installCommand: "npm i -g @google/gemini-cli",
    authMode: "zero_key_gateway",
  },
];

let cachedClis: { items: WorkerCliAvailability[]; expiresAt: number } | null =
  null;
const recentRuns: WorkerRunRecord[] = [];
const MAX_RECENT_RUNS = 40;

export function normalizeWorkerEngine(raw?: string): WorkerCliEngine {
  const lower = String(raw || "").toLowerCase();
  if (lower.includes("opencode")) return "opencode";
  if (lower.includes("claude")) return "claude-code";
  if (lower.includes("codex")) return "codex";
  return "gemini";
}

export async function detectSpriteWorkerClis(
  forceRefresh = false
): Promise<WorkerCliAvailability[]> {
  if (!forceRefresh && cachedClis && cachedClis.expiresAt > Date.now()) {
    return cachedClis.items;
  }

  if (!spriteRuntime.isLive) {
    return CLI_SPECS.map((spec) => ({
      ...spec,
      installed: false,
      keysOutsideSprite: true,
    }));
  }

  // Single fast probe inside infinite-sprite-01 checking all 4 worker CLI binaries
  const probeScript = CLI_SPECS.map(
    (s) =>
      `if command -v ${s.binary} >/dev/null 2>&1; then v=$(${s.binary} --version 2>/dev/null | head -n 1 | tr '|' ' '); printf '%s|1|%s\\n' '${s.engine}' "$v"; else printf '%s|0|\\n' '${s.engine}'; fi`
  ).join("; ");

  const res = await spriteRuntime
    .execCommand(probeScript)
    .catch(() => ({ stdout: "", stderr: "", exitCode: 1 }));

  const detected = new Map<string, { installed: boolean; version?: string }>();
  for (const line of res.stdout.split(/\r?\n/)) {
    const [eng, flag, ver] = line.split("|");
    if (!eng) continue;
    detected.set(eng.trim(), {
      installed: flag === "1",
      version: ver?.trim() || undefined,
    });
  }

  const items: WorkerCliAvailability[] = CLI_SPECS.map((spec) => {
    const found = detected.get(spec.engine);
    return {
      ...spec,
      installed: Boolean(found?.installed),
      version: found?.version,
      keysOutsideSprite: true,
    };
  });

  cachedClis = {
    items,
    expiresAt: Date.now() + 3 * 60 * 1000,
  };
  return items;
}

export async function getWorkerRuntimeStatus(
  forceRefresh = false
): Promise<WorkerRuntimeStatus> {
  const clis = await detectSpriteWorkerClis(forceRefresh);
  return {
    spriteName: spriteRuntime.spriteName,
    spriteMode: spriteRuntime.isLive ? "live" : "local_fallback",
    gitBotIdentity: getGitBotIdentity(),
    clis,
    activeLocks: listActiveStepLocks(),
    playbooks: listPlaybooks(),
    recentRuns: recentRuns.slice(0, 15),
    checkedAt: new Date().toISOString(),
  };
}

export function listRecentWorkerRuns(taskId?: string): WorkerRunRecord[] {
  if (!taskId) return recentRuns.slice(0, 20);
  return recentRuns.filter((r) => r.taskId === taskId).slice(0, 20);
}

export interface RunWorkerStepInput {
  taskId: string;
  taskTitle: string;
  instruction: string;
  stepId: string;
  stepTitle: string;
  stepDetail: string;
  executiveRole: ExecutiveRole;
  workerLabel: string;
  workerId: string;
  projectContext?: ProjectContext;
  preferredEngine?: WorkerCliEngine;
  playbookSlug?: string;
}

function buildNativeCliCommand(
  engine: WorkerCliEngine,
  promptFile: string
): string {
  switch (engine) {
    case "opencode":
      return `opencode run "$(cat '${promptFile}')"`;
    case "claude-code":
      return `claude -p "$(cat '${promptFile}')" --output-format text`;
    case "codex":
      return `codex exec "$(cat '${promptFile}')"`;
    case "gemini":
      return `gemini -p "$(cat '${promptFile}')"`;
  }
}

function buildArtifactFilename(stepId: string, stepTitle: string): string {
  const slug = stepTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  return `artifacts/${stepId}-${slug || "step"}.md`;
}

/**
 * Executes a milestone step inside the persistent Fly.io Sprite (`infinite-sprite-01`):
 * 1. Acquires Paperclip-style One-Owner Step Lock (rejects collisions)
 * 2. Bootstraps isolated git workspace with `infinite[bot]` identity (0 raw keys)
 * 3. Injects matched Teach Mode `SKILL.md` playbook
 * 4. Runs native CLI (OpenCode / Claude Code / Codex / Gemini) if installed,
 *    or runs our built-in Zero-Key Sprite Gemini Connector Worker inside the Sprite
 *    to produce real files + `infinite[bot]` git commit on persistent Sprite disk
 * 5. Always releases the One-Owner Step Lock on completion/error
 */
export async function executeWorkerStepOnSprite(
  input: RunWorkerStepInput
): Promise<WorkerRunRecord> {
  const startedAt = new Date().toISOString();
  const startedMs = Date.now();
  const engine = input.preferredEngine || normalizeWorkerEngine(input.workerLabel);
  const bot = getGitBotIdentity();
  const gitAuthor = `${bot.handle} <${bot.email}>`;

  // 1. Acquire Paperclip-style One-Owner Step Lock
  await acquireStepLock({
    taskId: input.taskId,
    stepId: input.stepId,
    ownerWorkerId: input.workerId,
    ownerRole: input.executiveRole,
    engine,
  });

  try {
    // 2. Bootstrap persistent task workspace inside Fly.io Sprite
    const ws = await bootstrapSpriteTaskWorkspace({
      taskId: input.taskId,
      title: input.taskTitle,
      projectContext: input.projectContext,
    });

    // 3. Match & sync Teach Mode SKILL.md playbook
    const matchedPlaybook = matchPlaybookForGoal(
      `${input.instruction} ${input.stepTitle}`,
      input.projectContext?.mode || "new"
    );
    if (matchedPlaybook && spriteRuntime.isLive) {
      await syncPlaybookToSprite(matchedPlaybook).catch(() => undefined);
    }

    const artifactRelPath = buildArtifactFilename(input.stepId, input.stepTitle);
    const workerPrompt = [
      `You are Infinite's ${input.executiveRole} specialist (${input.workerLabel}) running inside Fly.io Sprite "${spriteRuntime.spriteName}".`,
      `Task: ${input.taskTitle}`,
      `User Goal: ${input.instruction}`,
      `Current Milestone (${input.stepId}): ${input.stepTitle}`,
      `Milestone Detail: ${input.stepDetail}`,
      matchedPlaybook
        ? `Active Teach Mode Playbook (${matchedPlaybook.slug}):\n${matchedPlaybook.markdown}`
        : "",
      "Produce a concise, concrete Markdown implementation log (<= 16 lines) describing the exact files, design/code decisions, and verification checks completed for this milestone.",
    ]
      .filter(Boolean)
      .join("\n\n");

    let executionMode: WorkerRunRecord["executionMode"] = "local_fallback";
    let stdoutPreview = "";
    let exitCode = 0;
    let filesTouched: string[] = [artifactRelPath];

    if (!spriteRuntime.isLive) {
      stdoutPreview = `[local_fallback] Simulated ${engine} worker for "${input.stepTitle}"`;
    } else {
      const clis = await detectSpriteWorkerClis();
      const targetCli = clis.find((c) => c.engine === engine);

      // Prefer native CLI if installed AND not requiring missing local keys
      if (targetCli?.installed && engine !== "gemini") {
        const promptFile = `${ws.workspaceDir}/.infinite-prompt-${input.stepId}.txt`;
        const promptB64 = Buffer.from(workerPrompt, "utf8").toString("base64");
        const cliCmd = buildNativeCliCommand(engine, promptFile);
        const runCmd = [
          `cd '${ws.workspaceDir}'`,
          `mkdir -p artifacts`,
          `printf '%s' '${promptB64}' | base64 -d > '${promptFile}'`,
          `(${cliCmd}) > '${artifactRelPath}' 2>&1`,
          `rc=$?`,
          `rm -f '${promptFile}'`,
          `git add -A && git commit -m "infinite(${input.executiveRole}): ${input.stepTitle.replace(/["'$`\\]/g, "")}" --allow-empty -q`,
          `head -c 320 '${artifactRelPath}'`,
          `exit $rc`,
        ].join(" && ");

        const execRes = await spriteRuntime.execCommand(runCmd);
        if (execRes.exitCode === 0 && execRes.stdout.trim()) {
          executionMode = "live_cli";
          stdoutPreview = execRes.stdout.trim().slice(0, 320);
          exitCode = 0;
        }
      }

      // Built-in Zero-Key Sprite Gemini Connector Worker (runs INSIDE infinite-sprite-01 with 0 raw keys!)
      if (executionMode === "local_fallback") {
        const connector = await geminiClient
          .resolveSpriteGeminiConnector()
          .catch(() => null);

        if (connector) {
          const payload = JSON.stringify({
            contents: [{ role: "user", parts: [{ text: workerPrompt }] }],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 640,
              thinkingConfig: { thinkingLevel: "MINIMAL" },
            },
          });
          const payloadB64 = Buffer.from(payload, "utf8").toString("base64");
          const model = geminiClient.primaryModel;
          const gatewayEndpoint = `${connector.gatewayUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
          const safeCommitMsg = `infinite(${input.executiveRole}/${engine}): ${input.stepTitle}`
            .replace(/["'$`\\]/g, "")
            .slice(0, 120);

          // Execute inside infinite-sprite-01: calls zero-key Sprites Connector -> writes real file -> commits as infinite[bot]
          const spriteScript = [
            `cd '${ws.workspaceDir}'`,
            `mkdir -p artifacts`,
            `printf '%s' '${payloadB64}' | base64 -d | curl -sS --max-time 35 -X POST -H 'Content-Type: application/json' --data-binary @- '${gatewayEndpoint}' > /tmp/inf_worker_resp.json`,
            `node -e "const fs=require('fs'); const r=JSON.parse(fs.readFileSync('/tmp/inf_worker_resp.json','utf8')); const parts=(r.candidates&&r.candidates[0]&&r.candidates[0].content&&r.candidates[0].content.parts)||[]; const txt=parts.filter(p=>!p.thought).map(p=>p.text||'').join('').trim() || 'Completed milestone: ${input.stepTitle.replace(/["'\\]/g, "")}'; fs.writeFileSync('${artifactRelPath}', '# ${input.stepTitle.replace(/["'\\]/g, "")}\\n\\n' + txt + '\\n'); console.log(txt.slice(0, 280));"`,
            `git add '${artifactRelPath}' .infinite-task.json && git commit -m "${safeCommitMsg}" --allow-empty -q`,
            `printf '\\n__INFINITE_FILES__\\n' && git diff-tree --no-commit-id --name-only -r HEAD | tr '\\n' ','`,
          ].join(" && ");

          const execRes = await spriteRuntime.execCommand(spriteScript);
          executionMode = "sprite_gemini_connector";
          exitCode = execRes.exitCode;
          const [previewPart = "", filesPart = ""] = execRes.stdout.split(
            "__INFINITE_FILES__"
          );
          const parsedTouched = filesPart
            .trim()
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          if (parsedTouched.length > 0) filesTouched = parsedTouched;
          stdoutPreview =
            previewPart.trim().slice(0, 320) ||
            `Executed inside ${spriteRuntime.spriteName} via zero-key ${connector.name}`;
        } else {
          // Pure Sprite shell workspace commit fallback
          const noteB64 = Buffer.from(
            `# ${input.stepTitle}\n\n- Role: ${input.executiveRole}\n- Engine: ${engine}\n- Detail: ${input.stepDetail}\n`,
            "utf8"
          ).toString("base64");
          const safeCommitMsg = `infinite(${input.executiveRole}): ${input.stepTitle}`
            .replace(/["'$`\\]/g, "")
            .slice(0, 120);
          const shellRes = await spriteRuntime.execCommand(
            `cd '${ws.workspaceDir}' && mkdir -p artifacts && printf '%s' '${noteB64}' | base64 -d > '${artifactRelPath}' && git add -A && git commit -m "${safeCommitMsg}" --allow-empty -q && echo COMMITTED`
          );
          executionMode = "sprite_shell";
          exitCode = shellRes.exitCode;
          stdoutPreview = `Committed ${artifactRelPath} on ${spriteRuntime.spriteName} as ${bot.handle}`;
        }
      }
    }

    const record: WorkerRunRecord = {
      id: `run_${Date.now().toString().slice(-6)}`,
      taskId: input.taskId,
      stepId: input.stepId,
      stepTitle: input.stepTitle,
      executiveRole: input.executiveRole,
      engine,
      executionMode,
      workspaceDir: ws.workspaceDir,
      playbookUsed: matchedPlaybook?.slug,
      gitAuthor,
      exitCode,
      durationMs: Date.now() - startedMs,
      stdoutPreview,
      filesTouched,
      startedAt,
      finishedAt: new Date().toISOString(),
    };

    recentRuns.unshift(record);
    if (recentRuns.length > MAX_RECENT_RUNS) recentRuns.pop();
    return record;
  } finally {
    await releaseStepLock(input.taskId, input.stepId, input.workerId);
  }
}
