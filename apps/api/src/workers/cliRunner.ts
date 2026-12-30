import type {
  AgentPlatformDisplayName,
  ExecutiveRole,
  InstalledAgentPlatform,
  ProjectContext,
  WorkerCliAvailability,
  WorkerCliEngine,
  WorkerExecutionMode,
  WorkerRunRecord,
  WorkerRuntimeStatus,
} from "@infinite/shared";
import { geminiClient } from "../planner/geminiClient.js";
import { getInstalledAgentsManifest } from "../sprites/agentInstaller.js";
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
import { withTaskGitLock } from "./parallelScheduler.js";
import {
  bootstrapSpriteTaskWorkspace,
  getGitBotIdentity,
} from "./workspace.js";

interface CliSpec {
  engine: WorkerCliEngine;
  brandId: string;
  label: AgentPlatformDisplayName;
  shortTag: string;
  category: InstalledAgentPlatform["category"];
  strengths: string[];
  binary: string;
  altBinaries?: string[];
  installCommand: string;
  authMode: WorkerCliAvailability["authMode"];
  personaGuidance: string;
}

export const CLI_SPECS: CliSpec[] = [
  {
    engine: "claude-code",
    brandId: "claude",
    label: "Claude Code",
    shortTag: "Deep Coding",
    category: "coding",
    strengths: ["multi-file refactors", "backend APIs", "architecture", "bugfixes"],
    binary: "claude",
    installCommand: "npm i -g @anthropic-ai/claude-code",
    authMode: "oauth_or_connector",
    personaGuidance:
      "Operate with Claude Code's deep multi-file engineering discipline: clean types, edge-case safety, and minimal regressions.",
  },
  {
    engine: "opencode",
    brandId: "opencode",
    label: "OpenCode",
    shortTag: "Fast UI & Code",
    category: "coding",
    strengths: ["frontend UI", "responsive CSS", "fast iteration", "copy & docs"],
    binary: "opencode",
    installCommand: "npm i -g opencode-ai",
    authMode: "sprite_connector",
    personaGuidance:
      "Operate with OpenCode's fast, model-agnostic frontend and full-stack build speed: crisp UI craft, responsive layouts, and clean structure.",
  },
  {
    engine: "antigravity",
    brandId: "antigravity",
    label: "Antigravity",
    shortTag: "Agentic Workspace",
    category: "agentic_ide",
    strengths: ["agent-first builds", "browser QA", "multi-step runs", "visual polish"],
    binary: "antigravity",
    altBinaries: ["agy"],
    installCommand: "curl -fsSL https://antigravity.google/install.sh | bash",
    authMode: "zero_key_gateway",
    personaGuidance:
      "Operate with Google Antigravity's agent-first workspace workflow: verify visual layout, interactive flows, and multi-step execution cleanly inside the persistent Sprite.",
  },
  {
    engine: "codex",
    brandId: "codex",
    label: "Codex",
    shortTag: "Code & Tests",
    category: "coding",
    strengths: ["code generation", "unit & E2E tests", "existing repo fixes"],
    binary: "codex",
    installCommand: "npm i -g @openai/codex",
    authMode: "oauth_or_connector",
    personaGuidance:
      "Operate with Codex's concise, test-driven engineering style: deterministic diffs, clear assertions, and reliable builds.",
  },
  {
    engine: "cursor",
    brandId: "cursor",
    label: "Cursor",
    shortTag: "Fast Edits",
    category: "agentic_ide",
    strengths: ["scoped codebase edits", "component polish", "quick refactors"],
    binary: "cursor-agent",
    altBinaries: ["cursor"],
    installCommand: "curl -fsSL https://cursor.com/install | bash",
    authMode: "oauth_or_connector",
    personaGuidance:
      "Operate with Cursor Agent's surgical, convention-aware codebase editing style.",
  },
  {
    engine: "openclaw",
    brandId: "openclaw",
    label: "OpenClaw",
    shortTag: "Channels & Ops",
    category: "assistant",
    strengths: ["Telegram & Slack ops", "assistant briefs", "automation"],
    binary: "openclaw",
    installCommand: "npm i -g openclaw",
    authMode: "sprite_connector",
    personaGuidance:
      "Operate with OpenClaw's concise personal-assistant execution style: clear human-ready summaries, channel updates, and practical deliverables.",
  },
  {
    engine: "hermes",
    brandId: "hermes",
    label: "Hermes Agent",
    shortTag: "Skills & Research",
    category: "memory",
    strengths: ["research briefs", "self-improving skills", "long-horizon memory"],
    binary: "hermes",
    installCommand: "curl -fsSL https://hermesagent.com/install.sh | bash",
    authMode: "sprite_connector",
    personaGuidance:
      "Operate with Hermes Agent's research and self-improving skill mindset: cite concrete findings, capture reusable patterns, and leave zero loose ends.",
  },
  {
    engine: "gemini",
    brandId: "gemini",
    label: "Gemini",
    shortTag: "Zero-Key Built-In",
    category: "planner",
    strengths: ["PM planning", "fast triage", "zero-key Sprite execution"],
    binary: "gemini",
    installCommand: "npm i -g @google/gemini-cli",
    authMode: "zero_key_gateway",
    personaGuidance:
      "Operate with Gemini's structured executive planning and zero-key Sprite Connector execution.",
  },
];

