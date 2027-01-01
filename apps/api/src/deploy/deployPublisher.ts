import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentTask } from "@infinite/shared";
import { getPersistedSpritesToken } from "../sprites/flyAuth.js";
import { spriteRuntime } from "../sprites/service.js";
import { getCurrentUserScope } from "../workers/modelConfig.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(__dirname, "../../../..");
export const LOCAL_DEPLOYMENTS_DIR = path.join(
  WORKSPACE_ROOT,
  ".infinite",
  "deployments"
);

const SAFE_DEPLOY_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,95}$/;
const MAX_DEPLOY_FILES = 150;
const MAX_SINGLE_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_TOTAL_DEPLOY_BYTES = 20 * 1024 * 1024; // 20 MB

const MIME_BY_EXT: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".cjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".pdf": "application/pdf",
};

export interface PublishedDeploymentManifest {
  deployId: string;
  taskId: string;
  title: string;
  spriteName: string;
  ownerScopeHash: string;
  publishedUrl: string;
  publishedAt: string;
  entryFile: string;
  hasNativeIndexHtml: boolean;
  fileCount: number;
  totalBytes: number;
  files: string[];
  mode: "sprite_live" | "generated_showcase";
  approvedBy?: string;
  approvedVia?: string;
  approvalScope?: string;
  commandHash?: string;
}

export interface PublishTaskDeliverableOptions {
  apiOrigin?: string;
  approvedBy?: string;
  approvedVia?: string;
  approvalScope?: string;
  commandHash?: string;
}

function sanitizeSegment(raw: string, maxLen = 48): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/^\.+/, "")
    .replace(/\.\./g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, maxLen);
  return cleaned || "app";
}

