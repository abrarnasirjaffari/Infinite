"use client";

import { useEffect, useState } from "react";
import type {
  AgentTask,
  BoxVaultStatus,
  MemoryCategory,
  MemoryEntry,
  PineconeMemoryStatus,
} from "@infinite/shared";
import {
  AlertTriangle,
  Archive,
  Brain,
  CheckCircle2,
  ExternalLink,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { API_URL } from "@/lib/api";
import { BoxTokenHealthBar } from "../BoxTokenHealthBar";

interface LibraryViewProps {
  task: AgentTask | null;
  memories: MemoryEntry[];
  memoryStatus: PineconeMemoryStatus | null;
  boxStatus: BoxVaultStatus | null;
  onRefreshBoxToken: (payload: {
    token?: string;
    mode?: "developer_token" | "ccg_refresh";
    persistEnv?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onHardStop: () => Promise<void>;
  onArchiveProofBundle: () => Promise<void>;
  onUpdateBudgetCap: (nextCapUsd: number) => Promise<void>;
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

const MAX_MEMORY_TITLE_CHARS = 200;
const MAX_MEMORY_CONTENT_CHARS = 4000;
const INVISIBLE_MEM_CHARS_RE =
  /[\u200B-\u200F\u061C\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

function cleanMemoryField(raw: string): string {
  return raw.replace(INVISIBLE_MEM_CHARS_RE, "").trim();
}

function isSafeExternalHttpUrl(url: string | undefined): url is string {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.username || parsed.password) return false;
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isSafeArtifactDownloadPath(downloadPath: string | undefined): downloadPath is string {
  if (!downloadPath || typeof downloadPath !== "string") return false;
  if (!downloadPath.startsWith("/api/proof/artifact/")) return false;
  if (downloadPath.includes("..") || downloadPath.includes("\\")) return false;
  return /^\/api\/proof\/artifact\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(downloadPath);
}

export function LibraryView({
  task,
  memories,
  memoryStatus,
  boxStatus,
  onRefreshBoxToken,
  onHardStop,
  onArchiveProofBundle,
  onUpdateBudgetCap,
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
  const [newMemError, setNewMemError] = useState<string | null>(null);
  const [savingNew, setSavingNew] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editMemError, setEditMemError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [capInput, setCapInput] = useState(String(task?.budgetCapUsd || 15));
  const [capError, setCapError] = useState<string | null>(null);

  // Sync cap input whenever the selected task changes or updates live via WebSocket from another tab
  useEffect(() => {
    if (task && Number.isFinite(task.budgetCapUsd)) {
      setCapInput(String(task.budgetCapUsd));
      setCapError(null);
    }
  }, [task?.id, task?.budgetCapUsd]);

  const receipt = task?.proofReceipt ?? null;
  const ledger = task?.resilience?.budgetLedger;
  const totalSpent = ledger?.spentUsd ?? receipt?.totalSpentUsd ?? task?.spentUsd ?? 0;
  const budgetCap = ledger?.budgetCapUsd ?? receipt?.budgetCapUsd ?? task?.budgetCapUsd ?? 15.0;
  const barPct = task
    ? Math.min(100, Math.round((totalSpent / Math.max(0.01, budgetCap)) * 100))
    : 0;
  const warning80 = Boolean(
    task && (barPct >= 80 || ledger?.warning80Emitted)
  );
  const hardStopped = Boolean(
    task && (ledger?.hardCapTripped || task.status === "stopped" || barPct >= 100)
  );

  const proofRows = receipt?.items ?? [];

  const breakdown =
    task && task.workers && task.workers.length > 0
      ? task.workers.map((w) => ({
          label: `${w.role} (${w.engine})`,
          amount: w.costUsd,
        }))
      : [];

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
    if (savingNew) return;
    const cleanTitle = cleanMemoryField(newTitle);
    const cleanContent = cleanMemoryField(newContent);
    if (!cleanTitle || !cleanContent) {
      setNewMemError("Both title and memory details are required (visible text only).");
      return;
    }
    if (cleanTitle.length > MAX_MEMORY_TITLE_CHARS) {
      setNewMemError(`Title cannot exceed ${MAX_MEMORY_TITLE_CHARS} characters.`);
      return;
    }
    if (cleanContent.length > MAX_MEMORY_CONTENT_CHARS) {
      setNewMemError(`Memory details cannot exceed ${MAX_MEMORY_CONTENT_CHARS} characters.`);
      return;
    }
    setNewMemError(null);
    setSavingNew(true);
    try {
      await onCreateMemory({
        category: newCat,
        title: cleanTitle,
        content: cleanContent,
      });
      setNewTitle("");
      setNewContent("");
      setNewMemError(null);
      setAddingOpen(false);
      setSearchResults(null);
    } catch (err) {
      setNewMemError(
        err instanceof Error ? err.message : "Failed to save memory."
      );
    } finally {
      setSavingNew(false);
    }
  }

  async function handleSaveEdit(id: string) {
    if (savingEdit) return;
    const cleanTitle = cleanMemoryField(editTitle);
    const cleanContent = cleanMemoryField(editContent);
    if (!cleanTitle || !cleanContent) {
      setEditMemError("Title and memory details cannot be empty.");
      return;
    }
    if (cleanTitle.length > MAX_MEMORY_TITLE_CHARS) {
      setEditMemError(`Title cannot exceed ${MAX_MEMORY_TITLE_CHARS} characters.`);
      return;
    }
    if (cleanContent.length > MAX_MEMORY_CONTENT_CHARS) {
      setEditMemError(`Memory details cannot exceed ${MAX_MEMORY_CONTENT_CHARS} characters.`);
      return;
    }
    setEditMemError(null);
    setSavingEdit(true);
    try {
      await onUpdateMemory(id, {
        title: cleanTitle,
        content: cleanContent,
      });
      setEditingId(null);
      setEditMemError(null);
      setSearchResults(null);
    } catch (err) {
      setEditMemError(
        err instanceof Error ? err.message : "Failed to update memory."
      );
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col gap-[24px] overflow-y-auto bg-[var(--bg-app)] px-4 py-5 sm:gap-[32px] sm:px-6 sm:py-8 lg:px-[72px] lg:py-[44px]">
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

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={archiving || !task}
            onClick={async () => {
              setArchiving(true);
              try {
                await onArchiveProofBundle();
              } finally {
                setArchiving(false);
              }
            }}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[var(--bg-subtle)] px-[16px] py-[10px] text-[13px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-active-row)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Archive className="size-[15px]" />
            {archiving ? "Archiving..." : "Archive Proof Bundle"}
          </button>
          {isSafeExternalHttpUrl(receipt?.publishedUrl || task?.publishedUrl) && (
            <a
              href={receipt?.publishedUrl || task?.publishedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center rounded-full bg-[var(--bg-success-soft)] px-[18px] py-[10px] text-[13.5px] font-semibold text-[var(--accent-green)] transition-opacity hover:opacity-85"
            >
              Open Live Site
            </a>
          )}
          {isSafeExternalHttpUrl(receipt?.boxUrl) && (
            <a
              href={receipt.boxUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center rounded-full bg-[var(--accent-blue)] px-[18px] py-[10px] text-[13.5px] font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
            >
              Open Box Vault
            </a>
          )}
        </div>
      </div>

      {/* 2-Column Proof & Budget */}
      <div className="flex flex-col gap-[36px] lg:flex-row lg:items-start">
        {/* Left Proof Receipt Card */}
        <div className="flex min-w-0 flex-1 flex-col gap-[18px] rounded-[24px] border border-[var(--border-card)] bg-[var(--bg-card)] p-6 sm:p-[28px]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-[2px]">
              <h2 className="text-[18px] font-semibold text-[var(--ink-primary)]">
                Proof Receipt{task ? ` · ${task.title}` : ""}
              </h2>
              <p className="text-[13px] text-[var(--ink-secondary)]">
                {boxStatus?.mode === "box_live"
                  ? `Box API v2.0 Live (${boxStatus.accountName || "Connected"})`
                  : "Signed Immutable Proof Vault (Box API v2.0 ready)"}{" "}
                · {receipt ? `Verified ${receipt.verifiedAt}` : "No receipt archived yet"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {receipt?.bundleHash && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink-secondary)]">
                  <Lock className="size-3 text-[var(--accent-blue)]" />
                  {receipt.bundleHash.slice(0, 16)}
                </span>
              )}
              {receipt && (
                <span className="inline-flex items-center gap-[6px] rounded-full bg-[var(--bg-success-soft)] px-[12px] py-[5px] text-[12px] font-semibold text-[var(--accent-green)]">
                  <CheckCircle2 className="size-[14px]" />
                  {receipt.secretsScrubbed ? "0 Keys · Verified" : "Verified"}
                </span>
              )}
            </div>
          </div>

          {/* Live Box Token Health Badge & 1-Click Refresh */}
          <BoxTokenHealthBar
            boxStatus={boxStatus}
            onRefreshBoxToken={onRefreshBoxToken}
            compact
          />

          <div className="flex flex-col">
            {proofRows.length === 0 ? (
              <div className="rounded-[14px] bg-[var(--bg-subtle)] p-[16px] text-[13px] text-[var(--ink-secondary)]">
                No proof receipt items yet. Complete a task or click{" "}
                <strong className="font-medium text-[var(--ink-primary)]">
                  Archive Proof Bundle
                </strong>{" "}
                on an active task to generate a SHA-256 signed Box bundle with
                Blood Browser screenshots, test logs, and a secret-scrubbed
                audit log.
              </div>
            ) : (
              proofRows.map((row) => (
                <div
                  key={row.label}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] py-[12px]"
                >
                  <span className="text-[14px] font-medium text-[var(--ink-primary)]">
                    {row.label}
                  </span>
                  {isSafeExternalHttpUrl(row.result) ? (
                    <a
                      href={row.result}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-all text-[13px] font-medium text-[var(--accent-blue)] hover:underline"
                    >
                      {row.result}
                    </a>
                  ) : (
                    <span className="text-[13px] text-[var(--accent-green)]">
                      {row.result}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Archived Box Artifacts (Downloadable build, PNG screenshots, test logs, scrubbed audit) */}
          {receipt?.artifacts && receipt.artifacts.length > 0 && (
            <div className="flex flex-col gap-2 rounded-[16px] bg-[var(--bg-subtle)] p-3.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-semibold text-[var(--ink-primary)]">
                  Archived Proof Bundle ({receipt.artifacts.length} files)
                </span>
                <span className="text-[var(--ink-secondary)]">
                  NOCA secret-scrubbed · SHA-256 verified
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {receipt.artifacts.map((art) =>
                  isSafeArtifactDownloadPath(art.downloadPath) ? (
                    <a
                      key={art.name}
                      href={`${API_URL}${art.downloadPath}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1 text-[11.5px] font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-blue)] hover:text-[var(--accent-blue)]"
                    >
                      <span>{art.name}</span>
                      <span className="text-[10.5px] text-[var(--ink-secondary)]">
                        ({Math.max(1, Math.round(art.sizeBytes / 1024))}KB)
                      </span>
                      <ExternalLink className="size-3" />
                    </a>
                  ) : (
                    <span
                      key={art.name}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1 text-[11.5px] text-[var(--ink-secondary)]"
                    >
                      {art.name}
                    </span>
                  )
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-[6px] text-[15px] font-semibold text-[var(--ink-primary)]">
            <span>Total spent</span>
            <span>
              ${totalSpent.toFixed(2)} of ${budgetCap.toFixed(2)} budget cap
            </span>
          </div>
        </div>

        {/* Right 420px Pause-Proof Budget Card */}
        <div className="flex w-full shrink-0 flex-col lg:w-[420px]">
          <div className="flex flex-col gap-[16px] rounded-[22px] bg-[var(--bg-subtle)] p-[24px]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15.5px] font-semibold text-[var(--ink-primary)]">
                Current run budget
              </h3>
              {hardStopped ? (
                <span className="rounded-full bg-[var(--bg-danger-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-red)]">
                  100% Stopped · 0 workers
                </span>
              ) : warning80 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="size-3" />
                  80% Warning ({barPct}%)
                </span>
              ) : (
                <span className="rounded-full bg-[var(--bg-card)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                  Pause-proof · {barPct}%
                </span>
              )}
            </div>

            <div className="text-[24px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)] sm:text-[32px]">
              ${totalSpent.toFixed(2)} / ${budgetCap.toFixed(2)}
            </div>

            <div className="h-[8px] w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
              <div
                className={`h-[8px] rounded-full transition-all duration-300 ${
                  hardStopped
                    ? "bg-[var(--accent-red)]"
                    : warning80
                      ? "bg-amber-500"
                      : "bg-[var(--accent-blue)]"
                }`}
                style={{ width: `${Math.max(6, barPct)}%` }}
              />
            </div>

            {/* Interactive Pause-Proof Cap Control */}
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = capInput.trim();
                const parsed = Number(trimmed);
                if (
                  !trimmed ||
                  !Number.isFinite(parsed) ||
                  parsed < 1 ||
                  parsed > 500
                ) {
                  setCapError("Enter a budget cap between $1 and $500.");
                  return;
                }
                setCapError(null);
                void onUpdateBudgetCap(Math.round(parsed * 100) / 100);
              }}
              className="flex flex-col gap-1.5"
            >
              <div className="flex items-center gap-2">
                <label
                  htmlFor="library-budget-cap-input"
                  className="text-[12px] text-[var(--ink-secondary)]"
                >
                  Hard cap ($)
                </label>
                <input
                  id="library-budget-cap-input"
                  type="number"
                  min={1}
                  max={500}
                  step={1}
                  value={capInput}
                  onChange={(e) => {
                    setCapInput(e.target.value);
                    if (capError) setCapError(null);
                  }}
                  className={`w-[88px] rounded-full border bg-[var(--bg-card)] px-3 py-1 text-[12.5px] font-medium text-[var(--ink-primary)] focus:outline-none ${
                    capError
                      ? "border-[var(--accent-red)]"
                      : "border-[var(--border-subtle)] focus:border-[var(--accent-blue)]"
                  }`}
                />
                <button
                  type="submit"
                  disabled={!task}
                  className="cursor-pointer rounded-full bg-[var(--bg-card)] px-3 py-1 text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-active-row)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Set cap
                </button>
              </div>
              {capError && (
                <div
                  role="alert"
                  className="text-[11.5px] font-medium text-[var(--accent-red)]"
                >
                  {capError}
                </div>
              )}
            </form>

            <div className="flex flex-col gap-[10px]">
              {breakdown.length === 0 ? (
                <div className="text-[13px] text-[var(--ink-secondary)]">
                  No worker spend recorded yet.
                </div>
              ) : (
                breakdown.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between text-[13.5px]"
                  >
                    <span className="truncate pr-2 text-[var(--ink-secondary)]">
                      {item.label}
                    </span>
                    <span className="shrink-0 font-medium text-[var(--ink-primary)]">
                      ${item.amount.toFixed(2)}
                    </span>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              disabled={!task}
              onClick={onHardStop}
              className="w-full cursor-pointer rounded-full bg-[var(--bg-danger-soft)] py-[11px] text-[13.5px] font-semibold text-[var(--accent-red)] transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {hardStopped
                ? "Spending frozen (0 active workers)"
                : "Hard stop spending (verified 0 workers)"}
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
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setAddingOpen(false);
              }
            }}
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
              maxLength={MAX_MEMORY_TITLE_CHARS}
              value={newTitle}
              onChange={(e) => {
                setNewTitle(e.target.value);
                if (newMemError) setNewMemError(null);
              }}
              placeholder="Short memory title (e.g. Always use Inter font & high contrast buttons)"
              className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[12px] py-[8px] text-[13.5px] text-[var(--ink-primary)] focus:border-[var(--accent-blue)] focus:outline-none"
            />
            <textarea
              rows={2}
              maxLength={MAX_MEMORY_CONTENT_CHARS}
              value={newContent}
              onChange={(e) => {
                setNewContent(e.target.value);
                if (newMemError) setNewMemError(null);
              }}
              placeholder="Details Infinite should recall automatically on future goals..."
              className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[12px] py-[8px] text-[13px] text-[var(--ink-primary)] focus:border-[var(--accent-blue)] focus:outline-none"
            />
            {newMemError && (
              <div
                role="alert"
                className="text-[12px] font-medium text-[var(--accent-red)]"
              >
                {newMemError}
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[var(--ink-secondary)]">
                {newContent.length}/{MAX_MEMORY_CONTENT_CHARS} chars
              </span>
              <button
                type="submit"
                disabled={savingNew}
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
            className="flex w-full min-w-0 flex-1 items-center gap-[8px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-[12px] py-[5px] sm:min-w-[240px] sm:max-w-[380px]"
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
                    <div
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          setEditingId(null);
                        }
                      }}
                      className="flex flex-col gap-[8px]"
                    >
                      <input
                        type="text"
                        maxLength={MAX_MEMORY_TITLE_CHARS}
                        value={editTitle}
                        onChange={(e) => {
                          setEditTitle(e.target.value);
                          if (editMemError) setEditMemError(null);
                        }}
                        className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[10px] py-[6px] text-[13.5px] font-medium text-[var(--ink-primary)] focus:outline-none"
                      />
                      <textarea
                        rows={2}
                        maxLength={MAX_MEMORY_CONTENT_CHARS}
                        value={editContent}
                        onChange={(e) => {
                          setEditContent(e.target.value);
                          if (editMemError) setEditMemError(null);
                        }}
                        className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-[10px] py-[6px] text-[12.5px] text-[var(--ink-primary)] focus:outline-none"
                      />
                      {editMemError && (
                        <div
                          role="alert"
                          className="text-[12px] font-medium text-[var(--accent-red)]"
                        >
                          {editMemError}
                        </div>
                      )}
                      <div className="flex justify-end gap-[6px]">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditMemError(null);
                          }}
                          className="cursor-pointer rounded-full bg-[var(--bg-card)] px-[12px] py-[5px] text-[12px] text-[var(--ink-secondary)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => void handleSaveEdit(mem.id)}
                          className="cursor-pointer rounded-full bg-[var(--accent-blue)] px-[14px] py-[5px] text-[12px] font-semibold text-white disabled:opacity-50"
                        >
                          {savingEdit ? "Saving..." : "Save to Pinecone"}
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
                          <span className="break-words text-[14px] font-semibold text-[var(--ink-primary)]">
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
                        <p className="mt-[4px] break-words text-[13px] leading-[1.45] text-[var(--ink-secondary)]">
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