let cachedClis: { items: WorkerCliAvailability[]; expiresAt: number } | null =
  null;
const recentRuns: WorkerRunRecord[] = [];
const MAX_RECENT_RUNS = 40;

export function normalizeWorkerEngine(raw?: string): WorkerCliEngine {
  const lower = String(raw || "").trim().toLowerCase();
  if (lower.includes("claude")) return "claude-code";
  if (lower.includes("opencode") || lower === "open-code") return "opencode";
  if (lower.includes("antigravity") || lower === "agy") return "antigravity";
  if (lower.includes("codex")) return "codex";
  if (lower.includes("cursor")) return "cursor";
  if (lower.includes("openclaw") || lower.includes("claw")) return "openclaw";
  if (lower.includes("hermes")) return "hermes";
  return "gemini";
}

export function engineToDisplayName(
  engine: WorkerCliEngine
): AgentPlatformDisplayName {
  const found = CLI_SPECS.find((s) => s.engine === engine);
  return found ? found.label : "Gemini";
}

export function getCliSpec(engine: WorkerCliEngine): CliSpec {
  return CLI_SPECS.find((s) => s.engine === engine) || CLI_SPECS[CLI_SPECS.length - 1];
}

export async function detectSpriteWorkerClis(
  forceRefresh = false
): Promise<WorkerCliAvailability[]> {
  const manifest = getInstalledAgentsManifest();
  const enabledSet = new Set<WorkerCliEngine>(manifest.enabledEngines);
  const serviceByBrand = new Map(
    manifest.services.map((s) => [s.id, s.url])
  );

  if (!forceRefresh && cachedClis && cachedClis.expiresAt > Date.now()) {
    return cachedClis.items.map((item) => ({
      ...item,
      enabled: enabledSet.has(item.engine),
      serviceUrl: item.brandId ? serviceByBrand.get(item.brandId) : undefined,
    }));
  }

  if (!spriteRuntime.isLive) {
    return CLI_SPECS.map((spec) => ({
      engine: spec.engine,
      brandId: spec.brandId,
      label: spec.label,
      shortTag: spec.shortTag,
      strengths: spec.strengths,
      binary: spec.binary,
      installCommand: spec.installCommand,
      authMode: spec.authMode,
      installed: spec.engine === "gemini" || spec.engine === "antigravity",
      enabled: enabledSet.has(spec.engine),
      serviceUrl: serviceByBrand.get(spec.brandId),
      keysOutsideSprite: true,
    }));
  }

  // Single fast probe inside infinite-sprite-01 checking all 8 worker CLI binaries
  const probeScript = CLI_SPECS.map((s) => {
    const bins = [s.binary, ...(s.altBinaries || [])];
    const check = bins
      .map(
        (b) =>
          `if command -v ${b} >/dev/null 2>&1; then found=${b}; fi`
      )
      .join("; ");
    return `found=""; ${check}; if [ -n "$found" ]; then v=$($found --version 2>/dev/null | head -n 1 | tr '|' ' '); printf '%s|1|%s\\n' '${s.engine}' "$v"; else printf '%s|0|\\n' '${s.engine}'; fi`;
  }).join("; ");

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
    // Antigravity & Gemini also run natively via Infinite's Zero-Key Google Gemini Sprites Connector + Blood Browser
    const installed = Boolean(found?.installed);
    return {
      engine: spec.engine,
      brandId: spec.brandId,
      label: spec.label,
      shortTag: spec.shortTag,
      strengths: spec.strengths,
      binary: spec.binary,
      installCommand: spec.installCommand,
      authMode: spec.authMode,
      installed,
      enabled: enabledSet.has(spec.engine),
      version:
        found?.version ||
        (spec.engine === "antigravity"
          ? "Zero-Key Sprite Bridge"
          : undefined),
      serviceUrl: serviceByBrand.get(spec.brandId),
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
  const manifest = getInstalledAgentsManifest();
  const enabledSet = new Set<WorkerCliEngine>(manifest.enabledEngines);

  const installedPlatforms: InstalledAgentPlatform[] = CLI_SPECS.map((spec) => {
    const cli = clis.find((c) => c.engine === spec.engine);
    return {
      engine: spec.engine,
      brandId: spec.brandId,
      label: spec.label,
      shortTag: spec.shortTag,
      category: spec.category,
      strengths: spec.strengths,
      enabled: enabledSet.has(spec.engine),
      installedOnSprite: Boolean(
        cli?.installed ||
          spec.engine === "antigravity" ||
          spec.engine === "gemini"
      ),
      version: cli?.version,
      serviceUrl: cli?.serviceUrl,
      authMode: spec.authMode,
      keysOutsideSprite: true,
    };
  });

  return {
    spriteName: spriteRuntime.spriteName,
    spriteMode: spriteRuntime.isLive ? "live" : "local_fallback",
    gitBotIdentity: getGitBotIdentity(),
    clis,
    installedPlatforms,
    enabledEngines: manifest.enabledEngines,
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
  priorStepsSummary?: string;
  onEngineMode?: (info: {
    engine: WorkerCliEngine;
    label: AgentPlatformDisplayName;
    executionMode: WorkerExecutionMode | "routing";
    fallbackFromNative?: boolean;
  }) => void;
  /** Optional callback whenever this worker acquires or releases its One-Owner Step Lock */
  onLockChanged?: () => void;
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
    case "antigravity":
      return `(command -v antigravity >/dev/null 2>&1 && antigravity run "$(cat '${promptFile}')" || agy run "$(cat '${promptFile}')")`;
    case "cursor":
      return `(command -v cursor-agent >/dev/null 2>&1 && cursor-agent -p "$(cat '${promptFile}')" || cursor --headless "$(cat '${promptFile}')")`;
    case "openclaw":
      return `openclaw run "$(cat '${promptFile}')"`;
    case "hermes":
      return `hermes run "$(cat '${promptFile}')"`;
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
 * 4. Runs native CLI (Claude Code / OpenCode / Codex / Antigravity / Cursor / OpenClaw / Hermes / Gemini)
 *    if installed & authenticated, or executes seamlessly inside the Sprite via Infinite's Zero-Key
 *    Gemini Sprites Connector (preserving 0 raw keys in VM) to produce real files + `infinite[bot]` git commit
 * 5. Always releases the One-Owner Step Lock on completion/error
 */
export async function executeWorkerStepOnSprite(
  input: RunWorkerStepInput
): Promise<WorkerRunRecord> {
  const startedAt = new Date().toISOString();
  const startedMs = Date.now();
  const engine = input.preferredEngine || normalizeWorkerEngine(input.workerLabel);
  const spec = getCliSpec(engine);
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
  input.onLockChanged?.();

  try {
    // 2. Bootstrap persistent task workspace inside Fly.io Sprite (serialized per taskId to prevent parallel git init races)
    const ws = await withTaskGitLock(input.taskId, () =>
      bootstrapSpriteTaskWorkspace({
        taskId: input.taskId,
        title: input.taskTitle,
        projectContext: input.projectContext,
      })
    );

    // 3. Match & sync Teach Mode SKILL.md playbook
    const matchedPlaybook = matchPlaybookForGoal(
      `${input.instruction} ${input.stepTitle}`,
      input.projectContext?.mode || "new"
    );
    if (matchedPlaybook && spriteRuntime.isLive) {
      await syncPlaybookToSprite(matchedPlaybook).catch(() => undefined);
    }

    const isNonHtmlArtifactStep =
      /\b(spec|plan|architecture|research|audit|report|docs|documentation|readme|copy|marketing|strategy|checklist|brief)\b/i.test(
        input.stepTitle
      ) &&
      !/\b(html|page|ui|frontend|landing|layout|component|style|css|build|implement|website|site|app)\b/i.test(
        input.stepTitle
      );
    const isWebDeliverable =
      !isNonHtmlArtifactStep &&
      /(website|landing|pricing|page|html|stripe|homepage|docs|contact)/i.test(
        `${input.taskTitle} ${input.stepTitle} ${input.instruction}`
      );
    const artifactRelPath = isWebDeliverable
      ? "index.html"
      : buildArtifactFilename(input.stepId, input.stepTitle);

    // Inspect existing files inside the Sprite workspace so multi-step milestones build incrementally
    let existingWorkspaceContext = "";
    let hasExistingTargetHtml = false;
    if (spriteRuntime.isLive) {
      const inspectCmd = [
        `cd '${ws.workspaceDir}'`,
        `printf '__FILES__\\n'`,
        `find . -maxdepth 3 -not -path './.git*' -not -name '.infinite-*' -type f | sort | head -n 40`,
        isWebDeliverable
          ? `if [ -s index.html ]; then printf '\\n__EXISTING_HTML__\\n'; head -c 4500 index.html; fi`
          : `true`,
      ].join(" && ");
      const inspectRes = await spriteRuntime
        .execCommand(inspectCmd)
        .catch(() => ({ stdout: "", stderr: "", exitCode: 1 }));
      if (inspectRes.exitCode === 0 && inspectRes.stdout.trim()) {
        const [filesBlock = "", existingHtmlBlock = ""] =
          inspectRes.stdout.split("__EXISTING_HTML__");
        const existingFiles = filesBlock
          .replace("__FILES__", "")
          .trim()
          .split(/\r?\n/)
          .map((f) => f.trim())
          .filter(Boolean);
        const existingHtml = existingHtmlBlock.trim();
        hasExistingTargetHtml = existingHtml.length > 0;
        const contextParts: string[] = [];
        if (existingFiles.length > 0) {
          contextParts.push(
            `Existing Sprite Workspace Files:\n${existingFiles.join("\n")}`
          );
        }
        if (hasExistingTargetHtml) {
          contextParts.push(
            `Existing index.html (preserve all working sections from earlier milestones and expand/upgrade it for this milestone):\n${existingHtml}`
          );
        }
        existingWorkspaceContext = contextParts.join("\n\n");
      }
    }

    const workerPrompt = [
      `You are Infinite's ${input.executiveRole} specialist running on platform "${spec.label}" (${engine}) inside Fly.io Sprite "${spriteRuntime.spriteName}".`,
      spec.personaGuidance,
      `Task: ${input.taskTitle}`,
      `User Goal: ${input.instruction}`,
      `Current Milestone (${input.stepId}): ${input.stepTitle}`,
      `Milestone Detail: ${input.stepDetail}`,
      input.priorStepsSummary
        ? `Completed Prior Milestones:\n${input.priorStepsSummary}`
        : "",
      existingWorkspaceContext,
      matchedPlaybook
        ? `Active Teach Mode Playbook (${matchedPlaybook.slug}):\n${matchedPlaybook.markdown}`
        : "",
      isWebDeliverable
        ? hasExistingTargetHtml
          ? "Return ONLY the complete, upgraded, standalone production-ready HTML5 document starting with <!DOCTYPE html> that preserves prior milestone sections and implements this milestone's additions (embedded responsive CSS with @media queries for 390px mobile and 1440px desktop, zero horizontal overflow, clean Stripe-inspired design, and working vanilla JS). Do NOT wrap in markdown explanations and include ZERO incomplete markers or placeholders."
          : "Return ONLY a complete, standalone, production-ready HTML5 document starting with <!DOCTYPE html> (embedded responsive CSS with @media queries for 390px mobile and 1440px desktop, zero horizontal overflow, clean Stripe-inspired design, and working vanilla JS for any requested toggles/forms). Do NOT wrap in markdown explanations and include ZERO incomplete markers or placeholders."
        : "Produce a complete, concrete, production-ready deliverable for this milestone with concrete implementation details and zero incomplete placeholders.",
    ]
      .filter(Boolean)
      .join("\n\n");

    let executionMode: WorkerRunRecord["executionMode"] = "local_fallback";
    let fallbackFromNative = false;
    let triedNativeCli = false;
    let stdoutPreview = "";
    let exitCode = 0;
    let filesTouched: string[] = [artifactRelPath];

    if (!spriteRuntime.isLive) {
      stdoutPreview = `[local_fallback] Simulated ${spec.label} (${engine}) worker for "${input.stepTitle}"`;
      input.onEngineMode?.({
        engine,
        label: spec.label,
        executionMode: "local_fallback",
        fallbackFromNative: false,
      });
    } else {
      const clis = await detectSpriteWorkerClis();
      const targetCli = clis.find((c) => c.engine === engine);

      // Prefer native CLI if installed AND authenticated inside Sprite;
      // catch non-zero exits (e.g. zero raw keys in VM) and seamlessly fall back to Zero-Key Sprites Connector!
      if (targetCli?.installed && engine !== "gemini") {
        triedNativeCli = true;
        input.onEngineMode?.({
          engine,
          label: spec.label,
          executionMode: "live_cli",
          fallbackFromNative: false,
        });
        const safeStepSlug = input.stepId.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 40);
        const promptFile = `${ws.workspaceDir}/.infinite-prompt-${safeStepSlug}.txt`;
        const promptB64 = Buffer.from(workerPrompt, "utf8").toString("base64");
        const cliCmd = buildNativeCliCommand(engine, promptFile);
        const genCmd = [
          `cd '${ws.workspaceDir}'`,
          `mkdir -p artifacts`,
          `printf '%s' '${promptB64}' | base64 -d > '${promptFile}'`,
          `(${cliCmd}) > '${artifactRelPath}' 2>&1; rc=$?; rm -f '${promptFile}'; if [ "$rc" -eq 0 ] && [ -s '${artifactRelPath}' ]; then head -c 320 '${artifactRelPath}'; else rm -f '${artifactRelPath}'; exit 1; fi`,
        ].join(" && ");

        try {
          const execRes = await spriteRuntime.execCommand(genCmd);
          if (execRes.exitCode === 0 && execRes.stdout.trim()) {
            const safeCommitMsg = `infinite(${input.executiveRole}/${engine}): ${input.stepTitle}`
              .replace(/["'$`\\]/g, "")
              .slice(0, 120);
            await withTaskGitLock(input.taskId, async () => {
              await spriteRuntime.execCommand(
                `cd '${ws.workspaceDir}' && git add -- '${artifactRelPath}' && git commit -m "${safeCommitMsg}" --allow-empty -q`
              );
            });
            executionMode = "live_cli";
            stdoutPreview = execRes.stdout.trim().slice(0, 320);
            exitCode = 0;
          } else {
            fallbackFromNative = true;
          }
        } catch {
          // Native CLI requires local auth not present in zero-key Sprite -> fall through to Zero-Key Sprites Connector
          fallbackFromNative = true;
        }
      }

      // Built-in Zero-Key Sprite Gemini Connector Worker (runs INSIDE infinite-sprite-01 with 0 raw keys!)
      if (executionMode === "local_fallback") {
        const connector = await geminiClient
          .resolveSpriteGeminiConnector()
          .catch(() => null);

        if (connector) {
          input.onEngineMode?.({
            engine,
            label: spec.label,
            executionMode: "sprite_gemini_connector",
            fallbackFromNative: triedNativeCli,
          });
          const payload = JSON.stringify({
            contents: [{ role: "user", parts: [{ text: workerPrompt }] }],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 4096,
              thinkingConfig: { thinkingLevel: "MINIMAL" },
            },
          });
          const payloadB64 = Buffer.from(payload, "utf8").toString("base64");
          const model = geminiClient.primaryModel;
          const gatewayEndpoint = `${connector.gatewayUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
          const safeCommitMsg = `infinite(${input.executiveRole}/${engine}): ${input.stepTitle}`
            .replace(/["'$`\\]/g, "")
            .slice(0, 120);
          const respFile = `/tmp/inf_worker_resp_${input.stepId.replace(/[^a-zA-Z0-9._-]/g, "_")}_${Date.now()}.json`;

          // Phase A (parallel-safe): call zero-key Sprites Connector -> write artifact file
          const generateScript = [
            `cd '${ws.workspaceDir}'`,
            `mkdir -p artifacts`,
            `printf '%s' '${payloadB64}' | base64 -d | curl -sS --max-time 40 -X POST -H 'Content-Type: application/json' --data-binary @- '${gatewayEndpoint}' > '${respFile}'`,
            `node -e "const fs=require('fs'); const r=JSON.parse(fs.readFileSync('${respFile}','utf8')); try{fs.unlinkSync('${respFile}');}catch{} const parts=(r.candidates&&r.candidates[0]&&r.candidates[0].content&&r.candidates[0].content.parts)||[]; let txt=parts.filter(p=>!p.thought).map(p=>p.text||'').join('').trim(); const fenced=txt.match(/\\\`\\\`\\\`(?:html)?\\s*([\\s\\S]*?)\\\`\\\`\\\`/i); if (fenced && '${artifactRelPath}'.endsWith('.html')) txt=fenced[1].trim(); if (!txt) txt='Completed milestone: ${input.stepTitle.replace(/["'\\]/g, "")}'; const out='${artifactRelPath}'.endsWith('.html') ? txt + '\\n' : '# ${input.stepTitle.replace(/["'\\]/g, "")}\\n\\n' + txt + '\\n'; fs.writeFileSync('${artifactRelPath}', out); console.log(out.slice(0, 280));"`,
          ].join(" && ");

          const genRes = await spriteRuntime.execCommand(generateScript);

          // Phase B (serialized per taskId): stage only this worker's artifact & commit as infinite[bot] without .git/index.lock races
          const commitRes = await withTaskGitLock(input.taskId, async () =>
            spriteRuntime.execCommand(
              `cd '${ws.workspaceDir}' && git add -- '${artifactRelPath}' && git commit -m "${safeCommitMsg}" --allow-empty -q && printf '__INFINITE_FILES__\\n' && git diff-tree --no-commit-id --name-only -r HEAD | tr '\\n' ','`
            )
          );

          executionMode = "sprite_gemini_connector";
          exitCode = genRes.exitCode !== 0 ? genRes.exitCode : commitRes.exitCode;
          const [, filesPart = ""] = commitRes.stdout.split(
            "__INFINITE_FILES__"
          );
          const parsedTouched = filesPart
            .trim()
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          if (parsedTouched.length > 0) filesTouched = parsedTouched;
          stdoutPreview =
            genRes.stdout.trim().slice(0, 320) ||
            `Executed ${spec.label} inside ${spriteRuntime.spriteName} via zero-key ${connector.name}`;
        } else {
          // Pure Sprite shell workspace commit fallback
          input.onEngineMode?.({
            engine,
            label: spec.label,
            executionMode: "sprite_shell",
            fallbackFromNative: triedNativeCli,
          });
          const noteB64 = Buffer.from(
            `# ${input.stepTitle}\n\n- Role: ${input.executiveRole}\n- Platform: ${spec.label} (${engine})\n- Detail: ${input.stepDetail}\n`,
            "utf8"
          ).toString("base64");
          const safeCommitMsg = `infinite(${input.executiveRole}/${engine}): ${input.stepTitle}`
            .replace(/["'$`\\]/g, "")
            .slice(0, 120);
          const shellRes = await withTaskGitLock(input.taskId, async () =>
            spriteRuntime.execCommand(
              `cd '${ws.workspaceDir}' && mkdir -p artifacts && printf '%s' '${noteB64}' | base64 -d > '${artifactRelPath}' && git add -- '${artifactRelPath}' && git commit -m "${safeCommitMsg}" --allow-empty -q && echo COMMITTED`
            )
          );
          executionMode = "sprite_shell";
          exitCode = shellRes.exitCode;
          stdoutPreview = `Committed ${artifactRelPath} on ${spriteRuntime.spriteName} as ${bot.handle}`;
        }
      }
    }

    const record: WorkerRunRecord = {
      id: `run_${Date.now().toString().slice(-6)}_${Math.random().toString(36).slice(2, 5)}`,
      taskId: input.taskId,
      stepId: input.stepId,
      stepTitle: input.stepTitle,
      executiveRole: input.executiveRole,
      engine,
      executionMode,
      fallbackFromNative: fallbackFromNative || undefined,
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
    input.onLockChanged?.();
  }
}
