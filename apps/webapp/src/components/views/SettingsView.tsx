"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import type {
  AgentIdentityId,
  AgentProfile,
  BoxVaultStatus,
  ChannelPlatform,
  ChannelStatusSummary,
  DedicatedAgentIdentity,
  PermissionMode,
  ScopedPermissionRule,
  SpriteCheckpointTestResult,
  SpriteStatusInfo,
  WorkerCliEngine,
  WorkerRuntimeStatus,
  WorkOSAuthSession,
} from "@infinite/shared";
import type { DesktopRuntimeInfo } from "@/lib/desktopBridge";
import { AppLogoOrb } from "../AppLogoOrb";
import { BoxTokenHealthBar } from "../BoxTokenHealthBar";

interface SettingsViewProps {
  profile: AgentProfile;
  spriteStatus: SpriteStatusInfo | null;
  boxStatus?: BoxVaultStatus | null;
  onRefreshBoxToken?: (payload: {
    token?: string;
    mode?: "developer_token" | "ccg_refresh";
    persistEnv?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  workerStatus?: WorkerRuntimeStatus | null;
  authSession: WorkOSAuthSession | null;
  agentIdentity: DedicatedAgentIdentity | null;
  channelStatus: ChannelStatusSummary | null;
  desktopRuntime: DesktopRuntimeInfo | null;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onUpdateEnabledEngines?: (engines: WorkerCliEngine[]) => Promise<void>;
  onUpdateProfile: (next: AgentProfile) => void;
  onSyncConnectors: () => Promise<void>;
  onTestCheckpointRestore: () => Promise<SpriteCheckpointTestResult | null>;
  onWorkOSLogin: () => Promise<void>;
  onWorkOSLogout: () => Promise<void>;
  onChangePermission: (
    permissionId: string,
    mode: PermissionMode
  ) => Promise<void>;
  onUpdateAgentIdentity: (
    id: AgentIdentityId,
    patch: {
      handle?: string;
      mode?: PermissionMode;
      status?: "connected" | "paused" | "setup_required";
      filterOtpEmails?: boolean;
    }
  ) => Promise<void>;
  onRevokeAgentIdentity: (id: AgentIdentityId) => Promise<void>;
  onTestOtpFilter: () => Promise<void>;
  onMintGithubToken: () => Promise<void>;
  onQueueXPost: () => Promise<void>;
  onToggleChannel: (
    channel: ChannelPlatform,
    enabled: boolean
  ) => Promise<void>;
  onCreatePairingCode: (channel: ChannelPlatform) => Promise<void>;
  onClaimPairingCode: (input: {
    channel: ChannelPlatform;
    code: string;
    chatId: string;
    label?: string;
  }) => Promise<void>;
  onUnpairChannelTarget: (targetId: string) => Promise<void>;
  onTestChannelDispatch: () => Promise<void>;
  onTestDesktopAlert: () => Promise<void>;
}

const FALLBACK_SETTINGS_PERMISSIONS: ScopedPermissionRule[] = [
  {
    id: "perm_sprite_edit",
    tool: "sprite.read_edit",
    label: "Read & edit code on Sprite",
    description: "Safe workspace edits inside the isolated Fly.io Sprite sandbox.",
    mode: "allowed",
    risk: "low",
    requiresRole: "operator",
  },
  {
    id: "perm_github_pr",
    tool: "github.draft_pr",
    label: "Open Draft PR as infinite[bot]",
    description: "1-hour repo-scoped bot token; self-merge is always blocked.",
    mode: "allowed",
    risk: "medium",
    requiresRole: "operator",
  },
  {
    id: "perm_fly_deploy",
    tool: "fly.deploy",
    label: "Publish live to Fly.io",
    description: "Snapshots Sprite first and requires Approval Firewall sign-off.",
    mode: "ask_first",
    risk: "high",
    requiresRole: "owner",
  },
  {
    id: "perm_email_send",
    tool: "email.send",
    label: "Send outbound email (AgentMail)",
    description: "Reading mail is allowed (OTPs hidden); sending pauses for approval.",
    mode: "ask_first",
    risk: "high",
    requiresRole: "owner",
  },
  {
    id: "perm_social_post",
    tool: "social.post_x",
    label: "Post to X / social handle",
    description: "CMO drafts freely; Approval Firewall shows exact post preview first.",
    mode: "ask_first",
    risk: "high",
    requiresRole: "owner",
  },
  {
    id: "perm_billing_spend",
    tool: "billing.spend",
    label: "Spend above soft warning (80%)",
    description: "Alerts at 80% budget and hard-stops execution at 100% cap.",
    mode: "ask_first",
    risk: "high",
    requiresRole: "owner",
  },
  {
    id: "perm_destructive",
    tool: "destructive.delete",
    label: "Delete repos, branches, or prod data",
    description: "Blocked by default — agent cannot perform destructive deletes.",
    mode: "off",
    risk: "high",
    requiresRole: "owner",
  },
];

const MODE_LABELS: Array<{ value: PermissionMode; label: string }> = [
  { value: "allowed", label: "Allowed" },
  { value: "ask_first", label: "Ask first" },
  { value: "off", label: "Off" },
];

export function SettingsView({
  profile,
  spriteStatus,
  boxStatus = null,
  onRefreshBoxToken,
  workerStatus = null,
  authSession,
  agentIdentity,
  channelStatus,
  desktopRuntime,
  theme,
  onToggleTheme,
  onUpdateEnabledEngines,
  onUpdateProfile,
  onSyncConnectors,
  onTestCheckpointRestore,
  onWorkOSLogin,
  onWorkOSLogout,
  onChangePermission,
  onUpdateAgentIdentity,
  onRevokeAgentIdentity,
  onTestOtpFilter,
  onMintGithubToken,
  onQueueXPost,
  onToggleChannel,
  onCreatePairingCode,
  onClaimPairingCode,
  onUnpairChannelTarget,
  onTestChannelDispatch,
  onTestDesktopAlert,
}: SettingsViewProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);
  const [domain, setDomain] = useState(profile.domain);
  const [syncing, setSyncing] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] =
    useState<SpriteCheckpointTestResult | null>(null);
  const [editingIdentityId, setEditingIdentityId] =
    useState<AgentIdentityId | null>(null);
  const [identityDraftHandle, setIdentityDraftHandle] = useState("");
  const [settingsTab, setSettingsTab] = useState<
    "all" | "identity" | "platforms" | "channels_sprite" | "fly_connectors"
  >("all");

