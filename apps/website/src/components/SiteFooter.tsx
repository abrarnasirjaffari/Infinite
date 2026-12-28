import Link from "next/link";
import { LogoOrb } from "./LogoOrb";
import { GITHUB_URL, WEBAPP_URL } from "./SiteHeader";

interface SiteFooterProps {
  primaryCtaLabel?: string;
}

export function SiteFooter({
  primaryCtaLabel = "Open Live Web App ->",
}: SiteFooterProps) {
  return (
    <footer className="w-full">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-[64px] px-6 pb-[56px] pt-[88px] lg:px-[80px]">
        <div className="flex flex-col items-center gap-[22px] text-center">
          <h2 className="text-[40px] font-normal leading-tight tracking-[-0.03em] text-[#1c1b18] sm:text-[54px]">
            Try Infinite now.
          </h2>
          <div className="flex flex-wrap items-center justify-center gap-[12px]">
            <a
              href={WEBAPP_URL}
              className="inline-flex items-center justify-center rounded-full bg-[#23221d] px-[24px] py-[13px] text-[15px] font-medium text-[#f7f6f2] transition-colors hover:bg-[#34322b]"
            >
              {primaryCtaLabel}
            </a>
            <Link
              href="/download"
              className="inline-flex items-center justify-center rounded-full bg-[#eae8e1] px-[22px] py-[13px] text-[15px] font-medium text-[#1c1b18] transition-colors hover:bg-[#e1ded5]"
            >
              Download Desktop App
            </Link>
          </div>
        </div>

        <div className="flex flex-col items-center justify-between gap-4 border-t border-[#e5e2d9] pt-[28px] text-[13px] text-[#6b6960] sm:flex-row">
          <div className="flex items-center gap-[10px]">
            <LogoOrb size={20} />
            <span>
              © 2026 Infinite &nbsp;·&nbsp; MIT Open Source &nbsp;·&nbsp; Built
              for Fly.io Hack-mas 2026
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <Link href="/" className="hover:text-[#1c1b18]">
              Home
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/firewall" className="hover:text-[#1c1b18]">
              Approval Firewall
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/docs" className="hover:text-[#1c1b18]">
              Docs
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/download" className="hover:text-[#1c1b18]">
              Download &amp; Self-Host
            </Link>
            <span aria-hidden="true">·</span>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#1c1b18]"
            >
              GitHub
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