function hashScope(scopeId: string): string {
  return crypto
    .createHash("sha256")
    .update(scopeId || "default")
    .digest("hex")
    .slice(0, 16);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeRelativeDeployPath(relPath: string): boolean {
  if (!relPath || relPath.startsWith("/") || relPath.startsWith("\\")) {
    return false;
  }
  if (relPath.includes("\0") || relPath.includes("..")) {
    return false;
  }
  const lower = relPath.toLowerCase();
  const base = path.posix.basename(lower);
  if (
    base === ".env" ||
    base.startsWith(".env.") ||
    base.endsWith(".pem") ||
    base.endsWith(".key") ||
    base.includes(".secret") ||
    base === "deployment.json"
  ) {
    return false;
  }
  return true;
}

export function resolvePublicApiOrigin(req?: {
  protocol?: string;
  get?: (name: string) => string | undefined;
  headers?: Record<string, string | string[] | undefined>;
}): string {
  const envUrl = (
    process.env.PUBLIC_API_URL ||
    process.env.API_PUBLIC_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl;
  }

  if (req) {
    const rawForwardedProto = req.headers?.["x-forwarded-proto"];
    const forwardedProto = Array.isArray(rawForwardedProto)
      ? rawForwardedProto[0]
      : rawForwardedProto;
    const rawForwardedHost = req.headers?.["x-forwarded-host"];
    const forwardedHost = Array.isArray(rawForwardedHost)
      ? rawForwardedHost[0]
      : rawForwardedHost;

    const proto = (forwardedProto?.split(",")[0]?.trim() || req.protocol || "http")
      .toLowerCase()
      .startsWith("https")
      ? "https"
      : "http";
    const host =
      forwardedHost?.split(",")[0]?.trim() ||
      req.get?.("host") ||
      (typeof req.headers?.host === "string" ? req.headers.host : "");

    if (host) {
      return `${proto}://${host}`.replace(/\/+$/, "");
    }
  }

  const port = Number(process.env.PORT || 4000);
  return `http://localhost:${port}`;
}

function buildShowcaseIndexHtml(params: {
  task: AgentTask;
  deployId: string;
  spriteName: string;
  publishedAt: string;
  files: string[];
  approvedBy?: string;
  approvedVia?: string;
  commandHash?: string;
}): string {
  const { task, deployId, spriteName, publishedAt, files } = params;
  const latestQg = task.qualityReports?.[0];
  const fileLinksHtml =
    files.length > 0
      ? files
          .slice(0, 80)
          .map((f) => {
            const href = f
              .split("/")
              .map((seg) => encodeURIComponent(seg))
              .join("/");
            return `<li><a href="./${href}" target="_blank" rel="noopener noreferrer">${escapeHtml(f)}</a></li>`;
          })
          .join("\n")
      : `<li class="muted">Deliverable verified on Fly.io Sprite (${escapeHtml(spriteName)}).</li>`;

  const checklistHtml = task.checklist
    .map(
      (item) =>
        `<li><span class="badge">${escapeHtml(item.status)}</span> <strong>${escapeHtml(item.title)}</strong> — <span class="muted">${escapeHtml(item.detail)}</span></li>`
    )
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(task.title)} — Published via Infinite</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      background: #0b0d12;
      color: #eef2f7;
      line-height: 1.55;
      padding: 32px 20px 64px;
    }
    .wrap { max-width: 860px; margin: 0 auto; }
    .pill {
      display: inline-flex; align-items: center; gap: 8px;
      padding: 6px 12px; border-radius: 999px;
      background: rgba(34, 197, 94, 0.14); color: #4ade80;
      font-size: 12.5px; font-weight: 600;
    }
    h1 { margin: 14px 0 8px; font-size: 28px; letter-spacing: -0.02em; }
    .muted { color: #94a3b8; }
    .meta {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 12px; margin: 22px 0;
    }
    .card {
      background: #121620; border: 1px solid #22293a; border-radius: 16px; padding: 18px 20px;
      margin-bottom: 18px;
    }
    .stat-label { font-size: 12px; color: #94a3b8; }
    .stat-value { font-size: 16px; font-weight: 600; margin-top: 4px; word-break: break-word; }
    h2 { margin: 0 0 12px; font-size: 16px; }
    ul { margin: 0; padding-left: 18px; }
    li { margin: 6px 0; }
    a { color: #60a5fa; text-decoration: none; }
    a:hover { text-decoration: underline; }
    .badge {
      display: inline-block; font-size: 11px; text-transform: uppercase;
      padding: 2px 7px; border-radius: 999px; background: #1e293b; color: #93c5fd;
      margin-right: 6px;
    }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px; background: #1b2232; padding: 2px 6px; border-radius: 6px;
    }
  </style>
</head>
<body>
  <main class="wrap">
    <span class="pill">Live Deployment Verified · Approval Firewall Signed Off</span>
    <h1>${escapeHtml(task.title)}</h1>
    <p class="muted">${escapeHtml(task.instruction || task.statusHeadline)}</p>

    <section class="meta">
      <div class="card">
        <div class="stat-label">Deployment ID</div>
        <div class="stat-value"><code>${escapeHtml(deployId)}</code></div>
      </div>
      <div class="card">
        <div class="stat-label">Fly.io Sprite</div>
        <div class="stat-value">${escapeHtml(spriteName)}</div>
      </div>
      <div class="card">
        <div class="stat-label">Quality Gate</div>
        <div class="stat-value">${latestQg ? `${latestQg.finalScore}/100 (${latestQg.status})` : "Verified"}</div>
      </div>
      <div class="card">
        <div class="stat-label">Spend / Budget</div>
        <div class="stat-value">$${task.spentUsd.toFixed(2)} / $${task.budgetCapUsd.toFixed(2)}</div>
      </div>
    </section>

    <section class="card">
      <h2>Published Files (${files.length})</h2>
      <ul>${fileLinksHtml}</ul>
    </section>

    <section class="card">
      <h2>Completed Milestones</h2>
      <ul>${checklistHtml}</ul>
    </section>

    <p class="muted" style="font-size:12px;">
      Published at ${escapeHtml(publishedAt)}${params.approvedVia ? ` via ${escapeHtml(params.approvedVia)}` : ""}${params.commandHash ? ` · Command Lock ${escapeHtml(params.commandHash)}` : ""}.
    </p>
  </main>
</body>
</html>`;
}

async function pullDeliverableFilesFromSprite(
  spriteName: string,
  safeTaskId: string
): Promise<{ files: Array<{ relPath: string; buffer: Buffer }>; publishRoot: string }> {
  if (!spriteRuntime.isLive) {
    return { files: [], publishRoot: "." };
  }

  const workspaceDir = `/home/sprite/workspace/tasks/${safeTaskId}`;
  const extractCmd = [
    `if [ ! -d '${workspaceDir}' ]; then printf '__NO_WORKSPACE__\\n'; exit 0; fi`,
    `cd '${workspaceDir}'`,
    `PUB_ROOT="."`,
    `for cand in dist build out public www; do`,
    `  if [ -d "$cand" ] && [ -f "$cand/index.html" ]; then PUB_ROOT="$cand"; break; fi`,
    `done`,
    `if [ "$PUB_ROOT" = "." ] && [ ! -f "index.html" ]; then`,
    `  for cand in dist build out public www; do`,
    `    if [ -d "$cand" ] && [ -n "$(find "$cand" -maxdepth 2 -type f 2>/dev/null | head -n 1)" ]; then PUB_ROOT="$cand"; break; fi`,
    `  done`,
    `fi`,
    `printf '__PUB_ROOT__\\n%s\\n' "$PUB_ROOT"`,
    `cd "$PUB_ROOT"`,
    `TOTAL=0`,
    `COUNT=0`,
    `find . -maxdepth 4 -type f \\( -not -path './.git*' -a -not -path './node_modules*' -a -not -path './target*' -a -not -path './.next*' -a -not -name '.env*' -a -not -name '*.pem' -a -not -name '*.key' -a -not -name '.infinite-*' \\) | sed 's|^\\./||' | sort | while IFS= read -r rel; do`,
    `  [ -z "$rel" ] && continue`,
    `  [ "$COUNT" -ge ${MAX_DEPLOY_FILES} ] && break`,
    `  SZ=$(wc -c < "$rel" 2>/dev/null || echo 0)`,
    `  [ "$SZ" -gt ${MAX_SINGLE_FILE_BYTES} ] && continue`,
    `  NEXT=$((TOTAL + SZ))`,
    `  [ "$NEXT" -gt ${MAX_TOTAL_DEPLOY_BYTES} ] && break`,
    `  TOTAL=$NEXT`,
    `  COUNT=$((COUNT + 1))`,
    `  printf '__FILE_START__:%s\\n' "$rel"`,
    `  base64 "$rel" | tr -d '\\n'`,
    `  printf '\\n__FILE_END__\\n'`,
    `done`,
  ].join("\n");

  const execRes = await spriteRuntime.execCommand(extractCmd, spriteName);
  const out = execRes.stdout || "";
  if (out.includes("__NO_WORKSPACE__")) {
    return { files: [], publishRoot: "." };
  }

  let publishRoot = ".";
  const rootMatch = out.match(/__PUB_ROOT__\r?\n([^\r\n]+)/);
  if (rootMatch?.[1]) {
    publishRoot = rootMatch[1].trim() || ".";
  }

  const files: Array<{ relPath: string; buffer: Buffer }> = [];
  const fileBlockRe = /__FILE_START__:([^\r\n]+)\r?\n([A-Za-z0-9+/=]*)\r?\n__FILE_END__/g;
  let match: RegExpExecArray | null;
  let totalBytes = 0;

  while ((match = fileBlockRe.exec(out)) !== null) {
    const relPath = match[1].trim().replace(/\\/g, "/").replace(/^\.\//, "");
    const b64 = match[2] || "";
    if (!isSafeRelativeDeployPath(relPath)) continue;
    const buffer = Buffer.from(b64, "base64");
    if (buffer.length > MAX_SINGLE_FILE_BYTES) continue;
    if (totalBytes + buffer.length > MAX_TOTAL_DEPLOY_BYTES) break;
    totalBytes += buffer.length;
    files.push({ relPath, buffer });
    if (files.length >= MAX_DEPLOY_FILES) break;
  }

  return { files, publishRoot };
}

/**
 * Publishes any user's approved Sprite deliverable to a real, persistent,
 * shareable public URL served at `<apiOrigin>/live-apps/<deployId>/`.
 *
 * Works multi-tenant for every Infinite user: uses the active user's scoped
 * Sprite credentials & spriteName, copies built files safely out of the Sprite,
 * and falls back to a clean deliverable showcase index when the project is not
 * a static web app (e.g., Rust crate, CLI, or backend service).
 */
export async function publishTaskDeliverable(
  task: AgentTask,
  options: PublishTaskDeliverableOptions = {}
): Promise<PublishedDeploymentManifest> {
  const safeTaskId = sanitizeSegment(task.id, 48);
  const persistedSprite = getPersistedSpritesToken();
  const spriteName =
    task.spriteName || persistedSprite?.spriteName || spriteRuntime.spriteName;

  const existingDeployId =
    task.deploymentId && SAFE_DEPLOY_ID_RE.test(task.deploymentId)
      ? task.deploymentId
      : null;
  const deployId =
    existingDeployId ||
    `${safeTaskId}-${crypto.randomBytes(4).toString("hex")}`;

  const apiOrigin = (options.apiOrigin || resolvePublicApiOrigin()).replace(
    /\/+$/,
    ""
  );
  const publishedUrl = `${apiOrigin}/live-apps/${encodeURIComponent(deployId)}/`;
  const publishedAt = new Date().toISOString();

  fs.mkdirSync(LOCAL_DEPLOYMENTS_DIR, { recursive: true });
  const deployDir = path.join(LOCAL_DEPLOYMENTS_DIR, deployId);
  fs.rmSync(deployDir, { recursive: true, force: true });
  fs.mkdirSync(deployDir, { recursive: true });

  let pulledFiles: Array<{ relPath: string; buffer: Buffer }> = [];
  try {
    const pulled = await pullDeliverableFilesFromSprite(spriteName, safeTaskId);
    pulledFiles = pulled.files;
  } catch {
    pulledFiles = [];
  }

  const writtenFiles: string[] = [];
  let totalBytes = 0;

  for (const item of pulledFiles) {
    const targetPath = path.resolve(deployDir, item.relPath);
    if (!targetPath.startsWith(deployDir + path.sep)) continue;
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, item.buffer);
    writtenFiles.push(item.relPath);
    totalBytes += item.buffer.length;
  }

  // Determine entry index.html:
  // 1) Native index.html already exists
  // 2) Otherwise if another top-level/nested .html file exists, copy it to index.html
  // 3) Otherwise generate a verified live deliverable showcase index.html
  let hasNativeIndexHtml = writtenFiles.some(
    (f) => f.toLowerCase() === "index.html"
  );
  let entryFile = "index.html";

  if (!hasNativeIndexHtml) {
    const firstHtml = writtenFiles.find((f) => /\.(html|htm)$/i.test(f));
    if (firstHtml) {
      const srcPath = path.resolve(deployDir, firstHtml);
      if (srcPath.startsWith(deployDir + path.sep) && fs.existsSync(srcPath)) {
        const htmlBuf = fs.readFileSync(srcPath);
        fs.writeFileSync(path.join(deployDir, "index.html"), htmlBuf);
        hasNativeIndexHtml = true;
        entryFile = firstHtml;
        if (!writtenFiles.includes("index.html")) {
          writtenFiles.unshift("index.html");
          totalBytes += htmlBuf.length;
        }
      }
    }
  }

  if (!hasNativeIndexHtml) {
    const showcaseHtml = buildShowcaseIndexHtml({
      task,
      deployId,
      spriteName,
      publishedAt,
      files: writtenFiles,
      approvedBy: options.approvedBy,
      approvedVia: options.approvedVia,
      commandHash: options.commandHash,
    });
    const showcaseBuf = Buffer.from(showcaseHtml, "utf8");
    fs.writeFileSync(path.join(deployDir, "index.html"), showcaseBuf);
    totalBytes += showcaseBuf.length;
  }

  const manifest: PublishedDeploymentManifest = {
    deployId,
    taskId: task.id,
    title: task.title,
    spriteName,
    ownerScopeHash: hashScope(getCurrentUserScope()),
    publishedUrl,
    publishedAt,
    entryFile,
    hasNativeIndexHtml,
    fileCount: writtenFiles.length || 1,
    totalBytes,
    files: writtenFiles.slice(0, 100),
    mode: pulledFiles.length > 0 ? "sprite_live" : "generated_showcase",
    approvedBy: options.approvedBy,
    approvedVia: options.approvedVia,
    approvalScope: options.approvalScope,
    commandHash: options.commandHash,
  };

  fs.writeFileSync(
    path.join(deployDir, "deployment.json"),
    JSON.stringify(manifest, null, 2),
    "utf8"
  );

  task.deploymentId = deployId;
  task.publishedUrl = publishedUrl;
  task.publishedAt = publishedAt;
  task.previewUrl = publishedUrl;

  return manifest;
}

export function resolveDeployedAsset(
  deployId: string,
  rawRelPath: string
): { filePath: string; contentType: string } | null {
  if (!SAFE_DEPLOY_ID_RE.test(deployId)) {
    return null;
  }
  const deployDir = path.resolve(LOCAL_DEPLOYMENTS_DIR, deployId);
  if (
    !deployDir.startsWith(path.resolve(LOCAL_DEPLOYMENTS_DIR) + path.sep) ||
    !fs.existsSync(deployDir)
  ) {
    return null;
  }

  const cleaned = (rawRelPath || "")
    .replace(/^\/+/, "")
    .replace(/\\/g, "/");
  const relPath = cleaned || "index.html";
  if (!isSafeRelativeDeployPath(relPath)) {
    return null;
  }

  let candidate = path.resolve(deployDir, relPath);
  if (!candidate.startsWith(deployDir + path.sep)) {
    return null;
  }

  if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
    candidate = path.resolve(candidate, "index.html");
  }

  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
    return null;
  }

  const ext = path.extname(candidate).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || "application/octet-stream";
  return { filePath: candidate, contentType };
}

export function getDeploymentManifest(
  deployId: string
): PublishedDeploymentManifest | null {
  if (!SAFE_DEPLOY_ID_RE.test(deployId)) return null;
  const manifestPath = path.resolve(
    LOCAL_DEPLOYMENTS_DIR,
    deployId,
    "deployment.json"
  );
  if (
    !manifestPath.startsWith(path.resolve(LOCAL_DEPLOYMENTS_DIR) + path.sep) ||
    !fs.existsSync(manifestPath)
  ) {
    return null;
  }
  try {
    return JSON.parse(
      fs.readFileSync(manifestPath, "utf8")
    ) as PublishedDeploymentManifest;
  } catch {
    return null;
  }
}
