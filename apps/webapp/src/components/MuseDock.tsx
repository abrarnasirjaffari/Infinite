"use client";

import {
  CheckCircle2,
  Cpu,
  Folder,
  MessageCircle,
  Moon,
  Settings,
  Shield,
  Sun,
} from "lucide-react";
import { AppLogoOrb } from "./AppLogoOrb";
import type { DesktopRuntimeInfo } from "@/lib/desktopBridge";

export type AppScreen =
  | "chat"
  | "goals"
  | "agents"
  | "approvals"
  | "library"
  | "settings";

interface MuseDockProps {
  activeScreen: AppScreen;
  onSelectScreen: (screen: AppScreen) => void;
  hasPendingApproval: boolean;
  budgetWarning80?: boolean;
  budgetHardStopped?: boolean;
  desktopRuntime?: DesktopRuntimeInfo | null;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onOpenAvatarDrawer: () => void;
  userInitials?: string;
  workosLive?: boolean;
}

export function MuseDock({
  activeScreen,
  onSelectScreen,
  hasPendingApproval,
  budgetWarning80,
  budgetHardStopped,
  desktopRuntime,
  theme,
  onToggleTheme,
  onOpenAvatarDrawer,
  userInitials,
  workosLive,
}: MuseDockProps) {
  const navBtnClass = (active: boolean) =>
    `relative flex size-[38px] sm:size-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[12px] sm:rounded-[14px] transition-colors ${
      active
        ? "bg-[var(--bg-dock-active)] text-[var(--accent-blue)]"
        : "text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
    }`;

  return (
    <aside
      aria-label="Primary navigation"
      className="flex h-[58px] w-full shrink-0 flex-row items-center justify-around border-t border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1.5 sm:h-full sm:w-[72px] sm:flex-col sm:justify-between sm:border-r sm:border-t-0 sm:px-0 sm:py-[22px]"
    >
      <button
        type="button"
        onClick={() => onSelectScreen("chat")}
        title="Infinite Home"
        className="hidden cursor-pointer rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)] sm:block"
      >
        <AppLogoOrb size={36} />
      </button>

      <nav className="flex flex-row items-center gap-[6px] sm:flex-col sm:gap-[14px]">
        <button
          type="button"
          onClick={() => onSelectScreen("chat")}
          title="Chats"
          aria-label="Chats"
          aria-current={activeScreen === "chat" ? "page" : undefined}
          className={navBtnClass(activeScreen === "chat")}
        >
          <MessageCircle className="size-[19px] sm:size-[20px]" strokeWidth={1.8} />
        </button>

        <button
          type="button"
          onClick={() => onSelectScreen("goals")}
          title="Goals & Undo Points"
          aria-label="Goals"
          aria-current={activeScreen === "goals" ? "page" : undefined}
          className={navBtnClass(activeScreen === "goals")}
        >
          <CheckCircle2 className="size-[19px] sm:size-[20px]" strokeWidth={1.8} />
        </button>

        <button
          type="button"
          onClick={() => onSelectScreen("agents")}
          title="Agents & Models"
          aria-label="Agents & Models"
          aria-current={activeScreen === "agents" ? "page" : undefined}
          className={navBtnClass(activeScreen === "agents")}
        >
          <Cpu className="size-[19px] sm:size-[20px]" strokeWidth={1.8} />
        </button>

        <button
          type="button"
          onClick={() => onSelectScreen("approvals")}
          title="Approval Firewall"
          aria-label="Approvals"
          aria-current={activeScreen === "approvals" ? "page" : undefined}
          className={navBtnClass(activeScreen === "approvals")}
        >
          <Shield className="size-[19px] sm:size-[20px]" strokeWidth={1.8} />
          {hasPendingApproval && activeScreen !== "approvals" && (
            <span
              className="absolute right-[6px] top-[6px] size-[7px] rounded-full bg-[var(--accent-blue)] sm:right-[7px] sm:top-[8px]"
              aria-label="Pending approval"
            />
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectScreen("library")}
          title={
            budgetHardStopped
              ? "Proof & Budget — 100% Hard Cap Reached"
              : budgetWarning80
                ? "Proof & Budget — 80% Budget Warning Active"
                : "Proof, Budget & Memory"
          }
          aria-label="Proof & Budget"
          aria-current={activeScreen === "library" ? "page" : undefined}
          className={navBtnClass(activeScreen === "library")}
        >
          <Folder className="size-[19px] sm:size-[20px]" strokeWidth={1.8} />
          {(budgetHardStopped || budgetWarning80) && activeScreen !== "library" && (
            <span
              className={`absolute right-[6px] top-[6px] size-[7px] rounded-full sm:right-[7px] sm:top-[8px] ${
                budgetHardStopped ? "bg-[var(--accent-red)]" : "bg-amber-500"
              }`}
              aria-label={
                budgetHardStopped ? "Budget hard cap reached" : "80% budget warning"
              }
            />
          )}
        </button>
      </nav>

      <div className="flex flex-row items-center gap-[6px] sm:flex-col sm:gap-[10px]">
        {desktopRuntime?.isTauri && (
          <span
            title={`Tauri v2 Desktop · System Tray & Native OS Alerts (${desktopRuntime.os || "desktop"})`}
            className="hidden rounded-full bg-[var(--bg-success-soft)] px-[6px] py-[2px] font-mono text-[9px] font-semibold text-[var(--accent-green)] sm:inline-block"
          >
            T2
          </span>
        )}
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
          aria-label={theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
          className="flex size-[36px] shrink-0 cursor-pointer items-center justify-center rounded-[12px] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] sm:size-[38px]"
        >
          {theme === "light" ? (
            <Moon className="size-[18px]" strokeWidth={1.8} />
          ) : (
            <Sun className="size-[18px]" strokeWidth={1.8} />
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectScreen("settings")}
          title="Settings & Channels"
          aria-label="Settings"
          aria-current={activeScreen === "settings" ? "page" : undefined}
          className={navBtnClass(activeScreen === "settings")}
        >
          <Settings className="size-[18px] sm:size-[19px]" strokeWidth={1.8} />
        </button>

        <button
          type="button"
          onClick={onOpenAvatarDrawer}
          title={
            workosLive
              ? "Activity, Permissions & PostHog Metrics (WorkOS Verified)"
              : "Tap Avatar · Activity, Permissions & Metrics"
          }
          aria-label="Open Activity and Permissions Drawer"
          className="relative flex size-[36px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-subtle)] text-[12px] font-semibold tracking-tight text-[var(--ink-primary)] transition-all hover:border-[var(--accent-blue)] hover:bg-[var(--bg-active-row)] sm:size-[38px]"
        >
          {userInitials || "IN"}
          <span
            className={`absolute -right-[1px] -top-[1px] size-[8px] rounded-full ring-2 ring-[var(--bg-app)] ${
              workosLive ? "bg-[var(--accent-green)]" : "bg-[var(--accent-blue)]"
            }`}
            aria-label="Workspace active"
          />
        </button>
      </div>
    </aside>
  );
}
