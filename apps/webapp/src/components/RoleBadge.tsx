"use client";

import type { ExecutiveRole } from "@infinite/shared";

const ROLE_STYLES: Record<
  ExecutiveRole,
  { bg: string; text: string; title: string }
> = {
  CEO: {
    bg: "bg-blue-500/12 border-blue-500/25",
    text: "text-blue-700 dark:text-blue-300",
    title: "CEO · Planning, Strategy & Final Acceptance",
  },
  CTO: {
    bg: "bg-emerald-500/12 border-emerald-500/25",
    text: "text-emerald-700 dark:text-emerald-300",
    title: "CTO · Engineering, Code & QA Verification",
  },
  CFO: {
    bg: "bg-amber-500/15 border-amber-500/30",
    text: "text-amber-700 dark:text-amber-300",
    title: "CFO · Budget Cap, Cost Guards & Approvals",
  },
  CMO: {
    bg: "bg-violet-500/12 border-violet-500/25",
    text: "text-violet-700 dark:text-violet-300",
    title: "CMO · Copy, Positioning & Launch Assets",
  },
};

export function RoleBadge({
  role,
  size = "sm",
}: {
  role: ExecutiveRole;
  size?: "xs" | "sm";
}) {
  const style = ROLE_STYLES[role] ?? ROLE_STYLES.CEO;
  return (
    <span
      title={style.title}
      className={`inline-flex shrink-0 items-center rounded-full border font-semibold tracking-wide ${style.bg} ${style.text} ${
        size === "xs"
          ? "px-[6px] py-[1px] text-[10px]"
          : "px-[7.5px] py-[1.5px] text-[10.5px]"
      }`}
    >
      {role}
    </span>
  );
}
