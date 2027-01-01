import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { WorkerCliEngine } from "@infinite/shared";
import { getCurrentUserScope } from "../workers/modelConfig.js";
import { getPersistedSpritesToken } from "./flyAuth.js";
import { spriteRuntime } from "./service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_MANIFEST_DIR = path.resolve(__dirname, "../../../../.infinite");
const USERS_MANIFEST_DIR = path.join(LOCAL_MANIFEST_DIR, "users");

function getScopedManifestPath(scopeId = getCurrentUserScope()): string {
  if (!scopeId || scopeId === "default") {
    return path.join(LOCAL_MANIFEST_DIR, "installed-agents.json");
  }
  const hash = crypto
    .createHash("sha256")
    .update(scopeId)
    .digest("hex")
    .slice(0, 24);
  return path.join(USERS_MANIFEST_DIR, hash, "installed-agents.json");
}

export interface AgentCliInstallOutcome {
  id: string;
  name: string;
  status: "already_installed" | "installed" | "failed" | "skipped";
  binary?: string;
  error?: string;
}

export interface InstalledAgentService {
  id: string;
  name: string;
  kind: "web_service" | "cli";
  status: "live" | "wakes_on_click" | "preinstalled";
  serviceUrl?: string;
  installCommand?: string;
  note: string;
}

export interface InstalledAgentsManifest {
  spriteName: string;
  installedAt: string;
  agents: string[];
  enabledEngines: WorkerCliEngine[];
  services: Array<{ id: string; url?: string }>;
}

export interface AgentInstallResult {
  spriteName: string;
  checkpointId: string;
  mode: "live_sprite" | "ready_preview";
  installedCount: number;
  services: InstalledAgentService[];
  cliAgents: string[];
  enabledEngines: WorkerCliEngine[];
  installResults: AgentCliInstallOutcome[];
  sshCommand: string;
}

export const ALL_WORKER_ENGINES: WorkerCliEngine[] = [
  "claude-code",
  "opencode",
  "codex",
  "antigravity",
  "cursor",
  "openclaw",
  "hermes",
  "gemini",
];

const BRAND_ID_TO_ENGINE: Record<string, WorkerCliEngine> = {
  claude: "claude-code",
  "claude-code": "claude-code",
  opencode: "opencode",
  codex: "codex",
  antigravity: "antigravity",
  cursor: "cursor",
  openclaw: "openclaw",
  hermes: "hermes",
  gemini: "gemini",
};

const ENGINE_TO_BRAND_ID: Record<WorkerCliEngine, string> = {
  "claude-code": "claude",
  opencode: "opencode",
  codex: "codex",
  antigravity: "antigravity",
  cursor: "cursor",
  openclaw: "openclaw",
  hermes: "hermes",
  gemini: "gemini",
};

const DEFAULT_ENABLED_ENGINES: WorkerCliEngine[] = [
  "claude-code",
  "opencode",
  "codex",
  "antigravity",
  "openclaw",
  "hermes",
  "gemini",
];

const CATALOG: Record<
  string,
  {
    name: string;
    kind: "web_service" | "cli";
    engine?: WorkerCliEngine;
    subPrefix?: string;
    binaries?: string[];
    installCmd?: string;
    note: string;
  }
