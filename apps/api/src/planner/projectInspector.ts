import fs from "node:fs";
import path from "node:path";
import type { ProjectContext, ProjectMode } from "@infinite/shared";
import { canCurrentScopeInheritServerEnv } from "../workers/modelConfig.js";

export interface ProjectContextInput {
  mode?: ProjectMode;
  repoUrl?: string;
  branch?: string;
  localPath?: string;
}

export class ProjectValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ProjectValidationError";
    this.statusCode = statusCode;
  }
}

const GITHUB_SLUG_SEGMENT_RE = /^[A-Za-z0-9](?:[A-Za-z0-9_.-]{0,98}[A-Za-z0-9])?$/;

export function parseGitHubOwnerRepo(
  input?: string
): { owner: string; repo: string; normalizedUrl: string } | null {
  if (!input || typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 300 || /[\u0000-\u001F\s]/.test(trimmed)) {
    return null;
  }

  // Explicitly reject dangerous or non-HTTP(S) URI schemes (e.g. file://, javascript:, data:, ssh:)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return null;
      }
      const host = parsed.hostname.toLowerCase();
      if (host !== "github.com" && host !== "www.github.com") {
        return null;
      }
      const parts = parsed.pathname
        .split("/")
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length < 2) return null;
      const owner = parts[0];
      const repo = parts[1].replace(/\.git$/i, "");
      if (
        owner === ".." ||
        repo === ".." ||
        !GITHUB_SLUG_SEGMENT_RE.test(owner) ||
        !GITHUB_SLUG_SEGMENT_RE.test(repo)
      ) {
        return null;
      }
      return {
        owner,
        repo,
        normalizedUrl: `https://github.com/${owner}/${repo}`,
      };
    } catch {
      return null;
    }
  }

  // Allow bare github.com/owner/repo or owner/repo slug (no scheme, no colons)
  if (trimmed.includes(":")) return null;
  const withoutHost = trimmed.replace(/^(?:www\.)?github\.com\//i, "");
  const parts = withoutHost.split("/").filter(Boolean);
  if (parts.length !== 2) return null;
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, "");
  if (
    owner === ".." ||
    repo === ".." ||
    !GITHUB_SLUG_SEGMENT_RE.test(owner) ||
    !GITHUB_SLUG_SEGMENT_RE.test(repo)
  ) {
    return null;
  }
  return {
    owner,
    repo,
    normalizedUrl: `https://github.com/${owner}/${repo}`,
  };
}

const BLOCKED_WIN_PREFIXES = [
  "c:\\windows",
  "c:\\program files",
  "c:\\program files (x86)",
  "c:\\programdata",
  "c:\\system volume information",
  "c:\\recovery",
  "c:\\$recycle.bin",
];

const BLOCKED_POSIX_PREFIXES = [
  "/etc",
  "/usr",
  "/bin",
  "/sbin",
  "/lib",
  "/lib64",
  "/var",
  "/proc",
  "/sys",
  "/dev",
  "/boot",
  "/root",
  "/system",
  "/library",
  "/applications",
  "/private",
];

const BLOCKED_SENSITIVE_SEGMENTS = new Set([
  ".ssh",
  ".gnupg",
  ".aws",
  ".kube",
  "appdata",
  "system32",
  "syswow64",
]);

