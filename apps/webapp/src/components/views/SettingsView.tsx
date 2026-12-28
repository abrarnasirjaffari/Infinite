"use client";

import { useState } from "react";
import type { AgentProfile } from "@infinite/shared";
import { AppLogoOrb } from "../AppLogoOrb";

interface SettingsViewProps {
  profile: AgentProfile;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onUpdateProfile: (next: AgentProfile) => void;
}

export function SettingsView({
  profile,
  theme,
  onToggleTheme,
  onUpdateProfile,
}: SettingsViewProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);
  const [domain, setDomain] = useState(profile.domain);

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

  const connectors = [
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

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col gap-[28px] overflow-y-auto bg-[var(--bg-app)] px-6 py-8 lg:px-[120px] lg:py-[44px]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[28px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          Settings
        </h1>

        <button
          type="button"
          onClick={onToggleTheme}
          className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[16px] py-[8px] text-[13px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
        >
          Appearance: {theme === "light" ? "Light" : "Dark"}
        </button>
      </div>

      {/* Profile Card */}
      <div className="flex flex-col gap-4 rounded-[22px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[22px]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-[16px]">
            <AppLogoOrb size={52} />
            <div className="flex flex-col gap-[3px]">
              <span className="text-[18px] font-semibold text-[var(--ink-primary)]">
                {profile.name}
              </span>
              <span className="text-[13.5px] text-[var(--ink-secondary)]">
                {profile.email} · {profile.domain} · Signed in via{" "}
                {profile.authProvider}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="cursor-pointer rounded-full bg-[var(--bg-subtle)] px-[16px] py-[9px] text-[13px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
          >
            {editing ? "Cancel" : "Edit profile"}
          </button>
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

      {/* 2-Column Channels & Connectors */}
      <div className="grid grid-cols-1 gap-[28px] lg:grid-cols-2">
        {/* Connected channels */}
        <div className="flex flex-col gap-[14px] rounded-[22px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[24px]">
          <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
            Connected channels
          </h2>
          <p className="text-[13px] text-[var(--ink-secondary)]">
            Start goals and tap Approve from your phone or desktop.
          </p>

          <div className="flex flex-col">
            {channels.map((ch) => (
              <div
                key={ch.id}
                className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-[12px] last:border-b-0"
              >
                <div>
                  <div className="text-[14px] font-medium text-[var(--ink-primary)]">
                    {ch.title}
                  </div>
                  <div className="text-[12.5px] text-[var(--ink-secondary)]">
                    {ch.sub}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={ch.enabled}
                  aria-label={`Toggle ${ch.title}`}
                  onClick={() => toggleChannel(ch.id)}
                  className={`relative h-[24px] w-[40px] shrink-0 cursor-pointer rounded-full transition-colors ${
                    ch.enabled
                      ? "bg-[var(--accent-blue)]"
                      : "bg-[var(--bg-active-row)]"
                  }`}
                >
                  <span
                    className={`absolute top-[2px] size-[20px] rounded-full bg-white shadow-xs transition-transform ${
                      ch.enabled ? "left-[18px]" : "left-[2px]"
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Sprites Connectors */}
        <div className="flex flex-col gap-[14px] rounded-[22px] border border-[var(--border-card)] bg-[var(--bg-card)] p-[24px]">
          <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
            Sprites Connectors
          </h2>
          <p className="text-[13px] text-[var(--ink-secondary)]">
            Credentials stay outside your Fly.io Sprite — zero raw keys inside
            the computer.
          </p>

          <div className="flex flex-col">
            {connectors.map((conn) => (
              <div
                key={conn.name}
                className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-[12px] last:border-b-0"
              >
                <span className="text-[14px] font-medium text-[var(--ink-primary)]">
                  {conn.name}
                </span>
                <span
                  className={`text-[13px] font-medium ${
                    conn.tone === "blue"
                      ? "text-[var(--accent-blue)]"
                      : "text-[var(--accent-green)]"
                  }`}
                >
                  {conn.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
