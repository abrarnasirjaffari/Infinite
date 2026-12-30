import type { ProjectContext } from "@infinite/shared";
import { getDedicatedAgentIdentity } from "../auth/agentIdentity.js";
import { spriteRuntime } from "../sprites/service.js";

const SPRITE_TASKS_ROOT = "/home/sprite/workspace/tasks";

export interface GitBotIdentity {
  handle: string;
  email: string;
  tokenTtlMinutes: number;
  zeroRawKeysInSprite: true;
}

export interface BootstrappedWorkspace {
  workspaceDir: string;
  branch: string;
  gitAuthor: string;
  mode: "live_sprite" | "local_fallback";
  clonedExistingRepo: boolean;
}

export function getGitBotIdentity(): GitBotIdentity {
  const identity = getDedicatedAgentIdentity();
  const bot = identity.accounts.find((a) => a.id === "github_bot");
  const handle = bot?.handle || process.env.GITHUB_APP_BOT_HANDLE || "infinite[bot]";
  return {
    handle,
    email: `${handle
      .replace(/[^a-zA-Z0-9-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "")}@users.noreply.github.com`,
    tokenTtlMinutes: bot?.tokenTtlMinutes ?? 60,
    zeroRawKeysInSprite: true,
  };
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "_").slice(0, 64);
  return cleaned && cleaned !== "." && cleaned !== ".." ? cleaned : "task";
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function sanitizeGitHubCloneUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:") return null;
    if (parsed.hostname.toLowerCase() !== "github.com") return null;
    if (parsed.username || parsed.password) return null;
    const parts = parsed.pathname.replace(/^\/+|\/+$/g, "").replace(/\.git$/i, "").split("/");
    if (parts.length !== 2) return null;
    if (!/^[A-Za-z0-9._-]+$/.test(parts[0]) || !/^[A-Za-z0-9._-]+$/.test(parts[1])) return null;
    return `https://github.com/${parts[0]}/${parts[1]}.git`;
  } catch {
    return null;
  }
}

function sanitizeGitBranch(raw?: string): string {
  const cleaned = (raw || "main").replace(/[^a-zA-Z0-9._/-]/g, "").replace(/^[-/.]+/, "").replace(/\.\./g, "");
  return cleaned || "main";
}

/**
 * Prepares a clean, isolated git workspace inside the persistent Fly.io Sprite
 * at `/home/sprite/workspace/tasks/<taskId>` for BOTH new AND existing repos.
 * Configures `infinite[bot]` git author identity and NEVER stores raw tokens on disk.
 */
export async function bootstrapSpriteTaskWorkspace(input: {
  taskId: string;
  title: string;
  projectContext?: ProjectContext;
}): Promise<BootstrappedWorkspace> {
  const safeId = sanitizeId(input.taskId);
  const workspaceDir = `${SPRITE_TASKS_ROOT}/${safeId}`;
  const branch = `infinite/${safeId}`;
  const bot = getGitBotIdentity();
  const gitAuthor = `${bot.handle} <${bot.email}>`;

  if (!spriteRuntime.isLive) {
    return {
      workspaceDir,
      branch,
      gitAuthor,
      mode: "local_fallback",
      clonedExistingRepo: false,
    };
  }

  const meta = {
    taskId: input.taskId,
    title: input.title,
    projectMode: input.projectContext?.mode || "new",
    repoUrl: input.projectContext?.repoUrl || null,
    localPath: input.projectContext?.localPath || null,
    gitBot: bot.handle,
    initializedAt: new Date().toISOString(),
  };
  const metaB64 = Buffer.from(JSON.stringify(meta, null, 2), "utf8").toString(
    "base64"
  );

  let clonedExistingRepo = false;

  if (
    input.projectContext?.mode === "existing_github" &&
    input.projectContext.repoUrl
  ) {
    const safeUrl = sanitizeGitHubCloneUrl(input.projectContext.repoUrl);
    const safeBranch = sanitizeGitBranch(input.projectContext.branch);
    // Shallow clone public GitHub repo into workspaceDir using strict shellQuote & `--` end-of-options
    // and check out a fresh isolated infinite/<taskId> branch with infinite[bot] identity.
    const cloneStep = safeUrl
      ? `if [ ! -d ${shellQuote(`${workspaceDir}/.git`)} ]; then rm -rf ${shellQuote(workspaceDir)} && (git clone --depth 1 --branch ${shellQuote(safeBranch)} -- ${shellQuote(safeUrl)} ${shellQuote(workspaceDir)} 2>/dev/null || git clone --depth 1 -- ${shellQuote(safeUrl)} ${shellQuote(workspaceDir)} 2>/dev/null || (mkdir -p ${shellQuote(workspaceDir)} && git -C ${shellQuote(workspaceDir)} init -q)); fi`
      : `mkdir -p ${shellQuote(workspaceDir)} && if [ ! -d ${shellQuote(`${workspaceDir}/.git`)} ]; then git -C ${shellQuote(workspaceDir)} init -q; fi`;

    const cloneCmd = [
      `mkdir -p ${shellQuote(SPRITE_TASKS_ROOT)}`,
      cloneStep,
      `git -C ${shellQuote(workspaceDir)} config user.name ${shellQuote(bot.handle)}`,
      `git -C ${shellQuote(workspaceDir)} config user.email ${shellQuote(bot.email)}`,
      `git -C ${shellQuote(workspaceDir)} checkout -B ${shellQuote(branch)} 2>/dev/null || true`,
      `printf '%s' ${shellQuote(metaB64)} | base64 -d > ${shellQuote(`${workspaceDir}/.infinite-task.json`)}`,
      `[ -f ${shellQuote(`${workspaceDir}/README.md`)} ] && echo CLONED || echo INIT`,
    ].join(" && ");

    const res = await spriteRuntime.execCommand(cloneCmd);
    clonedExistingRepo = res.stdout.includes("CLONED");
  } else {
    const initCmd = [
      `mkdir -p ${shellQuote(workspaceDir)}`,
      `if [ ! -d ${shellQuote(`${workspaceDir}/.git`)} ]; then git -C ${shellQuote(workspaceDir)} init -q; fi`,
      `git -C ${shellQuote(workspaceDir)} config user.name ${shellQuote(bot.handle)}`,
      `git -C ${shellQuote(workspaceDir)} config user.email ${shellQuote(bot.email)}`,
      `git -C ${shellQuote(workspaceDir)} checkout -B ${shellQuote(branch)} 2>/dev/null || true`,
      `printf '%s' ${shellQuote(metaB64)} | base64 -d > ${shellQuote(`${workspaceDir}/.infinite-task.json`)}`,
      `echo READY`,
    ].join(" && ");

    await spriteRuntime.execCommand(initCmd);
  }

  return {
    workspaceDir,
    branch,
    gitAuthor,
    mode: "live_sprite",
    clonedExistingRepo,
  };
}