export function validateLocalProjectPath(rawPath: string): string {
  if (typeof rawPath !== "string" || !rawPath.trim()) {
    throw new ProjectValidationError("Please enter a local project folder path.", 400);
  }
  const trimmed = rawPath.trim();
  if (/[\u0000-\u001F]/.test(trimmed) || /^[a-zA-Z]{2,}:\/\//.test(trimmed)) {
    throw new ProjectValidationError(
      "Invalid local folder path — use a standard project directory path.",
      400
    );
  }

  const resolved = path.resolve(trimmed);
  const parsedRoot = path.parse(resolved).root;
  const normWin = resolved.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
  const normPosix = resolved.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

  // Block drive/filesystem roots (e.g. C:\, F:\, /)
  if (
    resolved === parsedRoot ||
    /^[a-z]:$/i.test(normWin) ||
    normPosix === "" ||
    normPosix === "/"
  ) {
    throw new ProjectValidationError(
      `Access denied: "${resolved}" is a filesystem root. Select a specific project folder.`,
      400
    );
  }

  // Block top-level home container directories (e.g. C:\Users, /Users, /home)
  if (
    normWin === "c:\\users" ||
    normPosix === "/users" ||
    normPosix === "/home"
  ) {
    throw new ProjectValidationError(
      `Access denied: "${resolved}" is a top-level users directory. Select a specific project folder.`,
      400
    );
  }

  // Block OS system directories
  for (const prefix of BLOCKED_WIN_PREFIXES) {
    if (normWin === prefix || normWin.startsWith(`${prefix}\\`)) {
      throw new ProjectValidationError(
        `Access denied: "${resolved}" is a protected system directory.`,
        400
      );
    }
  }
  for (const prefix of BLOCKED_POSIX_PREFIXES) {
    if (normPosix === prefix || normPosix.startsWith(`${prefix}/`)) {
      throw new ProjectValidationError(
        `Access denied: "${resolved}" is a protected system directory.`,
        400
      );
    }
  }

  // Block sensitive credential/system segments anywhere in the path
  const segments = resolved
    .split(/[\\/]+/)
    .map((s) => s.toLowerCase())
    .filter(Boolean);
  for (const seg of segments) {
    if (BLOCKED_SENSITIVE_SEGMENTS.has(seg)) {
      throw new ProjectValidationError(
        `Access denied: "${resolved}" contains protected directory "${seg}".`,
        400
      );
    }
  }

  // Require the folder to actually exist and be a directory
  if (!fs.existsSync(resolved)) {
    throw new ProjectValidationError(
      `Local folder not found: "${resolved}". Choose an existing project directory.`,
      400
    );
  }
  let stat: fs.Stats;
  try {
    stat = fs.statSync(resolved);
  } catch {
    throw new ProjectValidationError(
      `Cannot access local folder: "${resolved}".`,
      400
    );
  }
  if (!stat.isDirectory()) {
    throw new ProjectValidationError(
      `"${resolved}" is a file, not a folder. Select a project directory.`,
      400
    );
  }

  return resolved;
}

function detectStackFromPackageJson(pkg: Record<string, unknown>): {
  stack: string[];
  conventions: string[];
} {
  const deps = {
    ...(typeof pkg.dependencies === "object" && pkg.dependencies
      ? (pkg.dependencies as Record<string, string>)
      : {}),
    ...(typeof pkg.devDependencies === "object" && pkg.devDependencies
      ? (pkg.devDependencies as Record<string, string>)
      : {}),
  };

  const stack: string[] = [];
  const conventions: string[] = [];

  if (deps.next) stack.push("Next.js");
  if (deps.react) stack.push("React");
  if (deps.typescript) stack.push("TypeScript");
  if (deps.tailwindcss || deps["@tailwindcss/postcss"])
    stack.push("Tailwind CSS");
  if (deps.express) stack.push("Express API");
  if (deps["@fly/sprites"]) stack.push("Fly.io Sprites");
  if (deps["@workos-inc/node"]) stack.push("WorkOS AuthKit");
  if (deps.vite) stack.push("Vite");
  if (deps.prisma) stack.push("Prisma");
  if (deps["drizzle-orm"]) stack.push("Drizzle ORM");

  const scripts =
    typeof pkg.scripts === "object" && pkg.scripts
      ? Object.keys(pkg.scripts as Record<string, string>)
      : [];
  if (scripts.length > 0) {
    conventions.push(`npm scripts: ${scripts.slice(0, 6).join(", ")}`);
  }

  return { stack, conventions };
}

