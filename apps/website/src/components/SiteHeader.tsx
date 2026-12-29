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
    <header className="sticky top-0 z-30 w-full border-b border-[#e5e2d9] bg-[#f7f6f2]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between px-6 py-4 lg:px-[80px]">
        <Link href="/" className="flex shrink-0 items-center gap-[10px]">
          <LogoOrb size={28} />
          <span className="text-[16px] font-semibold tracking-[-0.015em] text-[#1c1b18]">
            Infinite
          </span>
        </Link>

        <nav
          className="hidden items-center gap-[30px] text-[14px] md:flex"
          aria-label="Primary"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = item.id === active;
            return (
              <Link
                key={item.id}
                href={item.href}
                className={
                  isActive
                    ? "font-medium text-[#1c1b18]"
                    : "font-normal text-[#6b6960] transition-colors hover:text-[#1c1b18]"
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-[12px]">
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-[7px] rounded-full bg-[#efede7] px-[12px] py-[7px] text-[13px] font-medium text-[#1c1b18] transition-colors hover:bg-[#e5e2d9]"
          >
            <img
              alt=""
              src="/assets/df8eb98652983a6e.svg"
              width={16}
              height={16}
              className="shrink-0"
            />
            <span>GitHub</span>
          </a>
          <Link
            href="/login"
            className="hidden text-[13.5px] font-medium text-[#1c1b18] transition-colors hover:text-[#0064d4] sm:inline"
          >
            Sign in
          </Link>
          <a
            href={WEBAPP_URL}
            className="inline-flex items-center justify-center rounded-full bg-[#23221d] px-[18px] py-[9px] text-[13.5px] font-medium text-[#f7f6f2] transition-colors hover:bg-[#34322b]"
          >
            Open Live App
          </a>
        </div>
      </div>

      {/* Mobile navigation row */}
      <nav
        className="flex items-center gap-5 overflow-x-auto border-t border-[#e5e2d9]/70 px-6 py-2.5 text-[13px] md:hidden"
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
