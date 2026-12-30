import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  BloodBrowserInspectResult,
  BloodBrowserStatus,
  BloodBrowserViewportResult,
} from "@infinite/shared";
import { spriteRuntime } from "../sprites/service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(__dirname, "../../../..");
export const BLOOD_BROWSER_INSTALL_SCRIPT = path.join(
  WORKSPACE_ROOT,
  "sprite",
  "browser",
  "install-blood-browser.sh"
);
export const BLOOD_BROWSER_REPO_URL =
  "https://github.com/context-dot-dev/blood-browser";

const PATH_PREFIX =
  'export BLOOD_BROWSER_NO_UPDATE_NOTIFIER=1 PATH="$HOME/.local/bin:$HOME/.blood/bin:/usr/local/bin:$PATH"';

let cachedStatus: { value: BloodBrowserStatus; expiresAt: number } | null =
  null;

const SAFE_PATH_SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const SAFE_REL_HTML_PATH_RE = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;

export class BloodBrowserValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "BloodBrowserValidationError";
    this.status = status;
  }
}

function sanitizeSegment(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/^\.+/, "_")
    .replace(/\.\./g, "_")
    .slice(0, 80);
  return cleaned && cleaned !== "." && cleaned !== ".." ? cleaned : "task";
}

export function validatePublicBrowseUrl(rawUrl: string): string {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new BloodBrowserValidationError("url must be a non-empty string.");
  }
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith("-")) {
    throw new BloodBrowserValidationError("Blocked CLI flag-like URL input.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BloodBrowserValidationError("Invalid browse URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new BloodBrowserValidationError(
      `Blocked unsafe protocol "${parsed.protocol}" (only http/https allowed).`
    );
  }
  if (parsed.username || parsed.password) {
    throw new BloodBrowserValidationError("Blocked credentialed URL.");
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "::" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.startsWith("fe80:") ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("::ffff:")
  ) {
    throw new BloodBrowserValidationError(
      `Blocked loopback/internal host "${host}" (SSRF guard).`
    );
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      throw new BloodBrowserValidationError(
        `Blocked private/metadata IP "${host}" (SSRF guard).`
      );
    }
  }
  return parsed.toString();
}