  const [channels, setChannels] = useState([
    {
      id: "telegram",
      title: "Telegram",
      sub: `${profile.channels.telegram.handle} · 1-tap approvals`,
      enabled: profile.channels.telegram.connected,
    },
    {
      id: "slack",
      title: "Slack",
      sub: `${profile.channels.slack.channel} · Updates & approvals`,
      enabled: profile.channels.slack.connected,
    },
    {
      id: "desktop",
      title: "Desktop App Tray",
      sub: "Native macOS / Windows alerts",
      enabled: profile.channels.desktopTray.connected,
    },
    {
      id: "deepgram",
      title: "Deepgram Voice",
      sub: "Speak goals & voice approve",
      enabled: true,
    },
  ]);

  const fallbackConnectors = [
    {
      name: "Fly.io Deploy",
      status: "Requires approval",
      tone: "blue" as const,
    },
    {
      name: "Box Proof Vault",
      status: "Write receipts",
      tone: "green" as const,
    },
    {
      name: "Pinecone Memory",
      status: "48h task recall",
      tone: "green" as const,
    },
    {
      name: "WorkOS Identity",
      status: "Scoped permissions",
      tone: "green" as const,
    },
  ];

  function toggleChannel(id: string) {
    setChannels((prev) =>
      prev.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c))
    );
  }

  function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    onUpdateProfile({
      ...profile,
      name: name.trim() || profile.name,
      email: email.trim() || profile.email,
      domain: domain.trim() || profile.domain,
    });
    setEditing(false);
  }

  const signedInUser = authSession?.user;
  const workosLive = authSession?.mode === "workos_live";
  const isRbacLocked = Boolean(
    authSession?.workosConfigured && !authSession.authenticated
  );

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col gap-[24px] overflow-y-auto bg-[var(--bg-app)] px-4 py-5 sm:gap-[28px] sm:px-6 sm:py-8 lg:px-[120px] lg:py-[44px]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
            Settings
          </h1>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[16px] py-[8px] text-[13px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
        >
          Appearance: {theme === "light" ? "Light" : "Dark"}
        </button>
      </div>

      {/* Responsive Sub-Tabs for Cleaner Settings Density */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5"
      >
        {(
          [
            { id: "all", label: "All Settings" },
            { id: "identity", label: "Identity & Security" },
            { id: "platforms", label: "Default Platforms" },
            { id: "channels_sprite", label: "Box, Sprite & Channels" },
            { id: "fly_connectors", label: "Fly.io Connectors & Plugins" },
          ] as const
        ).map((tab) => {
          const active = settingsTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSettingsTab(tab.id)}
              className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                active
                  ? "bg-[var(--accent-blue)] text-white"
                  : "text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Dedicated Fly.io Connectors, Plugins & Services Page */}
      {settingsTab === "fly_connectors" && (
        <div className="flex flex-col gap-[20px]">
          <div className="flex flex-col gap-[16px] rounded-[22px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[24px]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[18px] font-semibold text-[var(--ink-primary)]">
                    Fly.io Sprite Connectors &amp; Plugins
                  </h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${
                      spriteStatus?.mode === "live"
                        ? "bg-[var(--accent-green)]/15 text-[var(--accent-green)]"
                        : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    {spriteStatus?.mode === "live"
                      ? `Connected · ${spriteStatus.spriteName}`
                      : "Awaiting SPRITES_TOKEN"}
                  </span>
                </div>
                <p className="mt-1 text-[13px] text-[var(--ink-secondary)]">
                  Manage zero-key Fly.io Sprites Connectors and attach additional
                  Fly.io OAuth plugins or extensions directly to your connected
                  Sprite. Raw credentials never enter the VM.
                </p>
                {spriteStatus?.gatewayBaseUrl && (
                  <p className="mt-1.5 font-mono text-[11.5px] text-[var(--ink-tertiary)]">
                    Gateway: {spriteStatus.gatewayBaseUrl} ·{" "}
                    {spriteStatus.zeroRawKeysVerified
                      ? "0 raw keys verified"
                      : "Zero-key proxy"}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={syncing}
                  onClick={async () => {
                    setSyncing(true);
                    try {
                      await onSyncConnectors();
                    } finally {
                      setSyncing(false);
                    }
                  }}
                  className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-[16px] py-[8px] text-[12.5px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)] disabled:opacity-60"
                >
                  {syncing ? "Syncing..." : "Sync & Refresh Connectors"}
                </button>
                <a
                  href="https://sprites.dev/account"
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-[14px] py-[8px] text-[12.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
                >
                  Open Fly.io Account ↗
                </a>
              </div>
            </div>

            <div className="flex flex-col divide-y divide-[var(--border-subtle)] rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-app)] px-4">
              {(spriteStatus?.connectors?.length
                ? spriteStatus.connectors
                : fallbackConnectors.map((c) => ({
                    name: c.name,
                    provider: "custom_api",
                    scope: c.status,
                    gatewayUrl: "http://sprite.internal/v1/gateway",
                    requiresApproval: c.tone === "blue",
                    status: "configured_needs_secret" as const,
                  }))
              ).map((conn) => (
                <div
                  key={conn.name}
                  className="flex flex-wrap items-center justify-between gap-3 py-[14px]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                        {conn.name}
                      </span>
                      {"provider" in conn && conn.provider && (
                        <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--ink-secondary)]">
                          {conn.provider}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[12.5px] text-[var(--ink-secondary)]">
                      {conn.scope}
                    </div>
                    {"gatewayUrl" in conn && conn.gatewayUrl && (
                      <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--ink-tertiary)]">
                        {conn.gatewayUrl}
                      </div>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold ${
                      conn.status === "connected"
                        ? "bg-[var(--accent-green)]/15 text-[var(--accent-green)]"
                        : conn.requiresApproval
                          ? "bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]"
                          : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    {conn.status === "connected"
                      ? "Connected (0 keys in VM)"
                      : conn.requiresApproval
                        ? "Approval gated"
                        : "Ready for key"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-[14px] rounded-[22px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[24px]">
            <div>
              <h3 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                Fly.io Services, Extensions &amp; Plugins
              </h3>
              <p className="mt-0.5 text-[12.5px] text-[var(--ink-secondary)]">
                Attach more Fly.io services to your account — any new OAuth
                connector you authorize on Fly.io syncs straight into your Sprite.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                {
                  title: "Sprites OAuth Connectors",
                  badge: "Zero-Key",
                  desc: "Connect GitHub, OpenRouter, Slack, or custom APIs via Fly.io's zero-key gateway.",
                  href: "https://sprites.dev/account",
                  cta: "Manage Connectors ↗",
                },
                {
                  title: "Fly.io Extensions & Plugins",
                  badge: "Add-ons",
                  desc: "Provision managed Postgres, Upstash Redis, Tigris storage, Supabase, or Sentry.",
                  href: "https://fly.io/docs/reference/extensions/",
                  cta: "Browse Extensions ↗",
                },
                {
                  title: "Fly.io Dashboard & Machines",
                  badge: "Infrastructure",
                  desc: "Inspect Sprites, regions, persistent volumes, and monthly free-plan usage.",
                  href: "https://fly.io/dashboard",
                  cta: "Open Dashboard ↗",
                },
                {
                  title: "Sprites Docs & Egress Policies",
                  badge: "Docs",
                  desc: "Configure network allowlists, checkpoints, and custom Sprite HTTPS services.",
                  href: "https://sprites.dev/docs",
                  cta: "Read Docs ↗",
                },
              ].map((svc) => (
                <a
                  key={svc.title}
                  href={svc.href}
                  target="_blank"
                  rel="noreferrer"
                  className="flex flex-col justify-between gap-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4 transition-colors hover:border-[var(--border-card)] hover:bg-[var(--bg-subtle)]"
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                        {svc.title}
                      </span>
                      <span className="rounded-full bg-[var(--bg-card)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--ink-secondary)]">
                        {svc.badge}
                      </span>
                    </div>
                    <p className="text-[12.5px] leading-[1.5] text-[var(--ink-secondary)]">
                      {svc.desc}
                    </p>
                  </div>
                  <span className="text-[12.5px] font-medium text-[var(--accent-blue)]">
                    {svc.cta}
                  </span>
                </a>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* WorkOS Identity & Profile Card */}
      {(settingsTab === "all" || settingsTab === "identity") && (
      <div className="flex flex-col gap-4 rounded-[22px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[22px]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-[16px]">
            <AppLogoOrb size={52} />
            <div className="flex flex-col gap-[3px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[18px] font-semibold text-[var(--ink-primary)]">
                  {signedInUser
                    ? `${signedInUser.firstName}${signedInUser.lastName ? " " + signedInUser.lastName : ""}`
                    : profile.name}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    workosLive && authSession?.authenticated
                      ? "bg-[var(--accent-green)]/15 text-[var(--accent-green)]"
                      : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                  }`}
                >
                  {workosLive && authSession?.authenticated
                    ? `WorkOS · ${signedInUser?.role || "owner"}`
                    : workosLive
                      ? "WorkOS Sign-in Required"
                      : "WorkOS AuthKit Ready"}
                </span>
              </div>
              <span className="text-[13.5px] text-[var(--ink-secondary)]">
                {signedInUser?.email || profile.email} · {profile.domain} ·
                Scoped identity via WorkOS
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {workosLive && authSession?.authenticated ? (
              <button
                type="button"
                onClick={onWorkOSLogout}
                className="cursor-pointer rounded-full bg-[var(--bg-subtle)] px-[16px] py-[9px] text-[13px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
              >
                Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={onWorkOSLogin}
                className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-[16px] py-[9px] text-[13px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
              >
                Sign in with WorkOS
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="cursor-pointer rounded-full bg-[var(--bg-subtle)] px-[16px] py-[9px] text-[13px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
            >
              {editing ? "Cancel" : "Edit profile"}
            </button>
          </div>
        </div>

        {editing && (
          <form
            onSubmit={handleSaveProfile}
            className="grid grid-cols-1 gap-3 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-3"
          >
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Agent name"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-2 text-[13.5px] text-[var(--ink-primary)] focus:border-[var(--accent-blue)] focus:outline-none"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Agent email"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-2 text-[13.5px] text-[var(--ink-primary)] focus:border-[var(--accent-blue)] focus:outline-none"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="Domain"
                className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-2 text-[13.5px] text-[var(--ink-primary)] focus:border-[var(--accent-blue)] focus:outline-none"
              />
              <button
                type="submit"
                className="cursor-pointer rounded-xl bg-[var(--accent-blue)] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[var(--accent-blue-hover)]"
              >
                Save
              </button>
            </div>
          </form>
        )}
      </div>
      )}

      {/* Default Agent Platforms (One-Time Workspace Setup) */}
      {(settingsTab === "all" || settingsTab === "platforms") && (
      <div className="flex flex-col gap-[16px] rounded-[22px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[24px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
              Default Agent Platforms (One-Time Setup)
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--ink-secondary)]">
              Choose which platforms Infinite uses automatically across new
              chats. You can still pick any 1, 2, 3, or custom combo per
              conversation in Chat.
            </p>
          </div>
          <span className="rounded-full bg-[var(--accent-blue)]/12 px-3 py-1 text-[11.5px] font-semibold text-[var(--accent-blue)]">
            {(workerStatus?.enabledEngines?.length ?? 7)} enabled by default
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {(workerStatus?.installedPlatforms ?? []).map((plat) => {
            const isEnabled = plat.enabled;
            return (
              <button
                key={plat.engine}
                type="button"
                onClick={() => {
                  if (!onUpdateEnabledEngines) return;
                  const current =
                    workerStatus?.enabledEngines &&
                    workerStatus.enabledEngines.length > 0
                      ? workerStatus.enabledEngines
                      : (workerStatus?.installedPlatforms || [])
                          .filter((p) => p.enabled)
                          .map((p) => p.engine);
                  const next = isEnabled
                    ? current.filter((e) => e !== plat.engine)
                    : Array.from(new Set([...current, plat.engine]));
                  if (next.length === 0) return;
                  void onUpdateEnabledEngines(next);
                }}
                aria-pressed={isEnabled}
                className={`flex cursor-pointer flex-col gap-1.5 rounded-[14px] border p-3.5 text-left transition-colors ${
                  isEnabled
                    ? "border-[var(--accent-blue)]/60 bg-[var(--accent-blue)]/8"
                    : "border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 opacity-75 hover:opacity-100"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                    {plat.label}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                      isEnabled
                        ? "bg-[var(--accent-green)]/15 text-[var(--accent-green)]"
                        : "bg-[var(--bg-card)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    {isEnabled ? "Default On" : "Off"}
                  </span>
                </div>
                <span className="text-[11.5px] text-[var(--ink-secondary)]">
                  {plat.shortTag} ·{" "}
                  {plat.installedOnSprite ? "In Sprite" : "Zero-Key Bridge"}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      )}

      {/* Dedicated Agent Identity Card (Own Email, GitHub Bot & X) */}
      {(settingsTab === "all" || settingsTab === "identity") && (
      <div className="flex flex-col gap-[16px] rounded-[22px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[24px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
              Dedicated Agent Identity
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--ink-secondary)]">
              Infinite works as its own teammate — never using your personal
              passwords or admin rights. Zero raw keys inside the Sprite.
            </p>
          </div>
          <span className="rounded-full bg-[var(--accent-green)]/15 px-3 py-1 text-[11.5px] font-semibold text-[var(--accent-green)]">
            0 personal passwords
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {(agentIdentity?.accounts ?? []).map((acct) => {
            const isEditingAcct = editingIdentityId === acct.id;
            return (
              <div
                key={acct.id}
                className="flex flex-col justify-between gap-3 rounded-[16px] bg-[var(--bg-subtle)] p-[16px]"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                      {acct.label}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        acct.status === "connected"
                          ? "bg-[var(--accent-green)]/15 text-[var(--accent-green)]"
                          : acct.status === "paused"
                            ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                            : "bg-[var(--bg-card)] text-[var(--ink-secondary)]"
                      }`}
                    >
                      {acct.status === "connected"
                        ? "Connected"
                        : acct.status === "paused"
                          ? "Revoked"
                          : "Ready"}
                    </span>
                  </div>

                  {isEditingAcct ? (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={identityDraftHandle}
                        onChange={(e) => setIdentityDraftHandle(e.target.value)}
                        className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[12.5px] text-[var(--ink-primary)] focus:border-[var(--accent-blue)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await onUpdateAgentIdentity(acct.id, {
                            handle: identityDraftHandle,
                            status: "connected",
                          });
                          setEditingIdentityId(null);
                        }}
                        className="cursor-pointer rounded-lg bg-[var(--accent-blue)] px-2.5 py-1 text-[12px] font-semibold text-white"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <div className="break-all font-mono text-[12.5px] font-medium text-[var(--accent-blue)]">
                      {acct.handle}
                    </div>
                  )}

                  <p className="text-[12px] leading-[1.45] text-[var(--ink-secondary)]">
                    {acct.scopeSummary}
                  </p>
                  <p className="text-[11.5px] leading-[1.4] text-[var(--ink-secondary)]">
                    {acct.guardrailNote}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {acct.id === "agentmail" ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateAgentIdentity("agentmail", {
                              filterOtpEmails: !acct.filterOtpEmails,
                            })
                          }
                          className="cursor-pointer rounded-full bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
                        >
                          OTP filter: {acct.filterOtpEmails ? "ON" : "OFF"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onTestOtpFilter()}
                          className="cursor-pointer rounded-full bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-blue)] hover:bg-[var(--bg-active-row)]"
                        >
                          Test OTP scrub
                        </button>
                      </>
                    ) : acct.id === "github_bot" ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void onMintGithubToken()}
                          className="cursor-pointer rounded-full bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-blue)] hover:bg-[var(--bg-active-row)]"
                        >
                          Mint 1h token ({agentIdentity?.activeGithubLeases?.length ?? 0})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingIdentityId(isEditingAcct ? null : acct.id);
                            setIdentityDraftHandle(acct.handle);
                          }}
                          className="cursor-pointer rounded-full bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
                        >
                          {isEditingAcct ? "Cancel" : "Edit"}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => void onQueueXPost()}
                          className="cursor-pointer rounded-full bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-blue)] hover:bg-[var(--bg-active-row)]"
                        >
                          Queue post (Firewall)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingIdentityId(isEditingAcct ? null : acct.id);
                            setIdentityDraftHandle(acct.handle);
                          }}
                          className="cursor-pointer rounded-full bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
                        >
                          {isEditingAcct ? "Cancel" : "Edit"}
                        </button>
                      </>
                    )}
                  </div>

                  {acct.status === "paused" ? (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAgentIdentity(acct.id, {
                          status: "connected",
                          mode: acct.id === "github_bot" ? "allowed" : "ask_first",
                        })
                      }
                      className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-3 py-1 text-[11px] font-semibold text-white"
                    >
                      Re-enable
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRevokeAgentIdentity(acct.id)}
                      className="cursor-pointer rounded-full bg-[var(--bg-card)] px-3 py-1 text-[11px] font-medium text-rose-600 transition-colors hover:bg-rose-500/10 dark:text-rose-400"
                    >
                      1-click revoke
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Live Filtered Inbox & Active 1-Hour Token Strip */}
        {(agentIdentity?.inbox?.length ||
          agentIdentity?.activeGithubLeases?.length) ? (
          <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-subtle)] pt-3 lg:grid-cols-2">
            {agentIdentity?.inbox && agentIdentity.inbox.length > 0 && (
              <div className="flex flex-col gap-1.5 rounded-[14px] bg-[var(--bg-subtle)] p-3 text-[12px]">
                <span className="font-semibold text-[var(--ink-primary)]">
                  AgentMail Inbox (OTP &amp; Reset Links Scrubbed)
                </span>
                {agentIdentity.inbox.slice(0, 2).map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-col gap-0.5 border-t border-[var(--border-subtle)] pt-1.5 first:border-t-0 first:pt-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-[var(--ink-primary)]">
                        {m.subject}
                      </span>
                      {m.otpRedacted && (
                        <span className="shrink-0 rounded-full bg-[var(--accent-green)]/15 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-green)]">
                          {m.redactedCount} redacted
                        </span>
                      )}
                    </div>
                    <span className="line-clamp-1 text-[11.5px] text-[var(--ink-secondary)]">
                      {m.sanitizedBody}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {agentIdentity?.activeGithubLeases &&
              agentIdentity.activeGithubLeases.length > 0 && (
                <div className="flex flex-col gap-1.5 rounded-[14px] bg-[var(--bg-subtle)] p-3 text-[12px]">
                  <span className="font-semibold text-[var(--ink-primary)]">
                    Active infinite[bot] 1-Hour Repo Tokens (0 keys in Sprite)
                  </span>
                  {agentIdentity.activeGithubLeases.slice(0, 2).map((lease) => (
                    <div
                      key={lease.id}
                      className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-1.5 first:border-t-0 first:pt-0"
                    >
                      <span className="truncate font-mono text-[11px] text-[var(--ink-primary)]">
                        {lease.repository} · {lease.tokenPrefix}
                      </span>
                      <span className="shrink-0 text-[11px] text-[var(--accent-blue)]">
                        {lease.ttlMinutes}m · no self-merge
                      </span>
                    </div>
                  ))}
                </div>
              )}
          </div>
        ) : null}
      </div>
      )}

      {/* Scoped Tool Permissions (3-way switches backed by WorkOS role) */}
      {(settingsTab === "all" || settingsTab === "identity") && (
      <div className="flex flex-col gap-[14px] rounded-[22px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[24px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                Scoped Permissions (WorkOS RBAC)
              </h2>
              {isRbacLocked && (
                <button
                  type="button"
                  onClick={() => void onWorkOSLogin()}
                  title="Sign in with WorkOS to edit RBAC tool permissions"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-600 transition-colors hover:bg-amber-500/25 dark:text-amber-400"
                >
                  <Lock className="size-3" />
                  Sign in with WorkOS
                </button>
              )}
            </div>
            <p className="mt-0.5 text-[13px] text-[var(--ink-secondary)]">
              Control exactly what Infinite can run automatically, what pauses
              at the Approval Firewall, and what is completely off.
            </p>
          </div>
          <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)]">
            3-way switches · Allowed / Ask first / Off
          </span>
        </div>

        <div className="flex flex-col">
          {(authSession && authSession.permissions.length > 0
            ? authSession.permissions
            : FALLBACK_SETTINGS_PERMISSIONS
          ).map((perm) => (
            <div
              key={perm.id}
              data-settings-permission-row={perm.id}
              title={
                isRbacLocked
                  ? "Sign in with WorkOS to change RBAC permissions"
                  : undefined
              }
              className={`flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-[12px] last:border-b-0 ${
                isRbacLocked ? "opacity-80" : ""
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[14px] font-medium text-[var(--ink-primary)]">
                  {perm.label}
                  {isRbacLocked && (
                    <Lock
                      className="size-3 text-[var(--ink-secondary)]"
                      aria-label="Sign in with WorkOS"
                    />
                  )}
                </div>
                <div className="text-[12.5px] text-[var(--ink-secondary)]">
                  {perm.description}
                </div>
              </div>
              <div className="inline-flex shrink-0 rounded-full bg-[var(--bg-subtle)] p-[3px]">
                {MODE_LABELS.map((opt) => {
                  const active = perm.mode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      data-permission-id={perm.id}
                      data-permission-mode={opt.value}
                      title={
                        isRbacLocked
                          ? "Sign in with WorkOS"
                          : `Set ${perm.label} to ${opt.label}`
                      }
                      onClick={() => {
                        if (isRbacLocked) {
                          void onWorkOSLogin();
                          return;
                        }
                        void onChangePermission(perm.id, opt.value);
                      }}
                      className={`cursor-pointer rounded-full px-[11px] py-[5px] text-[12px] font-medium transition-colors ${
                        active
                          ? opt.value === "off"
                            ? "bg-rose-500 text-white"
                            : opt.value === "ask_first"
                              ? "bg-[var(--accent-blue)] text-white"
                              : "bg-[var(--accent-green)] text-white"
                          : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      } ${isRbacLocked ? "opacity-65" : ""}`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      )}

      {/* Box Proof Vault Token Health & 1-Click Refresh */}
      {(settingsTab === "all" || settingsTab === "channels_sprite") &&
        onRefreshBoxToken && (
          <div className="flex flex-col gap-[12px] rounded-[22px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[24px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                  Box Proof Vault &amp; Token Health
                </h2>
                <p className="mt-0.5 text-[12.5px] text-[var(--ink-secondary)]">
                  Live status of your Box 60-min Developer Token or CCG auto-refresh
                  so Proof Receipts never fall back silently.
                </p>
              </div>
            </div>
            <BoxTokenHealthBar
              boxStatus={boxStatus}
              onRefreshBoxToken={onRefreshBoxToken}
            />
          </div>
        )}

      {/* 2-Column Channels & Connectors */}
      {(settingsTab === "all" || settingsTab === "channels_sprite") && (
      <div className="grid grid-cols-1 gap-[28px] lg:grid-cols-2">
        {/* Connected channels (OpenClaw Pairing + Hermes 1-Tap Cards + Paperclip Live-Edit Progress) */}
        <div className="flex flex-col gap-[14px] rounded-[22px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[24px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                Connected channels
              </h2>
              <p className="mt-0.5 text-[12.5px] text-[var(--ink-secondary)]">
                Pairing codes, 1 live-edited progress message (no spam) &amp;
                1-tap Approve/Undo cards.
              </p>
            </div>
            <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)]">
              {channelStatus
                ? `${channelStatus.telegram.pairedCount + channelStatus.slack.pairedCount} paired`
                : "Ready"}
            </span>
          </div>

          <div className="flex flex-col">
            {channels.map((ch) => {
              const isTg = ch.id === "telegram";
              const isSl = ch.id === "slack";
              const isDesktop = ch.id === "desktop";
              const enabled = isTg
                ? (channelStatus?.telegram.enabled ?? ch.enabled)
                : isSl
                  ? (channelStatus?.slack.enabled ?? ch.enabled)
                  : ch.enabled;
              const liveBadge = isTg
                ? channelStatus?.telegram.configured
                  ? "Live Bot API"
                  : "Pairing Ready"
                : isSl
                  ? channelStatus?.slack.configured
                    ? "Live Web API"
                    : "Pairing Ready"
                  : isDesktop
                    ? desktopRuntime?.isTauri
                      ? `Tauri v2 (${desktopRuntime.os || "native"})`
                      : "Tauri v2 / Web Alerts"
                    : null;
              const subText = isTg && channelStatus
                ? `${channelStatus.telegram.botHandle} · ${channelStatus.telegram.pairedCount} paired · Voice notes + 1-tap cards`
                : isSl && channelStatus
                  ? `${channelStatus.slack.channelName} · ${channelStatus.slack.pairedCount} paired · Block Kit 1-tap cards`
                  : isDesktop
                    ? desktopRuntime?.isTauri
                      ? "System tray synced · Native OS Approval Firewall & 80% budget alerts active"
                      : "Run `pnpm dev:desktop` for Tauri v2 tray or test native OS alerts now"
                    : ch.sub;

              return (
                <div
                  key={ch.id}
                  className="flex flex-col gap-2 border-b border-[var(--border-subtle)] py-[12px] last:border-b-0"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[14px] font-medium text-[var(--ink-primary)]">
                          {ch.title}
                        </span>
                        {liveBadge && (
                          <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent-blue)]">
                            {liveBadge}
                          </span>
                        )}
                      </div>
                      <div className="text-[12px] text-[var(--ink-secondary)]">
                        {subText}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={`Toggle ${ch.title}`}
                      onClick={() => {
                        toggleChannel(ch.id);
                        if (isTg) void onToggleChannel("telegram", !enabled);
                        if (isSl) void onToggleChannel("slack", !enabled);
                      }}
                      className={`relative h-[24px] w-[40px] shrink-0 cursor-pointer rounded-full transition-colors ${
                        enabled
                          ? "bg-[var(--accent-blue)]"
                          : "bg-[var(--bg-active-row)]"
                      }`}
                    >
                      <span
                        className={`absolute top-[2px] size-[20px] rounded-full bg-white shadow-xs transition-transform ${
                          enabled ? "left-[18px]" : "left-[2px]"
                        }`}
                      />
                    </button>
                  </div>

                  {isDesktop && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void onTestDesktopAlert()}
                        className="cursor-pointer rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[11.5px] font-medium text-[var(--accent-blue)] hover:bg-[var(--bg-active-row)]"
                      >
                        Test OS Approval Alert
                      </button>
                      <span className="font-mono text-[11px] text-[var(--ink-secondary)]">
                        pnpm dev:desktop
                      </span>
                    </div>
                  )}

                  {(isTg || isSl) && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void onCreatePairingCode(isTg ? "telegram" : "slack")
                        }
                        className="cursor-pointer rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[11.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)]"
                      >
                        Generate pairing code
                      </button>
                      {channelStatus?.activePairingCodes
                        .filter((c) => c.channel === (isTg ? "telegram" : "slack"))
                        .slice(0, 1)
                        .map((pc) => (
                          <span
                            key={pc.code}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-blue)]/12 px-2.5 py-1 font-mono text-[11.5px] font-semibold text-[var(--accent-blue)]"
                          >
                            /pair {pc.code}
                            <button
                              type="button"
                              onClick={() =>
                                void onClaimPairingCode({
                                  channel: pc.channel,
                                  code: pc.code,
                                  chatId: isTg
                                    ? "tg_demo_phone"
                                    : "C_LAUNCHES_DEMO",
                                  label: isTg
                                    ? "Abrar Phone (Telegram)"
                                    : "#launches (Slack)",
                                })
                              }
                              className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-2 py-0.5 font-sans text-[10px] font-semibold text-white hover:opacity-90"
                            >
                              Pair now
                            </button>
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {channelStatus && channelStatus.pairedTargets.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[var(--ink-primary)]">
                  Paired targets ({channelStatus.pairedTargets.length})
                </span>
                <button
                  type="button"
                  onClick={() => void onTestChannelDispatch()}
                  className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-3 py-1 text-[11.5px] font-semibold text-white hover:bg-[var(--accent-blue-hover)]"
                >
                  Send live progress + 1-tap card
                </button>
              </div>
              {channelStatus.pairedTargets.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 rounded-[12px] bg-[var(--bg-subtle)] px-3 py-2 text-[12px]"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[var(--ink-primary)]">
                      {t.label}
                    </span>{" "}
                    <span className="font-mono text-[11px] text-[var(--ink-secondary)]">
                      ({t.chatId} · code {t.pairedByCode})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onUnpairChannelTarget(t.id)}
                    className="cursor-pointer text-[11px] font-medium text-[var(--accent-red)] hover:underline"
                  >
                    Unpair
                  </button>
                </div>
              ))}
            </div>
          )}

          {channelStatus && channelStatus.recentEvents.length > 0 && (
            <div className="flex flex-col gap-1 border-t border-[var(--border-subtle)] pt-2.5 text-[11.5px] text-[var(--ink-secondary)]">
              <span className="font-medium text-[var(--ink-primary)]">
                Recent channel activity
              </span>
              {channelStatus.recentEvents.slice(0, 3).map((ev) => (
                <div key={ev.id} className="truncate">
                  [{ev.channel}] {ev.summary}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sprites Connectors */}
        <div className="flex flex-col gap-[14px] rounded-[22px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[24px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                Sprites Connectors
              </h2>
              <p className="mt-0.5 text-[12.5px] text-[var(--ink-secondary)]">
                {spriteStatus?.mode === "live"
                  ? `${spriteStatus.spriteName} · ${spriteStatus.backend} · ${spriteStatus.egressPolicyMode}`
                  : "Credentials stay outside your Fly.io Sprite — zero raw keys inside the computer."}
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${
                spriteStatus?.mode === "live"
                  ? "bg-[var(--accent-green)]/15 text-[var(--accent-green)]"
                  : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
              }`}
            >
              {spriteStatus?.mode === "live"
                ? "Fly.io Live"
                : "Awaiting SPRITES_TOKEN"}
            </span>
          </div>

          <div className="flex flex-col">
            {(spriteStatus?.connectors?.length
              ? spriteStatus.connectors
              : fallbackConnectors.map((c) => ({
                  name: c.name,
                  scope: c.status,
                  requiresApproval: c.tone === "blue",
                  status: "configured_needs_secret" as const,
                }))
            ).map((conn) => (
              <div
                key={conn.name}
                className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-[12px] last:border-b-0"
              >
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-[var(--ink-primary)]">
                    {conn.name}
                  </div>
                  <div className="truncate text-[12px] text-[var(--ink-secondary)]">
                    {conn.scope}
                  </div>
                </div>
                <span
                  className={`shrink-0 text-[12.5px] font-medium ${
                    conn.status === "connected"
                      ? "text-[var(--accent-green)]"
                      : conn.requiresApproval
                        ? "text-[var(--accent-blue)]"
                        : "text-[var(--ink-secondary)]"
                  }`}
                >
                  {conn.status === "connected"
                    ? "Connected (0 keys in VM)"
                    : conn.requiresApproval
                      ? "Approval gated"
                      : "Ready for key"}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
            <button
              type="button"
              disabled={syncing}
              onClick={async () => {
                setSyncing(true);
                try {
                  await onSyncConnectors();
                } finally {
                  setSyncing(false);
                }
              }}
              className="cursor-pointer rounded-full bg-[var(--bg-subtle)] px-[14px] py-[7px] text-[12.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)] disabled:opacity-60"
            >
              {syncing ? "Syncing..." : "Sync connectors"}
            </button>
            <button
              type="button"
              disabled={testing}
              onClick={async () => {
                setTesting(true);
                try {
                  const res = await onTestCheckpointRestore();
                  if (res) setTestResult(res);
                } finally {
                  setTesting(false);
                }
              }}
              className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-[14px] py-[7px] text-[12.5px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)] disabled:opacity-60"
            >
              {testing
                ? "Testing Checkpoint & Restore..."
                : "Test Checkpoint & Restore"}
            </button>
          </div>

          {testResult && (
            <div className="rounded-[14px] bg-[var(--bg-subtle)] p-3 text-[12px]">
              <div
                className={`font-semibold ${
                  testResult.passed
                    ? "text-[var(--accent-green)]"
                    : "text-[var(--ink-primary)]"
                }`}
              >
                {testResult.passed
                  ? `Verified native Checkpoint & Restore (${testResult.checkpointId}) in ${testResult.durationMs}ms`
                  : testResult.error || "Checkpoint test did not complete"}
              </div>
              <div className="mt-1.5 flex flex-col gap-1 text-[var(--ink-secondary)]">
                {testResult.steps.map((s) => (
                  <div key={s.name}>
                    {s.passed ? "✓" : "•"} {s.name}: {s.detail}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
