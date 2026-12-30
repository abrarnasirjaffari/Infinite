import { spriteRuntime } from "./service.js";

export interface InstalledAgentService {
  id: string;
  name: string;
  kind: "web_service" | "cli";
  status: "live" | "wakes_on_click" | "preinstalled";
  serviceUrl?: string;
  installCommand?: string;
  note: string;
}

export interface AgentInstallResult {
  spriteName: string;
  checkpointId: string;
  mode: "live_sprite" | "ready_preview";
  installedCount: number;
  services: InstalledAgentService[];
  cliAgents: string[];
  sshCommand: string;
}

const CATALOG: Record<
  string,
  {
    name: string;
    kind: "web_service" | "cli";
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
  openclaw: {
    name: "OpenClaw WebChat",
    kind: "web_service",
    subPrefix: "openclaw",
    installCmd: "npm install -g openclaw",
    note: "Wakes on click · $0 idle",
  },
  hermes: {
    name: "Hermes Agent Web",
    kind: "web_service",
    subPrefix: "hermes",
    installCmd: "curl -fsSL https://hermesagent.com/install.sh | bash",
    note: "Wakes on click · $0 idle",
  },
  opencode: {
    name: "OpenCode Web UI",
    kind: "web_service",
    subPrefix: "opencode",
    installCmd: "opencode web --hostname 0.0.0.0 --port 4096",
    note: "Wakes on click · $0 idle",
  },
  vscode: {
    name: "VS Code Web (IDE)",
    kind: "web_service",
    subPrefix: "code",
    installCmd: "curl -fsSL https://code-server.dev/install.sh | sh",
    note: "Wakes on click · $0 idle",
  },
  claude: {
    name: "Claude Code",
    kind: "cli",
    note: "Pre-installed inside Fly.io Sprite",
  },
  codex: {
    name: "Codex & Antigravity",
    kind: "cli",
    note: "Pre-installed inside Fly.io Sprite",
  },
  cursor: {
    name: "Cursor",
    kind: "cli",
    note: "Pre-installed inside Fly.io Sprite",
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
    throw new AgentInstallValidationError("agents must be an array of agent IDs.");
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

  let checkpointId = "Snapshot #1";
  let mode: "live_sprite" | "ready_preview" = "ready_preview";

  if (spriteRuntime.isLive) {
    try {
      // Write installed-agents manifest safely via base64 pipe (zero heredoc/shell breakout risk)
      const manifest = JSON.stringify(
        {
          spriteName,
          installedAt: new Date().toISOString(),
          agents: picked,
          services: services.map((s) => ({ id: s.id, url: s.serviceUrl })),
        },
        null,
        2
      );
      const manifestB64 = Buffer.from(manifest, "utf8").toString("base64");
      await spriteRuntime.execCommand(
        `mkdir -p /home/sprite/workspace/.infinite && printf '%s' '${manifestB64}' | base64 -d > /home/sprite/workspace/.infinite/installed-agents.json`
      );
      const ckpt = await spriteRuntime.createCheckpoint(
        `Installed ${picked.length} agents (${picked.join(", ")})`
      );
      checkpointId = ckpt.id;
      mode = "live_sprite";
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
    sshCommand: `ssh ${spriteName}@sprites.dev`,
  };
}
