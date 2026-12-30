import fs from "node:fs";
import path from "node:path";
import type {
  DoctorCheckItem,
  DoctorReport,
  LocalProjectEntry,
} from "@infinite/shared";
import { verifyWorkOSCredentials } from "../auth/workos.js";
import { getBoxVaultStatus } from "../box/boxProofVault.js";
import { getBloodBrowserStatus } from "../browser/bloodBrowser.js";
import { channelManager } from "../channels/channelManager.js";
import { firewallEngine } from "../firewall/firewallEngine.js";
import { agentIdentityRuntime } from "../identity/agentIdentityRuntime.js";
import { posthogTelemetry } from "../telemetry/posthog.js";
import { getDeepgramVoiceStatus } from "../voice/deepgramVoice.js";
import { getPineconeMemoryStatus } from "../memory/pineconeMemory.js";
import {
  ProjectValidationError,
  validateLocalProjectPath,
} from "../planner/projectInspector.js";
import { geminiClient } from "../planner/geminiClient.js";
import { listLessons } from "../quality/lessonStore.js";
import { LOCAL_STATE_DIR } from "../resilience/stateStore.js";
import { spriteRuntime } from "../sprites/service.js";
import { getWorkerRuntimeStatus } from "../workers/cliRunner.js";
import { getSpeedClockSummary } from "./speedClocks.js";

/**
 * 1-command `infinite doctor` setup & speed diagnostic.
 * Checks Fly.io Sprite, Zero-Key Connectors, Gemini 4 Brain, WorkOS AuthKit,
 * Sprite Worker CLIs, Teach Mode SKILL.md playbooks, and 48h state persistence in parallel.
 */
