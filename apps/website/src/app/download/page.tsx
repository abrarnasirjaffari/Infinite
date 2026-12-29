"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Copy } from "lucide-react";
import {
  HeroEntrance,
  MOTION_TIMING,
  Reveal,
  StaggerCard,
} from "@/components/MotionPrimitives";
import { SiteFooter } from "@/components/SiteFooter";
import { GITHUB_URL, SiteHeader, WEBAPP_URL } from "@/components/SiteHeader";

const PLATFORMS = [
  {
    name: "macOS",
    desc: "Thin Tauri v2 (Apple Silicon & Intel) · Menu-bar tray + native OS Approval Firewall & 80% budget alerts",
    file: "Infinite-0.1.0-universal.dmg · apps/desktop",
    cta: "Download for macOS",
  },
  {
    name: "Windows",
    desc: "Thin Tauri v2 (Windows 10/11 x64) · System tray status + Windows toast alerts + Emergency Stop",
    file: "Infinite-0.1.0-setup.exe · apps/desktop",
    cta: "Download for Windows",
  },
  {
    name: "Linux",
    desc: "Thin Tauri v2 (AppImage & .deb) · Freedesktop system tray + native approval notification bridge",
    file: "Infinite-0.1.0-x86_64.AppImage · apps/desktop",
    cta: "Download for Linux",
  },
] as const;

const LOCAL_SNIPPET = `git clone https://github.com/abrarnasirjaffari/Infinite.git && cd Infinite
cp .env.example .env
pnpm infinite:doctor && pnpm dev:api`;

const FLY_SNIPPET = `pnpm dev:webapp & pnpm dev:desktop
fly launch --config fly.toml`;