async function inspectGitHubRepo(
  rawUrl: string,
  requestedBranch?: string
): Promise<ProjectContext> {
  const parsed = parseGitHubOwnerRepo(rawUrl);
  if (!parsed) {
    throw new ProjectValidationError(
      `Invalid GitHub repository URL "${rawUrl.slice(0, 80)}". Use https://github.com/owner/repo or owner/repo.`,
      400
    );
  }

  const { owner, repo, normalizedUrl } = parsed;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Infinite-PM-Brain/1.0",
  };
  if (canCurrentScopeInheritServerEnv() && process.env.GITHUB_TOKEN?.trim()) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN.trim()}`;
  }

  const stack = new Set<string>();
  const conventions: string[] = [
    "Save pre-edit Fly.io Sprite checkpoint before touching existing code",
    "Deliver changes as a clean Draft PR via infinite[bot]",
  ];
  let branch = requestedBranch || "main";
  let description = "";

  try {
    const [repoRes, contentsRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${owner}/${repo}`, {
        headers,
        signal: AbortSignal.timeout(6000),
      }),
      fetch(`https://api.github.com/repos/${owner}/${repo}/contents`, {
        headers,
        signal: AbortSignal.timeout(6000),
      }),
    ]);

    if (repoRes.status === 404 || repoRes.status === 410) {
      throw new ProjectValidationError(
        `GitHub repository "${owner}/${repo}" was not found (404). Check the URL or repository access.`,
        404
      );
    }

    if (!repoRes.ok) {
      // If GitHub REST API returned 401/403 (rate limit or token mismatch), verify existence via HEAD
      const headRes = await fetch(normalizedUrl, {
        method: "HEAD",
        redirect: "follow",
        signal: AbortSignal.timeout(5000),
      }).catch(() => null);
      if (headRes && (headRes.status === 404 || headRes.status === 410)) {
        throw new ProjectValidationError(
          `GitHub repository "${owner}/${repo}" was not found (404). Check the URL or repository access.`,
          404
        );
      }
    }

    if (repoRes.ok) {
      const repoData = (await repoRes.json()) as {
        default_branch?: string;
        language?: string;
        description?: string;
      };
      if (!requestedBranch && repoData.default_branch) {
        branch = repoData.default_branch;
      }
      if (repoData.language) stack.add(repoData.language);
      if (repoData.description) description = repoData.description;
    }

    if (contentsRes.ok) {
      const entries = (await contentsRes.json()) as Array<{
        name?: string;
        type?: string;
      }>;
      const names = new Set(entries.map((e) => e.name || ""));
      if (names.has("pnpm-workspace.yaml")) {
        stack.add("pnpm Monorepo");
        conventions.push("Uses pnpm workspace monorepo");
      }
      if (names.has("fly.toml")) stack.add("Fly.io");
      if (names.has("Dockerfile") || names.has("docker-compose.yml"))
        stack.add("Docker");
      if (names.has("pyproject.toml") || names.has("requirements.txt"))
        stack.add("Python");
      if (names.has("Cargo.toml")) stack.add("Rust");
      if (names.has("go.mod")) stack.add("Go");
      if (names.has("tsconfig.json")) stack.add("TypeScript");
      if (names.has("package.json")) {
        stack.add("Node.js");
        const pkgRes = await fetch(
          `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/package.json`,
          { signal: AbortSignal.timeout(4000) }
        ).catch(() => null);
        if (pkgRes && pkgRes.ok) {
          const pkg = (await pkgRes.json()) as Record<string, unknown>;
          const detected = detectStackFromPackageJson(pkg);
          for (const s of detected.stack) stack.add(s);
          conventions.push(...detected.conventions);
        }
      }
    }
  } catch (err) {
    if (err instanceof ProjectValidationError) {
      throw err;
    }
    // Graceful fallback if network timeout or GitHub API rate-limited
    stack.add("GitHub Repo");
  }

  const detectedStack = Array.from(stack);
  return {
    mode: "existing_github",
    repoUrl: normalizedUrl,
    branch,
    detectedStack:
      detectedStack.length > 0 ? detectedStack : ["GitHub Repository"],
    detectedSummary:
      description ||
      `Existing GitHub repository ${owner}/${repo} (branch: ${branch})`,
    conventions,
    autoSnapshotRequired: true,
  };
}

