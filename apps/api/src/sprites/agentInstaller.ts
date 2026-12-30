import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { WorkerCliEngine } from "@infinite/shared";
import { spriteRuntime } from "./service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_MANIFEST_DIR = path.resolve(__dirname, "../../../../.infinite");
const LOCAL_MANIFEST_PATH = path.join(
  LOCAL_MANIFEST_DIR,
  "installed-agents.json"
);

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
    installCmd: "npm install -g @anthropic-ai/claude-code",
    note: "Pre-installed inside Fly.io Sprite",
  },
  opencode: {
    name: "OpenCode Web UI",
    kind: "web_service",
    engine: "opencode",
    subPrefix: "opencode",
    installCmd: "npm install -g opencode-ai && opencode web --hostname 0.0.0.0 --port 4096",
    note: "Wakes on click · $0 idle",
  },
  openclaw: {
    name: "OpenClaw WebChat",
    kind: "web_service",
    engine: "openclaw",
    subPrefix: "openclaw",
    installCmd: "npm install -g openclaw",
    note: "Wakes on click · $0 idle",
  },
  hermes: {
    name: "Hermes Agent Web",
    kind: "web_service",
    engine: "hermes",
    subPrefix: "hermes",
    installCmd: "curl -fsSL https://hermesagent.com/install.sh | bash",
    note: "Wakes on click · $0 idle",
  },
  codex: {
    name: "Codex",
    kind: "cli",
    engine: "codex",
    installCmd: "npm install -g @openai/codex",
    note: "Pre-installed inside Fly.io Sprite",
  },
  antigravity: {
    name: "Antigravity",
    kind: "cli",
    engine: "antigravity",
    installCmd: "curl -fsSL https://antigravity.google/install.sh | bash",
    note: "Google agent-first workspace · Zero-Key Gemini Connector + Blood Browser QA",
  },
  cursor: {
    name: "Cursor",
    kind: "cli",
    engine: "cursor",
    installCmd: "curl -fsSL https://cursor.com/install | bash",
    note: "Pre-installed inside Fly.io Sprite",
  },
  vscode: {
    name: "VS Code Web (IDE)",
    kind: "web_service",
    subPrefix: "code",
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
  if (!fs.existsSync(LOCAL_MANIFEST_DIR)) {
    fs.mkdirSync(LOCAL_MANIFEST_DIR, { recursive: true });
  }
  const tmpPath = `${LOCAL_MANIFEST_PATH}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), "utf8");
    fs.renameSync(tmpPath, LOCAL_MANIFEST_PATH);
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
  manifest: InstalledAgentsManifest
): Promise<boolean> {
  if (!spriteRuntime.isLive) return false;
  try {
    const manifestB64 = Buffer.from(
      JSON.stringify(manifest, null, 2),
      "utf8"
    ).toString("base64");
    const res = await spriteRuntime.execCommand(
      `mkdir -p /home/sprite/workspace/.infinite && printf '%s' '${manifestB64}' | base64 -d > /home/sprite/workspace/.infinite/installed-agents.json.tmp && mv /home/sprite/workspace/.infinite/installed-agents.json.tmp /home/sprite/workspace/.infinite/installed-agents.json && echo OK`
    );
    return res.exitCode === 0;
  } catch {
    return false;
  }
}

export function getInstalledAgentsManifest(): InstalledAgentsManifest {
  try {
    if (fs.existsSync(LOCAL_MANIFEST_PATH)) {
      const parsed = JSON.parse(
        fs.readFileSync(LOCAL_MANIFEST_PATH, "utf8")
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
            : spriteRuntime.spriteName || "infinite-sprite-01",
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

  const spriteName = spriteRuntime.spriteName || "infinite-sprite-01";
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

export async function installSelectedAgentsOnSprite(input: {
  agents: string[];
  spriteName?: string;
}): Promise<AgentInstallResult> {
  const rawSpriteName =
    input.spriteName !== undefined
      ? input.spriteName.trim()
      : spriteRuntime.spriteName || "infinite-sprite-01";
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

  // Always persist locally so WebApp/API immediately sync Onboarding picks
  try {
    writeManifestAtomic(manifest);
  } catch {
    // non-fatal
  }

  let checkpointId = "Snapshot #1";
  let mode: "live_sprite" | "ready_preview" = "ready_preview";

  if (spriteRuntime.isLive) {
    try {
      const mirrored = await mirrorManifestToSprite(manifest);
      if (mirrored) {
        const ckpt = await spriteRuntime.createCheckpoint(
          `Installed ${picked.length} agents (${picked.join(", ")})`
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
    sshCommand: `ssh ${spriteName}@sprites.dev`,
  };
}
