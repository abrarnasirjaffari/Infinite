import type { SpriteConnectorStatus } from "@infinite/shared";
import { getCurrentUserScope } from "../workers/modelConfig.js";
import { spriteRuntime } from "./service.js";

const CONNECTOR_CACHE_TTL_MS = 30_000;
const cachedConnectorsByScope = new Map<
  string,
  { items: SpriteConnectorStatus[]; expiresAt: number }
>();

/**
 * Returns all currently connected Fly.io Sprite Connectors (managed OAuth like GitHub/Box
 * plus custom API connectors like Gemini, Fly Deploy, Pinecone, Deepgram).
 * Scoped per-tenant and per-Sprite so newly onboarded users never share cache entries.
 */
export async function listConnectedSpriteConnectors(
  forceRefresh = false
): Promise<SpriteConnectorStatus[]> {
  if (!spriteRuntime.isLive) return [];
  const cacheKey = `${getCurrentUserScope()}:${spriteRuntime.spriteName}`;
  const cached = cachedConnectorsByScope.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }
  try {
    const status = await spriteRuntime.getStatus();
    const connected = (status.connectors || []).filter(
      (c) => c.status === "connected"
    );
    if (connected.length > 0) {
      cachedConnectorsByScope.set(cacheKey, {
        items: connected,
        expiresAt: Date.now() + CONNECTOR_CACHE_TTL_MS,
      });
    } else {
      cachedConnectorsByScope.delete(cacheKey);
    }
    return connected;
  } catch {
    return cached?.items || [];
  }
}

export async function findConnectedSpriteConnector(
  providerOrName: string,
  forceRefresh = false
): Promise<SpriteConnectorStatus | null> {
  const needle = providerOrName.trim().toLowerCase();
  if (!needle) return null;
  const connectors = await listConnectedSpriteConnectors(forceRefresh);

  // 1. Prefer exact managed provider match (e.g. "github", "box")
  const exactProvider = connectors.find(
    (c) => c.provider.toLowerCase() === needle
  );
  if (exactProvider) return exactProvider;

  // 2. Fallback to display name match
  return (
    connectors.find((c) => c.name.toLowerCase().includes(needle)) || null
  );
}

export interface SpriteConnectorCallResult {
  ok: boolean;
  status: number;
  connector?: SpriteConnectorStatus;
  headers: Record<string, string>;
  json?: unknown;
  text: string;
  error?: string;
}

/**
 * Executes an authenticated HTTP API call INSIDE the Fly.io Sprite through the
 * zero-key Sprites Connector Gateway (`http://sprite.internal/v1/gateway/...`).
 * Zero raw tokens ever exist inside the Sprite or in shell arguments.
 */
