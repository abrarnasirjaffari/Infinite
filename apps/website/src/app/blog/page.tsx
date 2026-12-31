"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import {
  HeroEntrance,
  Reveal,
  SPRING_SMOOTH,
} from "@/components/MotionPrimitives";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export default function BlogPage() {
  const prefersReduced = useReducedMotion();

  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#1c1b18]">
      <SiteHeader active="blog" />

      <main className="relative z-0 mx-auto max-w-[1440px] px-6 py-14 lg:px-20">
        <div className="pb-10">
          <h1 className="anim-hero-title text-[38px] font-normal leading-[1.1] tracking-[-0.03em] text-[#1c1b18] sm:text-[48px]">
            Blog
          </h1>
          <HeroEntrance delay={0.08} y={12}>
            <p className="mt-2 text-[15.5px] text-[#6b6960]">
              Practical guides for running autonomous agents with zero upfront
              cloud or API bills.
            </p>
          </HeroEntrance>
        </div>

        <motion.article
          initial={prefersReduced ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={prefersReduced ? undefined : { y: -3 }}
          transition={SPRING_SMOOTH}
          className="group overflow-hidden rounded-[18px] border border-[#e5e2d9] bg-white shadow-[0_8px_30px_-14px_rgba(28,27,24,0.12)] transition-all duration-200 hover:border-[#cfcbb8] hover:shadow-[0_20px_44px_-18px_rgba(28,27,24,0.18)]"
        >
          <Link
            href="/blog/how-to-use-infinite-for-free"
            className="grid grid-cols-1 items-center lg:grid-cols-12"
          >
            <div className="relative aspect-video w-full overflow-hidden bg-[#efede7] lg:col-span-6 lg:aspect-[16/10] lg:h-full">
              <img
                src="/blog/free-infinite-hero.jpg"
                alt="How to use Infinite for free — Fly.io Sprites and free AI API keys"
                className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
            </div>

            <div className="flex flex-col items-start gap-4 p-7 sm:p-9 lg:col-span-6 lg:p-11">
              <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#0064d4]">
                GUIDE · 3 MIN READ · FREE STACK
              </span>
              <h2 className="text-[28px] font-medium leading-[1.16] tracking-[-0.025em] text-[#1c1b18] transition-colors group-hover:text-[#0064d4] sm:text-[34px]">
                How to use Infinite for free
              </h2>
              <p className="text-[15.5px] leading-[1.6] text-[#6b6960]">
                Get free Fly.io cloud computers, connect them to Infinite in a
                minute, and use free AI API keys from Google AI Studio,
                OpenRouter, OpenCode Zen, and Groq.
              </p>
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#1c1b18] px-5 py-2.5 text-[13.5px] font-medium text-[#f7f6f2] transition-all duration-200 group-hover:bg-[#0064d4]">
                <span>Read full guide</span>
                <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" />
              </span>
            </div>
          </Link>
        </motion.article>
      </main>

      <Reveal y={18}>
        <SiteFooter />
      </Reveal>
    </div>
  );
}
