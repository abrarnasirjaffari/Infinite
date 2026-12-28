import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { SpriteConnectorStatus } from "@infinite/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MANIFEST_PATH = path.resolve(
  __dirname,
  "../../../../sprite/connectors.json"
);

export interface ConnectorAccessPolicy {
  sprite_labels?: string[];
  name_prefix?: string;
  allow_all?: boolean;
  allowed_endpoints?: string[];
  blocked_endpoints?: string[];
}

export interface ManifestConnectorDef {
  name: string;
  displayName: string;
  provider: string;
  baseApiUrl: string;
  authMethod: "header" | "url_path" | "query_param" | "custom_header";
  authHeaderPrefix?: string;
  authCustomHeaderName?: string;
  authQueryParamName?: string;
  authUrlPathTemplate?: string;
  envVar: string;
  testPath?: string;
  scope: string;
  requiresApproval: boolean;
  autoSnapshotBeforeCall: boolean;
  accessPolicy: ConnectorAccessPolicy;
}

export interface SpriteNetworkPolicyRule {
  include?: string;
  domain?: string;
  action?: "allow" | "deny";
  methods?: string[];
  paths?: string[];
}

export interface SpriteManifest {
  sprite: string;
  apiVersion: string;
  labels: string[];
  egressPolicy: "deny-by-default" | "unrestricted";
  credentialsLocation: string;
  gatewayBaseUrl: {
    sprites_2: string;
    sprites_1: string;
  };
  networkPolicy: {
    rules: SpriteNetworkPolicyRule[];
  };
  forbiddenSpriteEnvVars: string[];
  connectors: ManifestConnectorDef[];
}

export interface RemoteFlyConnector {
  id: string;
  name?: string;
  provider?: string;
  provider_account_id?: string;
  provider_account_name?: string;
  base_api_url?: string;
  description?: string;
  provider_info?: {
    base_api_url?: string;
    description?: string;
    auth_method?: string;
    auth_header_prefix?: string;
    auth_custom_header_name?: string;
    test_url?: string;
  };
  access_policy?: ConnectorAccessPolicy;
  sprite_count?: number;
  created_at?: string;
  inserted_at?: string;
}

export function loadSpriteManifest(
  manifestPath = DEFAULT_MANIFEST_PATH
): SpriteManifest {
  const raw = fs.readFileSync(manifestPath, "utf8");
  return JSON.parse(raw) as SpriteManifest;
}

export class FlyConnectorsClient {
  readonly baseUrl: string;
  readonly token: string;
  readonly apiVersion: string;

  constructor(options: {
    token: string;
    baseUrl?: string;
    apiVersion?: string;
  }) {
    this.token = options.token;
    this.baseUrl = (options.baseUrl || "https://api.sprites.dev").replace(
      /\/+$/,
      ""
    );
    this.apiVersion = options.apiVersion || "2026-12-01";
  }

