"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CheckCircle2, RotateCcw, Shield } from "lucide-react";
import { LogoOrb } from "./LogoOrb";
import { MOTION_TIMING, SPRING_SMOOTH, SPRING_SNAPPY } from "./MotionPrimitives";
import { WEBAPP_URL } from "./SiteHeader";

const PROOF_ROWS = [
  ["Homepage & responsive navigation", "3 viewport screenshots"],
  ["Pricing page (auto-fixed annual toggle)", "Passed mobile & desktop"],
  ["Automated Playwright checks", "14 / 14 passed"],
  ["Approval Firewall sign-off", "Approved by Abrar · Snapshot #14"],
] as const;

export function CompetitorResearchInteractiveCard() {
  const [status, setStatus] = useState<"pending" | "approved" | "editing">(
    "pending"
  );
  const prefersReduced = useReducedMotion();

  return (
    <div className="relative flex w-full items-center justify-center overflow-hidden rounded-[10px] p-4 sm:p-8 lg:min-h-[468px] lg:flex-1 lg:p-11">
      <img
        alt="Coastal hills painting backdrop"
        src="/assets/97d357e16513e08f.png"
        className="anim-painting-drift pointer-events-none absolute inset-0 size-full rounded-[10px] object-cover"
      />
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 20, scale: 0.985 }}
        whileInView={{ opacity: 1, y: 0, scale: 1 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={SPRING_SMOOTH}
        className="relative z-10 flex w-full max-w-[678px] flex-col gap-[14px] rounded-[14px] border border-white/80 bg-[#fcfcfc] p-5 font-[family-name:var(--font-inter)] shadow-[0_24px_60px_-8px_rgba(20,20,18,0.28)] sm:p-[24px]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eaecef] pb-[10px]">
          <div className="flex items-center gap-[10px]">
            <LogoOrb size={28} />
            <span className="text-[14.5px] font-semibold text-[#111112]">
              Competitor pricing brief
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#65686d]">
            <span className="relative flex size-2">
              <span className="anim-live-ring absolute inline-flex size-full rounded-full bg-[#16803c]/60" />
              <span className="relative inline-flex size-2 rounded-full bg-[#16803c]" />
            </span>
            $1.85 of $5.00 budget
          </span>
        </div>

        <motion.div
          initial={prefersReduced ? false : { opacity: 0, x: 14 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ ...SPRING_SMOOTH, delay: 0.08 }}
          className="flex justify-end"
        >
          <div className="max-w-[452px] rounded-[20px] rounded-br-[5px] bg-[#cbe5ff] px-[16px] py-[10px] text-[13px] leading-[1.45] text-[#111112]">
            Compare pricing across our top 12 competitors, write a 1-page
            summary PDF, and ask me before posting it to #launches in Slack.
          </div>
        </motion.div>

        <motion.div
          initial={prefersReduced ? false : { opacity: 0, x: -14 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ ...SPRING_SMOOTH, delay: 0.16 }}
          className="max-w-[482px] rounded-[20px] rounded-bl-[5px] bg-[#e9eaeb] px-[16px] py-[10px] text-[13px] leading-[1.45] text-[#111112]"
        >
          Done — I verified all 12 pricing pages live, caught 2 outdated tiers
          from last quarter, and saved the finished PDF + citations in Box.
        </motion.div>

        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ ...SPRING_SMOOTH, delay: 0.24 }}
          className="mt-auto rounded-[18px] border border-[#eaecef] bg-white p-[16px] shadow-[0_6px_18px_rgba(0,0,0,0.04)]"
        >
          <AnimatePresence mode="wait">
            {status === "approved" ? (
              <motion.div
                key="approved"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRING_SNAPPY}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <div className="inline-flex items-center gap-2 rounded-full bg-[#ecfdf3] px-3.5 py-1.5 text-[12.5px] font-semibold text-[#16803c]">
                  <CheckCircle2 className="size-4" />
                  Posted to #launches · Box Proof #0051 saved
                </div>
                <button
                  type="button"
                  onClick={() => setStatus("pending")}
                  className="inline-flex cursor-pointer items-center gap-1 text-[12px] font-medium text-[#65686d] hover:text-[#111112]"
                >
                  <RotateCcw className="size-3" />
                  Reset
                </button>
              </motion.div>
            ) : status === "editing" ? (
              <motion.div
                key="editing"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRING_SNAPPY}
                className="flex flex-col gap-2.5"
              >
                <div className="text-[12px] font-medium text-[#111112]">
                  Draft Slack message (#launches):
                </div>
                <div className="rounded-[10px] border border-[#eaecef] bg-[#f8f9fa] px-3 py-2 text-[12px] text-[#3b3d40]">
                  &ldquo;Q1 pricing brief ready — 12 live vendors checked, 2
                  tier shifts flagged. Full PDF in Box #0051.&rdquo;
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStatus("approved")}
                    className="cursor-pointer rounded-full bg-[#0064d4] px-4 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#0055b8]"
                  >
                    Approve &amp; Post
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatus("pending")}
                    className="cursor-pointer rounded-full bg-[#f3f4f5] px-3.5 py-1.5 text-[12.5px] font-medium text-[#111112] hover:bg-[#e7e9ec]"
                  >
                    Cancel
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="pending"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRING_SNAPPY}
                className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"
              >
                <div className="flex flex-col gap-[3px]">
                  <div className="flex items-center gap-[7px]">
                    <Shield className="size-[16px] text-[#0064d4]" />
                    <span className="text-[14px] font-semibold text-[#111112]">
                      Post summary to #launches on Slack?
                    </span>
                  </div>
                  <span className="text-[12px] text-[#65686d]">
                    Includes Box PDF link · 12 verified sources · $1.85 total
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-[8px]">
                  <motion.button
                    type="button"
                    whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                    onClick={() => setStatus("approved")}
                    className="cursor-pointer rounded-full bg-[#0064d4] px-[18px] py-[9px] text-[13px] font-semibold text-white transition-colors hover:bg-[#0055b8]"
                  >
                    Approve
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                    onClick={() => setStatus("editing")}
                    className="cursor-pointer rounded-full bg-[#f3f4f5] px-[16px] py-[9px] text-[13px] font-medium text-[#111112] transition-colors hover:bg-[#e7e9ec]"
                  >
                    Edit
                  </motion.button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </motion.div>
    </div>
  );
}

