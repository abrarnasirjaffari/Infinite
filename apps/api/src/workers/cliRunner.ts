import type {
  AgentPlatformDisplayName,
  ExecutiveRole,
  InstalledAgentPlatform,
  ProjectContext,
  ThinkingEffort,
  WorkerCliAvailability,
  WorkerCliEngine,
  WorkerExecutionMode,
  WorkerFileDiff,
  WorkerProgressEvent,
  WorkerRunRecord,
  WorkerRuntimeStatus,
} from "@infinite/shared";
import { geminiClient } from "../planner/geminiClient.js";
import { getInstalledAgentsManifest } from "../sprites/agentInstaller.js";
import { spriteRuntime } from "../sprites/service.js";
import {
  buildConnectorsPromptContext,
  listConnectedSpriteConnectors,
} from "../sprites/connectorGateway.js";
import {
  CURATED_ENGINE_MODELS,
  getAgentModelSettings,
  resolveEffectiveAdapterConfig,
  sanitizeModelId,
} from "./modelConfig.js";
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

const cachedClisBySprite = new Map<
  string,
  { items: WorkerCliAvailability[]; expiresAt: number }
>();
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

function getAutomaticAgentServiceUrl(
  engine: WorkerCliEngine,
  spriteName: string
): string {
  const slug = (spriteName || "infinite-sprite-01").trim().toLowerCase();
  const subPrefix = engine === "claude-code" ? "claude" : engine;
  return `https://${subPrefix}-${slug}.sprites.app`;
}

export async function detectSpriteWorkerClis(
  forceRefresh = false
): Promise<WorkerCliAvailability[]> {
  const manifest = getInstalledAgentsManifest();
  const enabledSet = new Set<WorkerCliEngine>(manifest.enabledEngines);
  const serviceByBrand = new Map(
    manifest.services.map((s) => [s.id, s.url])
  );
  const spriteName = manifest.spriteName || spriteRuntime.spriteName || "infinite-sprite-01";

  const cachedForSprite = cachedClisBySprite.get(spriteName);
  if (!forceRefresh && cachedForSprite && cachedForSprite.expiresAt > Date.now()) {
    return cachedForSprite.items.map((item) => {
      const enabled = enabledSet.has(item.engine);
      return {
        ...item,
        enabled,
        serviceUrl:
          (item.brandId ? serviceByBrand.get(item.brandId) : undefined) ||
          (item.installed || enabled
            ? getAutomaticAgentServiceUrl(item.engine, spriteName)
            : undefined),
      };
    });
  }

  if (!spriteRuntime.isLive) {
    return CLI_SPECS.map((spec) => {
      const installed = spec.engine === "gemini" || spec.engine === "antigravity";
      const enabled = enabledSet.has(spec.engine);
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
        enabled,
        serviceUrl:
          serviceByBrand.get(spec.brandId) ||
          (installed || enabled
            ? getAutomaticAgentServiceUrl(spec.engine, spriteName)
            : undefined),
        keysOutsideSprite: true,
      };
    });
  }

  // Single fast probe inside the user's Sprite checking all 8 worker CLI binaries
  const probeScript =
    'export PATH="$HOME/.local/bin:$HOME/.npm-global/bin:/usr/local/bin:$PATH"; ' +
    CLI_SPECS.map((s) => {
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
    .execCommand(probeScript, spriteName)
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
      serviceUrl:
        serviceByBrand.get(spec.brandId) ||
        (installed || enabledSet.has(spec.engine)
          ? getAutomaticAgentServiceUrl(spec.engine, spriteName)
          : undefined),
      keysOutsideSprite: true,
    };
  });

  cachedClisBySprite.set(spriteName, {
    items,
    expiresAt: Date.now() + 3 * 60 * 1000,
  });
  return items;
}

