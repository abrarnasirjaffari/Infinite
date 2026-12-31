import Link from "next/link";
import { LogoOrb } from "./LogoOrb";

export const WEBAPP_URL =
  process.env.NEXT_PUBLIC_WEBAPP_URL || "http://localhost:3001";
export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
export const GITHUB_URL = "https://github.com/abrarnasirjaffari/Infinite";

export type ActiveNav = "home" | "firewall" | "docs" | "download" | "blog";

const NAV_ITEMS: Array<{ id: ActiveNav; label: string; href: string }> = [
  { id: "home", label: "Home", href: "/" },
  { id: "firewall", label: "Approval Firewall", href: "/firewall" },
  { id: "docs", label: "Docs", href: "/docs" },
  { id: "download", label: "Download & Self-Host", href: "/download" },
  { id: "blog", label: "Blog", href: "/blog" },
];

export function SiteHeader({ active }: { active: ActiveNav }) {
  return (
    <header className="relative z-10 w-full border-b border-[#e5e2d9] bg-[#f7f6f2]">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-4 py-3.5 sm:px-6 sm:py-4 lg:px-[80px]">
        <Link
          href="/"
          aria-label="Infinite Home"
          className="group flex shrink-0 items-center transition-transform duration-200 active:scale-[0.97]"
        >
          <span className="transition-transform duration-200 ease-out group-hover:scale-105">
            <LogoOrb size={32} />
          </span>
        </Link>

        <nav
          className="hidden items-center gap-[24px] text-[14px] lg:flex xl:gap-[30px]"
          aria-label="Primary"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = item.id === active;
            return (
              <Link
                key={item.id}
                href={item.href}
                className={`relative whitespace-nowrap py-1 transition-colors duration-150 ${
                  isActive
                    ? "font-medium text-[#1c1b18]"
                    : "font-normal text-[#6b6960] hover:text-[#1c1b18]"
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-0.5 h-[1.5px] rounded-full bg-[#1c1b18]"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2 sm:gap-[12px]">
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            aria-label="GitHub"
            className="inline-flex items-center justify-center gap-[6px] rounded-full bg-[#efede7] px-2.5 py-[7px] text-[12.5px] font-medium text-[#1c1b18] transition-all duration-150 hover:-translate-y-[1px] hover:bg-[#e5e2d9] active:translate-y-0 sm:px-[12px] sm:text-[13px]"
          >
            <img
              alt=""
              src="/assets/df8eb98652983a6e.svg"
              width={16}
              height={16}
              className="shrink-0"
            />
            <span className="hidden xs:inline sm:inline">GitHub</span>
          </a>
          <Link
            href="/login"
            className="hidden whitespace-nowrap text-[13.5px] font-medium text-[#1c1b18] transition-colors hover:text-[#0064d4] sm:inline"
          >
            Sign in
          </Link>
          <a
            href={WEBAPP_URL}
            className="inline-flex items-center justify-center whitespace-nowrap rounded-full bg-[#23221d] px-3.5 py-2 text-[12.5px] font-medium text-[#f7f6f2] shadow-[0_2px_8px_rgba(28,27,24,0.12)] transition-all duration-150 hover:-translate-y-[1px] hover:bg-[#34322b] hover:shadow-[0_6px_16px_rgba(28,27,24,0.18)] active:translate-y-0 active:scale-[0.98] sm:px-[18px] sm:py-[9px] sm:text-[13.5px]"
          >
            Open Live App
          </a>
        </div>
      </div>

      {/* Mobile & Tablet navigation row */}
      <nav
        className="flex items-center gap-4 overflow-x-auto border-t border-[#e5e2d9]/70 px-4 py-2.5 text-[13px] [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden sm:gap-6 sm:px-6 lg:hidden"
        aria-label="Mobile"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = item.id === active;
          return (
            <Link
              key={item.id}
              href={item.href}
              className={
                isActive
                  ? "shrink-0 font-medium text-[#1c1b18]"
                  : "shrink-0 text-[#6b6960]"
              }
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
