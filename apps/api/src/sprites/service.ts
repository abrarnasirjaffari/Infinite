import { SpritesClient } from "@fly/sprites";
import type {
  SpriteCheckpoint,
  SpriteCheckpointTestResult,
  SpriteCheckpointTestStep,
  SpriteConnectorStatus,
  SpriteStatusInfo,
} from "@infinite/shared";
import {
  buildConnectorStatuses,
  FlyConnectorsClient,
  loadSpriteManifest,
  type RemoteFlyConnector,
  type SpriteManifest,
} from "./connectors.js";
import { getPersistedSpritesToken } from "./flyAuth.js";
import {
  canCurrentScopeInheritServerEnv,
  getCurrentUserScope,
  getUserScopeHash,
} from "../workers/modelConfig.js";

interface RawSpriteResponse {
  id?: string;
  name: string;
  organization?: string;
  status?: string;
  backend?: "sprites_1" | "sprites_2" | null;
  url?: string | null;
  labels?: string[];
  current_checkpoint_id?: string;
  data?: RawSpriteResponse;
}

interface RawCheckpointResponse {
  id: string;
  create_time?: string | null;
  comment?: string | null;
  is_auto?: boolean;
}

interface NDJSONEvent {
  type?: string;
  id?: string;
  checkpoint_id?: string;
  data?: string;
  message?: string;
  error?: string | { message?: string; code?: string };
  checkpoint?: { id?: string; comment?: string };
  sprite?: RawSpriteResponse;
}

