"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileCode2,
  GitPullRequest,
  Globe,
  Lock,
  Mail,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Shuffle,
  Terminal,
} from "lucide-react";

type StageIndex = 0 | 1 | 2 | 3;

interface StageLog {
  atStage: StageIndex;
  time: string;
  actor: string;
  role: "CEO" | "CTO" | "CFO" | "CMO";
  text: string;
  tone?: "neutral" | "error" | "success" | "warn";
}

interface ReelCard {
  id: string;
  indexLabel: string;
  title: string;
  domain: string;
  track: "Technical" | "Non-Technical";
  modeLabel: string;
  windowUrl: string;
  budgetCap: number;
  stageBudgets: [number, number, number, number];
  stageLabels: [string, string, string, string];
  stageDurations: [number, number, number, number];
  snapshot: string;
  commandHash: string;
  firewallAction: string;
  firewallCommand: string;
  firewallCost: string;
  proofReceipt: string;
  logs: StageLog[];
}

const REEL_DECK: ReelCard[] = [
  {
    id: "website-build",
    indexLabel: "01",
    title: "Startup Website",
    domain: "Engineering · New Build",
    track: "Technical",
    modeLabel: "New Project · Blood Browser QA",
    windowUrl: "https://acme-cloud.fly.dev/pricing",
    budgetCap: 15,
    stageBudgets: [1.4, 4.1, 6.82, 7.0],
    stageLabels: [
      "Build Pricing",
      "Catch Mobile Defect",
      "Patch & Verify",
      "Firewall & Deploy",
    ],
    stageDurations: [2600, 2900, 2900, 3600],
    snapshot: "Snapshot #14",
    commandHash: "sha256:8f3c91a4e20b",
    firewallAction: "Deploy production build to acme-cloud.fly.dev",
    firewallCommand: "fly deploy --app acme-cloud --strategy rolling",
    firewallCost: "$0.18",
    proofReceipt: "Box Proof #0042 · 5 files signed",
    logs: [
      {
        atStage: 0,
        time: "14:21:02",
        actor: "gemini-helium",
        role: "CEO",
        text: "Planned 4 routes (Home, Pricing, Docs, Contact) · 310ms",
      },
      {
        atStage: 0,
        time: "14:21:05",
        actor: "claude-code",
        role: "CTO",
        text: "Wrote src/app/pricing/page.tsx + 3 tier cards",
      },
      {
        atStage: 1,
        time: "14:21:09",
        actor: "blood-browser",
        role: "CTO",
        text: "FAIL 390x844: missing annual toggle & +18px horizontal overflow",
        tone: "error",
      },
      {
        atStage: 2,
        time: "14:21:13",
        actor: "claude-code",
        role: "CTO",
        text: "Applied BillingToggle + responsive grid-cols-1 md:grid-cols-3",
      },
      {
        atStage: 2,
        time: "14:21:16",
        actor: "blood-browser",
        role: "CMO",
        text: "PASS 14/14 checks · 0px overflow on 390px & 1440px",
        tone: "success",
      },
      {
        atStage: 3,
        time: "14:21:17",
        actor: "firewall",
        role: "CFO",
        text: "HALT fly.deploy · Snapshot #14 armed · waiting for approval",
        tone: "warn",
      },
    ],
  },
  {
    id: "competitor-brief",
    indexLabel: "02",
    title: "Competitor Brief",
    domain: "Research · Live Crawl",
    track: "Non-Technical",
    modeLabel: "New Project · 12 Live Sources",
    windowUrl: "workspace://briefs/q1-competitor-pricing.pdf",
    budgetCap: 5,
    stageBudgets: [0.42, 1.18, 1.8, 1.85],
    stageLabels: [
      "Crawl 12 Vendors",
      "Flag Stale Tiers",
      "Compile Exec PDF",
      "Firewall & Slack",
    ],
    stageDurations: [2600, 2900, 2900, 3600],
    snapshot: "Snapshot #09",
    commandHash: "sha256:4d7a109c33ef",
    firewallAction: "Post Q1 Pricing Brief PDF to #launches in Slack",
    firewallCommand: "slack.postMessage --channel #launches --attach box://#0051",
    firewallCost: "$0.05",
    proofReceipt: "Box Proof #0051 · PDF + 12 citations",
    logs: [
      {
        atStage: 0,
        time: "09:10:01",
        actor: "blood-browser",
        role: "CTO",
        text: "Fetched 12 live pricing pages (HTTP 200 · avg 24ms)",
      },
      {
        atStage: 0,
        time: "09:10:04",
        actor: "gemini-4-neon",
        role: "CEO",
        text: "Normalized seat pricing & usage tiers across 12 vendors",
      },
      {
        atStage: 1,
        time: "09:10:08",
        actor: "proof-checker",
        role: "CFO",
        text: "FLAG: Render Team changed $19 -> $29; Modal GPU link missing",
        tone: "error",
      },
      {
        atStage: 2,
        time: "09:10:12",
        actor: "blood-browser",
        role: "CMO",
        text: "Re-verified live DOM · 12/12 citations matched · PDF compiled",
        tone: "success",
      },
      {
        atStage: 3,
        time: "09:10:14",
        actor: "firewall",
        role: "CFO",
        text: "HALT slack.send (#launches) · exact Block Kit preview locked",
        tone: "warn",
      },
    ],
  },
  {
    id: "repo-bugfix",
    indexLabel: "03",
    title: "Repo Bugfix & PR",
    domain: "Codebase · Existing Repo",
    track: "Technical",
    modeLabel: "GitHub Repo · infinite[bot]",
    windowUrl: "github.com/abrarnasirjaffari/storefront/pull/148",
    budgetCap: 8,
    stageBudgets: [0.85, 2.3, 4.02, 4.1],
    stageLabels: [
      "Reproduce Race Bug",
      "Stream Code Patch",
      "Run 22 Tests",
      "Firewall & Draft PR",
    ],
    stageDurations: [2600, 2900, 2900, 3600],
    snapshot: "Snapshot #21",
    commandHash: "sha256:9b2e641f7c08",
    firewallAction: "Open Draft PR #148 as infinite[bot] (no self-merge)",
    firewallCommand: "gh pr create --draft --head fix/checkout-idempotency",
    firewallCost: "$0.08",
    proofReceipt: "Box Proof #0064 · diff + 22 test logs",
    logs: [
      {
        atStage: 0,
        time: "16:04:11",
        actor: "sprite-vm",
        role: "CEO",
        text: "Cloned storefront repo · armed pre-edit Snapshot #21",
      },
      {
        atStage: 0,
        time: "16:04:14",
        actor: "vitest",
        role: "CTO",
        text: "FAIL tests/checkout.spec.ts: duplicate charge on double-submit",
        tone: "error",
      },
      {
        atStage: 1,
        time: "16:04:19",
        actor: "claude-code",
        role: "CTO",
        text: "Patched apps/api/checkout/charge.ts (+48 -14) with idempotencyKey",
      },
      {
        atStage: 2,
        time: "16:04:24",
        actor: "vitest",
        role: "CTO",
        text: "PASS 22/22 unit + Blood Browser 390px checkout tests",
        tone: "success",
      },
      {
        atStage: 3,
        time: "16:04:26",
        actor: "infinite[bot]",
        role: "CFO",
        text: "Minted 1h repo-scoped token · HALT Draft PR #148 for sign-off",
        tone: "warn",
      },
    ],
  },
  {
    id: "investor-update",
    indexLabel: "04",
    title: "Investor & X Update",
    domain: "Operations · KPIs & Comms",
    track: "Non-Technical",
    modeLabel: "PostHog + AgentMail + X",
    windowUrl: "workspace://ops/march-investor-update",
    budgetCap: 6,
    stageBudgets: [0.38, 1.12, 2.04, 2.1],
    stageLabels: [
      "Pull PostHog KPIs",
      "Scrub OTP Leaks",
      "Draft Email & X",
      "Firewall & Send",
    ],
    stageDurations: [2600, 2900, 2900, 3600],
    snapshot: "Snapshot #18",
    commandHash: "sha256:2a5f08bc11d9",
    firewallAction: "Send March update to 14 investors & post 5-part X thread",
    firewallCommand: "agentmail.send --to investors(14) && x.postThread @InfiniteAgentAI",
    firewallCost: "$0.06",
    proofReceipt: "Box Proof #0073 · scrubbed audit log",
    logs: [
      {
        atStage: 0,
        time: "11:30:02",
        actor: "posthog",
        role: "CFO",
        text: "Queried March KPIs: MRR $48.2k (+38%), 1,420 runs, 96.4% QA pass",
      },
      {
        atStage: 0,
        time: "11:30:04",
        actor: "pinecone",
        role: "CEO",
        text: "Recalled investor tone preference: concise, metrics-first",
      },
      {
        atStage: 1,
        time: "11:30:07",
        actor: "agentmail",
        role: "CFO",
        text: "SCRUBBED: 6-digit OTP code & password-reset URL redacted",
        tone: "error",
      },
      {
        atStage: 2,
        time: "11:30:11",
        actor: "gemini-4-neon",
        role: "CMO",
        text: "Composed investor email + 5-post X thread · 0 secret leaks",
        tone: "success",
      },
      {
        atStage: 3,
        time: "11:30:13",
        actor: "firewall",
        role: "CFO",
        text: "HALT email.send + x.post · previewing 14 recipients & 5 posts",
        tone: "warn",
      },
    ],
  },
];