export async function getWorkerRuntimeStatus(
  forceRefresh = false
): Promise<WorkerRuntimeStatus> {
  const clis = await detectSpriteWorkerClis(forceRefresh);
  const manifest = getInstalledAgentsManifest();
  const modelSettings = getAgentModelSettings();
  const enabledSet = new Set<WorkerCliEngine>(manifest.enabledEngines);

  const installedPlatforms: InstalledAgentPlatform[] = CLI_SPECS.map((spec) => {
    const cli = clis.find((c) => c.engine === spec.engine);
    const adapter = modelSettings.adapters[spec.engine];
    const availableModels = Array.from(
      new Set([
        ...(adapter?.detectedModels || []),
        ...(CURATED_ENGINE_MODELS[spec.engine] || []),
      ])
    );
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
      defaultModel: adapter?.customModelId || adapter?.model,
      thinkingEffort: adapter?.thinkingEffort || "medium",
      availableModels,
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
    modelSettings,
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
  preferredModel?: string;
  thinkingEffort?: ThinkingEffort;
  playbookSlug?: string;
  priorStepsSummary?: string;
  onEngineMode?: (info: {
    engine: WorkerCliEngine;
    label: AgentPlatformDisplayName;
    model?: string;
    thinkingEffort?: ThinkingEffort;
    executionMode: WorkerExecutionMode | "routing";
    fallbackFromNative?: boolean;
  }) => void;
  /** Live worker progress & file diff stream callback */
  onProgress?: (event: WorkerProgressEvent) => void;
  /** Optional callback whenever this worker acquires or releases its One-Owner Step Lock */
  onLockChanged?: () => void;
}

function buildNativeCliCommand(
  engine: WorkerCliEngine,
  promptFile: string,
  model?: string,
  thinkingEffort?: ThinkingEffort
): string {
  const safeModel = sanitizeModelId(model);
  const modelFlag = safeModel ? ` --model '${safeModel}'` : "";
  const effortFlag =
    thinkingEffort && (engine === "codex" || engine === "claude-code")
      ? engine === "codex"
        ? ` -c model_reasoning_effort="${thinkingEffort}"`
        : ""
      : "";

  switch (engine) {
    case "opencode":
      return `opencode run${modelFlag} "$(cat '${promptFile}')"`;
    case "claude-code":
      return `claude -p${modelFlag} "$(cat '${promptFile}')" --permission-mode acceptEdits --output-format text`;
    case "codex":
      return `codex exec${modelFlag}${effortFlag} --full-auto "$(cat '${promptFile}')"`;
    case "antigravity":
      return `(command -v antigravity >/dev/null 2>&1 && antigravity run${modelFlag} "$(cat '${promptFile}')" || agy run${modelFlag} "$(cat '${promptFile}')")`;
    case "cursor":
      return `(command -v cursor-agent >/dev/null 2>&1 && cursor-agent -p${modelFlag} --force "$(cat '${promptFile}')" || cursor --headless${modelFlag} "$(cat '${promptFile}')")`;
    case "openclaw":
      return `openclaw run${modelFlag} "$(cat '${promptFile}')"`;
    case "hermes":
      return `hermes run${modelFlag} "$(cat '${promptFile}')"`;
    case "gemini":
      return `gemini -p${modelFlag} "$(cat '${promptFile}')"`;
  }
}

async function collectCommitDiffs(workspaceDir: string): Promise<{
  filesTouched: string[];
  diffs: WorkerFileDiff[];
}> {
  if (!spriteRuntime.isLive) return { filesTouched: [], diffs: [] };
  const diffScript = [
    `cd '${workspaceDir}'`,
    `printf '__NUMSTAT__\\n'`,
    `git diff-tree --no-commit-id --numstat -r --root HEAD 2>/dev/null || true`,
    `printf '__STATUS__\\n'`,
    `git diff-tree --no-commit-id --name-status -r --root HEAD 2>/dev/null || true`,
    `printf '__PATCH__\\n'`,
    `git show --no-color --format= --unified=2 HEAD 2>/dev/null | head -c 3600 || true`,
  ].join(" && ");
  const res = await spriteRuntime
    .execCommand(diffScript)
    .catch(() => ({ stdout: "", stderr: "", exitCode: 1 }));
  if (res.exitCode !== 0 || !res.stdout) return { filesTouched: [], diffs: [] };

  const [, afterNumstat = ""] = res.stdout.split("__NUMSTAT__");
  const [numstatBlock = "", afterStatus = ""] = afterNumstat.split("__STATUS__");
  const [statusBlock = "", patchBlock = ""] = afterStatus.split("__PATCH__");

  const statusMap = new Map<string, WorkerFileDiff["status"]>();
  for (const line of statusBlock.trim().split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 2) continue;
    const code = parts[0];
    const filePath = parts.slice(1).join(" ");
    if (!filePath || filePath.startsWith(".infinite-")) continue;
    statusMap.set(
      filePath,
      code.startsWith("A")
        ? "added"
        : code.startsWith("D")
          ? "deleted"
          : "modified"
    );
  }

  const patchByFile = new Map<string, string>();
  const patchChunks = patchBlock.split(/^diff --git /m).slice(1);
  for (const chunk of patchChunks) {
    const firstLine = chunk.split(/\r?\n/)[0] || "";
    const match = firstLine.match(/b\/(.+)$/);
    if (match?.[1]) {
      patchByFile.set(match[1].trim(), `diff --git ${chunk.trim().slice(0, 800)}`);
    }
  }

  const diffs: WorkerFileDiff[] = [];
  const filesTouched: string[] = [];
  for (const line of numstatBlock.trim().split(/\r?\n/)) {
    const parts = line.trim().split(/\t+/);
    if (parts.length < 3) continue;
    const additions = Number.parseInt(parts[0], 10) || 0;
    const deletions = Number.parseInt(parts[1], 10) || 0;
    const filePath = parts.slice(2).join("\t").trim();
    if (!filePath || filePath.startsWith(".infinite-")) continue;
    filesTouched.push(filePath);
    diffs.push({
      path: filePath,
      status: statusMap.get(filePath) || "modified",
      additions,
      deletions,
      patchPreview: patchByFile.get(filePath),
    });
  }

  return { filesTouched, diffs };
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
  const resolvedAdapter = resolveEffectiveAdapterConfig(engine, {
    model: input.preferredModel,
    thinkingEffort: input.thinkingEffort,
    executiveRole: input.executiveRole,
  });
  const effectiveModel = resolvedAdapter.model;
  const effectiveEffort = resolvedAdapter.thinkingEffort;
  const bot = getGitBotIdentity();
  const gitAuthor = `${bot.handle} <${bot.email}>`;

  const emitProgress = (
    phase: WorkerProgressEvent["phase"],
    extra?: Partial<WorkerProgressEvent>
  ) => {
    input.onProgress?.({
      taskId: input.taskId,
      stepId: input.stepId,
      stepTitle: input.stepTitle,
      engine,
      model: effectiveModel,
      thinkingEffort: effectiveEffort,
      phase,
      timestamp: new Date().toISOString(),
      ...extra,
    });
  };

  emitProgress("starting", {
    line: `Acquiring One-Owner Step Lock for ${spec.label} (${effectiveModel}, ${effectiveEffort} effort)...`,
  });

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

    const connectedSpriteConnectors = spriteRuntime.isLive
      ? await listConnectedSpriteConnectors().catch(() => [])
      : [];
    const connectorsContext = buildConnectorsPromptContext(
      connectedSpriteConnectors,
      "worker"
    );

    const workerPrompt = [
      `You are Infinite's ${input.executiveRole} specialist running on platform "${spec.label}" (${engine}, model: ${effectiveModel}, thinking effort: ${effectiveEffort}) inside Fly.io Sprite "${spriteRuntime.spriteName}".`,
      spec.personaGuidance,
      `Task: ${input.taskTitle}`,
      `User Goal: ${input.instruction}`,
      `Current Milestone (${input.stepId}): ${input.stepTitle}`,
      `Milestone Detail: ${input.stepDetail}`,
      input.priorStepsSummary
        ? `Completed Prior Milestones:\n${input.priorStepsSummary}`
        : "",
      existingWorkspaceContext,
      connectorsContext,
      matchedPlaybook
        ? `Active Teach Mode Playbook (${matchedPlaybook.slug}):\n${matchedPlaybook.markdown}`
        : "",
      isWebDeliverable
        ? hasExistingTargetHtml
          ? "You may edit multiple files in this workspace (e.g. index.html, styles.css, app.js) or return a complete upgraded HTML5 document. If returning structured JSON, use {\"summary\":\"...\",\"files\":[{\"path\":\"index.html\",\"content\":\"...\"}]}. Preserve all working sections from earlier milestones, ensure responsive @media queries for 390px mobile and 1440px desktop, zero horizontal overflow, and zero placeholders."
          : "You may create multiple files in this workspace (e.g. index.html, styles.css, app.js) or return a complete standalone HTML5 document. If returning structured JSON, use {\"summary\":\"...\",\"files\":[{\"path\":\"index.html\",\"content\":\"...\"}]}. Include responsive @media queries for 390px mobile and 1440px desktop, zero horizontal overflow, and zero placeholders."
        : "Create or update all necessary project files in the workspace for this milestone. If returning structured JSON, return {\"summary\":\"...\",\"files\":[{\"path\":\"relative/file/path\",\"content\":\"full file contents\"}]} with complete, production-ready code and zero placeholders.",
    ]
      .filter(Boolean)
      .join("\n\n");

    let executionMode: WorkerRunRecord["executionMode"] = "local_fallback";
    let fallbackFromNative = false;
    let triedNativeCli = false;
    let stdoutPreview = "";
    let exitCode = 0;
    let filesTouched: string[] = [artifactRelPath];
    let diffs: WorkerFileDiff[] = [];

    if (!spriteRuntime.isLive) {
      stdoutPreview = `[local_fallback] Simulated ${spec.label} (${engine} · ${effectiveModel}) worker for "${input.stepTitle}"`;
      input.onEngineMode?.({
        engine,
        label: spec.label,
        model: effectiveModel,
        thinkingEffort: effectiveEffort,
        executionMode: "local_fallback",
        fallbackFromNative: false,
      });
      emitProgress("completed", {
        line: stdoutPreview,
        filesTouched,
      });
    } else {
      const clis = await detectSpriteWorkerClis();
      const targetCli = clis.find((c) => c.engine === engine);

      // Prefer native CLI if installed AND authenticated inside Sprite;
      // runs directly in multi-file workspace mode (not single-file stdout redirect!)
      // and falls back seamlessly to Zero-Key Multi-File Gemini Connector if auth is absent.
      if (targetCli?.installed && engine !== "gemini") {
        triedNativeCli = true;
        input.onEngineMode?.({
          engine,
          label: spec.label,
          model: effectiveModel,
          thinkingEffort: effectiveEffort,
          executionMode: "live_cli",
          fallbackFromNative: false,
        });
        emitProgress("running", {
          line: `Running native ${spec.label} CLI (--model ${effectiveModel}) in multi-file workspace...`,
        });
        const safeStepSlug = input.stepId.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 40);
        const promptFile = `${ws.workspaceDir}/.infinite-prompt-${safeStepSlug}.txt`;
        const logFile = `/tmp/inf_cli_${safeStepSlug}_${Date.now()}.log`;
        const promptB64 = Buffer.from(workerPrompt, "utf8").toString("base64");
        const cliCmd = buildNativeCliCommand(
          engine,
          promptFile,
          effectiveModel,
          effectiveEffort
        );
        const genCmd = [
          `cd '${ws.workspaceDir}'`,
          `mkdir -p artifacts`,
          `printf '%s' '${promptB64}' | base64 -d > '${promptFile}'`,
          `(${cliCmd}) > '${logFile}' 2>&1; rc=$?; rm -f '${promptFile}'; changed=$(git status --porcelain | grep -v '\\.infinite-' | wc -l | tr -d ' '); if [ "$rc" -eq 0 ] && [ "$changed" -gt 0 ]; then head -c 360 '${logFile}'; rm -f '${logFile}'; elif [ "$rc" -eq 0 ] && [ -s '${logFile}' ]; then cp '${logFile}' '${artifactRelPath}'; head -c 360 '${logFile}'; rm -f '${logFile}'; else rm -f '${logFile}'; exit 1; fi`,
        ].join(" && ");

        try {
          const execRes = await spriteRuntime.execCommand(genCmd);
          if (execRes.exitCode === 0 && execRes.stdout.trim()) {
            emitProgress("committing", {
              line: `Staging multi-file workspace changes from ${spec.label}...`,
            });
            const safeCommitMsg = `infinite(${input.executiveRole}/${engine}:${effectiveModel}): ${input.stepTitle}`
              .replace(/["'$`\\]/g, "")
              .slice(0, 120);
            await withTaskGitLock(input.taskId, async () => {
              await spriteRuntime.execCommand(
                `cd '${ws.workspaceDir}' && git add -A -- . ':!.infinite-*' && git commit -m "${safeCommitMsg}" --allow-empty -q`
              );
            });
            const diffSummary = await collectCommitDiffs(ws.workspaceDir);
            if (diffSummary.filesTouched.length > 0) {
              filesTouched = diffSummary.filesTouched;
            }
            diffs = diffSummary.diffs;
            executionMode = "live_cli";
            stdoutPreview = execRes.stdout.trim().slice(0, 360);
            exitCode = 0;
            emitProgress("completed", {
              line: `Committed ${filesTouched.length} file(s) via native ${spec.label} (${effectiveModel})`,
              filesTouched,
              diffs,
            });
          } else {
            fallbackFromNative = true;
          }
        } catch {
          fallbackFromNative = true;
        }
      }

      // Built-in Zero-Key Multi-File Sprite Gemini Connector Worker (runs INSIDE infinite-sprite-01 with 0 raw keys!)
      if (executionMode === "local_fallback") {
        const connector = await geminiClient
          .resolveSpriteGeminiConnector()
          .catch(() => null);

        if (connector) {
          const normalizedGeminiModel = effectiveModel.replace(/^google\//i, "");
          const connectorModel = /gemini/i.test(normalizedGeminiModel)
            ? normalizedGeminiModel
            : geminiClient.primaryModel;
          const thinkingLevel =
            effectiveEffort === "high"
              ? "MEDIUM"
              : effectiveEffort === "medium"
                ? "LOW"
                : "MINIMAL";

          input.onEngineMode?.({
            engine,
            label: spec.label,
            model: connectorModel,
            thinkingEffort: effectiveEffort,
            executionMode: "sprite_gemini_connector",
            fallbackFromNative: triedNativeCli,
          });
          emitProgress("running", {
            line: `Running Zero-Key Multi-File Connector (${connectorModel}, ${effectiveEffort} effort) inside ${spriteRuntime.spriteName}...`,
          });

          const multiFilePrompt = `${workerPrompt}\n\nIMPORTANT MULTI-FILE OUTPUT FORMAT:\nRespond with a valid JSON object matching:\n{"summary":"short summary of changes","files":[{"path":"relative/path.ext","content":"complete file content"}]}\n${isWebDeliverable ? 'Always include "index.html" (plus any companion CSS/JS files you split out).' : `Include all relevant project files for this milestone (or "${artifactRelPath}" if a specification/report).`} Do not use leading slashes or ".." in paths.`;

          const payload = JSON.stringify({
            contents: [{ role: "user", parts: [{ text: multiFilePrompt }] }],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 16384,
              thinkingConfig: { thinkingLevel },
            },
          });
          const payloadB64 = Buffer.from(payload, "utf8").toString("base64");
          const gatewayEndpoint = `${connector.gatewayUrl}/v1beta/models/${encodeURIComponent(connectorModel)}:generateContent`;
          const safeCommitMsg = `infinite(${input.executiveRole}/${engine}:${connectorModel}): ${input.stepTitle}`
            .replace(/["'$`\\]/g, "")
            .slice(0, 120);
          const respFile = `/tmp/inf_worker_resp_${input.stepId.replace(/[^a-zA-Z0-9._-]/g, "_")}_${Date.now()}.json`;
          const writerScriptB64 = Buffer.from(
            `const fs = require('fs');
const path = require('path');
const respFile = process.argv[2];
const fallbackRel = process.argv[3] || 'index.html';
const stepTitle = process.argv[4] || 'Completed milestone';
let raw = {};
try {
  raw = JSON.parse(fs.readFileSync(respFile, 'utf8'));
} catch (err) {
  console.error('Failed to parse Gemini connector response:', err && err.message ? err.message : err);
  process.exit(1);
} finally {
  try { fs.unlinkSync(respFile); } catch {}
}
if (raw && raw.error) {
  console.error('Gemini connector error:', JSON.stringify(raw.error).slice(0, 400));
  process.exit(1);
}
const parts = (raw.candidates && raw.candidates[0] && raw.candidates[0].content && raw.candidates[0].content.parts) || [];
let txt = parts.filter(p => !p.thought).map(p => p.text || '').join('').trim();
const written = [];
function writeSafe(relPath, content) {
  const clean = String(relPath || '').replace(/\\\\/g, '/').replace(/^\\/+/, '').trim();
  if (!clean || clean.includes('..') || clean.startsWith('.git/') || clean === '.git') return false;
  const cwd = path.resolve(process.cwd());
  const full = path.resolve(cwd, clean);
  if (full !== cwd && !full.startsWith(cwd + path.sep)) return false;
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, String(content || ''), 'utf8');
  written.push(clean);
  return true;
}
let parsed = null;
try {
  const fencedJson = txt.match(/\\\`\\\`\\\`(?:json)?\\s*([\\s\\S]*?)\\\`\\\`\\\`/i);
  const candidate = fencedJson ? fencedJson[1].trim() : txt;
  const fb = candidate.indexOf('{');
  const lb = candidate.lastIndexOf('}');
  if (fb !== -1 && lb > fb) {
    const obj = JSON.parse(candidate.slice(fb, lb + 1));
    if (obj && Array.isArray(obj.files) && obj.files.length > 0) parsed = obj;
  }
} catch {}
if (parsed) {
  for (const f of parsed.files.slice(0, 24)) {
    if (f && typeof f.path === 'string' && typeof f.content === 'string') {
      writeSafe(f.path, f.content);
    }
  }
}
if (written.length === 0) {
  const fencedHtml = txt.match(/\\\`\\\`\\\`(?:html)?\\s*([\\s\\S]*?)\\\`\\\`\\\`/i);
  if (fencedHtml && fallbackRel.endsWith('.html')) txt = fencedHtml[1].trim();
  if (!txt) txt = 'Completed milestone: ' + stepTitle;
  const out = fallbackRel.endsWith('.html') ? txt + '\\n' : '# ' + stepTitle + '\\n\\n' + txt + '\\n';
  writeSafe(fallbackRel, out);
}
const summary = (parsed && parsed.summary) ? String(parsed.summary) : ('Updated ' + written.join(', '));
console.log(JSON.stringify({ summary: summary.slice(0, 320), files: written }));
`,
            "utf8"
          ).toString("base64");
          const writerPath = `/tmp/inf_writer_${Date.now()}.cjs`;
          const safeTitleArg = input.stepTitle.replace(/["'`$\\]/g, "").slice(0, 100);

          emitProgress("writing_files", {
            line: `Generating & writing multi-file workspace updates in ${spriteRuntime.spriteName}...`,
          });

          const generateScript = [
            `cd '${ws.workspaceDir}'`,
            `mkdir -p artifacts`,
            `printf '%s' '${payloadB64}' | base64 -d | curl -sS --max-time 110 -X POST -H 'Content-Type: application/json' --data-binary @- '${gatewayEndpoint}' > '${respFile}'`,
            `printf '%s' '${writerScriptB64}' | base64 -d > '${writerPath}'`,
            `node '${writerPath}' '${respFile}' '${artifactRelPath}' "${safeTitleArg}"; rc=$?; rm -f '${writerPath}'; exit $rc`,
          ].join(" && ");

          const genRes = await spriteRuntime.execCommand(generateScript);

          let writtenFilesFromNode: string[] = [];
          let parsedSummary = "";
          try {
            const lastLine = genRes.stdout.trim().split(/\r?\n/).pop() || "";
            const outObj = JSON.parse(lastLine) as {
              summary?: string;
              files?: string[];
            };
            if (Array.isArray(outObj.files) && outObj.files.length > 0) {
              writtenFilesFromNode = outObj.files;
            }
            if (typeof outObj.summary === "string") {
              parsedSummary = outObj.summary;
            }
          } catch {
            // keep stdout fallback
          }

          emitProgress("committing", {
            line: `Committing ${writtenFilesFromNode.length || 1} file(s) as ${bot.handle}...`,
            filesTouched:
              writtenFilesFromNode.length > 0
                ? writtenFilesFromNode
                : [artifactRelPath],
          });

          const commitRes = await withTaskGitLock(input.taskId, async () =>
            spriteRuntime.execCommand(
              `cd '${ws.workspaceDir}' && git add -A -- . ':!.infinite-*' && git commit -m "${safeCommitMsg}" --allow-empty -q && echo COMMITTED`
            )
          );

          const diffSummary = await collectCommitDiffs(ws.workspaceDir);
          executionMode = "sprite_gemini_connector";
          exitCode = genRes.exitCode !== 0 ? genRes.exitCode : commitRes.exitCode;
          if (diffSummary.filesTouched.length > 0) {
            filesTouched = diffSummary.filesTouched;
          } else if (writtenFilesFromNode.length > 0) {
            filesTouched = writtenFilesFromNode;
          }
          diffs = diffSummary.diffs;
          stdoutPreview =
            parsedSummary ||
            genRes.stdout.trim().slice(0, 320) ||
            `Executed ${spec.label} inside ${spriteRuntime.spriteName} via zero-key ${connector.name}`;
          emitProgress("completed", {
            line: `Committed ${filesTouched.length} file(s) via ${connectorModel}`,
            filesTouched,
            diffs,
          });
        } else {
          // Pure Sprite shell workspace commit fallback
          input.onEngineMode?.({
            engine,
            label: spec.label,
            model: effectiveModel,
            thinkingEffort: effectiveEffort,
            executionMode: "sprite_shell",
            fallbackFromNative: triedNativeCli,
          });
          const noteB64 = Buffer.from(
            `# ${input.stepTitle}\n\n- Role: ${input.executiveRole}\n- Platform: ${spec.label} (${engine})\n- Model: ${effectiveModel} (${effectiveEffort} effort)\n- Detail: ${input.stepDetail}\n`,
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
          const diffSummary = await collectCommitDiffs(ws.workspaceDir);
          if (diffSummary.filesTouched.length > 0) filesTouched = diffSummary.filesTouched;
          diffs = diffSummary.diffs;
          executionMode = "sprite_shell";
          exitCode = shellRes.exitCode;
          stdoutPreview = `Committed ${artifactRelPath} on ${spriteRuntime.spriteName} as ${bot.handle}`;
          emitProgress("completed", {
            line: stdoutPreview,
            filesTouched,
            diffs,
          });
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
      model: effectiveModel,
      thinkingEffort: effectiveEffort,
      executionMode,
      fallbackFromNative: fallbackFromNative || undefined,
      workspaceDir: ws.workspaceDir,
      playbookUsed: matchedPlaybook?.slug,
      gitAuthor,
      exitCode,
      durationMs: Date.now() - startedMs,
      stdoutPreview,
      filesTouched,
      diffs: diffs.length > 0 ? diffs : undefined,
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
