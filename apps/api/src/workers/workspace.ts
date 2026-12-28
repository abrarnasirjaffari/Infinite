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
  return raw.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 64);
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
    const safeUrl = input.projectContext.repoUrl.replace(/['"`$;&|]/g, "");
    const safeBranch = (input.projectContext.branch || "main").replace(
      /[^a-zA-Z0-9._/-]/g,
      ""
    );
    // Shallow clone public repo (or via Sprites Connector when configured) into workspaceDir
    // and check out a fresh isolated infinite/<taskId> branch with infinite[bot] identity.
    const cloneCmd = [
      `mkdir -p '${SPRITE_TASKS_ROOT}'`,
      `if [ ! -d '${workspaceDir}/.git' ]; then rm -rf '${workspaceDir}' && (git clone --depth 1 --branch '${safeBranch}' '${safeUrl}' '${workspaceDir}' 2>/dev/null || git clone --depth 1 '${safeUrl}' '${workspaceDir}' 2>/dev/null || (mkdir -p '${workspaceDir}' && git -C '${workspaceDir}' init -q)); fi`,
      `git -C '${workspaceDir}' config user.name '${bot.handle}'`,
      `git -C '${workspaceDir}' config user.email '${bot.email}'`,
      `git -C '${workspaceDir}' checkout -B '${branch}' 2>/dev/null || true`,
      `printf '%s' '${metaB64}' | base64 -d > '${workspaceDir}/.infinite-task.json'`,
      `[ -f '${workspaceDir}/README.md' ] && echo CLONED || echo INIT`,
    ].join(" && ");

    const res = await spriteRuntime.execCommand(cloneCmd);
    clonedExistingRepo = res.stdout.includes("CLONED");
  } else {
    const initCmd = [
      `mkdir -p '${workspaceDir}'`,
      `if [ ! -d '${workspaceDir}/.git' ]; then git -C '${workspaceDir}' init -q; fi`,
      `git -C '${workspaceDir}' config user.name '${bot.handle}'`,
      `git -C '${workspaceDir}' config user.email '${bot.email}'`,
      `git -C '${workspaceDir}' checkout -B '${branch}' 2>/dev/null || true`,
      `printf '%s' '${metaB64}' | base64 -d > '${workspaceDir}/.infinite-task.json'`,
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
