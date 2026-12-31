"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Info,
  Lightbulb,
  Search,
  Shield,
} from "lucide-react";
import {
  HeroEntrance,
  Reveal,
  SPRING_SNAPPY,
} from "@/components/MotionPrimitives";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import {
  ALL_DOC_TITLES,
  DOC_PAGES,
  SIDEBAR_GROUPS,
  type CalloutTone,
  type DocCodeTab,
  type DocPageData,
} from "./docsData";

function docToMarkdown(doc: DocPageData): string {
  const lines: string[] = [
    `# ${doc.headline}`,
    "",
    doc.summary,
    "",
  ];
  for (const sec of doc.sections) {
    lines.push(`## ${sec.title}`, "", sec.body, "");
    if (sec.steps) {
      sec.steps.forEach((s, i) => {
        lines.push(`${i + 1}. **${s.title}** — ${s.detail}`);
      });
      lines.push("");
    }
    if (sec.bullets) {
      sec.bullets.forEach((b) => lines.push(`- ${b}`));
      lines.push("");
    }
    if (sec.table) {
      lines.push(`| ${sec.table.columns.join(" | ")} |`);
      lines.push(`| ${sec.table.columns.map(() => "---").join(" | ")} |`);
      sec.table.rows.forEach((r) => lines.push(`| ${r.join(" | ")} |`));
      lines.push("");
    }
    if (sec.codeTabs) {
      for (const tab of sec.codeTabs) {
        lines.push(`\`\`\`${tab.language}`, tab.code, "\`\`\`", "");
      }
    }
    if (sec.callout) {
      lines.push(`> **${sec.callout.title}:** ${sec.callout.body}`, "");
    }
  }
  return lines.join("\n").trim();
}

function CalloutBox({
  tone,
  title,
  body,
}: {
  tone: CalloutTone;
  title: string;
  body: string;
}) {
  const styles: Record<
    CalloutTone,
    { wrap: string; iconColor: string; Icon: typeof Info }
  > = {
    info: {
      wrap: "border-[#cfe2f7] bg-[#f4f8fd] text-[#1c2b3a]",
      iconColor: "text-[#0064d4]",
      Icon: Info,
    },
    tip: {
      wrap: "border-[#ccebd8] bg-[#f2fbf5] text-[#163623]",
      iconColor: "text-[#16803c]",
      Icon: Lightbulb,
    },
    security: {
      wrap: "border-[#dcd8cc] bg-[#f2efe7] text-[#1c1b18]",
      iconColor: "text-[#0064d4]",
      Icon: Shield,
    },
    warning: {
      wrap: "border-[#f3d9a4] bg-[#fefaf0] text-[#45310b]",
      iconColor: "text-[#b45309]",
      Icon: AlertTriangle,
    },
  };

  const { wrap, iconColor, Icon } = styles[tone];

  return (
    <div
      className={`flex items-start gap-3 rounded-[12px] border px-4 py-3.5 text-[13.5px] leading-[1.58] ${wrap}`}
    >
      <Icon className={`mt-0.5 size-4 shrink-0 ${iconColor}`} />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">{title}</div>
        <p className="mt-0.5 opacity-90">{body}</p>
      </div>
    </div>
  );
}