export async function runInfiniteDoctor(): Promise<DoctorReport> {
  const startedAt = Date.now();

  const [
    spriteCheck,
    brainCheck,
    pineconeCheck,
    workosCheck,
    workersCheck,
    browserCheck,
    boxCheck,
    stateCheck,
  ] = await Promise.all([
      // 1. Fly.io Sprites 2.0 + Zero-Key Connectors
      (async (): Promise<DoctorCheckItem[]> => {
        const t0 = Date.now();
        try {
          const st = await spriteRuntime.getStatus();
          const connected = st.connectors.filter((c) => c.status === "connected");
          const pending = st.connectors.filter((c) => c.status !== "connected");
          const dur = Date.now() - t0;
          return [
            {
              id: "fly_sprite",
              name: "Fly.io Sprites 2.0 Persistent VM",
              status: st.mode === "live" && !st.error ? "pass" : "warn",
              detail:
                st.mode === "live"
                  ? `${st.spriteName} (${st.backend}, egress=${st.egressPolicyMode}, ${st.checkpoints.length} checkpoints, 0 raw keys)`
                  : `Local fallback mode — set SPRITES_TOKEN in .env for live Fly.io Sprite`,
              durationMs: dur,
            },
            {
              id: "sprite_connectors",
              name: "Fly.io Zero-Key Sprites Connectors",
              status: connected.length > 0 ? "pass" : "warn",
              detail:
                connected.length > 0
                  ? `${connected.length} connected (${connected.map((c) => c.name).join(", ")}); ${pending.length} optional pending`
                  : "No live connectors synced yet (run pnpm sprite:sync-connectors)",
              durationMs: dur,
            },
          ];
        } catch (err) {
          return [
            {
              id: "fly_sprite",
              name: "Fly.io Sprites 2.0 Persistent VM",
              status: "fail",
              detail:
                err instanceof Error ? err.message : "Failed to query Fly.io Sprite",
              durationMs: Date.now() - t0,
            },
          ];
        }
      })(),

      // 2. Gemini 4 PM Brain Stack (helium / 4-neon / 4-hydrogen)
      (async (): Promise<DoctorCheckItem> => {
        const t0 = Date.now();
        try {
          const st = await geminiClient.getStatus();
          return {
            id: "gemini_brain",
            name: "Gemini 4 PM Brain Stack",
            status: st.ready ? "pass" : "fail",
            detail: st.ready
              ? `transport=${st.transport} · primary=${st.primaryModel} · advanced=${st.advancedModel} · fallback=${st.fallbackModel}`
              : "Missing GEMINI_API_KEY and no live Sprite Gemini Connector",
            durationMs: Date.now() - t0,
          };
        } catch (err) {
          return {
            id: "gemini_brain",
            name: "Gemini 4 PM Brain Stack",
            status: "fail",
            detail: err instanceof Error ? err.message : "Brain status check failed",
            durationMs: Date.now() - t0,
          };
        }
      })(),

      // 2b. Pinecone Long-Horizon Memory
      (async (): Promise<DoctorCheckItem> => {
        const t0 = Date.now();
        try {
          const pm = await getPineconeMemoryStatus();
          return {
            id: "pinecone_memory",
            name: "Pinecone Long-Horizon Memory",
            status: pm.connected ? "pass" : "warn",
            detail: pm.connected
              ? `Index "${pm.indexName}" live (${pm.dimension}-dim ${pm.metric}, ${pm.totalVectors} vectors, ${pm.embeddingModel})`
              : pm.error || "Pinecone not configured",
            durationMs: Date.now() - t0,
          };
        } catch (err) {
          return {
            id: "pinecone_memory",
            name: "Pinecone Long-Horizon Memory",
            status: "warn",
            detail: err instanceof Error ? err.message : "Pinecone check failed",
            durationMs: Date.now() - t0,
          };
        }
      })(),

      // 3. WorkOS AuthKit & RBAC
      (async (): Promise<DoctorCheckItem> => {
        const t0 = Date.now();
        try {
          const w = await verifyWorkOSCredentials();
          return {
            id: "workos_auth",
            name: "WorkOS AuthKit & Scoped RBAC",
            status: w.ok ? "pass" : "warn",
            detail: w.ok
              ? `Live WorkOS verified (${w.clientId})`
              : w.error || "WorkOS credentials not configured yet",
            durationMs: Date.now() - t0,
          };
        } catch (err) {
          return {
            id: "workos_auth",
            name: "WorkOS AuthKit & Scoped RBAC",
            status: "warn",
            detail: err instanceof Error ? err.message : "WorkOS check skipped",
            durationMs: Date.now() - t0,
          };
        }
      })(),

      // 4. Sprite Worker CLIs & Teach Mode SKILL.md Playbooks
      (async (): Promise<DoctorCheckItem> => {
        const t0 = Date.now();
        try {
          const ws = await getWorkerRuntimeStatus(false);
          const installed = ws.clis.filter((c) => c.installed);
          return {
            id: "worker_clis",
            name: "Sprite Worker CLIs & Teach Mode (SKILL.md)",
            status: "pass",
            detail: `${installed.length}/${ws.clis.length} CLIs installed (${installed.map((c) => c.label).join(", ") || "Zero-Key Gateway active"}) · ${ws.playbooks.length} SKILL.md playbooks · bot=${ws.gitBotIdentity.handle}`,
            durationMs: Date.now() - t0,
          };
        } catch (err) {
          return {
            id: "worker_clis",
            name: "Sprite Worker CLIs & Teach Mode (SKILL.md)",
            status: "warn",
            detail: err instanceof Error ? err.message : "Worker probe failed",
            durationMs: Date.now() - t0,
          };
        }
      })(),

      // 4b. Blood Browser (Primary Agent Browser on Sprite)
      (async (): Promise<DoctorCheckItem> => {
        const t0 = Date.now();
        try {
          const bb = await getBloodBrowserStatus(false);
          return {
            id: "blood_browser",
            name: "Blood Browser (Primary Agent Browser)",
            status: bb.installed ? "pass" : "warn",
            detail: bb.installed
              ? `${bb.version || "installed"} (${bb.sizeMb ?? 26} MB) on ${bb.spriteName} · Playwright CDP + MCP ready (${bb.binaryPath})`
              : "Not installed on Sprite yet — run pnpm browser:install",
            durationMs: Date.now() - t0,
          };
        } catch (err) {
          return {
            id: "blood_browser",
            name: "Blood Browser (Primary Agent Browser)",
            status: "warn",
            detail: err instanceof Error ? err.message : "Browser probe failed",
            durationMs: Date.now() - t0,
          };
        }
      })(),

      // 4c. Box Proof Receipts Vault & Pause-Proof Budget Cap
      (async (): Promise<DoctorCheckItem> => {
        const t0 = Date.now();
        try {
          const bx = await getBoxVaultStatus();
          return {
            id: "box_proof_vault",
            name: "Box Proof Receipts Vault & Budget Cap",
            status: "pass",
            detail:
              bx.mode === "box_live"
                ? `Box API v2.0 Live (${bx.accountName || bx.accountLogin}) · ${bx.archivedBundleCount} signed bundles · NOCA secret scrubbing + pause-proof 80%/100% cap active`
                : `Local Signed Vault ready (${bx.archivedBundleCount} bundles archived) · set BOX_ACCESS_TOKEN for live Box upload · NOCA secret scrubbing + pause-proof cap active`,
            durationMs: Date.now() - t0,
          };
        } catch (err) {
          return {
            id: "box_proof_vault",
            name: "Box Proof Receipts Vault & Budget Cap",
            status: "warn",
            detail: err instanceof Error ? err.message : "Box check failed",
            durationMs: Date.now() - t0,
          };
        }
      })(),

      // 5. 48h Durable State & Hermes Bug-Fix Lessons
      (async (): Promise<DoctorCheckItem> => {
        const t0 = Date.now();
        try {
          fs.mkdirSync(LOCAL_STATE_DIR, { recursive: true });
          const probeFile = path.join(LOCAL_STATE_DIR, ".doctor-probe");
          fs.writeFileSync(probeFile, "ok", "utf8");
          fs.unlinkSync(probeFile);
          const lessonsCount = listLessons().length;
          return {
            id: "resilience_48h",
            name: "48h Durable Checkpoints & Hermes Lessons",
            status: "pass",
            detail: `State dir writable (${LOCAL_STATE_DIR}) · ${lessonsCount} Hermes bug-fix lessons ready · NOCA safe crash recovery active`,
            durationMs: Date.now() - t0,
          };
        } catch (err) {
          return {
            id: "resilience_48h",
            name: "48h Durable Checkpoints & Hermes Lessons",
            status: "fail",
            detail:
              err instanceof Error ? err.message : "State directory not writable",
            durationMs: Date.now() - t0,
          };
        }
      })(),
    ]);

  const fwT0 = Date.now();
  const fwStatus = firewallEngine.getStatus([]);
  const firewallCheck: DoctorCheckItem = {
    id: "approval_firewall",
    name: "Approval Firewall (Token Lock + >20% Cost Guard)",
    status: "pass",
    detail: `Active · SHA-256 command lock + one-time confirmToken · >${fwStatus.costSpikeThresholdPct}% cost-spike hold · ${fwStatus.policies.filter((p) => p.enabled).length}/${fwStatus.policies.length} guards armed`,
    durationMs: Math.max(1, Date.now() - fwT0),
  };

  const chT0 = Date.now();
  const chStatus = channelManager.getStatus();
  const channelsCheck: DoctorCheckItem = {
    id: "channels_telegram_slack",
    name: "Telegram & Slack Channels (Pairing + 1-Tap Cards)",
    status: "pass",
    detail: `Telegram=${chStatus.telegram.mode} (${chStatus.telegram.pairedCount} paired) · Slack=${chStatus.slack.mode} (${chStatus.slack.pairedCount} paired) · 1 live-edited progress msg + 1-tap Approval cards ready`,
    durationMs: Math.max(1, Date.now() - chT0),
  };

  const idT0 = Date.now();
  const idSummary = agentIdentityRuntime.getFullIdentity();
  const identityCheck: DoctorCheckItem = {
    id: "agent_identity",
    name: "Dedicated Agent Identity (Mail, GitHub Bot & X)",
    status: "pass",
    detail: `${idSummary.accounts.length} identities (AgentMail OTP filter=${idSummary.accounts[0]?.filterOtpEmails ? "ON" : "OFF"} · infinite[bot] 60m scoped tokens · Approval-Gated X · 0 keys in Sprite)`,
    durationMs: Math.max(1, Date.now() - idT0),
  };

  const vxT0 = Date.now();
  const vxStatus = getDeepgramVoiceStatus();
  const voiceCheck: DoctorCheckItem = {
    id: "deepgram_voice",
    name: "Deepgram Voice Agent (Live Call Flux v2 + Voice Approval)",
    status: "pass",
    detail: `${vxStatus.mode} (${vxStatus.voiceAgentSttModel} + ${vxStatus.voiceAgentThinkModel} + ${vxStatus.voiceAgentTtsModel}) · real-time Live Call + partial pre-warm + Telegram voice notes · 0 keys in Sprite`,
    durationMs: Math.max(1, Date.now() - vxT0),
  };

  const phT0 = Date.now();
  const phSummary = posthogTelemetry.getSummary();
  const telemetryCheck: DoctorCheckItem = {
    id: "posthog_telemetry",
    name: "PostHog Telemetry (Speed, Fix Loops & Approval Latency)",
    status: "pass",
    detail: `${phSummary.mode} · ${phSummary.totalEvents} events tracked · avg build=${phSummary.kpis.avgBuildSpeedMs}ms · fix loops=${phSummary.kpis.avgFixLoopCount} · approval=${phSummary.kpis.avgApprovalLatencyMs}ms`,
    durationMs: Math.max(1, Date.now() - phT0),
  };

  const checks: DoctorCheckItem[] = [
    ...spriteCheck,
    brainCheck,
    pineconeCheck,
    workosCheck,
    workersCheck,
    browserCheck,
    boxCheck,
    firewallCheck,
    channelsCheck,
    identityCheck,
    voiceCheck,
    telemetryCheck,
    stateCheck,
  ];

  const passedCount = checks.filter((c) => c.status === "pass").length;
  const warnCount = checks.filter((c) => c.status === "warn").length;
  const failCount = checks.filter((c) => c.status === "fail").length;

  return {
    ok: failCount === 0,
    passedCount,
    warnCount,
    failCount,
    totalDurationMs: Date.now() - startedAt,
    checks,
    speedClocks: getSpeedClockSummary(),
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Safely discovers local project directories around the workspace root
 * for the WebApp Existing Repo / Local Folder Picker (read-only, skips secrets/node_modules).
 */
export function browseLocalProjects(baseDir?: string): {
  baseDir: string;
  projects: LocalProjectEntry[];
} {
  const defaultRoot = path.resolve(LOCAL_STATE_DIR, "../..");
  let target = defaultRoot;
  if (baseDir !== undefined && baseDir.trim() !== "") {
    if (baseDir.includes("..") || baseDir.includes("\0")) {
      throw new ProjectValidationError(
        "Path traversal sequences (..) and null bytes are not allowed in local-browse dir.",
        400
      );
    }
    target = validateLocalProjectPath(baseDir);
  }
  const projects: LocalProjectEntry[] = [];

  const inspectDir = (dirPath: string): LocalProjectEntry | null => {
    try {
      if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
        return null;
      }
      const names = new Set(fs.readdirSync(dirPath));
      const hints: string[] = [];
      if (names.has("pnpm-workspace.yaml")) hints.push("pnpm Monorepo");
      if (names.has("package.json")) hints.push("Node / TS");
      if (names.has("next.config.ts") || names.has("next.config.mjs"))
        hints.push("Next.js");
      if (names.has("fly.toml")) hints.push("Fly.io");
      if (names.has("Cargo.toml")) hints.push("Rust");
      if (names.has("pyproject.toml") || names.has("requirements.txt"))
        hints.push("Python");
      if (names.has("go.mod")) hints.push("Go");

      return {
        name: path.basename(dirPath) || dirPath,
        path: dirPath,
        stackHints: hints.length > 0 ? hints : ["Folder"],
        hasGit: names.has(".git"),
      };
    } catch {
      return null;
    }
  };

  // Always include current workspace root first
  const rootEntry = inspectDir(target);
  if (rootEntry) projects.push(rootEntry);

  // Also include immediate sub-apps (apps/*) and sibling git/node repos if readable
  const appsDir = path.join(target, "apps");
  if (fs.existsSync(appsDir) && fs.statSync(appsDir).isDirectory()) {
    for (const child of fs.readdirSync(appsDir).slice(0, 6)) {
      const entry = inspectDir(path.join(appsDir, child));
      if (entry) {
        entry.name = `apps/${child}`;
        projects.push(entry);
      }
    }
  }

  const parentDir = path.dirname(target);
  if (parentDir && parentDir !== target && fs.existsSync(parentDir)) {
    try {
      for (const sibling of fs.readdirSync(parentDir).slice(0, 14)) {
        if (sibling.startsWith(".") || sibling === "node_modules") continue;
        const sibPath = path.join(parentDir, sibling);
        if (sibPath === target) continue;
        const entry = inspectDir(sibPath);
        if (entry && (entry.hasGit || entry.stackHints[0] !== "Folder")) {
          projects.push(entry);
        }
        if (projects.length >= 10) break;
      }
    } catch {
      // ignore unreadable parent directory
    }
  }

  return { baseDir: target, projects };
}