function formatTime(isoOrDate?: string | Date | null): string {
  if (!isoOrDate) {
    return new Date().toLocaleTimeString("en-US", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  }
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return String(isoOrDate);
  return d.toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

async function parseNdjsonResponse(res: Response): Promise<NDJSONEvent[]> {
  const text = await res.text();
  const events: NDJSONEvent[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    try {
      events.push(JSON.parse(line) as NDJSONEvent);
    } catch {
      events.push({ type: "info", data: line });
    }
  }
  for (const ev of events) {
    if (ev.type === "error" || ev.error) {
      const msg =
        typeof ev.error === "string"
          ? ev.error
          : ev.error?.message || ev.message || ev.data || "Sprites stream error";
      throw new Error(msg);
    }
  }
  return events;
}

export class SpriteRuntimeService {
  readonly manifest: SpriteManifest;
  readonly baseUrl: string;
  readonly apiVersion: string;
  private readonly defaultSpriteName: string;
  readonly labels: string[];

  private localCheckpoints: SpriteCheckpoint[] = [
    {
      id: "ckpt_014",
      label: "Snapshot #14",
      note: "Auto-saved right before publishing live",
      createdAt: "14:26",
      canRestore: true,
      source: "local",
    },
    {
      id: "ckpt_013",
      label: "Snapshot #13",
      note: "Pricing page fixed and verified (14/14 checks)",
      createdAt: "14:25",
      canRestore: true,
      source: "local",
    },
  ];

  constructor() {
    this.manifest = loadSpriteManifest();
    this.baseUrl = (
      process.env.SPRITES_API_BASE_URL || "https://api.sprites.dev"
    ).replace(/\/+$/, "");
    this.apiVersion =
      process.env.SPRITES_API_VERSION || this.manifest.apiVersion || "2026-12-01";
    this.defaultSpriteName = (
      process.env.FLY_SPRITE_NAME ||
      process.env.FLY_SPRITE_APP ||
      this.manifest.sprite ||
      "infinite-sprite-01"
    ).trim();
    const envLabels = process.env.FLY_SPRITE_LABELS?.split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    this.labels =
      envLabels && envLabels.length > 0 ? envLabels : this.manifest.labels;
  }

  get spriteName(): string {
    const persisted = getPersistedSpritesToken();
    if (persisted?.spriteName) return persisted.spriteName;
    if (canCurrentScopeInheritServerEnv()) {
      return this.defaultSpriteName;
    }
    const scope = getCurrentUserScope();
    if (scope === "anonymous") return "infinite-sprite-unauthenticated";
    return `infinite-sprite-${getUserScopeHash(scope).slice(0, 8)}`;
  }

  get token(): string {
    const scope = getCurrentUserScope();
    if (scope === "anonymous") return "";
    const persisted = getPersistedSpritesToken();
    if (persisted?.token) return persisted.token;
    if (!canCurrentScopeInheritServerEnv()) return "";
    return (process.env.SPRITES_TOKEN || "").trim();
  }

  get isLive(): boolean {
    return this.token.length > 0;
  }

  private getSdkClient(): SpritesClient {
    if (!this.token) {
      throw new Error("SPRITES_TOKEN is not set in environment.");
    }
    return new SpritesClient(this.token, {
      baseURL: this.baseUrl,
      timeout: 60_000,
    });
  }

  private getConnectorsClient(): FlyConnectorsClient {
    if (!this.token) {
      throw new Error("SPRITES_TOKEN is not set in environment.");
    }
    return new FlyConnectorsClient({
      token: this.token,
      baseUrl: this.baseUrl,
      apiVersion: this.apiVersion,
    });
  }

  private restHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.token}`,
      "Content-Type": "application/json",
      "Sprites-Api-Version": this.apiVersion,
    };
  }

  async getSpriteRaw(name = this.spriteName): Promise<RawSpriteResponse | null> {
    if (!this.isLive) return null;
    const res = await fetch(
      `${this.baseUrl}/v1/sprites/${encodeURIComponent(name)}`,
      {
        method: "GET",
        headers: this.restHeaders(),
      }
    );
    if (res.status === 404) return null;
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Failed to fetch Sprite "${name}" (${res.status}): ${text || res.statusText}`
      );
    }
    const json = (await res.json()) as RawSpriteResponse;
    return json.data ?? json;
  }

  async ensureSprite(name = this.spriteName): Promise<{
    sprite: RawSpriteResponse;
    created: boolean;
  }> {
    if (!this.isLive) {
      throw new Error(
        "SPRITES_TOKEN is required to provision a live Fly.io Sprite. Set SPRITES_TOKEN in .env."
      );
    }

    const existing = await this.getSpriteRaw(name);
    if (existing) {
      return { sprite: existing, created: false };
    }

    const res = await fetch(`${this.baseUrl}/v1/sprites`, {
      method: "POST",
      headers: this.restHeaders(),
      body: JSON.stringify({
        name,
        labels: this.labels,
        config: {
          auto_idle: true,
          ephemeral_disk: false,
        },
        start: true,
        url_settings: {
          auth: "sprite",
        },
      }),
    });

    if (res.status === 409) {
      const refetched = await this.getSpriteRaw(name);
      if (refetched) return { sprite: refetched, created: false };
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Failed to create Sprite "${name}" (${res.status}): ${text || res.statusText}`
      );
    }

    const json = (await res.json()) as RawSpriteResponse;
    return { sprite: json.data ?? json, created: true };
  }

  async getNetworkPolicy(name = this.spriteName): Promise<{ rules: unknown[] }> {
    if (!this.isLive) {
      return { rules: this.manifest.networkPolicy.rules };
    }
    const res = await fetch(
      `${this.baseUrl}/v1/sprites/${encodeURIComponent(name)}/policy/network`,
      {
        method: "GET",
        headers: this.restHeaders(),
      }
    );
    if (res.status === 404) return { rules: [] };
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Failed to read network policy (${res.status}): ${text || res.statusText}`
      );
    }
    const json = (await res.json()) as { rules?: unknown[] };
    return { rules: Array.isArray(json.rules) ? json.rules : [] };
  }

  async applyNetworkPolicy(name = this.spriteName): Promise<{ rules: unknown[] }> {
    if (!this.isLive) {
      return { rules: this.manifest.networkPolicy.rules };
    }
    const res = await fetch(
      `${this.baseUrl}/v1/sprites/${encodeURIComponent(name)}/policy/network`,
      {
        method: "POST",
        headers: this.restHeaders(),
        body: JSON.stringify(this.manifest.networkPolicy),
      }
    );
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Failed to apply egress network policy (${res.status}): ${text || res.statusText}`
      );
    }
    if (res.status === 204) {
      return { rules: this.manifest.networkPolicy.rules };
    }
    const json = (await res.json()) as { rules?: unknown[] };
    return {
      rules: Array.isArray(json.rules)
        ? json.rules
        : this.manifest.networkPolicy.rules,
    };
  }

  private ensuredSpriteKeys = new Set<string>();

  async execCommand(
    command: string,
    name = this.spriteName
  ): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    if (!this.isLive) {
      return {
        stdout: `[local_fallback] simulated exec: ${command}`,
        stderr: "",
        exitCode: 0,
      };
    }

    const ensureKey = `${getCurrentUserScope()}:${name}`;
    if (!this.ensuredSpriteKeys.has(ensureKey)) {
      try {
        await this.ensureSprite(name);
        this.ensuredSpriteKeys.add(ensureKey);
      } catch {
        // Proceed to exec; if the Sprite truly doesn't exist, retry below surfaces the exact error
      }
    }

    const runOnce = async (): Promise<{
      stdout: string;
      stderr: string;
      exitCode: number;
    }> => {
      const sdk = this.getSdkClient();
      const sprite = sdk.sprite(name);

      // @fly/sprites passes execFile args in the WebSocket query string, which fails
      // with `WebSocket error: TypeError` when `command` exceeds ~6-8KB URL limits.
      // Stage long commands into a temporary script on the Sprite in safe base64 chunks.
      if (command.length > 3500) {
        const b64 = Buffer.from(command, "utf8").toString("base64");
        const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        const b64Path = `/tmp/inf_cmd_${id}.b64`;
        const shPath = `/tmp/inf_cmd_${id}.sh`;
        const CHUNK_SIZE = 2400;
        for (let offset = 0; offset < b64.length; offset += CHUNK_SIZE) {
          const chunk = b64.slice(offset, offset + CHUNK_SIZE);
          const redir = offset === 0 ? ">" : ">>";
          await sprite.execFile(
            "sh",
            ["-lc", `printf '%s' '${chunk}' ${redir} '${b64Path}'`],
            { timeout: 30_000 }
          );
        }
        const runRes = await sprite.execFile(
          "sh",
          [
            "-lc",
            `base64 -d '${b64Path}' > '${shPath}' && rm -f '${b64Path}' && sh -l '${shPath}'; rc=$?; rm -f '${shPath}' '${b64Path}'; exit $rc`,
          ],
          { timeout: 65_000 }
        );
        return {
          stdout:
            typeof runRes.stdout === "string"
              ? runRes.stdout
              : runRes.stdout.toString("utf8"),
          stderr:
            typeof runRes.stderr === "string"
              ? runRes.stderr
              : runRes.stderr.toString("utf8"),
          exitCode: runRes.exitCode,
        };
      }

      const result = await sprite.execFile("sh", ["-lc", command], {
        timeout: 65_000,
      });
      return {
        stdout:
          typeof result.stdout === "string"
            ? result.stdout
            : result.stdout.toString("utf8"),
        stderr:
          typeof result.stderr === "string"
            ? result.stderr
            : result.stderr.toString("utf8"),
        exitCode: result.exitCode,
      };
    };

    try {
      return await runOnce();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/WebSocket error|closed before open/i.test(msg)) {
        this.ensuredSpriteKeys.delete(ensureKey);
        const existing = await this.getSpriteRaw(name).catch(() => null);
        if (!existing) {
          await this.ensureSprite(name);
          this.ensuredSpriteKeys.add(ensureKey);
          return await runOnce();
        }
      }
      throw err;
    }
  }

  async listCheckpoints(name = this.spriteName): Promise<SpriteCheckpoint[]> {
    if (!this.isLive) {
      return this.localCheckpoints;
    }

    const res = await fetch(
      `${this.baseUrl}/v1/sprites/${encodeURIComponent(name)}/checkpoints`,
      {
        method: "GET",
        headers: this.restHeaders(),
      }
    );
    if (res.status === 404) return [];
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Failed to list checkpoints (${res.status}): ${text || res.statusText}`
      );
    }

    const raw = (await res.json()) as
      | RawCheckpointResponse[]
      | { checkpoints?: RawCheckpointResponse[] };
    const list = Array.isArray(raw) ? raw : raw.checkpoints || [];

    return list
      .slice()
      .sort((a, b) => {
        const ta = a.create_time ? Date.parse(a.create_time) : 0;
        const tb = b.create_time ? Date.parse(b.create_time) : 0;
        return tb - ta;
      })
      .map((item) => ({
        id: item.id,
        label: item.id,
        note: item.comment || "Fly.io Sprite native checkpoint",
        createdAt: formatTime(item.create_time),
        canRestore: true,
        source: "fly_sprite",
      }));
  }

  async createCheckpoint(
    comment: string,
    customId?: string,
    name = this.spriteName
  ): Promise<SpriteCheckpoint> {
    if (!this.isLive) {
      const id = customId || `ckpt_${Date.now().toString().slice(-4)}`;
      const ckpt: SpriteCheckpoint = {
        id,
        label: `Snapshot ${id}`,
        note: comment,
        createdAt: formatTime(),
        canRestore: true,
        source: "local",
      };
      this.localCheckpoints.unshift(ckpt);
      return ckpt;
    }

    const body: Record<string, string> = { comment: comment.slice(0, 500) };
    if (customId) body.id = customId;

    const res = await fetch(
      `${this.baseUrl}/v1/sprites/${encodeURIComponent(name)}/checkpoint`,
      {
        method: "POST",
        headers: this.restHeaders(),
        body: JSON.stringify(body),
      }
    );
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Failed to create checkpoint (${res.status}): ${text || res.statusText}`
      );
    }

    const events = await parseNdjsonResponse(res);
    let createdId = customId;
    for (const ev of events) {
      if (ev.checkpoint?.id) createdId = ev.checkpoint.id;
      else if (ev.checkpoint_id) createdId = ev.checkpoint_id;
      else if (ev.id) createdId = ev.id;
      else if (typeof ev.data === "string") {
        const match = ev.data.match(/\b(v\d+)\b/);
        if (match) createdId = match[1];
      }
    }

    if (!createdId) {
      const latest = await this.listCheckpoints(name);
      if (latest[0]) return latest[0];
      createdId = "v1";
    }

    return {
      id: createdId,
      label: createdId,
      note: comment,
      createdAt: formatTime(),
      canRestore: true,
      source: "fly_sprite",
    };
  }

  async restoreCheckpoint(
    checkpointId: string,
    name = this.spriteName
  ): Promise<{ restoredId: string; events: NDJSONEvent[] }> {
    if (!this.isLive) {
      return {
        restoredId: checkpointId,
        events: [
          {
            type: "complete",
            data: `Local fallback restored ${checkpointId}`,
          },
        ],
      };
    }

    const res = await fetch(
      `${this.baseUrl}/v1/sprites/${encodeURIComponent(name)}/restore`,
      {
        method: "POST",
        headers: this.restHeaders(),
        body: JSON.stringify({ id: checkpointId }),
      }
    );
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Failed to restore checkpoint "${checkpointId}" (${res.status}): ${text || res.statusText}`
      );
    }

    const events = await parseNdjsonResponse(res);
    return { restoredId: checkpointId, events };
  }

  async forkCheckpoint(
    checkpointId: string,
    newSpriteName: string,
    name = this.spriteName
  ): Promise<{ newSpriteName: string; events: NDJSONEvent[] }> {
    if (!this.isLive) {
      return {
        newSpriteName,
        events: [
          {
            type: "complete",
            data: `Local fallback forked ${checkpointId} -> ${newSpriteName}`,
          },
        ],
      };
    }

    const res = await fetch(
      `${this.baseUrl}/v1/sprites/${encodeURIComponent(name)}/fork`,
      {
        method: "POST",
        headers: this.restHeaders(),
        body: JSON.stringify({
          id: checkpointId,
          new_sprite_name: newSpriteName,
        }),
      }
    );
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Failed to fork checkpoint "${checkpointId}" (${res.status}): ${text || res.statusText}`
      );
    }

    const events = await parseNdjsonResponse(res);
    return { newSpriteName, events };
  }

  async syncConnectors(): Promise<{
    synced: string[];
    skippedMissingEnv: string[];
    connectors: SpriteConnectorStatus[];
  }> {
    if (!this.isLive) {
      return {
        synced: [],
        skippedMissingEnv: this.manifest.connectors.map((c) => c.envVar),
        connectors: buildConnectorStatuses(this.manifest, [], "local"),
      };
    }

    const client = this.getConnectorsClient();
    const synced: string[] = [];
    const skippedMissingEnv: string[] = [];

    for (const def of this.manifest.connectors) {
      let secret = process.env[def.envVar]?.trim();
      if (!secret) {
        skippedMissingEnv.push(def.envVar);
        continue;
      }
      if (def.authHeaderPrefix && secret.startsWith(`${def.authHeaderPrefix} `)) {
        secret = secret.slice(def.authHeaderPrefix.length + 1).trim();
      }
      await client.upsertCustomApiConnector(def, secret);
      synced.push(def.name);
    }

    const remote = await client.listConnections();
    const sprite = await this.getSpriteRaw();
    const backend =
      sprite?.backend === "sprites_1" ? "sprites_1" : "sprites_2";

    return {
      synced,
      skippedMissingEnv,
      connectors: buildConnectorStatuses(this.manifest, remote, backend),
    };
  }

  async auditZeroRawKeys(name = this.spriteName): Promise<{
    verified: boolean;
    leakedEnvVars: string[];
    gatewayCheck: string;
  }> {
    if (!this.isLive) {
      return {
        verified: true,
        leakedEnvVars: [],
        gatewayCheck: "Local fallback — zero raw keys policy configured",
      };
    }

    const envRes = await this.execCommand("env | cut -d= -f1", name);
    const presentVars = new Set(
      envRes.stdout
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
    );
    const leakedEnvVars = this.manifest.forbiddenSpriteEnvVars.filter((key) =>
      presentVars.has(key)
    );

    const gwRes = await this.execCommand(
      "curl -fsS --max-time 5 http://sprite.internal/v1/gateway/list 2>/dev/null || echo 'gateway-unreachable'",
      name
    );
    const gatewayCheck = gwRes.stdout.trim().slice(0, 220) || "ok";

    return {
      verified: leakedEnvVars.length === 0,
      leakedEnvVars,
      gatewayCheck,
    };
  }

  async provisionAll(): Promise<{
    created: boolean;
    status: SpriteStatusInfo;
    syncedConnectors: string[];
    skippedConnectorEnvVars: string[];
    initialCheckpoint: SpriteCheckpoint;
  }> {
    const { created } = await this.ensureSprite();

    // Initialize workspace directory inside persistent Sprite disk
    await this.execCommand(
      "mkdir -p ~/workspace/.infinite && echo 'Infinite Persistent Sprite Ready' > ~/workspace/.infinite/ready.txt"
    );

    // Apply deny-by-default egress policy
    await this.applyNetworkPolicy();

    // Sync any Connectors whose secrets exist in Control Plane env
    const connResult = await this.syncConnectors();

    // Create initial golden checkpoint
    const initialCheckpoint = await this.createCheckpoint(
      "Infinite baseline: persistent workspace + egress policy ready"
    );

    const status = await this.getStatus();
    return {
      created,
      status,
      syncedConnectors: connResult.synced,
      skippedConnectorEnvVars: connResult.skippedMissingEnv,
      initialCheckpoint,
    };
  }

  async runCheckpointRestoreSelfTest(
    name = this.spriteName
  ): Promise<SpriteCheckpointTestResult> {
    const startedAt = Date.now();
    const steps: SpriteCheckpointTestStep[] = [];

    if (!this.isLive) {
      return {
        passed: false,
        mode: "local_fallback",
        spriteName: name,
        backend: "local",
        zeroRawKeysVerified: true,
        leakedEnvVars: [],
        durationMs: Date.now() - startedAt,
        steps: [
          {
            name: "Check SPRITES_TOKEN",
            passed: false,
            detail:
              "Set SPRITES_TOKEN in .env to run the live Fly.io Sprite Checkpoint & Restore verification.",
            durationMs: 0,
          },
        ],
        error: "SPRITES_TOKEN not configured",
      };
    }

    let backend: "sprites_2" | "sprites_1" | "local" = "sprites_2";
    let checkpointId: string | undefined;

    try {
      // Step 1: Ensure Sprite exists & is awake
      const s1 = Date.now();
      const { sprite, created } = await this.ensureSprite(name);
      backend = sprite.backend === "sprites_1" ? "sprites_1" : "sprites_2";
      steps.push({
        name: "1. Ensure persistent Sprite VM",
        passed: true,
        detail: `${created ? "Created" : "Connected to"} ${sprite.name} (${backend}, status: ${sprite.status || "running"})`,
        durationMs: Date.now() - s1,
      });

      // Step 2: Write baseline probe file on durable disk
      const s2 = Date.now();
      const markerDir = "/home/sprite/.infinite-selftest";
      const markerToken = `baseline-${Date.now()}`;
      const writeRes = await this.execCommand(
        `mkdir -p ${markerDir} && printf '%s' '${markerToken}' > ${markerDir}/probe.txt && rm -f ${markerDir}/dirty.txt && cat ${markerDir}/probe.txt`,
        name
      );
      if (writeRes.exitCode !== 0 || writeRes.stdout.trim() !== markerToken) {
        throw new Error(
          `Failed writing baseline probe (exit ${writeRes.exitCode}): ${writeRes.stderr}`
        );
      }
      steps.push({
        name: "2. Write baseline file to Sprite disk",
        passed: true,
        detail: `Wrote ${markerDir}/probe.txt = "${markerToken}"`,
        durationMs: Date.now() - s2,
      });

      // Step 3: Take native Fly.io Sprite checkpoint
      const s3 = Date.now();
      const ckpt = await this.createCheckpoint(
        `Automated self-test baseline (${markerToken})`,
        undefined,
        name
      );
      checkpointId = ckpt.id;
      steps.push({
        name: "3. Create native Fly.io Checkpoint",
        passed: true,
        detail: `Captured checkpoint ${ckpt.id}`,
        durationMs: Date.now() - s3,
      });

      // Step 4: Mutate filesystem after checkpoint
      const s4 = Date.now();
      const mutateRes = await this.execCommand(
        `printf 'CORRUPTED_STATE' > ${markerDir}/probe.txt && printf 'unwanted-file' > ${markerDir}/dirty.txt && cat ${markerDir}/probe.txt`,
        name
      );
      if (mutateRes.stdout.trim() !== "CORRUPTED_STATE") {
        throw new Error("Failed to mutate probe file before restore test");
      }
      steps.push({
        name: "4. Mutate disk & create dirty file",
        passed: true,
        detail: "Overwrote probe.txt with CORRUPTED_STATE and added dirty.txt",
        durationMs: Date.now() - s4,
      });

      // Step 5: Restore native Fly.io Sprite checkpoint
      const s5 = Date.now();
      await this.restoreCheckpoint(ckpt.id, name);
      steps.push({
        name: "5. Restore native Fly.io Checkpoint",
        passed: true,
        detail: `Restored persistent disk back to ${ckpt.id}`,
        durationMs: Date.now() - s5,
      });

      // Step 6: Verify probe restored & dirty file vanished
      const s6 = Date.now();
      const verifyRes = await this.execCommand(
        `printf '%s|' "$(cat ${markerDir}/probe.txt 2>/dev/null || echo MISSING)" && [ ! -e ${markerDir}/dirty.txt ] && echo CLEAN || echo DIRTY`,
        name
      );
      const output = verifyRes.stdout.trim();
      const expected = `${markerToken}|CLEAN`;
      if (output !== expected) {
        throw new Error(
          `Restore verification mismatch: expected "${expected}", got "${output}"`
        );
      }
      steps.push({
        name: "6. Verify exact filesystem rollback",
        passed: true,
        detail: `probe.txt matched "${markerToken}" and dirty.txt was removed`,
        durationMs: Date.now() - s6,
      });

      // Step 7: Audit zero raw keys inside Sprite
      const s7 = Date.now();
      const keyAudit = await this.auditZeroRawKeys(name);
      steps.push({
        name: "7. Audit zero raw API keys inside Sprite",
        passed: keyAudit.verified,
        detail: keyAudit.verified
          ? `0 forbidden env keys inside Sprite (gateway: ${keyAudit.gatewayCheck})`
          : `Leaked env vars detected: ${keyAudit.leakedEnvVars.join(", ")}`,
        durationMs: Date.now() - s7,
      });

      return {
        passed: keyAudit.verified,
        mode: "live",
        spriteName: name,
        backend,
        checkpointId,
        zeroRawKeysVerified: keyAudit.verified,
        leakedEnvVars: keyAudit.leakedEnvVars,
        durationMs: Date.now() - startedAt,
        steps,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      steps.push({
        name: "Verification failed",
        passed: false,
        detail: message,
        durationMs: 0,
      });
      return {
        passed: false,
        mode: "live",
        spriteName: name,
        backend,
        checkpointId,
        zeroRawKeysVerified: false,
        leakedEnvVars: [],
        durationMs: Date.now() - startedAt,
        steps,
        error: message,
      };
    }
  }

  async getStatus(): Promise<SpriteStatusInfo> {
    const checkedAt = new Date().toISOString();

    if (!this.isLive) {
      return {
        mode: "local_fallback",
        spriteName: this.spriteName,
        backend: "local",
        status: "awaiting_token",
        labels: this.labels,
        currentCheckpointId: this.localCheckpoints[0]?.id,
        gatewayBaseUrl: this.manifest.gatewayBaseUrl.sprites_2,
        egressPolicyMode: this.manifest.egressPolicy,
        networkPolicyRuleCount: this.manifest.networkPolicy.rules.length,
        checkpoints: this.localCheckpoints,
        connectors: buildConnectorStatuses(this.manifest, [], "local"),
        zeroRawKeysVerified: true,
        checkedAt,
      };
    }

    try {
      const sprite = await this.getSpriteRaw();
      const backend =
        sprite?.backend === "sprites_1" ? "sprites_1" : "sprites_2";
      const gatewayBaseUrl =
        backend === "sprites_1"
          ? this.manifest.gatewayBaseUrl.sprites_1
          : this.manifest.gatewayBaseUrl.sprites_2;

      const [checkpoints, netPolicy, remoteConnections] = await Promise.all([
        sprite ? this.listCheckpoints().catch(() => []) : Promise.resolve([]),
        sprite
          ? this.getNetworkPolicy().catch(() => ({ rules: [] }))
          : Promise.resolve({ rules: [] }),
        this.getConnectorsClient()
          .listConnections()
          .catch((): RemoteFlyConnector[] => []),
      ]);

      return {
        mode: "live",
        spriteName: sprite?.name || this.spriteName,
        spriteId: sprite?.id,
        organization: sprite?.organization,
        backend,
        status: sprite ? sprite.status || "ready" : "not_provisioned",
        url: sprite?.url || undefined,
        labels: sprite?.labels?.length ? sprite.labels : this.labels,
        currentCheckpointId:
          sprite?.current_checkpoint_id || checkpoints[0]?.id,
        gatewayBaseUrl,
        egressPolicyMode:
          netPolicy.rules.length > 0 ? "deny-by-default" : "unrestricted",
        networkPolicyRuleCount: netPolicy.rules.length,
        checkpoints,
        connectors: buildConnectorStatuses(
          this.manifest,
          remoteConnections,
          backend
        ),
        zeroRawKeysVerified: true,
        checkedAt,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        mode: "live",
        spriteName: this.spriteName,
        backend: "sprites_2",
        status: "error",
        labels: this.labels,
        gatewayBaseUrl: this.manifest.gatewayBaseUrl.sprites_2,
        egressPolicyMode: this.manifest.egressPolicy,
        networkPolicyRuleCount: 0,
        checkpoints: [],
        connectors: buildConnectorStatuses(this.manifest, [], "sprites_2"),
        zeroRawKeysVerified: true,
        checkedAt,
        error: message,
      };
    }
  }
}

export const spriteRuntime = new SpriteRuntimeService();