  private headers(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.token}`,
      "Content-Type": "application/json",
      "Sprites-Api-Version": this.apiVersion,
    };
  }

  async listConnections(): Promise<RemoteFlyConnector[]> {
    const res = await fetch(`${this.baseUrl}/v1/oauth/connections`, {
      method: "GET",
      headers: this.headers(),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Fly Connectors list failed (${res.status}): ${text || res.statusText}`
      );
    }
    const json = (await res.json()) as
      | RemoteFlyConnector[]
      | { connections?: RemoteFlyConnector[]; data?: RemoteFlyConnector[] };
    if (Array.isArray(json)) return json;
    if (Array.isArray(json.connections)) return json.connections;
    if (Array.isArray(json.data)) return json.data;
    return [];
  }

  async upsertCustomApiConnector(
    def: ManifestConnectorDef,
    accessToken: string
  ): Promise<RemoteFlyConnector> {
    const payload: Record<string, unknown> = {
      name: def.name,
      base_api_url: def.baseApiUrl,
      access_token: accessToken,
      auth_method: def.authMethod,
      description: `${def.displayName} — ${def.scope}`,
      access_policy: def.accessPolicy,
    };

    if (def.authMethod === "header" && def.authHeaderPrefix) {
      payload.auth_header_prefix = def.authHeaderPrefix;
    }
    if (def.authMethod === "custom_header" && def.authCustomHeaderName) {
      payload.auth_custom_header_name = def.authCustomHeaderName;
    }
    if (def.authMethod === "query_param" && def.authQueryParamName) {
      payload.auth_query_param_name = def.authQueryParamName;
    }
    if (def.authMethod === "url_path" && def.authUrlPathTemplate) {
      payload.auth_url_path_template = def.authUrlPathTemplate;
    }
    if (def.testPath) {
      payload.test_url = `${def.baseApiUrl.replace(/\/+$/, "")}${def.testPath}`;
    }

    const res = await fetch(`${this.baseUrl}/v1/oauth/connections/custom_api`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Failed to register connector "${def.name}" (${res.status}): ${text || res.statusText}`
      );
    }

    const saved = (await res.json()) as RemoteFlyConnector & {
      connection?: RemoteFlyConnector;
    };
    const conn = saved.connection ?? saved;
    if (conn.id && def.accessPolicy) {
      await this.updateAccessPolicy(conn.id, def.accessPolicy);
    }
    return conn;
  }

  async updateAccessPolicy(
    connectionId: string,
    accessPolicy: ConnectorAccessPolicy
  ): Promise<void> {
    const res = await fetch(
      `${this.baseUrl}/v1/oauth/connections/${encodeURIComponent(connectionId)}`,
      {
        method: "PUT",
        headers: this.headers(),
        body: JSON.stringify({ access_policy: accessPolicy }),
      }
    );
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Failed to update policy for "${connectionId}" (${res.status}): ${text || res.statusText}`
      );
    }
  }

  async deleteConnection(connectionId: string): Promise<void> {
    const res = await fetch(
      `${this.baseUrl}/v1/oauth/connections/${encodeURIComponent(connectionId)}`,
      {
        method: "DELETE",
        headers: this.headers(),
      }
    );
    if (!res.ok && res.status !== 404) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Failed to revoke connector "${connectionId}" (${res.status}): ${text || res.statusText}`
      );
    }
  }
}

export function buildConnectorStatuses(
  manifest: SpriteManifest,
  remoteConnections: RemoteFlyConnector[],
  backend: "sprites_2" | "sprites_1" | "local"
): SpriteConnectorStatus[] {
  const gatewayBase =
    backend === "sprites_1"
      ? manifest.gatewayBaseUrl.sprites_1
      : manifest.gatewayBaseUrl.sprites_2;

  const byName = new Map<string, RemoteFlyConnector>();
  for (const conn of remoteConnections) {
    const resolvedName =
      conn.provider_account_name || conn.provider_account_id || conn.name;
    if (resolvedName) byName.set(resolvedName.toLowerCase(), conn);
    if (
      conn.provider &&
      conn.provider !== "custom_api" &&
      !byName.has(conn.provider.toLowerCase())
    ) {
      byName.set(conn.provider.toLowerCase(), conn);
    }
  }

  const mapped: SpriteConnectorStatus[] = manifest.connectors.map((def) => {
    const remote = byName.get(def.name.toLowerCase());
    const hasEnvSecret = Boolean(process.env[def.envVar]?.trim());
    const connectionId = remote?.id || `<pending:${def.name}>`;
    const providerSegment = remote?.provider || def.provider;

    return {
      id: remote?.id,
      name: def.displayName,
      provider: providerSegment,
      baseApiUrl: remote?.provider_info?.base_api_url || def.baseApiUrl,
      gatewayUrl: `${gatewayBase}/${providerSegment}/${connectionId}`,
      scope: def.scope,
      requiresApproval: def.requiresApproval,
      autoSnapshotBeforeCall: def.autoSnapshotBeforeCall,
      keysOutsideSprite: true,
      status: remote
        ? "connected"
        : hasEnvSecret
          ? "unregistered"
          : "configured_needs_secret",
      allowedEndpoints: def.accessPolicy.allowed_endpoints,
      blockedEndpoints: def.accessPolicy.blocked_endpoints,
    };
  });

  // Include any dashboard-authorized OAuth / managed connectors (e.g. GitHub, OpenRouter, Fly)
  const manifestNames = new Set(
    manifest.connectors.map((c) => c.name.toLowerCase())
  );
  for (const conn of remoteConnections) {
    const resolvedName =
      conn.provider_account_name ||
      conn.provider_account_id ||
      conn.name ||
      conn.provider ||
      conn.id;
    const nameKey = resolvedName.toLowerCase();
    if (manifestNames.has(nameKey)) continue;
    const providerSegment = conn.provider || "custom_api";
    mapped.push({
      id: conn.id,
      name: resolvedName,
      provider: providerSegment,
      baseApiUrl:
        conn.provider_info?.base_api_url ||
        conn.base_api_url ||
        `provider://${providerSegment}`,
      gatewayUrl: `${gatewayBase}/${providerSegment}/${conn.id}`,
      scope:
        conn.provider_info?.description ||
        conn.description ||
        "Dashboard-authorized Sprites Connector",
      requiresApproval: providerSegment === "fly" || providerSegment === "github",
      autoSnapshotBeforeCall:
        providerSegment === "fly" || providerSegment === "github",
      keysOutsideSprite: true,
      status: "connected",
      allowedEndpoints: conn.access_policy?.allowed_endpoints,
      blockedEndpoints: conn.access_policy?.blocked_endpoints,
    });
  }

  return mapped;
}