function CodeBlockTabs({ tabs }: { tabs: DocCodeTab[] }) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [copied, setCopied] = useState(false);
  const activeTab = tabs[selectedIdx] ?? tabs[0];

  function handleCopy() {
    if (!activeTab) return;
    navigator.clipboard?.writeText(activeTab.code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="overflow-hidden rounded-[12px] border border-[#2d2b26] bg-[#1b1a17] text-[#f7f6f2]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#23221e] px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {tabs.map((tab, idx) => {
            const isActive = idx === selectedIdx;
            return (
              <button
                key={tab.label}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`cursor-pointer rounded-[7px] px-2.5 py-1 font-mono text-[11.5px] transition-colors ${
                  isActive
                    ? "bg-white/12 font-medium text-white"
                    : "text-[#9b978c] hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 py-1 font-mono text-[11px] text-[#c7c3b8] transition-colors hover:bg-white/10 hover:text-white"
          aria-label="Copy code"
        >
          {copied ? (
            <>
              <Check className="size-3.5 text-[#4ade80]" />
              <span className="text-[#4ade80]">Copied</span>
            </>
          ) : (
            <>
              <Copy className="size-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="m-0 overflow-x-auto p-4 font-mono text-[12px] leading-[1.7] text-[#f7f6f2]">
        <code>{activeTab?.code}</code>
      </pre>
    </div>
  );
}

export default function DocsPage() {
  const [query, setQuery] = useState("");
  const [activeDoc, setActiveDoc] = useState<string>("Quickstart");
  const [activeAnchor, setActiveAnchor] = useState<string>("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copiedPage, setCopiedPage] = useState(false);
  const prefersReduced = useReducedMotion();

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SIDEBAR_GROUPS;
    return SIDEBAR_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((item) => {
        const page = DOC_PAGES[item];
        if (!page) return item.toLowerCase().includes(q);
        return (
          item.toLowerCase().includes(q) ||
          page.headline.toLowerCase().includes(q) ||
          page.summary.toLowerCase().includes(q)
        );
      }),
    })).filter((g) => g.items.length > 0);
  }, [query]);

  const doc = DOC_PAGES[activeDoc] ?? DOC_PAGES.Quickstart;
  const currentIdx = ALL_DOC_TITLES.indexOf(doc.title);
  const prevDoc = currentIdx > 0 ? ALL_DOC_TITLES[currentIdx - 1] : null;
  const nextDoc =
    currentIdx >= 0 && currentIdx < ALL_DOC_TITLES.length - 1
      ? ALL_DOC_TITLES[currentIdx + 1]
      : null;

  const currentAnchor =
    activeAnchor && doc.sections.some((s) => s.id === activeAnchor)
      ? activeAnchor
      : (doc.sections[0]?.id ?? "");

  function selectDoc(title: string) {
    setActiveDoc(title);
    setActiveAnchor(DOC_PAGES[title]?.sections[0]?.id ?? "");
    setMobileMenuOpen(false);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function handleCopyMarkdown() {
    navigator.clipboard?.writeText(docToMarkdown(doc)).catch(() => {});
    setCopiedPage(true);
    setTimeout(() => setCopiedPage(false), 1800);
  }

  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#1c1b18]">
      <SiteHeader active="docs" />

      <main className="relative z-0 mx-auto max-w-[1440px]">
        <div className="flex flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10 lg:flex-row lg:items-start lg:gap-[44px] lg:px-[80px] lg:py-[52px]">
          {/* Mobile Collapsible Docs Switcher (< lg) */}
          <div className="lg:hidden">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[12px] border border-[#e5e2d9] bg-white px-4 py-3 text-left text-[13.5px] font-medium text-[#1c1b18] shadow-[0_2px_8px_rgba(28,27,24,0.03)]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <BookOpen className="size-4 shrink-0 text-[#0064d4]" />
                <span className="truncate">{doc.title}</span>
              </span>
              <ChevronDown
                className={`size-4 shrink-0 text-[#6b6960] transition-transform duration-150 ${
                  mobileMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {mobileMenuOpen && (
              <div className="mt-2 flex flex-col gap-4 rounded-[14px] border border-[#e5e2d9] bg-white p-4 shadow-[0_12px_30px_-10px_rgba(28,27,24,0.12)]">
                <label className="flex items-center gap-2 rounded-full border border-[#e5e2d9] bg-[#faf9f6] px-3 py-2 focus-within:border-[#1c1b18]">
                  <Search className="size-3.5 shrink-0 text-[#6b6960]" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search docs..."
                    className="w-full bg-transparent text-[13px] text-[#1c1b18] placeholder:text-[#6b6960] focus:outline-none"
                  />
                </label>

                {filteredGroups.map((group) => (
                  <div key={group.heading} className="flex flex-col gap-1">
                    <span className="px-2 font-mono text-[10.5px] font-medium text-[#8c897e]">
                      {group.heading}
                    </span>
                    {group.items.map((item) => {
                      const isSelected = item === doc.title;
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => selectDoc(item)}
                          className={`w-full cursor-pointer rounded-[8px] px-2.5 py-2 text-left text-[13.5px] transition-colors ${
                            isSelected
                              ? "bg-[#efede7] font-medium text-[#1c1b18]"
                              : "text-[#6b6960] hover:bg-[#faf9f6] hover:text-[#1c1b18]"
                          }`}
                        >
                          {item}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Left 250px Desktop Docs Sidebar */}
          <HeroEntrance
            delay={0.04}
            y={14}
            className="hidden w-[250px] shrink-0 flex-col gap-[22px] lg:sticky lg:top-[28px] lg:flex"
          >
            <label className="flex items-center gap-[8px] rounded-full border border-[#e5e2d9] bg-white px-[13px] py-[9px] transition-colors focus-within:border-[#1c1b18]">
              <Search className="size-[14px] shrink-0 text-[#6b6960]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search docs..."
                className="w-full bg-transparent text-[12.5px] text-[#1c1b18] placeholder:text-[#6b6960] focus:outline-none"
              />
            </label>

            {filteredGroups.map((group) => (
              <div key={group.heading} className="flex flex-col gap-[6px]">
                <span className="font-mono text-[10.5px] font-medium text-[#8c897e]">
                  {group.heading}
                </span>
                {group.items.map((item) => {
                  const isSelected = item === doc.title;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => selectDoc(item)}
                      className={`relative w-full cursor-pointer rounded-[8px] px-[10px] py-[6px] text-left text-[13.5px] transition-colors ${
                        isSelected
                          ? "font-medium text-[#1c1b18]"
                          : "font-normal text-[#6b6960] hover:bg-[#efede7]/60 hover:text-[#1c1b18]"
                      }`}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="docs-sidebar-active"
                          transition={
                            prefersReduced ? { duration: 0 } : SPRING_SNAPPY
                          }
                          className="absolute inset-0 rounded-[8px] bg-[#efede7]"
                        />
                      )}
                      <span className="relative z-10">{item}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </HeroEntrance>

          {/* Center Distinct Doc Article */}
          <article className="flex min-w-0 flex-1 flex-col gap-8">
            <AnimatePresence mode="wait">
              <motion.div
                key={doc.title}
                initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="flex flex-col gap-8"
              >
                {/* Doc Header (Claude + Gemini style: breadcrumb, metadata, Copy as Markdown) */}
                <header className="flex flex-col gap-4 border-b border-[#e5e2d9] pb-7">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-medium">
                      <span className="text-[#0064d4]">{doc.category}</span>
                      <span className="text-[#b5b1a4]">/</span>
                      <span className="text-[#6b6960]">{doc.readingTime}</span>
                      {doc.badge && (
                        <span className="rounded-full bg-[#efede7] px-2.5 py-0.5 text-[10.5px] text-[#1c1b18]">
                          {doc.badge}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleCopyMarkdown}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#e5e2d9] bg-white px-3 py-1.5 text-[12px] font-medium text-[#59574f] transition-colors hover:border-[#cfcbb8] hover:text-[#1c1b18]"
                    >
                      {copiedPage ? (
                        <>
                          <Check className="size-3.5 text-[#16803c]" />
                          <span className="text-[#16803c]">Copied .md</span>
                        </>
                      ) : (
                        <>
                          <Copy className="size-3.5" />
                          <span>Copy page as Markdown</span>
                        </>
                      )}
                    </button>
                  </div>

                  <h1 className="max-w-[740px] text-[30px] font-normal leading-[1.14] tracking-[-0.024em] text-[#1c1b18] sm:text-[38px]">
                    {doc.headline}
                  </h1>
                  <p className="max-w-[720px] text-[15.5px] leading-[1.62] text-[#59574f]">
                    {doc.summary}
                  </p>
                </header>

                {/* Distinct Sections for THIS Doc Only */}
                <div className="flex flex-col gap-9">
                  {doc.sections.map((section, idx) => (
                    <section
                      key={section.id}
                      id={section.id}
                      className="flex scroll-mt-8 flex-col gap-4"
                    >
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-mono text-[12px] font-medium text-[#8c897e]">
                          0{idx + 1}
                        </span>
                        <h2 className="text-[20px] font-medium tracking-[-0.015em] text-[#1c1b18] sm:text-[22px]">
                          {section.title}
                        </h2>
                      </div>

                      <p className="max-w-[740px] text-[14.5px] leading-[1.65] text-[#59574f]">
                        {section.body}
                      </p>

                      {section.steps && (
                        <ol className="flex flex-col gap-3">
                          {section.steps.map((step, stepIdx) => (
                            <li
                              key={step.title}
                              className="flex items-start gap-3.5 rounded-[12px] border border-[#e5e2d9] bg-white p-4"
                            >
                              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#efede7] font-mono text-[11.5px] font-semibold text-[#1c1b18]">
                                {stepIdx + 1}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="text-[14px] font-semibold text-[#1c1b18]">
                                  {step.title}
                                </div>
                                <p className="mt-1 text-[13.5px] leading-[1.58] text-[#59574f]">
                                  {step.detail}
                                </p>
                              </div>
                            </li>
                          ))}
                        </ol>
                      )}

                      {section.bullets && (
                        <ul className="flex flex-col gap-2.5 rounded-[12px] border border-[#e5e2d9] bg-white p-4 text-[14px] leading-[1.58] text-[#45433d] sm:p-5">
                          {section.bullets.map((b) => (
                            <li key={b} className="flex gap-2.5">
                              <span className="mt-[8px] size-1.5 shrink-0 rounded-full bg-[#0064d4]" />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {section.table && (
                        <div className="overflow-x-auto rounded-[12px] border border-[#e5e2d9] bg-white">
                          <table className="w-full min-w-[460px] border-collapse text-left text-[13.5px]">
                            <thead>
                              <tr className="border-b border-[#e5e2d9] bg-[#faf9f6]">
                                {section.table.columns.map((col) => (
                                  <th
                                    key={col}
                                    className="px-4 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-[#6b6960]"
                                  >
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {section.table.rows.map((row, rIdx) => (
                                <tr
                                  key={row[0]}
                                  className={
                                    rIdx < section.table!.rows.length - 1
                                      ? "border-b border-[#efede7]"
                                      : ""
                                  }
                                >
                                  {row.map((cell, cIdx) => (
                                    <td
                                      key={`${rIdx}-${cIdx}`}
                                      className={`px-4 py-3 align-top leading-[1.5] ${
                                        cIdx === 0
                                          ? "font-medium text-[#1c1b18]"
                                          : "text-[#59574f]"
                                      }`}
                                    >
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {section.codeTabs && (
                        <CodeBlockTabs tabs={section.codeTabs} />
                      )}

                      {section.callout && (
                        <CalloutBox
                          tone={section.callout.tone}
                          title={section.callout.title}
                          body={section.callout.body}
                        />
                      )}
                    </section>
                  ))}
                </div>

                {/* Related Guides (Next Steps) */}
                {doc.related.length > 0 && (
                  <div className="flex flex-col gap-3 border-t border-[#e5e2d9] pt-7">
                    <span className="font-mono text-[11px] font-medium uppercase tracking-wide text-[#8c897e]">
                      Recommended Next
                    </span>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {doc.related.map((relTitle) => {
                        const rel = DOC_PAGES[relTitle];
                        if (!rel) return null;
                        return (
                          <button
                            key={relTitle}
                            type="button"
                            onClick={() => selectDoc(relTitle)}
                            className="group flex cursor-pointer flex-col items-start gap-1.5 rounded-[12px] border border-[#e5e2d9] bg-white p-4 text-left transition-all duration-150 hover:border-[#cfcbb8] hover:shadow-[0_10px_24px_-12px_rgba(28,27,24,0.14)]"
                          >
                            <span className="font-mono text-[10.5px] text-[#0064d4]">
                              {rel.category}
                            </span>
                            <span className="flex items-center gap-1.5 text-[14.5px] font-semibold text-[#1c1b18]">
                              {rel.title}
                              <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                            </span>
                            <span className="line-clamp-2 text-[12.5px] leading-[1.48] text-[#6b6960]">
                              {rel.summary}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Prev / Next Doc Pagination */}
                <div className="grid grid-cols-1 gap-3 border-t border-[#e5e2d9] pt-6 sm:grid-cols-2">
                  {prevDoc ? (
                    <button
                      type="button"
                      onClick={() => selectDoc(prevDoc)}
                      className="group flex cursor-pointer flex-col items-start gap-1 rounded-[12px] border border-[#e5e2d9] bg-[#efede7]/60 px-4 py-3 text-left transition-colors hover:border-[#cfcbb8] hover:bg-[#efede7]"
                    >
                      <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[#6b6960]">
                        <ArrowLeft className="size-3 transition-transform group-hover:-translate-x-0.5" />
                        Previous
                      </span>
                      <span className="text-[14px] font-medium text-[#1c1b18]">
                        {prevDoc}
                      </span>
                    </button>
                  ) : (
                    <div />
                  )}

                  {nextDoc ? (
                    <button
                      type="button"
                      onClick={() => selectDoc(nextDoc)}
                      className="group flex cursor-pointer flex-col items-end gap-1 rounded-[12px] border border-[#e5e2d9] bg-[#efede7]/60 px-4 py-3 text-right transition-colors hover:border-[#cfcbb8] hover:bg-[#efede7]"
                    >
                      <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[#6b6960]">
                        Next
                        <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" />
                      </span>
                      <span className="text-[14px] font-medium text-[#1c1b18]">
                        {nextDoc}
                      </span>
                    </button>
                  ) : (
                    <div />
                  )}
                </div>
              </motion.div>
            </AnimatePresence>
          </article>

          {/* Right 190px Dynamic Table of Contents */}
          <aside className="hidden w-[190px] shrink-0 flex-col gap-[10px] lg:sticky lg:top-[28px] lg:flex">
            <span className="font-mono text-[10.5px] font-medium text-[#8c897e]">
              ON THIS PAGE
            </span>
            {doc.sections.map((section, idx) => {
              const isCurrent = section.id === currentAnchor;
              return (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  onClick={() => setActiveAnchor(section.id)}
                  className={`text-[13px] leading-[1.4] transition-colors ${
                    isCurrent
                      ? "font-medium text-[#0064d4]"
                      : "text-[#6b6960] hover:text-[#1c1b18]"
                  }`}
                >
                  {idx + 1}. {section.title}
                </a>
              );
            })}
          </aside>
        </div>
      </main>

      <Reveal y={18}>
        <SiteFooter />
      </Reveal>
    </div>
  );
}