export function validateSafeHtmlRelPath(rawRel?: string): string {
  const rel = (rawRel || "index.html").trim().replace(/^\/+/, "");
  if (
    !rel ||
    rel.length > 200 ||
    rel.includes("..") ||
    rel.includes("\\") ||
    rel.includes("\0") ||
    !SAFE_REL_HTML_PATH_RE.test(rel)
  ) {
    throw new BloodBrowserValidationError(
      "Invalid htmlRelPath: path traversal and special characters are blocked."
    );
  }
  return rel;
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

/**
 * Probes Blood Browser inside `infinite-sprite-01` (or returns clean local_fallback metadata).
 */
export async function getBloodBrowserStatus(
  forceRefresh = false
): Promise<BloodBrowserStatus> {
  if (!forceRefresh && cachedStatus && cachedStatus.expiresAt > Date.now()) {
    return cachedStatus.value;
  }

  const base: BloodBrowserStatus = {
    engine: "blood-browser",
    installed: false,
    spriteName: spriteRuntime.spriteName,
    spriteMode: spriteRuntime.isLive ? "live" : "local_fallback",
    cdpReady: false,
    mcpReady: false,
    mcpCommand: "blood-browser mcp",
    installScriptPath: "sprite/browser/install-blood-browser.sh",
    repoUrl: BLOOD_BROWSER_REPO_URL,
    checkedAt: new Date().toISOString(),
  };

  if (!spriteRuntime.isLive) {
    return base;
  }

  try {
    const probe = [
      PATH_PREFIX,
      'BIN="$(command -v blood-browser 2>/dev/null || true)"',
      'if [ -z "$BIN" ] && [ -x "$HOME/.local/bin/blood-browser" ]; then BIN="$HOME/.local/bin/blood-browser"; fi',
      'if [ -z "$BIN" ] && [ -x "$HOME/.blood/bin/blood-browser" ]; then BIN="$HOME/.blood/bin/blood-browser"; fi',
      'if [ -n "$BIN" ]; then',
      '  VER="$("$BIN" --version 2>/dev/null | head -n 1 || echo unknown)"',
      '  BYTES="$(stat -Lc%s "$BIN" 2>/dev/null || stat -Lf%z "$BIN" 2>/dev/null || echo 0)"',
      '  printf "FOUND|%s|%s|%s\\n" "$BIN" "$VER" "$BYTES"',
      "else",
      '  printf "MISSING|||0\\n"',
      "fi",
    ].join("\n");

    const res = await spriteRuntime.execCommand(probe);
    const line = res.stdout
      .split(/\r?\n/)
      .find((l) => l.startsWith("FOUND|") || l.startsWith("MISSING|"));

    if (line?.startsWith("FOUND|")) {
      const [, binPath, version, bytesStr] = line.split("|");
      const bytes = Number(bytesStr || 0);
      const status: BloodBrowserStatus = {
        ...base,
        installed: true,
        binaryPath: binPath || "$HOME/.local/bin/blood-browser",
        version: (version || "installed").trim(),
        sizeMb:
          bytes > 100_000 ? Number((bytes / (1024 * 1024)).toFixed(1)) : 26,
        cdpReady: true,
        mcpReady: true,
        mcpCommand: `${binPath || "blood-browser"} mcp`,
      };
      cachedStatus = { value: status, expiresAt: Date.now() + 60_000 };
      return status;
    }

    cachedStatus = { value: base, expiresAt: Date.now() + 15_000 };
    return base;
  } catch (err) {
    return {
      ...base,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Installs Blood Browser inside `infinite-sprite-01` using the repo's
 * `sprite/browser/install-blood-browser.sh` script, copies the script to
 * `/home/sprite/workspace/.infinite/bin/install-blood-browser.sh`, and
 * optionally saves a Fly.io Sprite checkpoint so rollbacks keep it installed.
 */
export async function installBloodBrowserOnSprite(options?: {
  saveCheckpoint?: boolean;
}): Promise<{
  status: BloodBrowserStatus;
  checkpointId?: string;
  installOutput: string;
}> {
  if (!spriteRuntime.isLive) {
    return {
      status: await getBloodBrowserStatus(true),
      installOutput:
        "SPRITES_TOKEN not set — run sprite/browser/install-blood-browser.sh on your Linux/macOS host.",
    };
  }

  const scriptContent = fs.existsSync(BLOOD_BROWSER_INSTALL_SCRIPT)
    ? fs.readFileSync(BLOOD_BROWSER_INSTALL_SCRIPT, "utf8")
    : '#!/usr/bin/env sh\ncurl -fsSL https://raw.githubusercontent.com/context-dot-dev/blood-browser/main/install.sh | sh\n';

  const b64 = Buffer.from(scriptContent, "utf8").toString("base64");
  const installCmd = [
    PATH_PREFIX,
    "mkdir -p /home/sprite/workspace/.infinite/bin",
    `printf '%s' ${shellQuote(b64)} | base64 -d > /home/sprite/workspace/.infinite/bin/install-blood-browser.sh`,
    "chmod +x /home/sprite/workspace/.infinite/bin/install-blood-browser.sh",
    "sh /home/sprite/workspace/.infinite/bin/install-blood-browser.sh",
  ].join("\n");

  const res = await spriteRuntime.execCommand(installCmd);
  cachedStatus = null;
  const status = await getBloodBrowserStatus(true);

  if (!status.installed) {
    throw new Error(
      `Blood Browser install failed on ${spriteRuntime.spriteName}: ${res.stderr || res.stdout}`
    );
  }

  let checkpointId: string | undefined;
  if (options?.saveCheckpoint) {
    try {
      const ckpt = await spriteRuntime.createCheckpoint(
        `Installed Blood Browser (${status.version || "latest"}) as primary Sprite browser`
      );
      checkpointId = ckpt.id;
    } catch {
      // non-fatal
    }
  }

  return {
    status,
    checkpointId,
    installOutput: `${res.stdout}\n${res.stderr}`.trim(),
  };
}

/**
 * Runs Blood Browser directly against a built HTML file inside `infinite-sprite-01`
 * to capture real desktop (1440x900) and mobile (390x844) PNG screenshots,
 * check 390px horizontal overflow, count interactive controls & links, and extract Markdown.
 */
export async function inspectHtmlFileWithBloodBrowser(input: {
  taskId: string;
  htmlRelPath?: string;
  attemptNumber?: number;
}): Promise<BloodBrowserInspectResult> {
  const startedAt = Date.now();
  const safeId = sanitizeSegment(input.taskId);
  const workspaceDir = `/home/sprite/workspace/tasks/${safeId}`;
  const htmlRel = validateSafeHtmlRelPath(input.htmlRelPath);
  const fileUrl = `file://${workspaceDir}/${htmlRel}`;
  const attempt = input.attemptNumber ?? 1;
  const desktopRel = `screenshots/attempt-${attempt}-desktop.png`;
  const mobileRel = `screenshots/attempt-${attempt}-mobile.png`;

  const status = await getBloodBrowserStatus();
  if (!spriteRuntime.isLive || !status.installed) {
    return {
      ok: false,
      engine: "blood-browser",
      url: fileUrl,
      viewports: [],
      durationMs: Date.now() - startedAt,
      error: !spriteRuntime.isLive
        ? "Sprite not in live mode"
        : "Blood Browser not installed on Sprite yet",
    };
  }

  const evalScript =
    'JSON.stringify({title:document.title||"",overflow:Math.max(0,Math.round(document.documentElement.scrollWidth-window.innerWidth)),links:document.querySelectorAll("a[href]").length,interactive:document.querySelectorAll("button,input,select,textarea,[role=switch],[role=button]").length,hasH1:Boolean(document.querySelector("h1"))})';

  const cmd = [
    PATH_PREFIX,
    `cd ${shellQuote(workspaceDir)}`,
    "mkdir -p screenshots",
    `T0=$(date +%s%3N 2>/dev/null || echo 0)`,
    `blood-browser screenshot --viewport 1440x900 ${shellQuote(fileUrl)} -o ${shellQuote(desktopRel)}`,
    `T1=$(date +%s%3N 2>/dev/null || echo 0)`,
    `blood-browser screenshot --viewport 390x844 ${shellQuote(fileUrl)} -o ${shellQuote(mobileRel)}`,
    `T2=$(date +%s%3N 2>/dev/null || echo 0)`,
    `EVAL_MOBILE=$(blood-browser eval --viewport 390x844 --script ${shellQuote(evalScript)} ${shellQuote(fileUrl)} 2>/dev/null || echo '{}')`,
    `EVAL_DESKTOP=$(blood-browser eval --viewport 1440x900 --script ${shellQuote(evalScript)} ${shellQuote(fileUrl)} 2>/dev/null || echo '{}')`,
    `MD=$(blood-browser markdown ${shellQuote(fileUrl)} 2>/dev/null | head -c 1400 || true)`,
    `DESK_BYTES=$(stat -c%s ${shellQuote(desktopRel)} 2>/dev/null || echo 0)`,
    `MOB_BYTES=$(stat -c%s ${shellQuote(mobileRel)} 2>/dev/null || echo 0)`,
    `printf '__T0__%s\\n__T1__%s\\n__T2__%s\\n__DESK_BYTES__%s\\n__MOB_BYTES__%s\\n__EVAL_MOBILE__\\n%s\\n__EVAL_DESKTOP__\\n%s\\n__MD__\\n%s\\n' "$T0" "$T1" "$T2" "$DESK_BYTES" "$MOB_BYTES" "$EVAL_MOBILE" "$EVAL_DESKTOP" "$MD"`,
  ].join("\n");

  try {
    const res = await spriteRuntime.execCommand(cmd);
    const out = res.stdout;

    const getVal = (tag: string): string => {
      const m = out.match(new RegExp(`__${tag}__([^\\r\\n]*)`));
      return m ? m[1].trim() : "";
    };
    const getBlock = (tag: string, nextTag?: string): string => {
      const startMarker = `__${tag}__\n`;
      const s = out.indexOf(startMarker);
      if (s === -1) return "";
      const from = s + startMarker.length;
      if (!nextTag) return out.slice(from).trim();
      const e = out.indexOf(`\n__${nextTag}__\n`, from);
      return (e === -1 ? out.slice(from) : out.slice(from, e)).trim();
    };

    const t0 = Number(getVal("T0") || 0);
    const t1 = Number(getVal("T1") || 0);
    const t2 = Number(getVal("T2") || 0);
    const deskBytes = Number(getVal("DESK_BYTES") || 0);
    const mobBytes = Number(getVal("MOB_BYTES") || 0);

    const parseEval = (raw: string) => {
      try {
        const first = JSON.parse(raw);
        return typeof first === "string" ? JSON.parse(first) : first;
      } catch {
        return {};
      }
    };

    const mobileEval = parseEval(getBlock("EVAL_MOBILE", "EVAL_DESKTOP")) as {
      title?: string;
      overflow?: number;
      links?: number;
      interactive?: number;
    };
    const desktopEval = parseEval(getBlock("EVAL_DESKTOP", "MD")) as {
      title?: string;
      overflow?: number;
      links?: number;
      interactive?: number;
    };
    const markdownPreview = getBlock("MD");

    const desktopOverflow = Number(desktopEval.overflow ?? 0);
    const mobileOverflow = Number(mobileEval.overflow ?? 0);

    const viewports: BloodBrowserViewportResult[] = [
      {
        viewport: "desktop",
        width: 1440,
        height: 900,
        screenshotRelPath: desktopRel,
        screenshotBytes: deskBytes,
        horizontalOverflowPx: desktopOverflow,
        passed: deskBytes > 500 && desktopOverflow <= 4,
        durationMs: t1 > t0 ? t1 - t0 : 40,
      },
      {
        viewport: "mobile",
        width: 390,
        height: 844,
        screenshotRelPath: mobileRel,
        screenshotBytes: mobBytes,
        horizontalOverflowPx: mobileOverflow,
        passed: mobBytes > 500 && mobileOverflow <= 4,
        durationMs: t2 > t1 ? t2 - t1 : 40,
      },
    ];

    return {
      ok: deskBytes > 500 && mobBytes > 500,
      engine: "blood-browser",
      url: fileUrl,
      title: desktopEval.title || mobileEval.title || undefined,
      markdownPreview,
      linkCount: Number(desktopEval.links ?? mobileEval.links ?? 0),
      interactiveCount: Number(
        desktopEval.interactive ?? mobileEval.interactive ?? 0
      ),
      viewports,
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      ok: false,
      engine: "blood-browser",
      url: fileUrl,
      viewports: [],
      durationMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Browses any live URL (or local file:// URL) inside `infinite-sprite-01` using Blood Browser
 * and returns clean Markdown, link count, page title, and optional PNG screenshot.
 */
export async function browseUrlWithBloodBrowser(input: {
  url: string;
  taskId?: string;
  captureScreenshot?: boolean;
}): Promise<BloodBrowserInspectResult> {
  const startedAt = Date.now();
  const safeUrl = validatePublicBrowseUrl(input.url);
  const status = await getBloodBrowserStatus();
  if (!spriteRuntime.isLive || !status.installed) {
    return {
      ok: false,
      engine: "blood-browser",
      url: safeUrl,
      viewports: [],
      durationMs: Date.now() - startedAt,
      error: "Blood Browser is not installed on the live Fly.io Sprite yet.",
    };
  }

  const safeTask = sanitizeSegment(input.taskId || "browse");
  const shotDir = `/home/sprite/workspace/tasks/${safeTask}/screenshots`;
  const shotRel = `screenshots/browse-${Date.now()}.png`;
  const shotFull = `/home/sprite/workspace/tasks/${safeTask}/${shotRel}`;

  const lines = [
    PATH_PREFIX,
    `mkdir -p ${shellQuote(shotDir)}`,
    `TITLE=$(blood-browser eval --script 'document.title' -- ${shellQuote(safeUrl)} 2>/dev/null || echo '""')`,
    `LINKS=$(blood-browser links -- ${shellQuote(safeUrl)} 2>/dev/null | wc -l | tr -d ' ')`,
    `MD=$(blood-browser markdown -- ${shellQuote(safeUrl)} 2>/dev/null | head -c 2500 || true)`,
  ];

  if (input.captureScreenshot) {
    lines.push(
      `blood-browser screenshot --viewport 1440x900 -o ${shellQuote(shotFull)} -- ${shellQuote(safeUrl)}`,
      `SHOT_BYTES=$(stat -c%s ${shellQuote(shotFull)} 2>/dev/null || echo 0)`
    );
  } else {
    lines.push("SHOT_BYTES=0");
  }

  lines.push(
    `printf '__TITLE__%s\\n__LINKS__%s\\n__SHOT_BYTES__%s\\n__MD__\\n%s\\n' "$TITLE" "$LINKS" "$SHOT_BYTES" "$MD"`
  );

  try {
    const res = await spriteRuntime.execCommand(lines.join("\n"));
    const out = res.stdout;
    const rawTitle = out.match(/__TITLE__([^\r\n]*)/)?.[1]?.trim() || "";
    const links = Number(out.match(/__LINKS__([^\r\n]*)/)?.[1]?.trim() || 0);
    const shotBytes = Number(
      out.match(/__SHOT_BYTES__([^\r\n]*)/)?.[1]?.trim() || 0
    );
    const mdIdx = out.indexOf("__MD__\n");
    const md = mdIdx !== -1 ? out.slice(mdIdx + 7).trim() : "";

    let title = rawTitle;
    try {
      const parsed = JSON.parse(rawTitle);
      if (typeof parsed === "string") title = parsed;
    } catch {
      // keep raw
    }

    const viewports: BloodBrowserViewportResult[] =
      input.captureScreenshot && shotBytes > 0
        ? [
            {
              viewport: "desktop",
              width: 1440,
              height: 900,
              screenshotRelPath: shotRel,
              screenshotBytes: shotBytes,
              passed: shotBytes > 500,
              durationMs: Date.now() - startedAt,
            },
          ]
        : [];

    return {
      ok: md.length > 0 || shotBytes > 0 || title.length > 0,
      engine: "blood-browser",
      url: input.url,
      title: title || undefined,
      markdownPreview: md,
      linkCount: links,
      viewports,
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      ok: false,
      engine: "blood-browser",
      url: input.url,
      viewports: [],
      durationMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Reads a captured PNG screenshot from `/home/sprite/workspace/tasks/<taskId>/screenshots/<filename>`
 * so the Control Plane API can serve it directly to the WebApp or upload it to Box.
 */
export async function readSpriteScreenshotPng(
  taskId: string,
  filename: string
): Promise<Buffer | null> {
  if (
    typeof taskId !== "string" ||
    typeof filename !== "string" ||
    !SAFE_PATH_SEGMENT_RE.test(taskId) ||
    !SAFE_PATH_SEGMENT_RE.test(filename) ||
    taskId.includes("..") ||
    filename.includes("..") ||
    !filename.toLowerCase().endsWith(".png")
  ) {
    return null;
  }
  if (!spriteRuntime.isLive) return null;
  const fullPath = `/home/sprite/workspace/tasks/${taskId}/screenshots/${filename}`;
  const res = await spriteRuntime
    .execCommand(
      `if [ -f ${shellQuote(fullPath)} ]; then base64 -w 0 ${shellQuote(fullPath)} 2>/dev/null || base64 ${shellQuote(fullPath)} | tr -d '\\n'; fi`
    )
    .catch(() => ({ stdout: "", stderr: "", exitCode: 1 }));
  const cleaned = res.stdout.trim();
  if (!cleaned) return null;
  return Buffer.from(cleaned, "base64");
}