export function ProofReceiptInteractiveCard() {
  const prefersReduced = useReducedMotion();

  return (
    <div className="relative flex w-full items-center justify-center overflow-hidden rounded-[10px] p-4 sm:p-8 lg:min-h-[468px] lg:flex-1 lg:p-11">
      <img
        alt="Pine sunset painting backdrop"
        src="/assets/5311c4f14cc46699.png"
        className="anim-painting-drift pointer-events-none absolute inset-0 size-full rounded-[10px] object-cover"
      />
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 20, scale: 0.985 }}
        whileInView={{ opacity: 1, y: 0, scale: 1 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={SPRING_SMOOTH}
        className="relative z-10 flex w-full max-w-[678px] flex-col gap-[12px] rounded-[14px] border border-white/80 bg-[#fcfcfc] p-5 font-[family-name:var(--font-inter)] shadow-[0_24px_60px_-8px_rgba(20,20,18,0.3)] sm:p-[26px]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[17px] font-semibold text-[#111112]">
              Proof Receipt #0042 · Acme Cloud
            </div>
            <div className="text-[12.5px] text-[#65686d]">
              Archived immutably in Box · Keys stayed outside Sprite
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-[5px] rounded-full bg-[#ecfdf3] px-[12px] py-[5px] text-[12px] font-semibold text-[#16803c]">
            <CheckCircle2 className="size-[14px]" />
            Verified
          </span>
        </div>

        {PROOF_ROWS.map(([label, result], idx) => (
          <motion.div
            key={label}
            initial={prefersReduced ? false : { opacity: 0, x: -10 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{
              ...SPRING_SMOOTH,
              delay: 0.08 + idx * MOTION_TIMING.proofRowStagger,
            }}
            className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eaecef] py-[9px]"
          >
            <span className="text-[13.5px] font-medium text-[#111112]">
              {label}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#16803c]">
              <CheckCircle2 className="size-3.5" />
              {result}
            </span>
          </motion.div>
        ))}

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-[4px]">
          <span className="text-[14px] font-semibold text-[#111112]">
            Total spent: $7.00 of $15.00 budget cap
          </span>
          <motion.a
            href={WEBAPP_URL}
            whileHover={prefersReduced ? undefined : { y: -1 }}
            whileTap={prefersReduced ? undefined : { scale: 0.97 }}
            className="rounded-full bg-[#0064d4] px-[16px] py-[9px] text-[13px] font-semibold text-white transition-colors hover:bg-[#0055b8]"
          >
            Open in Box
          </motion.a>
        </div>
      </motion.div>
    </div>
  );
}
