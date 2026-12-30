export interface DesktopRuntimeInfo {
  isTauri: boolean;
  runtime: "tauri-v2" | "web-notifications" | "web";
  os?: string;
  arch?: string;
  version?: string;
  trayEnabled: boolean;
  notificationsEnabled: boolean;
}

interface TauriGlobal {
  core?: {
    invoke: <T = unknown>(
      cmd: string,
      args?: Record<string, unknown>
    ) => Promise<T>;
  };
  event?: {
    listen: <T = unknown>(
      event: string,
      handler: (event: { payload: T }) => void
    ) => Promise<() => void>;
  };
}

function getTauri(): TauriGlobal | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { __TAURI__?: TauriGlobal };
  return w.__TAURI__?.core ? w.__TAURI__ : null;
}

export async function detectDesktopRuntime(): Promise<DesktopRuntimeInfo> {
  const tauri = getTauri();
  if (tauri?.core) {
    try {
      const info = await tauri.core.invoke<{
        runtime: "tauri-v2";
        os: string;
        arch: string;
        version: string;
        trayEnabled: boolean;
        notificationsEnabled: boolean;
      }>("get_desktop_info");
      return {
        isTauri: true,
        runtime: info.runtime || "tauri-v2",
        os: info.os,
        arch: info.arch,
        version: info.version,
        trayEnabled: info.trayEnabled,
        notificationsEnabled: info.notificationsEnabled,
      };
    } catch {
      return {
        isTauri: true,
        runtime: "tauri-v2",
        trayEnabled: true,
        notificationsEnabled: true,
      };
    }
  }

  const hasWebNotif =
    typeof window !== "undefined" && "Notification" in window;
  return {
    isTauri: false,
    runtime: hasWebNotif ? "web-notifications" : "web",
    trayEnabled: false,
    notificationsEnabled:
      hasWebNotif && window.Notification.permission === "granted",
  };
}

function cleanBridgeText(raw: string, maxLen: number): string {
  return String(raw || "")
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, " ")
    .trim()
    .slice(0, maxLen);
}

function cleanBridgeNum(raw: number, min: number, max: number): number {
  if (!Number.isFinite(raw)) return min;
  return Math.max(min, Math.min(max, raw));
}

export async function syncDesktopTray(input: {
  statusLabel: string;
  pendingApprovals: number;
  budgetPct: number;
}): Promise<void> {
  const tauri = getTauri();
  if (!tauri?.core) return;
  try {
    await tauri.core.invoke("update_tray_status", {
      statusLabel: cleanBridgeText(input.statusLabel, 96) || "Ready",
      pendingApprovals: Math.round(cleanBridgeNum(input.pendingApprovals, 0, 999)),
      budgetPct: Math.round(cleanBridgeNum(input.budgetPct, 0, 100)),
    });
  } catch {
    // ignore tray update errors outside desktop shell
  }
}

async function fireWebNotification(title: string, body: string): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return false;
  }
  if (window.Notification.permission === "granted") {
    new window.Notification(title, { body });
    return true;
  }
  if (window.Notification.permission === "default") {
    try {
      const perm = await window.Notification.requestPermission();
      if (perm === "granted") {
        new window.Notification(title, { body });
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export async function notifyApprovalFirewall(input: {
  title: string;
  body: string;
  taskId?: string;
  estimatedCostUsd?: number;
}): Promise<"tauri" | "web" | "none"> {
  const safeTitle = cleanBridgeText(input.title, 120) || "Action requires approval";
  const safeBody = cleanBridgeText(input.body, 320);
  const safeTaskId = input.taskId ? cleanBridgeText(input.taskId, 64) : null;
  const safeCost =
    typeof input.estimatedCostUsd === "number" && Number.isFinite(input.estimatedCostUsd)
      ? cleanBridgeNum(input.estimatedCostUsd, 0, 100_000)
      : null;

  const tauri = getTauri();
  if (tauri?.core) {
    try {
      await tauri.core.invoke("send_approval_alert", {
        title: safeTitle,
        body: safeBody,
        taskId: safeTaskId,
        estimatedCostUsd: safeCost,
      });
      return "tauri";
    } catch {
      // fall through to web notifications
    }
  }

  const ok = await fireWebNotification(
    `Approval Firewall — ${safeTitle}`,
    safeBody
  );
  return ok ? "web" : "none";
}

export async function notifyBudgetWarning(input: {
  spentUsd: number;
  budgetCapUsd: number;
  pct: number;
}): Promise<"tauri" | "web" | "none"> {
  const safeSpent = cleanBridgeNum(input.spentUsd, 0, 100_000);
  const safeCap = cleanBridgeNum(input.budgetCapUsd, 1, 100_000);
  const safePct = Math.round(cleanBridgeNum(input.pct, 0, 100));

  const tauri = getTauri();
  if (tauri?.core) {
    try {
      await tauri.core.invoke("send_budget_warning_alert", {
        spentUsd: safeSpent,
        budgetCapUsd: safeCap,
        pct: safePct,
      });
      return "tauri";
    } catch {
      // fall through
    }
  }

  const label =
    safePct >= 100
      ? `100% Budget Hard Stop ($${safeSpent.toFixed(2)} / $${safeCap.toFixed(2)})`
      : `${safePct}% Budget Warning ($${safeSpent.toFixed(2)} / $${safeCap.toFixed(2)})`;
  const ok = await fireWebNotification(
    `Infinite — ${label}`,
    safePct >= 100
      ? "Spending frozen with 0 active workers."
      : "Approaching hard budget cap. Review in Proof & Budget."
  );
  return ok ? "web" : "none";
}

export async function subscribeDesktopTrayEvents(handlers: {
  onNavigate: (screen: string) => void;
  onEmergencyStop: () => void;
}): Promise<() => void> {
  const tauri = getTauri();
  if (!tauri?.event) return () => {};
  const unlisteners: Array<() => void> = [];
  try {
    unlisteners.push(
      await tauri.event.listen<string>("infinite://navigate", (ev) => {
        if (ev.payload) handlers.onNavigate(ev.payload);
      })
    );
    unlisteners.push(
      await tauri.event.listen<string>("infinite://emergency-stop", () => {
        handlers.onEmergencyStop();
      })
    );
  } catch {
    // ignore outside desktop
  }
  return () => {
    for (const unlisten of unlisteners) {
      try {
        unlisten();
      } catch {
        // ignore
      }
    }
  };
}
