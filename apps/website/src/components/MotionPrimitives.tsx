"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";

/*
 * HOMEPAGE MOTION STORYBOARD
 *     0ms — Header ready (scrolls naturally with page)
 *    40ms — Hero headline spring reveal (y: 18 -> 0, subtle blur clear)
 *   140ms — Hero CTA row glides up
 *   220ms — 4K Card-Shuffle Walkthrough deck enters with gentle spring
 * Scroll  — Each section reveals once via viewport intersection with spring physics:
 *           • Partner logos: 45ms wave stagger + hover lift
 *           • ChannelsShowcase: layoutId sliding pill + AnimatePresence tab swap
 *           • Competitor Research & Proof Receipt: alive interactive cards + painting drift
 *           • Examples (3 cards): 75ms stagger + hover elevation
 *           • Agent Store (8 cards): 40ms wave stagger + tactile hover spring
 */
export const MOTION_TIMING = {
  heroTitleDelay: 0.04,
  heroCtaDelay: 0.14,
  heroDeckDelay: 0.22,
  partnerStagger: 0.045,
  cardStagger: 0.075,
  agentStagger: 0.04,
  proofRowStagger: 0.08,
} as const;

export const SPRING_SMOOTH = {
  type: "spring" as const,
  stiffness: 260,
  damping: 28,
  mass: 0.85,
};

export const SPRING_SNAPPY = {
  type: "spring" as const,
  stiffness: 420,
  damping: 32,
  mass: 0.7,
};

interface RevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  scale?: number;
}

export function Reveal({
  children,
  className = "",
  delay = 0,
  y = 22,
  scale = 1,
}: RevealProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y, scale }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ ...SPRING_SMOOTH, delay }}
    >
      {children}
    </motion.div>
  );
}

interface StaggerCardProps {
  children: ReactNode;
  index: number;
  stagger?: number;
  className?: string;
  hoverY?: number;
}

export function StaggerCard({
  children,
  index,
  stagger = MOTION_TIMING.cardStagger,
  className = "",
  hoverY = -3,
}: StaggerCardProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      whileHover={hoverY !== 0 ? { y: hoverY } : undefined}
      transition={{
        opacity: { duration: 0.42, delay: index * stagger, ease: [0.22, 1, 0.36, 1] },
        y: { ...SPRING_SMOOTH, delay: index * stagger },
      }}
    >
      {children}
    </motion.div>
  );
}

export function HeroEntrance({
  children,
  delay = 0,
  y = 18,
  className = "",
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...SPRING_SMOOTH, delay }}
    >
      {children}
    </motion.div>
  );
}