function inspectLocalFolder(rawPath: string): ProjectContext {
  const resolved = validateLocalProjectPath(rawPath);
  const stack = new Set<string>();
  const conventions: string[] = [
    "Save Fly.io Sprite checkpoint before editing existing local project files",
    "Preserve existing repository structure, naming, and test commands",
  ];
  let summary = `Existing local project at ${resolved}`;

  if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
    const entries = fs
      .readdirSync(resolved)
      .filter((name) => !name.startsWith(".env") && name !== "node_modules");
    const entrySet = new Set(entries);

    if (entrySet.has("pnpm-workspace.yaml")) {
      stack.add("pnpm Monorepo");
      conventions.push("Uses pnpm workspace monorepo");
    }
    if (entrySet.has("fly.toml")) stack.add("Fly.io");
    if (entrySet.has("docker-compose.yml") || entrySet.has("Dockerfile"))
      stack.add("Docker");
    if (entrySet.has("Cargo.toml")) stack.add("Rust");
    if (entrySet.has("pyproject.toml") || entrySet.has("requirements.txt"))
      stack.add("Python");
    if (entrySet.has("go.mod")) stack.add("Go");
    if (entrySet.has("tsconfig.json")) stack.add("TypeScript");

    if (entrySet.has("package.json")) {
      stack.add("Node.js");
      try {
        const pkg = JSON.parse(
          fs.readFileSync(path.join(resolved, "package.json"), "utf8")
        ) as Record<string, unknown>;
        if (typeof pkg.description === "string" && pkg.description.trim()) {
          summary = pkg.description.trim();
        }
        const detected = detectStackFromPackageJson(pkg);
        for (const s of detected.stack) stack.add(s);
        conventions.push(...detected.conventions);
      } catch {
        // ignore invalid package.json
      }
    }

    // Also inspect top-level workspace apps/* or packages/* package.json for richer stack detection
    for (const dir of ["apps", "packages"]) {
      const subDir = path.join(resolved, dir);
      if (fs.existsSync(subDir) && fs.statSync(subDir).isDirectory()) {
        const children = fs.readdirSync(subDir).slice(0, 6);
        conventions.push(`${dir}/: ${children.join(", ")}`);
        for (const child of children) {
          const pkgPath = path.join(subDir, child, "package.json");
          if (fs.existsSync(pkgPath)) {
            try {
              const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as Record<
                string,
                unknown
              >;
              const detected = detectStackFromPackageJson(pkg);
              for (const s of detected.stack) stack.add(s);
            } catch {
              // ignore
            }
          }
        }
      }
    }
  } else {
    summary = `Local folder "${rawPath}" (will sync into persistent Fly.io Sprite workspace)`;
  }

  return {
    mode: "existing_local",
    localPath: resolved,
    detectedStack: stack.size > 0 ? Array.from(stack) : ["Local Codebase"],
    detectedSummary: summary,
    conventions,
    autoSnapshotRequired: true,
  };
}

export function validateProjectContextInput(input?: ProjectContextInput): void {
  if (!input) return;
  if (input.mode === "existing_github" || input.repoUrl !== undefined) {
    const raw = (input.repoUrl || "").trim();
    if (input.mode === "existing_github" || raw.length > 0) {
      const parsed = parseGitHubOwnerRepo(raw);
      if (!parsed) {
        throw new ProjectValidationError(
          `Invalid GitHub repository URL "${raw.slice(0, 80)}". Use https://github.com/owner/repo or owner/repo.`,
          400
        );
      }
    }
  }
  if (input.mode === "existing_local" || input.localPath !== undefined) {
    const raw = (input.localPath || "").trim();
    if (input.mode === "existing_local" || raw.length > 0) {
      validateLocalProjectPath(raw);
    }
  }
}

export async function resolveProjectContext(
  instruction: string,
  input?: ProjectContextInput
): Promise<ProjectContext> {
  // 0. Standalone Direct Chat mode — no project workspace attached
  if (input?.mode === "chat") {
    return {
      mode: "chat",
      detectedStack: ["Direct Chat"],
      detectedSummary:
        "Standalone conversation mode with Infinite (no project workspace attached).",
      conventions: [],
      autoSnapshotRequired: false,
    };
  }

  // 1. Explicit mode from UI/API (strictly validated — throws ProjectValidationError)
  if (input?.mode === "existing_github" || input?.repoUrl?.trim()) {
    return inspectGitHubRepo(input.repoUrl || "", input.branch);
  }
  if (input?.mode === "existing_local" || input?.localPath?.trim()) {
    return inspectLocalFolder(input.localPath || "");
  }

  // 2. Smart auto-detection directly from the prompt text (best-effort, falls back to "new")
  const embeddedRepo = parseGitHubOwnerRepo(instruction);
  if (embeddedRepo) {
    try {
      return await inspectGitHubRepo(embeddedRepo.normalizedUrl);
    } catch {
      // Fall through to isolated new Sprite if auto-detected text isn't an accessible repo
    }
  }

  const localPathMatch = instruction.match(
    /(?:[A-Za-z]:\\[^\s"']+|\/(?:Users|home|workspace|var|opt)\/[^\s"']+)/
  );
  if (localPathMatch) {
    try {
      return inspectLocalFolder(localPathMatch[0]);
    } catch {
      // Never auto-attach blocked/invalid local paths from free-form prompt text
    }
  }

  // 3. Default: brand-new project on persistent Fly.io Sprite
  return {
    mode: "new",
    detectedStack: ["Next.js", "TypeScript", "Tailwind CSS", "Fly.io Sprite"],
    detectedSummary:
      "Fresh project workspace initialized on persistent Fly.io Sprite (zero raw API keys in VM).",
    conventions: [
      "Build responsive mobile + desktop UI with automated Playwright checks",
      "Auto-save Sprite checkpoint before deploying via Approval Firewall",
    ],
    autoSnapshotRequired: false,
  };
}
