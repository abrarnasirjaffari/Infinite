"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Code2,
  FileSearch,
  FolderGit2,
  Lock,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";

interface DemoVideoTrack {
  id: "technical" | "non-technical" | "existing-project";
  indexLabel: string;
  title: string;
  shortLabel: string;
  category: string;
  src: string;
  poster: string;
  promptTyped: string;
  highlights: string[];
}

const DEMO_TRACKS: DemoVideoTrack[] = [
  {
    id: "technical",
    indexLabel: "01",
    title: "Technical",
    shortLabel: "New Project · Code + QA + Deploy",
    category: "Technical",
    src: "/videos/demo-technical.mp4?v=2",
    poster: "/videos/demo-technical-poster.jpg?v=2",
    promptTyped:
      "Build a Stripe-like startup site with Home, Pricing annual toggle, and Docs. Verify mobile & desktop in Blood Browser, $15 cap.",
    highlights: [
      "Gemini PM Brain (CEO/CTO/CFO/CMO)",
      "OpenCode Sprite Worker",
      "NOCA Quality Gate + Preview",
      "Approval Firewall → Box Proof",
    ],
  },
  {
    id: "non-technical",
    indexLabel: "02",
    title: "Non-Technical",
    shortLabel: "Research · Pricing Brief + Slack + Box",
    category: "Non-Technical",
    src: "/videos/demo-non-technical.mp4?v=2",
    poster: "/videos/demo-non-technical-poster.jpg?v=2",
    promptTyped:
      "Research top 5 cloud sandbox competitors, build a 1-page pricing brief PDF in Box, and ask before posting to #launches on Slack.",
    highlights: [
      "Blood Browser Live Research",
      "Executive Brief Generated",
      "Approval Firewall Before Slack",
      "Box Proof Vault + Memory",
    ],
  },
  {
    id: "existing-project",
    indexLabel: "03",
    title: "Existing Project",
    shortLabel: "GitHub Repo · Inspect + Fix + Draft PR",
    category: "Existing Project",
    src: "/videos/demo-existing-project.mp4?v=3",
    poster: "/videos/demo-existing-project-poster.jpg?v=3",
    promptTyped:
      "Fix mobile pricing overflow in github.com/abrarnasirjaffari/Infinite, verify 390px & 1440px in Blood Browser, and open a Draft PR as infinite[bot].",
    highlights: [
      "GitHub Repo Stack Inspect",
      "Pre-Edit Fly.io Snapshot Armed",
      "infinite[bot] Draft PR (0 keys)",
      "Goals & 1-Click Undo Points",
    ],
  },
];

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function HeroAppWalkthrough() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5>(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const prefersReduced = useReducedMotion();

  const activeTrack = DEMO_TRACKS[activeIndex];
  const nextTrack = DEMO_TRACKS[(activeIndex + 1) % DEMO_TRACKS.length];

  const selectTrack = useCallback((idx: number) => {
    setActiveIndex((idx + DEMO_TRACKS.length) % DEMO_TRACKS.length);
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(true);
  }, []);

  // Sync playback rate & autoplay when track changes
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.playbackRate = playbackRate;
    if (isPlaying && !prefersReduced) {
      vid.play().catch(() => {
        setIsPlaying(false);
      });
    }
  }, [activeIndex, playbackRate, isPlaying, prefersReduced]);

  function togglePlay() {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  }

  function handleReplay() {
    const vid = videoRef.current;
    if (!vid) return;
    vid.currentTime = 0;
    vid
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  }

  function handleSeek(e: React.MouseEvent<HTMLDivElement>) {
    const vid = videoRef.current;
    if (!vid || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    vid.currentTime = ratio * duration;
    setCurrentTime(ratio * duration);
  }

  function handleFullscreen() {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.requestFullscreen) {
      void vid.requestFullscreen();
    }
  }

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="relative isolate z-0 flex w-full flex-col gap-4">
      {/* Top 3-Track Switcher + Playback Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Choose real WebApp demo recording"
          className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[#e2dfd5] bg-[#efede7] p-1"
        >
          {DEMO_TRACKS.map((track, idx) => {
            const selected = idx === activeIndex;
            const Icon =
              track.id === "technical"
                ? Code2
                : track.id === "non-technical"
                  ? FileSearch
                  : FolderGit2;
            return (
              <button
                key={track.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => selectTrack(idx)}
                className={`relative inline-flex cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                  selected
                    ? "text-[#1c1b18]"
                    : "text-[#6b6960] hover:text-[#1c1b18]"
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId="hero-demo-track-pill"
                    transition={
                      prefersReduced
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 460, damping: 34 }
                    }
                    className="absolute inset-0 rounded-full bg-white shadow-[0_1px_3px_rgba(24,23,20,0.1)]"
                  />
                )}
                <Icon className="relative z-10 size-3.5 shrink-0" />
                <span className="relative z-10">{track.title}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 font-mono text-[11px] text-[#6b6960] sm:inline-flex">
            <span className="relative flex size-2">
              <span className="anim-live-ring absolute inline-flex size-full rounded-full bg-[#16803c]/60" />
              <span className="relative inline-flex size-2 rounded-full bg-[#16803c]" />
            </span>
            Real WebApp Recording · 1440×900
          </span>
          <button
            type="button"
            onClick={() => setPlaybackRate((r) => (r === 1 ? 1.5 : 1))}
            className="inline-flex h-8 cursor-pointer items-center justify-center rounded-full border border-[#e2dfd5] bg-white px-3 font-mono text-[11.5px] font-medium text-[#1c1b18] transition-colors hover:bg-[#efede7]"
            title="Toggle playback speed"
          >
            {playbackRate}×
          </button>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? "Pause video" : "Play video"}
            className="flex size-8 cursor-pointer items-center justify-center rounded-full border border-[#e2dfd5] bg-white text-[#1c1b18] transition-colors hover:bg-[#efede7]"
          >
            {isPlaying ? (
              <Pause className="size-3.5" />
            ) : (
              <Play className="ml-0.5 size-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={handleReplay}
            aria-label="Replay current video"
            className="flex size-8 cursor-pointer items-center justify-center rounded-full border border-[#e2dfd5] bg-white text-[#1c1b18] transition-colors hover:bg-[#efede7]"
          >
            <RotateCcw className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Crisp Studio Frame Hosting the Real WebApp Video */}
      <div className="overflow-hidden rounded-[18px] border border-[#dcd9ce] bg-white shadow-[0_30px_70px_-18px_rgba(24,23,20,0.22)]">
        {/* Minimal Window Chrome */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eaecef] bg-[#f7f7f8] px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="size-2.5 rounded-full bg-[#ff5f56]" />
              <span className="size-2.5 rounded-full bg-[#ffbd2e]" />
              <span className="size-2.5 rounded-full bg-[#27c93f]" />
            </div>
            <span className="font-mono text-[11.5px] font-semibold text-[#111112]">
              {activeTrack.indexLabel} / {activeTrack.title}
            </span>
            <span className="hidden font-mono text-[11px] text-[#65686d] md:inline">
              — {activeTrack.shortLabel}
            </span>
          </div>

          <div className="flex items-center gap-3 font-mono text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-[#16803c]">
              <Lock className="size-3" />
              0 keys in Sprite
            </span>
            <button
              type="button"
              onClick={handleFullscreen}
              title="Fullscreen"
              aria-label="Open video fullscreen"
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#e2e4e8] bg-white px-2 py-0.5 text-[#45474b] transition-colors hover:bg-[#f1f2f4]"
            >
              <Maximize2 className="size-3" />
              <span className="hidden sm:inline">Fullscreen</span>
            </button>
          </div>
        </div>

        {/* Real 16:10 WebApp Screen Recording */}
        <div className="relative aspect-[16/10] w-full bg-[#fcfcfc]">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTrack.id}
              initial={prefersReduced ? false : { opacity: 0.4, scale: 0.995 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={prefersReduced ? undefined : { opacity: 0.4 }}
              transition={{ duration: 0.22 }}
              className="relative size-full"
            >
              <video
                ref={videoRef}
                key={activeTrack.src}
                src={activeTrack.src}
                poster={activeTrack.poster}
                muted
                playsInline
                autoPlay={!prefersReduced}
                preload="metadata"
                onClick={togglePlay}
                onLoadedMetadata={(e) => {
                  const vid = e.currentTarget;
                  vid.playbackRate = playbackRate;
                  setDuration(vid.duration || 0);
                }}
                onTimeUpdate={(e) => {
                  setCurrentTime(e.currentTarget.currentTime);
                }}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => {
                  selectTrack(activeIndex + 1);
                }}
                className="size-full cursor-pointer object-cover"
              />

              {/* Subtle Centered Play Indicator When Paused */}
              {!isPlaying && (
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label="Play video"
                  className="absolute inset-0 flex cursor-pointer items-center justify-center bg-black/15 transition-colors hover:bg-black/20"
                >
                  <span className="flex size-16 items-center justify-center rounded-full bg-[#1c1b18]/90 text-white shadow-2xl backdrop-blur-sm transition-transform hover:scale-105">
                    <Play className="ml-1 size-7 fill-current" />
                  </span>
                </button>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Interactive Scrubber + Prompt & Verified Flow Strip */}
        <div className="border-t border-[#eaecef] bg-[#fafaf9] px-4 py-3 sm:px-5">
          {/* Interactive Progress Scrubber */}
          <div className="mb-3 flex items-center gap-3">
            <span className="w-9 font-mono text-[11px] tabular-nums text-[#65686d]">
              {formatTime(currentTime)}
            </span>
            <div
              role="slider"
              aria-label="Video progress"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(currentTime)}
              tabIndex={0}
              onClick={handleSeek}
              className="group relative h-2 flex-1 cursor-pointer rounded-full bg-[#e6e4dc]"
            >
              <div
                className="h-full rounded-full bg-[#0064d4] transition-[width] duration-100"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="w-9 text-right font-mono text-[11px] tabular-nums text-[#65686d]">
              {formatTime(duration)}
            </span>
          </div>

          {/* Typed Prompt + Next Video CTA */}
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                <span className="rounded-full bg-[#ebf4ff] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#0064d4]">
                  Prompt Typed
                </span>
                <span className="truncate font-medium text-[#1c1b18]">
                  &ldquo;{activeTrack.promptTyped}&rdquo;
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10.5px] text-[#6b6960]">
                {activeTrack.highlights.map((h, i) => (
                  <span key={h} className="inline-flex items-center gap-1.5">
                    {i > 0 && <span className="text-[#c5c2b8]">·</span>}
                    <span>{h}</span>
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => selectTrack(activeIndex + 1)}
              className="group inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#dedbd0] bg-white px-3.5 py-1.5 font-mono text-[11.5px] font-medium text-[#1c1b18] transition-colors hover:bg-[#efede7]"
            >
              <span>
                Next: {nextTrack.indexLabel} · {nextTrack.title}
              </span>
              <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
