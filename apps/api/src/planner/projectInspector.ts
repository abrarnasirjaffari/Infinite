import fs from "node:fs";
import path from "node:path";
import type { ProjectContext, ProjectMode } from "@infinite/shared";

export interface ProjectContextInput {
  mode?: ProjectMode;
  repoUrl?: string;
  branch?: string;
  localPath?: string;
}

const GITHUB_URL_RE =
  /(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/|$|\s)/i;

export function parseGitHubOwnerRepo(
  input?: string
): { owner: string; repo: string; normalizedUrl: string } | null {
  if (!input) return null;
  const trimmed = input.trim();
  const urlMatch = trimmed.match(GITHUB_URL_RE);
  if (urlMatch) {
    const owner = urlMatch[1];
    const repo = urlMatch[2].replace(/\.git$/i, "");
    return {
      owner,
      repo,
      normalizedUrl: `https://github.com/${owner}/${repo}`,
    };
  }
  const slugMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    const owner = slugMatch[1];
    const repo = slugMatch[2].replace(/\.git$/i, "");
    return {
      owner,
      repo,
      normalizedUrl: `https://github.com/${owner}/${repo}`,
    };
  }
  return null;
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
    return {
      mode: "existing_github",
      repoUrl: rawUrl,
      branch: requestedBranch || "main",
      detectedStack: ["GitHub Repository"],
      detectedSummary: `Existing GitHub repo "${rawUrl}" — will clone with infinite[bot] 1-hour scoped token after saving pre-edit Sprite checkpoint.`,
      conventions: [
        "Save Fly.io Sprite checkpoint before modifying existing files",
        "Open clean Draft PR via infinite[bot] instead of pushing directly to main",
      ],
      autoSnapshotRequired: true,
    };
  }

  const { owner, repo, normalizedUrl } = parsed;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Infinite-PM-Brain/1.0",
  };
  if (process.env.GITHUB_TOKEN?.trim()) {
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
  } catch {
    // Graceful fallback if private repo or rate-limited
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
  const resolved = path.resolve(rawPath.trim());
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

export async function resolveProjectContext(
  instruction: string,
  input?: ProjectContextInput
): Promise<ProjectContext> {
  // 1. Explicit mode from UI/API
  if (input?.mode === "existing_github" || input?.repoUrl?.trim()) {
    return inspectGitHubRepo(input.repoUrl || instruction, input.branch);
  }
  if (input?.mode === "existing_local" || input?.localPath?.trim()) {
    return inspectLocalFolder(input.localPath || process.cwd());
  }

  // 2. Smart auto-detection directly from the prompt text
  const embeddedRepo = parseGitHubOwnerRepo(instruction);
  if (embeddedRepo) {
    return inspectGitHubRepo(embeddedRepo.normalizedUrl);
  }

  const localPathMatch = instruction.match(
    /(?:[A-Za-z]:\\[^\s"']+|\/(?:Users|home|workspace|var|opt)\/[^\s"']+)/
  );
  if (localPathMatch) {
    return inspectLocalFolder(localPathMatch[0]);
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