export default function DownloadPage() {
  const [copied, setCopied] = useState<"local" | "fly" | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const prefersReduced = useReducedMotion();

  async function handleCopy(kind: "local" | "fly", text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#1c1b18]">
      <SiteHeader active="download" />

      <main className="relative z-0 mx-auto max-w-[1440px]">
        {/* Hero + Judge Banner */}
        <section className="flex flex-col gap-[22px] px-6 pb-[40px] pt-[64px] lg:px-[80px]">
          <h1 className="anim-hero-title max-w-[780px] text-[36px] font-normal leading-[1.14] tracking-[-0.028em] text-[#1c1b18] sm:text-[46px]">
            Download Infinite.
            <br />
            Or launch live on Fly.io.
          </h1>
          <HeroEntrance delay={0.12} y={14}>
            <p className="max-w-[680px] text-[16.5px] leading-[1.55] text-[#6b6960]">
              Judges can open the hosted Web App with zero installation. For
              native menu-bar status and OS Approval Firewall notifications,
              grab the lightweight Desktop App or self-host in 3 commands.
            </p>
          </HeroEntrance>

          <HeroEntrance delay={0.2} y={18}>
            <div className="flex flex-col items-start justify-between gap-4 rounded-[12px] bg-[#23221d] px-[24px] py-[18px] shadow-[0_14px_32px_-12px_rgba(24,23,20,0.3)] sm:flex-row sm:items-center">
              <div className="flex flex-col gap-[4px]">
                <span className="inline-flex items-center gap-2 font-mono text-[10.5px] font-bold tracking-wide text-[#34d399]">
                  <span className="relative flex size-2">
                    <span className="anim-live-ring absolute inline-flex size-full rounded-full bg-[#34d399]/60" />
                    <span className="relative inline-flex size-2 rounded-full bg-[#34d399]" />
                  </span>
                  JUDGING FLY.IO HACK-MAS 2026?
                </span>
                <p className="text-[14px] text-[#eae8e1]">
                  Skip local installation — launch the live hosted Web App with
                  pre-provisioned Fly.io Sprite &amp; Approval Firewall.
                </p>
              </div>
              <motion.a
                href={WEBAPP_URL}
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                className="shrink-0 rounded-full bg-[#f7f6f2] px-[18px] py-[10px] text-[13.5px] font-medium text-[#1c1b18] transition-colors hover:bg-[#eae8e1]"
              >
                Open Live Web App -&gt;
              </motion.a>
            </div>
          </HeroEntrance>
        </section>

        {/* 3 OS Cards */}
        <section className="grid grid-cols-1 gap-[16px] px-6 pb-[48px] md:grid-cols-3 lg:px-[80px]">
          {PLATFORMS.map((os, idx) => (
            <StaggerCard
              key={os.name}
              index={idx}
              stagger={MOTION_TIMING.cardStagger}
              hoverY={-4}
              className="flex flex-col items-start gap-[14px] rounded-[12px] border border-transparent bg-[#efede7] p-[28px] transition-all duration-200 hover:border-[#dcd8cc] hover:bg-[#ebe8e0] hover:shadow-[0_14px_30px_-14px_rgba(28,27,24,0.14)]"
            >
              <h2 className="text-[24px] font-medium tracking-[-0.01em] text-[#1c1b18]">
                {os.name}
              </h2>
              <p className="text-[14px] leading-[1.5] text-[#6b6960]">
                {os.desc}
              </p>
              <code className="font-mono text-[11.5px] font-medium text-[#4a4842]">
                {os.file}
              </code>
              <motion.a
                href={`${GITHUB_URL}/releases`}
                target="_blank"
                rel="noreferrer"
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                onClick={() => {
                  setDownloading(os.name);
                  setTimeout(() => setDownloading(null), 2500);
                }}
                className="mt-auto inline-flex items-center justify-center rounded-full bg-[#23221d] px-[18px] py-[10px] text-[13.5px] font-medium text-[#f7f6f2] transition-colors hover:bg-[#34322b]"
              >
                {downloading === os.name
                  ? `Opening ${os.name} release...`
                  : os.cta}
              </motion.a>
            </StaggerCard>
          ))}
        </section>

        {/* Gallery CLI Self-Host Stage */}
        <Reveal y={26}>
          <section className="px-6 pb-[20px] lg:px-[80px]">
            <div className="relative flex items-center justify-center overflow-hidden rounded-[12px] p-4 sm:p-8 lg:min-h-[400px] lg:px-14 lg:py-12">
              <img
                alt="Alpine lake painting backdrop"
                src="/assets/295b33304f8e2442.png"
                className="anim-painting-drift pointer-events-none absolute inset-0 size-full rounded-[12px] object-cover"
              />
              <div className="relative z-10 grid w-full max-w-[1120px] grid-cols-1 overflow-hidden rounded-[12px] border border-[#34322c] bg-[#1b1a17] font-mono shadow-[0px_24px_60px_-8px_rgba(26,23,18,0.35)] lg:grid-cols-2">
                <div className="flex flex-col gap-[12px] border-b border-[#2e2c27] p-[28px] lg:border-b-0 lg:border-r">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#34d399]">
                      LOCAL PC SELF-HOST (3 COMMANDS)
                    </span>
                    <motion.button
                      type="button"
                      whileTap={prefersReduced ? undefined : { scale: 0.94 }}
                      onClick={() => handleCopy("local", LOCAL_SNIPPET)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#2a2824] px-2 py-1 text-[10.5px] text-[#eae8e1] transition-colors hover:bg-[#383530]"
                    >
                      {copied === "local" ? (
                        <>
                          <Check className="size-3 text-[#34d399]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="size-3" />
                          Copy
                        </>
                      )}
                    </motion.button>
                  </div>
                  <p className="text-[11.5px] text-[#7a766d]">
                    # 1. Clone open-source repository
                  </p>
                  <p className="overflow-x-auto text-[11.5px] font-medium text-[#f7f6f2]">
                    $ git clone
                    https://github.com/abrarnasirjaffari/Infinite.git &amp;&amp;
                    cd Infinite
                  </p>
                  <p className="text-[11.5px] text-[#7a766d]">
                    # 2. Configure keys (injected outside Sprite via Sprites
                    Connectors)
                  </p>
                  <p className="text-[11.5px] font-medium text-[#f7f6f2]">
                    $ cp .env.example .env
                  </p>
                  <p className="text-[11.5px] text-[#7a766d]">
                    # 3. Verify all 14 live health checks &amp; start Control
                    Plane
                  </p>
                  <p className="text-[11.5px] font-medium text-[#f7f6f2]">
                    $ pnpm infinite:doctor &amp;&amp; pnpm dev:api
                  </p>
                </div>

                <div className="flex flex-col gap-[12px] p-[28px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#34d399]">
                      THIN TAURI V2 DESKTOP + FLY.IO SPRITES
                    </span>
                    <motion.button
                      type="button"
                      whileTap={prefersReduced ? undefined : { scale: 0.94 }}
                      onClick={() => handleCopy("fly", FLY_SNIPPET)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#2a2824] px-2 py-1 text-[10.5px] text-[#eae8e1] transition-colors hover:bg-[#383530]"
                    >
                      {copied === "fly" ? (
                        <>
                          <Check className="size-3 text-[#34d399]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="size-3" />
                          Copy
                        </>
                      )}
                    </motion.button>
                  </div>
                  <p className="text-[11.5px] text-[#7a766d]">
                    # 1. Run WebApp (:3001) + Tauri v2 Desktop (Tray + OS
                    Alerts)
                  </p>
                  <p className="text-[11.5px] font-medium text-[#f7f6f2]">
                    $ pnpm dev:webapp &amp;&amp; pnpm dev:desktop
                  </p>
                  <p className="text-[11.5px] text-[#7a766d]">
                    # 2. Deploy Control Plane &amp; sync zero-key Sprites
                    Connectors
                  </p>
                  <p className="overflow-x-auto text-[11.5px] font-medium text-[#f7f6f2]">
                    $ fly launch --config fly.toml &amp;&amp; pnpm
                    sprite:sync-connectors
                  </p>
                  <p className="text-[11.5px] text-[#7a766d]">
                    # 3. Pair Telegram &amp; Slack or click Test OS Approval
                    Alert
                  </p>
                  <p className="text-[11.5px] font-medium text-[#34d399]">
                    -&gt; 1-tap Approval Firewall alerts on Desktop, Web &amp;
                    Phone
                  </p>
                </div>
              </div>
            </div>
          </section>
        </Reveal>
      </main>

      <Reveal y={18}>
        <SiteFooter primaryCtaLabel="Launch Live Web App ->" />
      </Reveal>
    </div>
  );
}
