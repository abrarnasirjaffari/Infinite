"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";

const EXPLAINER_VIDEO_SRC = "/videos/infinite-explainer.mp4?v=1";
const EXPLAINER_POSTER_SRC = "/videos/infinite-explainer-poster.jpg?v=1";

export function HeroAppWalkthrough() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = false;
    vid.volume = 1;
    if (!prefersReduced) {
      // Attempt unmuted autoplay; if browser policy blocks unmuted autoplay,
      // stay paused with sound active so clicking play starts with audio on.
      vid.play().catch(() => {});
    }
  }, [prefersReduced]);

  return (
    <div className="relative isolate z-0 w-full overflow-hidden rounded-[18px] border border-[#dcd9ce] bg-[#111112] shadow-[0_30px_70px_-18px_rgba(24,23,20,0.22)]">
      <div className="relative aspect-video w-full">
        <video
          ref={videoRef}
          src={EXPLAINER_VIDEO_SRC}
          poster={EXPLAINER_POSTER_SRC}
          controls
          playsInline
          preload="metadata"
          className="size-full object-cover"
        />
      </div>
    </div>
  );
}