> = {
  infinite: {
    name: "Infinite Command Center (Muse-Style Workspace)",
    kind: "web_service",
    subPrefix: "app",
    note: "PM Brain + Approval Firewall + Box Proof",
  },
  claude: {
    name: "Claude Code",
    kind: "cli",
    engine: "claude-code",
    binaries: ["claude"],
    installCmd: "npm install -g @anthropic-ai/claude-code",
    note: "Installed inside Fly.io Sprite",
  },
  opencode: {
    name: "OpenCode Web UI",
    kind: "web_service",
    engine: "opencode",
    subPrefix: "opencode",
    binaries: ["opencode"],
    installCmd: "npm install -g opencode-ai",
    note: "Wakes on click · $0 idle",
  },
  openclaw: {
    name: "OpenClaw WebChat",
    kind: "web_service",
    engine: "openclaw",
    subPrefix: "openclaw",
    binaries: ["openclaw"],
    installCmd: "npm install -g openclaw",
    note: "Wakes on click · $0 idle",
  },
  hermes: {
    name: "Hermes Agent Web",
    kind: "web_service",
    engine: "hermes",
    subPrefix: "hermes",
    binaries: ["hermes"],
    installCmd:
      "curl -fsSL https://hermesagent.com/install.sh | bash -s -- --non-interactive --skip-browser --no-gateway-service",
    note: "Wakes on click · $0 idle",
  },
  codex: {
    name: "Codex",
    kind: "cli",
    engine: "codex",
    binaries: ["codex"],
    installCmd: "npm install -g @openai/codex",
    note: "Installed inside Fly.io Sprite",
  },
  antigravity: {
    name: "Antigravity",
    kind: "cli",
    engine: "antigravity",
    binaries: ["antigravity", "agy"],
    installCmd: "curl -fsSL https://antigravity.google/install.sh | bash",
    note: "Google agent-first workspace · Zero-Key Gemini Connector + Blood Browser QA",
  },
  cursor: {
    name: "Cursor",
    kind: "cli",
    engine: "cursor",
    binaries: ["cursor-agent", "cursor"],
    installCmd: "curl -fsSL https://cursor.com/install | bash",
    note: "Installed inside Fly.io Sprite",
  },
  gemini: {
    name: "Gemini CLI",
    kind: "cli",
    engine: "gemini",
    binaries: ["gemini"],
    installCmd: "npm install -g @google/gemini-cli",
    note: "Zero-Key Gemini CLI inside Fly.io Sprite",
  },
  vscode: {
    name: "VS Code Web (IDE)",
    kind: "web_service",
    subPrefix: "code",
    binaries: ["code-server"],
    installCmd: "curl -fsSL https://code-server.dev/install.sh | sh",
    note: "Wakes on click · $0 idle",
  },
};

export class AgentInstallValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "AgentInstallValidationError";
    this.status = status;
  }
}

const SAFE_SPRITE_NAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function isValidWorkerCliEngine(raw: unknown): raw is WorkerCliEngine {
  return (
    typeof raw === "string" &&
    (ALL_WORKER_ENGINES as string[]).includes(raw)
  );
}

export function brandIdsToWorkerEngines(agentIds: string[]): WorkerCliEngine[] {
  const out = new Set<WorkerCliEngine>();
  for (const id of agentIds) {
    const mapped = BRAND_ID_TO_ENGINE[String(id).toLowerCase()];
    if (mapped) out.add(mapped);
  }
  // Gemini zero-key gateway is always available as Infinite's built-in planner/fallback
  out.add("gemini");
  return Array.from(out);
}

