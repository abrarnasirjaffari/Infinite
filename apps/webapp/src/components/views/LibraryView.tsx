"use client";

import { useState } from "react";
import type {
  AgentTask,
  MemoryCategory,
  MemoryEntry,
  PineconeMemoryStatus,
} from "@infinite/shared";
import {
  Brain,
  CheckCircle2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";

interface LibraryViewProps {
  task: AgentTask;
  memories: MemoryEntry[];
  memoryStatus: PineconeMemoryStatus | null;
  onHardStop: () => Promise<void>;
  onCreateMemory: (input: {
    category: MemoryCategory;
    title: string;
    content: string;
    tags?: string[];
  }) => Promise<void>;
  onUpdateMemory: (
    id: string,
    patch: { title?: string; content?: string; category?: MemoryCategory }
  ) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onRecallMemory: (
    query: string,
    category?: MemoryCategory
  ) => Promise<MemoryEntry[]>;
}

const CATEGORY_LABEL: Record<MemoryCategory, string> = {
  preference: "Preference",
  task_context: "48h Context",
  bug_fix: "Bug-Fix Lesson",
};

export function LibraryView({
  task,
  memories,
  memoryStatus,
  onHardStop,
  onCreateMemory,
  onUpdateMemory,
  onDeleteMemory,
  onRecallMemory,
}: LibraryViewProps) {
  const [filterCat, setFilterCat] = useState<MemoryCategory | "all">("all");
  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState<MemoryEntry[] | null>(
    null
  );
  const [searching, setSearching] = useState(false);

  const [addingOpen, setAddingOpen] = useState(false);
  const [newCat, setNewCat] = useState<MemoryCategory>("preference");
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [savingNew, setSavingNew] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");

  const receipt = task.proofReceipt;
  const totalSpent = receipt?.totalSpentUsd ?? task.spentUsd ?? 7.0;
  const budgetCap = receipt?.budgetCapUsd ?? task.budgetCapUsd ?? 15.0;
  const barPct = Math.min(
    100,
    Math.round((totalSpent / Math.max(1, budgetCap)) * 100)
  );

  const proofRows = receipt?.items ?? [
    { label: "Homepage & responsive layout", result: "3 screenshots saved" },
    {
      label: "Pricing page (auto-fixed annual toggle)",
      result: "Passed mobile & desktop",
    },
    { label: "Docs & Contact pages", result: "0 broken links" },
    { label: "Automated Playwright suite", result: "14 / 14 passed" },
    { label: "Approval Firewall sign-off", result: "Approved by Abrar" },
  ];

  const breakdown = [
    { label: "Builder (Claude Code)", amount: 3.4 },
    { label: "Designer (OpenCode)", amount: 1.68 },
    { label: "Planner (Gemini)", amount: 0.94 },
    { label: "Fly.io Sprite & deploy", amount: 0.98 },
  ];

  const displayedMemories = (
    searchResults !== null ? searchResults : memories
  ).filter((m) => filterCat === "all" || m.category === filterCat);

  async function handleSemanticSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchText.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    try {
      const matches = await onRecallMemory(
        q,
        filterCat === "all" ? undefined : filterCat
      );
      setSearchResults(matches);
    } finally {
      setSearching(false);
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim() || savingNew) return;
    setSavingNew(true);
    try {
      await onCreateMemory({
        category: newCat,
        title: newTitle.trim(),
        content: newContent.trim(),
      });
      setNewTitle("");
      setNewContent("");
      setAddingOpen(false);
      setSearchResults(null);
    } finally {
      setSavingNew(false);
    }
  }

  async function handleSaveEdit(id: string) {
    if (!editTitle.trim() || !editContent.trim()) return;
    await onUpdateMemory(id, {
      title: editTitle.trim(),
      content: editContent.trim(),
    });
    setEditingId(null);
    setSearchResults(null);
  }

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col gap-[32px] overflow-y-auto bg-[var(--bg-app)] px-6 py-8 lg:px-[72px] lg:py-[44px]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-[4px]">
          <h1 className="text-[28px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
            Proof, Budget &amp; Memory
          </h1>
          <p className="text-[14.5px] text-[var(--ink-secondary)]">
            Verified receipts in Box, hard budget limits, and editable long-term
            memory synced to Pinecone.
          </p>
        </div>

        <a
          href={
            receipt?.boxUrl || "https://app.box.com/s/infinite-task_042-proof"
          }
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center rounded-full bg-[var(--accent-blue)] px-[18px] py-[10px] text-[13.5px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
        >
          Open Box Vault
        </a>
      </div>

      {/* 2-Column Proof & Budget */}
      <div className="flex flex-col gap-[36px] lg:flex-row lg:items-start">
        {/* Left Proof Receipt Card */}
        <div className="flex min-w-0 flex-1 flex-col gap-[18px] rounded-[24px] border border-[var(--border-card)] bg-[var(--bg-card)] p-6 sm:p-[28px]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-[2px]">
              <h2 className="text-[18px] font-semibold text-[var(--ink-primary)]">
                Proof Receipt #0042 · Acme Cloud
              </h2>
              <p className="text-[13px] text-[var(--ink-secondary)]">
                Archived immutably in Box · Verified{" "}
                {receipt?.verifiedAt || "today at 14:27"}
              </p>
            </div>
            <span className="inline-flex items-center gap-[6px] rounded-full bg-[var(--bg-success-soft)] px-[12px] py-[5px] text-[12px] font-semibold text-[var(--accent-green)]">
              <CheckCircle2 className="size-[14px]" />
              Verified
            </span>
          </div>

          <div className="flex flex-col">
            {proofRows.map((row) => (
              <div
                key={row.label}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] py-[12px]"
              >
                <span className="text-[14px] font-medium text-[var(--ink-primary)]">
                  {row.label}
                </span>
                <span className="text-[13px] text-[var(--accent-green)]">
                  {row.result}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-[6px] text-[15px] font-semibold text-[var(--ink-primary)]">
            <span>Total spent</span>
            <span>
              ${totalSpent.toFixed(2)} of ${budgetCap.toFixed(2)} budget cap
            </span>
          </div>
        </div>

        {/* Right 420px Budget Card */}
        <div className="flex w-full shrink-0 flex-col lg:w-[420px]">
          <div className="flex flex-col gap-[16px] rounded-[22px] bg-[var(--bg-subtle)] p-[24px]">
            <h3 className="text-[15.5px] font-semibold text-[var(--ink-primary)]">
              Current run budget
            </h3>

            <div className="text-[32px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
              ${totalSpent.toFixed(2)} / ${budgetCap.toFixed(2)}
            </div>

            <div className="h-[8px] w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
              <div
                className="h-[8px] rounded-full bg-[var(--accent-blue)] transition-all duration-300"
                style={{ width: `${Math.max(8, barPct)}%` }}
              />
            </div>

            <div className="flex flex-col gap-[10px]">
              {breakdown.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between text-[13.5px]"
                >
                  <span className="text-[var(--ink-secondary)]">
                    {item.label}
                  </span>
                  <span className="font-medium text-[var(--ink-primary)]">
                    ${item.amount.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={onHardStop}
              className="w-full cursor-pointer rounded-full bg-[var(--bg-danger-soft)] py-[11px] text-[13.5px] font-semibold text-[var(--accent-red)] transition-opacity hover:opacity-85"
            >
              {task.status === "stopped"
                ? "Spending stopped"
                : "Hard stop spending"}
            </button>
          </div>
        </div>
      </div>

      {/* Muse-Style Editable Long-Horizon Memory (Pinecone) */}
      <section className="flex flex-col gap-[18px] rounded-[24px] border border-[var(--border-card)] bg-[var(--bg-card)] p-6 sm:p-[28px]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-[3px]">
            <div className="flex flex-wrap items-center gap-[8px]">
              <Brain className="size-[18px] text-[var(--accent-blue)]" />
              <h2 className="text-[18px] font-semibold text-[var(--ink-primary)]">
                Long-Horizon Memory (Pinecone)
              </h2>
              <span
                className={`rounded-full px-[10px] py-[2px] text-[11px] font-semibold ${
                  memoryStatus?.connected
                    ? "bg-[var(--bg-success-soft)] text-[var(--accent-green)]"
                    : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                }`}
              >
                {memoryStatus?.connected
                  ? `Pinecone Live · ${memoryStatus.indexName} (${memoryStatus.totalVectors} vectors)`
                  : "Sprite Local Memory"}
              </span>
            </div>
            <p className="text-[13px] text-[var(--ink-secondary)]">
              View, search by meaning, edit, or delete what Infinite remembers
              across 48-hour runs — preferences, task context, and bug-fix
              lessons.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setAddingOpen((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-[6px] rounded-full bg-[var(--bg-subtle)] px-[14px] py-[8px] text-[13px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)]"
          >
            <Plus className="size-[15px]" />
            {addingOpen ? "Close" : "Add memory"}
          </button>
        </div>

        {/* Add New Memory Form */}
        {addingOpen && (
          <form
            onSubmit={handleCreateSubmit}
            className="flex flex-col gap-[10px] rounded-[16px] bg-[var(--bg-subtle)] p-[16px]"
          >
            <div className="flex flex-wrap items-center gap-[8px]">
              {(["preference", "task_context", "bug_fix"] as const).map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setNewCat(cat)}
                    className={`cursor-pointer rounded-full px-[11px] py-[4px] text-[12px] font-medium ${
                      newCat === cat
                        ? "bg-[var(--ink-primary)] text-[var(--bg-app)]"
                        : "bg-[var(--bg-card)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    {CATEGORY_LABEL[cat]}
                  </button>
                )
              )}
            </div>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Short memory title (e.g. Always use Inter font & high contrast buttons)"
              className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[12px] py-[8px] text-[13.5px] text-[var(--ink-primary)] focus:border-[var(--accent-blue)] focus:outline-none"
            />
            <textarea
              rows={2}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Details Infinite should recall automatically on future goals..."
              className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[12px] py-[8px] text-[13px] text-[var(--ink-primary)] focus:border-[var(--accent-blue)] focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingNew || !newTitle.trim() || !newContent.trim()}
                className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-[16px] py-[8px] text-[13px] font-semibold text-white hover:bg-[var(--accent-blue-hover)] disabled:opacity-50"
              >
                {savingNew ? "Indexing in Pinecone..." : "Save to Pinecone"}
              </button>
            </div>
          </form>
        )}

        {/* Semantic Search + Category Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-[6px]">
            {(["all", "preference", "task_context", "bug_fix"] as const).map(
              (cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setFilterCat(cat);
                    setSearchResults(null);
                  }}
                  className={`cursor-pointer rounded-full px-[12px] py-[5px] text-[12px] font-medium transition-colors ${
                    filterCat === cat
                      ? "bg-[var(--ink-primary)] text-[var(--bg-app)]"
                      : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {cat === "all" ? "All" : CATEGORY_LABEL[cat]}
                </button>
              )
            )}
          </div>

          <form
            onSubmit={handleSemanticSearch}
            className="flex min-w-[240px] flex-1 items-center gap-[8px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-[12px] py-[5px] sm:max-w-[380px]"
          >
            <Search className="size-[14px] shrink-0 text-[var(--ink-secondary)]" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                if (!e.target.value.trim()) setSearchResults(null);
              }}
              placeholder="Search memory by meaning..."
              className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:outline-none"
            />
            {searchResults !== null && (
              <button
                type="button"
                onClick={() => {
                  setSearchText("");
                  setSearchResults(null);
                }}
                aria-label="Clear search"
                className="cursor-pointer text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              >
                <X className="size-[13px]" />
              </button>
            )}
            <button
              type="submit"
              disabled={searching || !searchText.trim()}
              className="cursor-pointer rounded-full bg-[var(--bg-card)] px-[10px] py-[3px] text-[11.5px] font-medium text-[var(--accent-blue)] disabled:opacity-50"
            >
              {searching ? "..." : "Recall"}
            </button>
          </form>
        </div>

        {/* Memory Cards List */}
        <div className="flex flex-col gap-[10px]">
          {displayedMemories.length === 0 ? (
            <div className="rounded-[14px] bg-[var(--bg-subtle)] p-[18px] text-center text-[13px] text-[var(--ink-secondary)]">
              No matching memories yet. Add a preference or run a task to build
              long-term memory in Pinecone.
            </div>
          ) : (
            displayedMemories.map((mem) => {
              const isEditing = editingId === mem.id;
              return (
                <div
                  key={mem.id}
                  className="flex flex-col gap-[8px] rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 p-[15px]"
                >
                  {isEditing ? (
                    <div className="flex flex-col gap-[8px]">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[10px] py-[6px] text-[13.5px] font-medium text-[var(--ink-primary)] focus:outline-none"
                      />
                      <textarea
                        rows={2}
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[10px] py-[6px] text-[12.5px] text-[var(--ink-primary)] focus:outline-none"
                      />
                      <div className="flex justify-end gap-[6px]">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="cursor-pointer rounded-full bg-[var(--bg-card)] px-[12px] py-[5px] text-[12px] text-[var(--ink-secondary)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(mem.id)}
                          className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-[14px] py-[5px] text-[12px] font-semibold text-white"
                        >
                          Save to Pinecone
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-[7px]">
                          <span className="rounded-full bg-[var(--bg-card)] px-[8px] py-[2px] text-[10.5px] font-semibold text-[var(--ink-primary)]">
                            {CATEGORY_LABEL[mem.category]}
                          </span>
                          <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                            {mem.title}
                          </span>
                          {typeof mem.score === "number" && (
                            <span className="rounded-full bg-[var(--accent-blue)]/10 px-[7px] py-[1px] text-[10.5px] font-medium text-[var(--accent-blue)]">
                              {(mem.score * 100).toFixed(0)}% match
                            </span>
                          )}
                          <span className="text-[11px] text-[var(--ink-secondary)]">
                            ·{" "}
                            {mem.storage === "pinecone"
                              ? "Pinecone"
                              : "Local"}
                          </span>
                        </div>
                        <p className="mt-[4px] text-[13px] leading-[1.45] text-[var(--ink-secondary)]">
                          {mem.content}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-[4px]">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(mem.id);
                            setEditTitle(mem.title);
                            setEditContent(mem.content);
                          }}
                          title="Edit memory"
                          aria-label={`Edit ${mem.title}`}
                          className="cursor-pointer rounded-full p-[6px] text-[var(--ink-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--ink-primary)]"
                        >
                          <Pencil className="size-[13.5px]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMemory(mem.id)}
                          title="Delete memory"
                          aria-label={`Delete ${mem.title}`}
                          className="cursor-pointer rounded-full p-[6px] text-[var(--ink-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--accent-red)]"
                        >
                          <Trash2 className="size-[13.5px]" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