/* -------------------------------------------------------------------------- */
/*  4 Distinct Live-Work Canvases (Real UI / Code / Tables / Scrubbing)       */
/* -------------------------------------------------------------------------- */

function WebsiteBuildCanvas({
  stage,
  approved,
}: {
  stage: StageIndex;
  approved: boolean;
}) {
  const showDefect = stage === 1;
  const fixed = stage >= 2;
  const mobileMode = stage === 1;

  return (
    <div className="flex h-full flex-col bg-[#fafaf9] text-[#18181b]">
      {/* Real Blood Browser Viewport Bar */}
      <div className="flex items-center justify-between border-b border-[#e4e4e7] bg-[#f4f4f5] px-4 py-2 text-[11.5px]">
        <div className="flex items-center gap-2">
          <Globe className="size-3.5 text-[#71717a]" />
          <span className="font-mono text-[#3f3f46]">
            {approved
              ? "https://acme-cloud.fly.dev/pricing"
              : "http://sprite.local:3000/pricing"}
          </span>
          {approved && (
            <span className="rounded bg-[#dcfce7] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#15803d]">
              200 LIVE
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 font-mono text-[10.5px]">
          <span
            className={`rounded px-1.5 py-0.5 ${
              mobileMode
                ? "bg-[#fee2e2] font-semibold text-[#b91c1c]"
                : "bg-white text-[#52525b]"
            }`}
          >
            {mobileMode ? "390 × 844 · OVERFLOW +18px" : "1440 × 900 · 0px overflow"}
          </span>
        </div>
      </div>

      {/* Rendered Live Application Canvas */}
      <div className="relative flex flex-1 flex-col justify-between overflow-hidden p-5">
        {/* Mini App Nav */}
        <div className="flex items-center justify-between border-b border-[#ecece9] pb-3">
          <div className="flex items-center gap-2">
            <span className="size-4 rounded-sm bg-[#18181b]" />
            <span className="text-[13px] font-semibold tracking-tight">
              Acme Cloud
            </span>
          </div>
          <div className="flex items-center gap-4 text-[11.5px] text-[#52525b]">
            <span>Product</span>
            <span className="font-semibold text-[#18181b]">Pricing</span>
            <span>Docs</span>
            <span className="rounded-md bg-[#18181b] px-2.5 py-1 text-[11px] font-medium text-white">
              Start free
            </span>
          </div>
        </div>

        {/* Pricing Header + Live Billing Toggle */}
        <div className="my-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[18px] font-semibold tracking-[-0.02em] text-[#18181b]">
              Simple, predictable infrastructure pricing
            </div>
            <div className="text-[12px] text-[#71717a]">
              Pay only for active compute. Instant rollback snapshots included.
            </div>
          </div>

          {fixed ? (
            <div className="inline-flex items-center gap-1 rounded-full border border-[#d4d4d8] bg-white p-0.5 text-[11px] shadow-2xs">
              <span className="px-2.5 py-1 text-[#71717a]">Monthly</span>
              <span className="rounded-full bg-[#18181b] px-2.5 py-1 font-medium text-white">
                Annual −20%
              </span>
            </div>
          ) : (
            <div
              className={`rounded-md border px-2.5 py-1 font-mono text-[10.5px] ${
                showDefect
                  ? "border-[#dc2626] bg-[#fef2f2] font-semibold text-[#b91c1c]"
                  : "border-dashed border-[#d4d4d8] text-[#a1a1aa]"
              }`}
            >
              {showDefect
                ? "DEFECT #1: Annual toggle missing"
                : "Rendering header..."}
            </div>
          )}
        </div>

        {/* 3 Real Pricing Tiers */}
        <div
          className={`grid gap-3 transition-transform duration-300 ${
            mobileMode
              ? "grid-cols-3 translate-x-3 ring-2 ring-[#dc2626]/70 ring-offset-2 rounded-lg"
              : "grid-cols-3"
          }`}
        >
          {[
            {
              tier: "Hobby",
              price: fixed ? "$0" : "$0",
              per: "/mo",
              features: ["2 persistent VMs", "Auto snapshots", "Community"],
              highlight: false,
            },
            {
              tier: "Growth",
              price: fixed ? "$31" : "$39",
              per: fixed ? "/mo billed yearly" : "/mo",
              features: [
                "20 persistent VMs",
                "Zero-key connectors",
                "Approval Firewall",
              ],
              highlight: true,
            },
            {
              tier: "Enterprise",
              price: "Custom",
              per: "SLA",
              features: ["WorkOS SAML SSO", "Box audit vault", "Dedicated VPC"],
              highlight: false,
            },
          ].map((plan) => (
            <div
              key={plan.tier}
              className={`flex flex-col gap-2 rounded-xl border p-3.5 ${
                plan.highlight
                  ? "border-[#2563eb] bg-[#eff6ff]/60"
                  : "border-[#e4e4e7] bg-white"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold">{plan.tier}</span>
                {plan.highlight && (
                  <span className="rounded bg-[#2563eb] px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
                    Popular
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1">
                <span className="text-[20px] font-semibold tracking-tight tabular-nums">
                  {plan.price}
                </span>
                <span className="text-[10.5px] text-[#71717a]">{plan.per}</span>
              </div>
              <div className="flex flex-col gap-1 border-t border-[#e4e4e7]/80 pt-2 text-[11px] text-[#52525b]">
                {plan.features.map((f) => (
                  <div key={f} className="flex items-center gap-1.5">
                    <Check className="size-3 text-[#16a34a]" />
                    <span className="truncate">{f}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Bottom Live Patch / QA Inspection Bar */}
        <div className="mt-3 flex items-center justify-between rounded-lg border border-[#e4e4e7] bg-[#18181b] px-3.5 py-2 font-mono text-[11px] text-[#e4e4e7]">
          {stage === 0 && (
            <span>
              <span className="text-[#60a5fa]">claude-code</span> building{" "}
              src/app/pricing/page.tsx (3 tiers) ...
            </span>
          )}
          {stage === 1 && (
            <span className="text-[#fca5a5]">
              DEFECT #2: Card grid overflows 390px viewport by +18px — sending
              back to CTO worker
            </span>
          )}
          {stage === 2 && (
            <span className="text-[#86efac]">
              + &lt;BillingToggle annual /&gt; · + grid-cols-1 md:grid-cols-3 →
              14/14 Blood Browser checks PASS
            </span>
          )}
          {stage === 3 && (
            <span className={approved ? "text-[#86efac]" : "text-[#93c5fd]"}>
              {approved
                ? "✓ Live on acme-cloud.fly.dev · Desktop & mobile PNGs archived in Box #0042"
                : "Snapshot #14 saved · Paused at Approval Firewall before fly deploy"}
            </span>
          )}
          <span className="shrink-0 text-[#a1a1aa]">Blood Browser</span>
        </div>
      </div>
    </div>
  );
}

function CompetitorBriefCanvas({
  stage,
  approved,
}: {
  stage: StageIndex;
  approved: boolean;
}) {
  const rows = [
    {
      vendor: "Vercel Pro",
      price: "$20 / seat",
      sandbox: "Edge / Fluid",
      status: "verified",
      citation: "vercel.com/pricing",
    },
    {
      vendor: "Render Team",
      price: stage >= 2 ? "$29 / seat" : "$19 / seat",
      sandbox: "Containers",
      status: stage === 1 ? "stale" : "verified",
      citation: stage >= 2 ? "render.com/pricing (Q1)" : "cached Q4",
    },
    {
      vendor: "Fly.io Sprites",
      price: "Per-sec VM",
      sandbox: "Firecracker 48h",
      status: "verified",
      citation: "fly.io/docs/sprites",
    },
    {
      vendor: "Modal Team",
      price: "$30 credit",
      sandbox: "GPU Containers",
      status: stage === 1 ? "missing" : "verified",
      citation: stage >= 2 ? "modal.com/pricing" : "citation missing",
    },
    {
      vendor: "Railway Pro",
      price: "$20 + usage",
      sandbox: "Docker Services",
      status: "verified",
      citation: "railway.app/pricing",
    },
  ];

  return (
    <div className="flex h-full flex-col bg-[#fafaf9] text-[#18181b]">
      <div className="flex items-center justify-between border-b border-[#e4e4e7] bg-[#f4f4f5] px-4 py-2 text-[11.5px]">
        <div className="flex items-center gap-2 font-medium text-[#27272a]">
          <span>Q1 Competitor Pricing Matrix</span>
          <span className="font-mono text-[10.5px] text-[#71717a]">
            (12 vendors · live crawl)
          </span>
        </div>
        <span
          className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${
            stage === 1
              ? "bg-[#fef2f2] text-[#b91c1c]"
              : stage >= 2
                ? "bg-[#dcfce7] text-[#15803d]"
                : "bg-white text-[#52525b]"
          }`}
        >
          {stage === 0
            ? "Crawling 12/12..."
            : stage === 1
              ? "2 Stale Claims Flagged"
              : "12 / 12 Sources Verified"}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between p-5">
        {/* Real Structured Pricing Table */}
        <div className="overflow-hidden rounded-xl border border-[#e4e4e7] bg-white">
          <div className="grid grid-cols-12 border-b border-[#e4e4e7] bg-[#f8f8f7] px-3.5 py-2 font-mono text-[10px] font-semibold uppercase tracking-wide text-[#71717a]">
            <span className="col-span-3">Vendor</span>
            <span className="col-span-3">Plan Price</span>
            <span className="col-span-3">Runtime</span>
            <span className="col-span-3 text-right">Citation</span>
          </div>
          {rows.map((r) => {
            const flagged = r.status === "stale" || r.status === "missing";
            return (
              <div
                key={r.vendor}
                className={`grid grid-cols-12 items-center border-b border-[#f0f0ee] px-3.5 py-2.5 text-[12px] last:border-b-0 ${
                  flagged ? "bg-[#fef2f2]" : ""
                }`}
              >
                <span className="col-span-3 font-semibold text-[#18181b]">
                  {r.vendor}
                </span>
                <span
                  className={`col-span-3 font-mono text-[11.5px] tabular-nums ${
                    flagged
                      ? "font-semibold text-[#b91c1c] line-through"
                      : r.vendor === "Render Team" && stage >= 2
                        ? "font-semibold text-[#15803d]"
                        : "text-[#3f3f46]"
                  }`}
                >
                  {r.price}
                </span>
                <span className="col-span-3 text-[11.5px] text-[#52525b]">
                  {r.sandbox}
                </span>
                <span
                  className={`col-span-3 truncate text-right font-mono text-[10.5px] ${
                    flagged ? "font-semibold text-[#b91c1c]" : "text-[#15803d]"
                  }`}
                >
                  {flagged ? `! ${r.citation}` : `✓ ${r.citation}`}
                </span>
              </div>
            );
          })}
        </div>

        {/* Compiled Executive Takeaway & Slack Block Preview */}
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-[#e4e4e7] bg-white p-3.5">
            <div className="font-mono text-[10px] font-semibold uppercase text-[#71717a]">
              Executive Brief Takeaway (PDF)
            </div>
            <p className="mt-1.5 text-[12px] leading-[1.5] text-[#27272a]">
              Median pro seat moved to{" "}
              <strong className="tabular-nums">$24.50/mo</strong> after Render
              Q1 increase. Pricing Growth at{" "}
              <strong className="text-[#15803d]">$31/mo annual</strong> beats
              usage surprises while keeping 78% gross margin.
            </p>
          </div>
          <div className="rounded-xl border border-[#e4e4e7] bg-[#18181b] p-3.5 text-[#f4f4f5]">
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span className="text-[#93c5fd]">SLACK #LAUNCHES PREVIEW</span>
              <span className={approved ? "text-[#86efac]" : "text-[#fcd34d]"}>
                {approved ? "SENT" : "GATED"}
              </span>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-[1.48] text-[#d4d4d8]">
              Q1 Competitor Brief ready (12 live sources verified). PDF + raw
              crawl table archived in Box #0051.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function RepoBugfixCanvas({
  stage,
  approved,
}: {
  stage: StageIndex;
  approved: boolean;
}) {
  return (
    <div className="flex h-full flex-col bg-[#161618] text-[#e4e4e7]">
      <div className="flex items-center justify-between border-b border-[#27272a] bg-[#1c1c1f] px-4 py-2 font-mono text-[11px]">
        <div className="flex items-center gap-2">
          <FileCode2 className="size-3.5 text-[#60a5fa]" />
          <span>apps/api/src/checkout/charge.ts</span>
          <span className="text-[#71717a]">· fix/checkout-idempotency</span>
        </div>
        <span className="text-[#4ade80]">+48 -14 · 3 files</span>
      </div>

      <div className="flex flex-1 flex-col justify-between p-4 font-mono text-[11.5px] leading-[1.65]">
        {/* Real Unified Code Diff */}
        <div className="overflow-hidden rounded-xl border border-[#27272a] bg-[#111113]">
          <div className="border-b border-[#27272a] bg-[#18181b] px-3.5 py-1.5 text-[10.5px] text-[#a1a1aa]">
            @@ -41,9 +41,16 @@ export async function submitOrderCharge(req)
          </div>
          <div className="flex flex-col py-1.5">
            <div className="px-3.5 text-[#a1a1aa]">
              41 &nbsp; const {"{ orderId, amountCents, attempt }"} = req.body;
            </div>
            <div className="bg-[#ef4444]/15 px-3.5 text-[#fca5a5]">
              42 - const charge = await stripe.charges.create({"{"} amount:
              amountCents {"}"});
            </div>
            {stage >= 1 ? (
              <>
                <div className="bg-[#22c55e]/15 px-3.5 text-[#86efac]">
                  42 + const idempotencyKey = sha256(`${"${orderId}:${attempt}"}`);
                </div>
                <div className="bg-[#22c55e]/15 px-3.5 text-[#86efac]">
                  43 + const locked = await acquireCheckoutLock(orderId, 15_000);
                </div>
                <div className="bg-[#22c55e]/15 px-3.5 text-[#86efac]">
                  44 + if (!locked) return res.status(409).json({"{"} duplicate:
                  true {"}"});
                </div>
                <div className="bg-[#22c55e]/15 px-3.5 text-[#86efac]">
                  45 + const charge = await stripe.charges.create(
                </div>
                <div className="bg-[#22c55e]/15 px-3.5 text-[#86efac]">
                  46 + &nbsp;&nbsp;{"{"} amount: amountCents {"}"}, {"{"}{" "}
                  idempotencyKey {"}"}
                </div>
                <div className="bg-[#22c55e]/15 px-3.5 text-[#86efac]">
                  47 + );
                </div>
              </>
            ) : (
              <div className="px-3.5 py-2 text-[#fca5a5]">
                AssertionError: expected 1 Stripe charge on concurrent submit,
                received 2
              </div>
            )}
          </div>
        </div>

        {/* Live Test Output + Draft PR Banner */}
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-[#27272a] bg-[#111113] p-3 text-[11px]">
            <div className="mb-1.5 flex items-center justify-between text-[10px] text-[#a1a1aa]">
              <span>TEST RUNNER (SPRITE VM)</span>
              <span className={stage >= 2 ? "text-[#4ade80]" : "text-[#fca5a5]"}>
                {stage >= 2 ? "22 / 22 PASS" : "1 FAILING"}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <div className={stage >= 2 ? "text-[#86efac]" : "text-[#fca5a5]"}>
                {stage >= 2 ? "✓" : "✕"} prevents duplicate charge on double-tap
              </div>
              <div className={stage >= 2 ? "text-[#86efac]" : "text-[#a1a1aa]"}>
                {stage >= 2 ? "✓" : "·"} returns HTTP 409 when lock active
              </div>
              <div className={stage >= 2 ? "text-[#86efac]" : "text-[#a1a1aa]"}>
                {stage >= 2 ? "✓" : "·"} Blood Browser 390px checkout CTA clean
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#27272a] bg-[#111113] p-3 text-[11px]">
            <div className="mb-1.5 flex items-center justify-between text-[10px]">
              <span className="inline-flex items-center gap-1.5 text-[#93c5fd]">
                <GitPullRequest className="size-3" />
                DRAFT PR #148 · infinite[bot]
              </span>
              <span className={approved ? "text-[#4ade80]" : "text-[#fcd34d]"}>
                {approved ? "OPENED" : "READY"}
              </span>
            </div>
            <div className="text-[#d4d4d8]">
              1h repo-scoped token · self-merge hard-blocked · pre-edit
              Snapshot #21 verified
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function InvestorUpdateCanvas({
  stage,
  approved,
}: {
  stage: StageIndex;
  approved: boolean;
}) {
  return (
    <div className="flex h-full flex-col bg-[#fafaf9] text-[#18181b]">
      <div className="flex items-center justify-between border-b border-[#e4e4e7] bg-[#f4f4f5] px-4 py-2 text-[11.5px]">
        <div className="flex items-center gap-2 font-medium text-[#27272a]">
          <Mail className="size-3.5 text-[#52525b]" />
          <span>March Investor Update &amp; @InfiniteAgentAI Thread</span>
        </div>
        <span className="font-mono text-[10.5px] text-[#15803d]">
          {stage >= 1 ? "0 Secrets · OTP Scrubbed" : "Syncing PostHog..."}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between p-5">
        {/* Live PostHog KPI Strip */}
        <div className="grid grid-cols-4 gap-2.5">
          {[
            { label: "MRR", value: "$48.2k", delta: "+38% MoM" },
            { label: "Sprite Runs", value: "1,420", delta: "48h resilient" },
            { label: "QA Pass", value: "96.4%", delta: "auto-fixed" },
            { label: "Approval Lag", value: "18ms", delta: "PostHog live" },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="rounded-xl border border-[#e4e4e7] bg-white p-3"
            >
              <div className="text-[10.5px] text-[#71717a]">{kpi.label}</div>
              <div className="mt-0.5 text-[17px] font-semibold tracking-tight tabular-nums text-[#18181b]">
                {kpi.value}
              </div>
              <div className="font-mono text-[10px] text-[#15803d]">
                {kpi.delta}
              </div>
            </div>
          ))}
        </div>

        {/* Live AgentMail Secret / OTP Scrubber */}
        <div className="my-3 rounded-xl border border-[#e4e4e7] bg-[#18181b] p-3.5 font-mono text-[11px] text-[#e4e4e7]">
          <div className="mb-1.5 flex items-center justify-between text-[10px]">
            <span className="text-[#a1a1aa]">
              AGENTMAIL SANITIZER (agent@infinite.dev)
            </span>
            <span className={stage >= 1 ? "text-[#4ade80]" : "text-[#fcd34d]"}>
              {stage >= 1 ? "2 ITEMS REDACTED" : "SCANNING INBOX..."}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[#a1a1aa]">Stripe billing alert:</span>
            {stage >= 1 ? (
              <>
                <span className="rounded bg-[#ef4444]/20 px-1.5 py-0.5 text-[#fca5a5]">
                  [REDACTED_OTP_CODE]
                </span>
                <span className="rounded bg-[#ef4444]/20 px-1.5 py-0.5 text-[#fca5a5]">
                  [REDACTED_SENSITIVE_AUTH_LINK]
                </span>
              </>
            ) : (
              <span className="text-[#fcd34d]">
                Code 492817 · https://billing.example/reset?tok=8f92...
              </span>
            )}
          </div>
        </div>

        {/* Composed Email + X Thread Split */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-[#e4e4e7] bg-white p-3.5">
            <div className="flex items-center justify-between font-mono text-[10px] text-[#71717a]">
              <span>EMAIL · 14 INVESTORS</span>
              <span className={approved ? "text-[#15803d]" : "text-[#2563eb]"}>
                {approved ? "SENT" : "PREVIEW"}
              </span>
            </div>
            <div className="mt-1 text-[12.5px] font-semibold text-[#18181b]">
              March Update — $48.2k MRR (+38% MoM)
            </div>
            <p className="mt-1 text-[11.5px] leading-[1.45] text-[#52525b]">
              Highlights: shipped Zero-Key Fly.io Connectors, 96.4% automated QA
              pass rate, and Tauri v2 tray alerts. Full metrics PDF in Box.
            </p>
          </div>
          <div className="rounded-xl border border-[#e4e4e7] bg-white p-3.5">
            <div className="flex items-center justify-between font-mono text-[10px] text-[#71717a]">
              <span>X THREAD · @INFINITEAGENTAI</span>
              <span className={approved ? "text-[#15803d]" : "text-[#2563eb]"}>
                {approved ? "5/5 POSTED" : "5 POSTS"}
              </span>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-[1.48] text-[#27272a]">
              1/ Most AI agents stop at a rough draft—or ship unchecked. We built
              Infinite on persistent Fly.io Sprites with a hard Approval
              Firewall...
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Main 4K Card-Shuffle Hero Deck Component                                  */
/* -------------------------------------------------------------------------- */

export function HeroAppWalkthrough() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [shuffleDir, setShuffleDir] = useState<"idle" | "next" | "prev">("idle");
  const [stage, setStage] = useState<StageIndex>(0);
  const [playing, setPlaying] = useState(true);
  const [decision, setDecision] = useState<null | "approved" | "undone">(null);

  const deckLen = REEL_DECK.length;
  const activeCard = REEL_DECK[activeIndex];
  const nextCard = REEL_DECK[(activeIndex + 1) % deckLen];
  const thirdCard = REEL_DECK[(activeIndex + 2) % deckLen];

  const triggerShuffle = useCallback(
    (targetIdx: number, dir: "next" | "prev" = "next") => {
      const normalized = ((targetIdx % deckLen) + deckLen) % deckLen;
      if (normalized === activeIndex) return;
      setShuffleDir(dir);
      window.setTimeout(() => {
        setActiveIndex(normalized);
        setStage(0);
        setDecision(null);
        setPlaying(true);
        setShuffleDir("idle");
      }, 200);
    },
    [activeIndex, deckLen]
  );

  const handleNext = useCallback(
    () => triggerShuffle(activeIndex + 1, "next"),
    [activeIndex, triggerShuffle]
  );
  const handlePrev = useCallback(
    () => triggerShuffle(activeIndex - 1, "prev"),
    [activeIndex, triggerShuffle]
  );
  const handleRandomShuffle = useCallback(() => {
    const others = REEL_DECK.map((_, i) => i).filter((i) => i !== activeIndex);
    const pick = others[Math.floor(Math.random() * others.length)];
    triggerShuffle(pick, "next");
  }, [activeIndex, triggerShuffle]);

  // Auto-advance stages; after stage 3 completes, deal next card in deck
  useEffect(() => {
    if (!playing || decision !== null || shuffleDir !== "idle") return;
    const ms = activeCard.stageDurations[stage];
    const timer = window.setTimeout(() => {
      if (stage === 3) {
        triggerShuffle(activeIndex + 1, "next");
      } else {
        setStage((s) => ((s + 1) % 4) as StageIndex);
      }
    }, ms);
    return () => window.clearTimeout(timer);
  }, [stage, playing, decision, shuffleDir, activeCard, activeIndex, triggerShuffle]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight") handleNext();
      if (e.key === "ArrowLeft") handlePrev();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleNext, handlePrev]);

  const currentSpent = activeCard.stageBudgets[stage];
  const budgetPct = Math.min(
    100,
    Math.round((currentSpent / activeCard.budgetCap) * 100)
  );
  const isApproved = decision === "approved";
  const isUndone = decision === "undone";
  const visibleLogs = activeCard.logs.filter((l) => l.atStage <= stage);

  const frontMotion =
    shuffleDir === "next"
      ? "-translate-x-10 -rotate-[1.5deg] scale-[0.97] opacity-0"
      : shuffleDir === "prev"
        ? "translate-x-10 rotate-[1.5deg] scale-[0.97] opacity-0"
        : "translate-x-0 rotate-0 scale-100 opacity-100";

  return (
    <div className="flex w-full flex-col gap-5">
      {/* Clean Segmented Capsule to Switch Video Cards */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Switch live demo video"
          className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[#e2dfd5] bg-[#efede7] p-1"
        >
          {REEL_DECK.map((card, idx) => {
            const selected = idx === activeIndex;
            return (
              <button
                key={card.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() =>
                  triggerShuffle(idx, idx > activeIndex ? "next" : "prev")
                }
                className={`cursor-pointer rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors ${
                  selected
                    ? "bg-white text-[#1c1b18] shadow-[0_1px_2px_rgba(24,23,20,0.08)]"
                    : "text-[#6b6960] hover:text-[#1c1b18]"
                }`}
              >
                {card.title}
              </button>
            );
          })}
        </div>

        {/* Minimal Shuffle Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous card"
            className="flex size-8 cursor-pointer items-center justify-center rounded-full border border-[#e2dfd5] bg-white text-[#1c1b18] transition-colors hover:bg-[#efede7]"
          >
            <ArrowLeft className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next card"
            className="flex size-8 cursor-pointer items-center justify-center rounded-full border border-[#e2dfd5] bg-white text-[#1c1b18] transition-colors hover:bg-[#efede7]"
          >
            <ArrowRight className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRandomShuffle}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[#e2dfd5] bg-white px-3 text-[12.5px] font-medium text-[#1c1b18] transition-colors hover:bg-[#efede7]"
          >
            <Shuffle className="size-3" />
            Shuffle
          </button>
        </div>
      </div>

      {/* Physical Card-Shuffle Stack */}
      <div className="relative pb-6 pr-0 sm:pb-8 sm:pr-4 lg:pb-10 lg:pr-6">
        {/* Back Card (+2 in stack) */}
        <button
          type="button"
          onClick={() => triggerShuffle(activeIndex + 2, "next")}
          aria-label={`Jump to ${thirdCard.title}`}
          className={`absolute inset-0 z-10 hidden cursor-pointer rounded-[18px] border border-[#2f2e2b] bg-[#22211e] shadow-md transition-transform duration-300 ease-out sm:block ${
            shuffleDir !== "idle"
              ? "translate-x-2.5 translate-y-3 rotate-[0.7deg] scale-[0.98]"
              : "translate-x-5 translate-y-6 rotate-[1.4deg] scale-[0.955]"
          }`}
        >
          <span className="absolute bottom-3 right-5 font-mono text-[11px] text-[#a19e95]">
            {thirdCard.indexLabel} · {thirdCard.title}
          </span>
        </button>

        {/* Middle Card (+1 in stack — click peeking edge to deal to front) */}
        <button
          type="button"
          onClick={handleNext}
          aria-label={`Shuffle next: ${nextCard.title}`}
          className={`absolute inset-0 z-20 hidden cursor-pointer rounded-[18px] border border-[#3a3834] bg-[#1a1917] shadow-xl transition-transform duration-300 ease-out sm:block ${
            shuffleDir !== "idle"
              ? "translate-x-0 translate-y-0 rotate-0 scale-100"
              : "translate-x-2.5 translate-y-3 rotate-[0.7deg] scale-[0.98] hover:translate-x-3 hover:translate-y-3.5"
          }`}
        >
          <span className="absolute bottom-3 right-5 inline-flex items-center gap-2 font-mono text-[11px] text-[#d6d3cb]">
            <span className="text-[#7a766d]">NEXT CARD</span>
            <span className="font-semibold text-[#f7f6f2]">
              {nextCard.indexLabel} · {nextCard.title}
            </span>
            <ArrowRight className="size-3" />
          </span>
        </button>

        {/* Front Active 4K Crisp Studio Card */}
        <div
          className={`relative z-30 flex w-full flex-col overflow-hidden rounded-[18px] border border-[#2c2b28] bg-[#121211] text-[#f4f4f2] shadow-[0_32px_72px_-16px_rgba(24,23,20,0.42)] transition-[transform,opacity] duration-200 ease-out ${frontMotion}`}
        >
          {/* Top Precision Window Chrome */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252421] bg-[#171715] px-4 py-2.5 sm:px-5">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span className="size-2.5 rounded-full bg-[#3a3936]" />
                <span className="size-2.5 rounded-full bg-[#3a3936]" />
                <span className="size-2.5 rounded-full bg-[#3a3936]" />
              </div>
              <span className="font-mono text-[11.5px] font-medium text-[#e4e3de]">
                {activeCard.indexLabel} / {activeCard.title}
              </span>
              <span className="hidden font-mono text-[11px] text-[#8c897e] md:inline">
                — {activeCard.modeLabel}
              </span>
            </div>

            <div className="flex items-center gap-3 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[#a1a1aa]">
                <Lock className="size-3 text-[#4ade80]" />
                0 keys in Sprite
              </span>
              <span className="rounded bg-[#23221f] px-2 py-0.5 text-[#d4d4d8]">
                {activeCard.snapshot}
              </span>
            </div>
          </div>

          {/* Main 2-Pane 4K Live Workstation */}
          <div className="grid min-h-[510px] grid-cols-1 lg:grid-cols-12">
            {/* Left 8 Columns: REAL LIVE WORK CANVAS */}
            <div className="relative flex flex-col border-b border-[#252421] lg:col-span-8 lg:border-b-0 lg:border-r">
              {activeCard.id === "website-build" && (
                <WebsiteBuildCanvas stage={stage} approved={isApproved} />
              )}
              {activeCard.id === "competitor-brief" && (
                <CompetitorBriefCanvas stage={stage} approved={isApproved} />
              )}
              {activeCard.id === "repo-bugfix" && (
                <RepoBugfixCanvas stage={stage} approved={isApproved} />
              )}
              {activeCard.id === "investor-update" && (
                <InvestorUpdateCanvas stage={stage} approved={isApproved} />
              )}

              {/* Crisp Interactive Approval Firewall Overlay on Stage 3 */}
              {stage === 3 && (
                <div className="absolute inset-x-4 bottom-4 z-20 rounded-xl border border-[#2c2b28] bg-[#141413]/95 p-4 text-[#f4f4f2] shadow-2xl backdrop-blur-md">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {isApproved ? (
                        <CheckCircle2 className="size-4 text-[#4ade80]" />
                      ) : isUndone ? (
                        <AlertTriangle className="size-4 text-[#f87171]" />
                      ) : (
                        <Shield className="size-4 text-[#60a5fa]" />
                      )}
                      <span className="text-[13.5px] font-semibold">
                        {isApproved
                          ? `Approved & shipped — ${activeCard.proofReceipt}`
                          : isUndone
                            ? `Halted & restored cleanly to ${activeCard.snapshot}`
                            : activeCard.firewallAction}
                      </span>
                    </div>
                    <span className="font-mono text-[10.5px] text-[#9ca3af]">
                      {activeCard.commandHash} · {activeCard.firewallCost}
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
                    <code className="truncate rounded bg-[#1f1f1d] px-2.5 py-1 font-mono text-[11px] text-[#d4d4d8]">
                      $ {activeCard.firewallCommand}
                    </code>

                    {isApproved || isUndone ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDecision(null);
                            setStage(0);
                            setPlaying(true);
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#3a3936] bg-[#222220] px-3 py-1 text-[11.5px] font-medium text-[#f4f4f2] hover:bg-[#2d2c29]"
                        >
                          <RotateCcw className="size-3" />
                          Replay
                        </button>
                        <button
                          type="button"
                          onClick={handleNext}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#f4f4f2] px-3 py-1 text-[11.5px] font-semibold text-[#121211] hover:bg-white"
                        >
                          Next card
                          <ArrowRight className="size-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPlaying(false);
                            setDecision("approved");
                          }}
                          className="cursor-pointer rounded-full bg-[#2563eb] px-3.5 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#1d4ed8]"
                        >
                          Approve Once
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPlaying(false);
                            setDecision("undone");
                          }}
                          className="cursor-pointer rounded-full border border-[#3a3936] bg-[#222220] px-3 py-1.5 text-[12px] font-medium text-[#fca5a5] transition-colors hover:bg-[#2d2c29]"
                        >
                          Reject &amp; Undo
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Right 4 Columns: LIVE SPRITE EXECUTION TRACE & BUDGET LEDGER */}
            <div className="flex flex-col justify-between bg-[#141413] p-4 sm:p-5 lg:col-span-4">
              <div className="flex flex-col gap-4">
                {/* Live Spend Meter */}
                <div className="flex flex-col gap-2 border-b border-[#252421] pb-4">
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-[10.5px] uppercase tracking-wide text-[#8c897e]">
                      Run Spend · Hard Cap
                    </span>
                    <span className="font-mono text-[13px] font-semibold tabular-nums text-[#f4f4f2]">
                      ${currentSpent.toFixed(2)}{" "}
                      <span className="font-normal text-[#8c897e]">
                        / ${activeCard.budgetCap.toFixed(2)}
                      </span>
                    </span>
                  </div>
                  <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[#262522]">
                    <div
                      className="h-full rounded-full bg-[#2563eb] transition-[width] duration-500 ease-out"
                      style={{ width: `${Math.max(8, budgetPct)}%` }}
                    />
                    <span
                      title="80% warning threshold"
                      className="absolute bottom-0 top-0 left-[80%] w-[1.5px] bg-[#f59e0b]"
                    />
                  </div>
                  <div className="flex items-center justify-between font-mono text-[10px] text-[#8c897e]">
                    <span>
                      80% alert at ${(activeCard.budgetCap * 0.8).toFixed(2)}
                    </span>
                    <span>Esc Esc stop</span>
                  </div>
                </div>

                {/* Live Timestamped Execution Stream */}
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wide text-[#8c897e]">
                      <Terminal className="size-3 text-[#60a5fa]" />
                      Live Sprite Execution
                    </span>
                    <span className="font-mono text-[10px] text-[#4ade80]">
                      {playing ? "● RUNNING" : "PAUSED"}
                    </span>
                  </div>

                  <div className="flex flex-col gap-2">
                    {visibleLogs.map((entry) => (
                      <div
                        key={`${entry.time}-${entry.actor}`}
                        className="rounded-lg border border-[#242320] bg-[#1a1917] px-3 py-2 font-mono text-[11px] leading-[1.45]"
                      >
                        <div className="mb-0.5 flex items-center justify-between text-[10px]">
                          <span className="font-semibold text-[#e4e3de]">
                            {entry.actor}
                          </span>
                          <span className="flex items-center gap-1.5 text-[#8c897e]">
                            <span>{entry.role}</span>
                            <span>·</span>
                            <span>{entry.time}</span>
                          </span>
                        </div>
                        <p
                          className={
                            entry.tone === "error"
                              ? "text-[#fca5a5]"
                              : entry.tone === "success"
                                ? "text-[#86efac]"
                                : entry.tone === "warn"
                                  ? "text-[#fcd34d]"
                                  : "text-[#c4c2ba]"
                          }
                        >
                          {entry.text}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Bottom Proof & Security Footer */}
              <div className="mt-4 flex items-center justify-between border-t border-[#252421] pt-3 font-mono text-[10.5px] text-[#8c897e]">
                <span>{activeCard.proofReceipt}</span>
                <span className="text-[#d4d4d8]">{activeCard.track}</span>
              </div>
            </div>
          </div>

          {/* Bottom Precision Timeline Scrubber */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#252421] bg-[#171715] px-4 py-2.5 sm:px-5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (decision !== null) {
                    setDecision(null);
                    setStage(0);
                    setPlaying(true);
                  } else {
                    setPlaying((p) => !p);
                  }
                }}
                aria-label={playing && decision === null ? "Pause" : "Play"}
                className="flex size-7 cursor-pointer items-center justify-center rounded-full border border-[#32312d] bg-[#22211e] text-[#f4f4f2] transition-colors hover:bg-[#2d2c28]"
              >
                {playing && decision === null ? (
                  <Pause className="size-3" />
                ) : (
                  <Play className="size-3 translate-x-[0.5px]" />
                )}
              </button>

              <div className="flex flex-wrap items-center gap-1.5">
                {activeCard.stageLabels.map((label, idx) => {
                  const sIdx = idx as StageIndex;
                  const active = stage === sIdx;
                  const done = stage > sIdx || isApproved;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setDecision(null);
                        setStage(sIdx);
                      }}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 font-mono text-[11px] transition-colors ${
                        active
                          ? "bg-[#f4f4f2] font-semibold text-[#121211]"
                          : done
                            ? "bg-[#22211e] text-[#c4c2ba] hover:text-white"
                            : "text-[#8c897e] hover:text-[#e4e3de]"
                      }`}
                    >
                      <span>{idx + 1}.</span>
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={handleNext}
              className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11px] text-[#c4c2ba] transition-colors hover:text-white"
            >
              <span>Next: {nextCard.title}</span>
              <ArrowRight className="size-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
