import type { AgentProfile } from "@infinite/shared";

export interface SideChatSummary {
  id: string;
  title: string;
  subtitle: string;
  time: string;
  taskId: string;
}

export const EMPTY_PROFILE: AgentProfile = {
  name: "Infinite",
  email: "infinite@agentmail.to",
  domain: "infinite.local",
  authProvider: "WorkOS",
  channels: {
    telegram: { connected: false, handle: "Not paired" },
    slack: { connected: false, channel: "Not paired" },
    desktopTray: { connected: false, platform: "Desktop App" },
  },
  connectors: [],
};