function writeManifestAtomic(manifest: InstalledAgentsManifest): void {
  const manifestPath = getScopedManifestPath();
  const dir = path.dirname(manifestPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${manifestPath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), "utf8");
    fs.renameSync(tmpPath, manifestPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

async function mirrorManifestToSprite(
  manifest: InstalledAgentsManifest,
  targetSpriteName?: string
): Promise<boolean> {
  if (!spriteRuntime.isLive) return false;
  try {
    const manifestB64 = Buffer.from(
      JSON.stringify(manifest, null, 2),
      "utf8"
    ).toString("base64");
    const res = await spriteRuntime.execCommand(
      `mkdir -p /home/sprite/workspace/.infinite && printf '%s' '${manifestB64}' | base64 -d > /home/sprite/workspace/.infinite/installed-agents.json.tmp && mv /home/sprite/workspace/.infinite/installed-agents.json.tmp /home/sprite/workspace/.infinite/installed-agents.json && echo OK`,
      targetSpriteName || manifest.spriteName
    );
    return res.exitCode === 0;
  } catch {
    return false;
  }
}

export function getInstalledAgentsManifest(): InstalledAgentsManifest {
  const manifestPath = getScopedManifestPath();
  const persistedSprite = getPersistedSpritesToken()?.spriteName;
  const fallbackSpriteName =
    persistedSprite || spriteRuntime.spriteName || "infinite-sprite-01";
  try {
    if (fs.existsSync(manifestPath)) {
      const parsed = JSON.parse(
        fs.readFileSync(manifestPath, "utf8")
      ) as Partial<InstalledAgentsManifest>;
      const agents = Array.isArray(parsed.agents)
        ? parsed.agents.filter((a): a is string => typeof a === "string")
        : ["infinite", "claude", "opencode", "openclaw", "hermes", "codex", "antigravity", "vscode"];
      const enabledEngines = Array.isArray(parsed.enabledEngines)
        ? parsed.enabledEngines.filter(isValidWorkerCliEngine)
        : brandIdsToWorkerEngines(agents);
      return {
        spriteName:
          typeof parsed.spriteName === "string" && parsed.spriteName.trim()
            ? parsed.spriteName
            : fallbackSpriteName,
        installedAt:
          typeof parsed.installedAt === "string"
            ? parsed.installedAt
            : new Date().toISOString(),
        agents,
        enabledEngines:
          enabledEngines.length > 0
            ? Array.from(new Set(enabledEngines))
            : [...DEFAULT_ENABLED_ENGINES],
        services: Array.isArray(parsed.services) ? parsed.services : [],
      };
    }
  } catch {
    // Fall back to clean defaults
  }

  const spriteName = fallbackSpriteName;
  const slug = spriteName.toLowerCase();
  const defaultAgents = [
    "infinite",
    "claude",
    "opencode",
    "openclaw",
    "hermes",
    "codex",
    "antigravity",
    "vscode",
  ];
  return {
    spriteName,
    installedAt: new Date().toISOString(),
    agents: defaultAgents,
    enabledEngines: [...DEFAULT_ENABLED_ENGINES],
    services: ["infinite", "opencode", "openclaw", "hermes", "vscode"].map(
      (id) => ({
        id,
        url: `https://${CATALOG[id].subPrefix}-${slug}.sprites.app`,
      })
    ),
  };
}

export function getEnabledWorkerEngines(): WorkerCliEngine[] {
  return getInstalledAgentsManifest().enabledEngines;
}

export async function updateEnabledWorkerEngines(
  engines: WorkerCliEngine[]
): Promise<InstalledAgentsManifest> {
  const valid = Array.from(new Set(engines.filter(isValidWorkerCliEngine)));
  if (valid.length === 0) {
    throw new AgentInstallValidationError(
      "Select at least one supported agentic platform."
    );
  }
  const current = getInstalledAgentsManifest();
  const slug = current.spriteName.toLowerCase();
  const brandSet = new Set<string>(["infinite"]);
  for (const existing of current.agents) {
    if (existing === "vscode") brandSet.add("vscode");
  }
  for (const eng of valid) {
    const brandId = ENGINE_TO_BRAND_ID[eng];
    if (brandId && brandId !== "gemini") brandSet.add(brandId);
  }
  const agents = Array.from(brandSet);
  const services = agents
    .filter((id) => CATALOG[id]?.kind === "web_service")
    .map((id) => ({
      id,
      url: `https://${CATALOG[id].subPrefix}-${slug}.sprites.app`,
    }));

  const nextManifest: InstalledAgentsManifest = {
    spriteName: current.spriteName,
    installedAt: new Date().toISOString(),
    agents,
    enabledEngines: valid,
    services,
  };
  writeManifestAtomic(nextManifest);
  await mirrorManifestToSprite(nextManifest);
  return nextManifest;
}

const SPRITE_PATH_PREFIX =
  'export PATH="$HOME/.local/bin:$HOME/.npm-global/bin:/usr/local/bin:$PATH"';

async function probeInstalledBinariesOnSprite(
  agentIds: string[],
  spriteName: string
): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const probeLines: string[] = [SPRITE_PATH_PREFIX];
  for (const id of agentIds) {
    const bins = CATALOG[id]?.binaries;
    if (!bins || bins.length === 0) continue;
    const checks = bins
      .map((b) => `if command -v ${b} >/dev/null 2>&1; then echo "FOUND:${id}:${b}";`)
      .join(" el");
    probeLines.push(`${checks} fi`);
  }
  if (probeLines.length === 1) return found;

  try {
    const res = await spriteRuntime.execCommand(probeLines.join("\n"), spriteName);
    for (const line of res.stdout.split(/\r?\n/)) {
      const m = line.trim().match(/^FOUND:([^:]+):(.+)$/);
      if (m) found.set(m[1], m[2]);
    }
  } catch {
    // best-effort probe
  }
  return found;
}

async function runSingleCliInstallOnSprite(
  id: string,
  spriteName: string
): Promise<AgentCliInstallOutcome> {
  const meta = CATALOG[id];
  if (!meta?.installCmd || !meta.binaries || meta.binaries.length === 0) {
    return { id, name: meta?.name || id, status: "skipped" };
  }

  const verifyCmd = meta.binaries
    .map((b) => `command -v ${b} >/dev/null 2>&1 && echo "VERIFIED_BIN:${b}"`)
    .join(" || ");

  const script = [
    SPRITE_PATH_PREFIX,
    `mkdir -p "$HOME/.local/bin" "$HOME/.npm-global/bin"`,
    `if [ -z "$NPM_CONFIG_PREFIX" ] && [ ! -w /usr/local/lib/node_modules ] 2>/dev/null; then export NPM_CONFIG_PREFIX="$HOME/.npm-global"; fi`,
    `(${meta.installCmd}) 2>&1 | tail -n 25`,
    `INSTALL_RC=$?`,
    `if ${verifyCmd}; then exit 0; fi`,
    `exit \${INSTALL_RC:-1}`,
  ].join("\n");

  try {
    const res = await spriteRuntime.execCommand(script, spriteName);
    const verifiedMatch = res.stdout.match(/VERIFIED_BIN:([^\s]+)/);
    if (verifiedMatch?.[1]) {
      return {
        id,
        name: meta.name,
        status: "installed",
        binary: verifiedMatch[1],
      };
    }
    const detail = `${res.stderr || ""}\n${res.stdout || ""}`
      .trim()
      .split(/\r?\n/)
      .slice(-3)
      .join(" · ")
      .slice(0, 220);
    return {
      id,
      name: meta.name,
      status: "failed",
      error: detail || `Installer exited with code ${res.exitCode}`,
    };
  } catch (err) {
    return {
      id,
      name: meta.name,
      status: "failed",
      error:
        err instanceof Error
          ? err.message.slice(0, 220)
          : "Sprite CLI installation failed",
    };
  }
}

export async function installSelectedAgentsOnSprite(input: {
  agents: string[];
  spriteName?: string;
}): Promise<AgentInstallResult> {
  const persistedSprite = getPersistedSpritesToken()?.spriteName;
  const rawSpriteName =
    input.spriteName !== undefined && input.spriteName.trim().length > 0
      ? input.spriteName.trim()
      : persistedSprite || spriteRuntime.spriteName || "infinite-sprite-01";
  if (!SAFE_SPRITE_NAME_RE.test(rawSpriteName)) {
    throw new AgentInstallValidationError(
      "Invalid spriteName: must be 1–63 alphanumeric/hyphen characters (no spaces, newlines, or shell characters)."
    );
  }
  const spriteName = rawSpriteName;
  const slug = spriteName.toLowerCase();

  if (!Array.isArray(input.agents)) {
    throw new AgentInstallValidationError(
      "agents must be an array of agent IDs."
    );
  }
  const unknownAgents = input.agents.filter(
    (id) => typeof id !== "string" || !(id in CATALOG)
  );
  if (unknownAgents.length > 0) {
    throw new AgentInstallValidationError(
      `Unsupported agent ID(s): ${unknownAgents.slice(0, 5).map(String).join(", ")}`
    );
  }
  const picked = Array.from(new Set(["infinite", ...input.agents]));
  const enabledEngines = brandIdsToWorkerEngines(picked);

  const services: InstalledAgentService[] = [];
  const cliAgents: string[] = [];

  for (const id of picked) {
    const meta = CATALOG[id];
    if (meta.kind === "web_service") {
      services.push({
        id,
        name: meta.name,
        kind: "web_service",
        status: id === "infinite" ? "live" : "wakes_on_click",
        serviceUrl: `https://${meta.subPrefix}-${slug}.sprites.app`,
        installCommand: meta.installCmd,
        note: meta.note,
      });
    } else {
      cliAgents.push(meta.name);
    }
  }

  const manifest: InstalledAgentsManifest = {
    spriteName,
    installedAt: new Date().toISOString(),
    agents: picked,
    enabledEngines,
    services: services.map((s) => ({ id: s.id, url: s.serviceUrl })),
  };

  // Always persist per-user manifest locally so WebApp/API immediately sync Onboarding picks
  try {
    writeManifestAtomic(manifest);
  } catch {
    // non-fatal
  }

  let checkpointId = "Snapshot #1";
  let mode: "live_sprite" | "ready_preview" = "ready_preview";
  const installResults: AgentCliInstallOutcome[] = [];

  if (spriteRuntime.isLive) {
    try {
      // Ensure egress policy allows package registries + official CLI installer domains for every user's Sprite
      await spriteRuntime.applyNetworkPolicy(spriteName).catch(() => undefined);

      const installableIds = picked.filter(
        (id) => Boolean(CATALOG[id]?.installCmd)
      );
      const alreadyFound = await probeInstalledBinariesOnSprite(
        installableIds,
        spriteName
      );

      const missingIds: string[] = [];
      for (const id of installableIds) {
        const existingBin = alreadyFound.get(id);
        if (existingBin) {
          installResults.push({
            id,
            name: CATALOG[id].name,
            status: "already_installed",
            binary: existingBin,
          });
        } else {
          missingIds.push(id);
        }
      }

      // Install missing CLIs in parallel batches of 3 directly inside the user's Fly.io Sprite
      const BATCH_SIZE = 3;
      for (let i = 0; i < missingIds.length; i += BATCH_SIZE) {
        const batch = missingIds.slice(i, i + BATCH_SIZE);
        const batchResults = await Promise.all(
          batch.map((id) => runSingleCliInstallOnSprite(id, spriteName))
        );
        installResults.push(...batchResults);
      }

      const mirrored = await mirrorManifestToSprite(manifest, spriteName);
      if (mirrored) {
        const newlyInstalledCount = installResults.filter(
          (r) => r.status === "installed"
        ).length;
        const ckpt = await spriteRuntime.createCheckpoint(
          newlyInstalledCount > 0
            ? `Installed ${newlyInstalledCount} CLI(s) & synced ${picked.length} agents (${picked.join(", ")})`
            : `Synced ${picked.length} agents (${picked.join(", ")})`,
          undefined,
          spriteName
        );
        checkpointId = ckpt.id;
        mode = "live_sprite";
      }
    } catch {
      // Keep clean ready state even if Sprite is currently sleeping/unavailable
    }
  }

  return {
    spriteName,
    checkpointId,
    mode,
    installedCount: picked.length,
    services,
    cliAgents:
      cliAgents.length > 0
        ? [...cliAgents, "Blood Browser"]
        : ["Claude Code", "Codex", "Antigravity", "Cursor", "Blood Browser"],
    enabledEngines,
    installResults,
    sshCommand: `ssh ${spriteName}@sprites.dev`,
  };
}