export async function callSpriteConnector(input: {
  providerOrName: string;
  path: string;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  forceRefresh?: boolean;
}): Promise<SpriteConnectorCallResult> {
  if (!spriteRuntime.isLive) {
    return {
      ok: false,
      status: 0,
      headers: {},
      text: "",
      error: "Live Fly.io Sprite is not connected.",
    };
  }

  const connector = await findConnectedSpriteConnector(
    input.providerOrName,
    Boolean(input.forceRefresh)
  );
  if (!connector) {
    return {
      ok: false,
      status: 404,
      headers: {},
      text: "",
      error: `No connected Sprite connector found for "${input.providerOrName}".`,
    };
  }

  const cleanPath = input.path.startsWith("/") ? input.path : `/${input.path}`;
  const targetUrl = `${connector.gatewayUrl.replace(/\/+$/, "")}${cleanPath}`;
  const reqPayload = {
    url: targetUrl,
    method: input.method || "GET",
    headers: input.headers || {},
    body: input.body,
  };
  const reqB64 = Buffer.from(JSON.stringify(reqPayload), "utf8").toString(
    "base64"
  );

  const script = `
const cfg = JSON.parse(Buffer.from(process.argv[1], 'base64').toString('utf8'));
(async () => {
  try {
    const headers = Object.assign({}, cfg.headers || {});
    let body;
    if (cfg.body !== undefined) {
      if (typeof cfg.body === 'string') {
        body = cfg.body;
      } else {
        body = JSON.stringify(cfg.body);
        if (!headers['Content-Type'] && !headers['content-type']) {
          headers['Content-Type'] = 'application/json';
        }
      }
    }
    if (!headers['User-Agent'] && !headers['user-agent']) {
      headers['User-Agent'] = 'Infinite-Sprite-Agent/1.0';
    }
    const res = await fetch(cfg.url, {
      method: cfg.method || 'GET',
      headers,
      body,
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    const interestingHeaders = {};
    for (const [k, v] of res.headers.entries()) {
      const lk = k.toLowerCase();
      if (
        lk === 'content-type' ||
        lk === 'x-oauth-scopes' ||
        lk === 'x-accepted-oauth-scopes' ||
        lk === 'x-ratelimit-remaining' ||
        lk === 'location'
      ) {
        interestingHeaders[lk] = v;
      }
    }
    console.log(JSON.stringify({
      ok: res.ok,
      status: res.status,
      headers: interestingHeaders,
      text: text.slice(0, 12000),
    }));
  } catch (err) {
    console.log(JSON.stringify({
      ok: false,
      status: 0,
      headers: {},
      text: '',
      error: err && err.message ? err.message : String(err),
    }));
  }
})();
`;
  const scriptB64 = Buffer.from(script, "utf8").toString("base64");

  try {
    const execRes = await spriteRuntime.execCommand(
      `node -e "$(printf '%s' '${scriptB64}' | base64 -d)" '${reqB64}'`
    );
    const rawLine = (execRes.stdout || "")
      .trim()
      .split(/\r?\n/)
      .reverse()
      .find((l) => l.trim().startsWith("{"));
    if (!rawLine) {
      return {
        ok: false,
        status: 0,
        connector,
        headers: {},
        text: execRes.stderr || execRes.stdout || "",
        error: "Sprite connector call returned no JSON output.",
      };
    }
    const parsed = JSON.parse(rawLine) as {
      ok: boolean;
      status: number;
      headers?: Record<string, string>;
      text?: string;
      error?: string;
    };
    let json: unknown;
    try {
      if (parsed.text) json = JSON.parse(parsed.text);
    } catch {
      json = undefined;
    }
    return {
      ok: Boolean(parsed.ok),
      status: Number(parsed.status || 0),
      connector,
      headers: parsed.headers || {},
      json,
      text: parsed.text || "",
      error: parsed.error,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      connector,
      headers: {},
      text: "",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Formats all connected Fly.io Sprite Connectors into a concise context block
 * so Infinite's Chat Brain AND Sprite CLI Workers automatically know every
 * connected service and how to call it with zero raw keys.
 */
export function buildConnectorsPromptContext(
  connectors: SpriteConnectorStatus[],
  mode: "chat" | "worker"
): string {
  if (!connectors || connectors.length === 0) {
    return "";
  }

  const lines = connectors.map((c) => {
    const policy = c.allowedEndpoints?.length
      ? `allowed: ${c.allowedEndpoints.join(", ")}`
      : "full provider API";
    const approval = c.requiresApproval ? "Approval Firewall gated" : "auto-allowed";
    return `- ${c.name} (provider: ${c.provider}) | gateway: ${c.gatewayUrl} | ${policy} | ${approval}`;
  });

  if (mode === "chat") {
    return [
      `CONNECTED FLY.IO SPRITE CONNECTORS ON ${spriteRuntime.spriteName} (zero raw keys in VM; all usable directly via Sprite gateway):`,
      ...lines,
    ].join("\n");
  }

  const githubConn = connectors.find((c) => c.provider.toLowerCase() === "github");
  const boxConn = connectors.find((c) => c.provider.toLowerCase() === "box");
  const examples: string[] = [];
  if (githubConn) {
    examples.push(
      `GitHub API (zero-key): curl -sS "${githubConn.gatewayUrl}/user" | create repo: curl -sS -X POST "${githubConn.gatewayUrl}/user/repos" -H "Content-Type: application/json" -d '{"name":"my-repo","private":false}'`
    );
  }
  if (boxConn) {
    examples.push(
      `Box API (zero-key, auto-refreshed OAuth): curl -sS "${boxConn.gatewayUrl}/2.0/users/me"`
    );
  }

  return [
    `LIVE ZERO-KEY SPRITE CONNECTORS AVAILABLE INSIDE THIS SPRITE (never ask for raw API keys — call these gateway URLs directly):`,
    ...lines,
    ...(examples.length > 0 ? ["Quick examples:", ...examples] : []),
  ].join("\n");
}
