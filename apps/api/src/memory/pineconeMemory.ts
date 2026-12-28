import type {
  MemoryCategory,
  MemoryEntry,
  PineconeMemoryStatus,
} from "@infinite/shared";
import { spriteRuntime } from "../sprites/service.js";

const DEFAULT_INDEX_NAME = "infinite-memory";
const EMBEDDING_MODEL = "gemini-embedding-001";
const VECTOR_DIMENSION = 768;
const VECTOR_METRIC = "cosine";
const DEFAULT_NAMESPACE = "infinite-memory";
const SPRITE_MEMORY_FILE = "/home/sprite/workspace/.infinite/memory.json";

let cachedHost: string | null = null;
let seededToPinecone = false;

const memoryStore = new Map<string, MemoryEntry>([
  [
    "mem_pref_design",
    {
      id: "mem_pref_design",
      category: "preference",
      title: "Clean, Stripe-grade responsive design with Light & Dark themes",
      content:
        "Prefer crisp monochrome + blue accent layouts, generous spacing, zero visual clutter, and verified 390px mobile + 1440px desktop responsiveness.",
      tags: ["design", "stripe", "responsive", "mobile", "ui"],
      storage: "sprite_local",
      createdAt: "2026-12-28T10:00:00.000Z",
      updatedAt: "2026-12-28T10:00:00.000Z",
    },
  ],
  [
    "mem_pref_safety",
    {
      id: "mem_pref_safety",
      category: "preference",
      title: "Always pause at Approval Firewall before deploy, PR push, or spend",
      content:
        "Never deploy live, merge PRs, send external messages, or delete data without saving a Fly.io Sprite checkpoint and asking explicit human approval first.",
      tags: ["safety", "approval", "firewall", "deploy", "budget"],
      storage: "sprite_local",
      createdAt: "2026-12-28T10:05:00.000Z",
      updatedAt: "2026-12-28T10:05:00.000Z",
    },
  ],
  [
    "mem_bugfix_pricing",
    {
      id: "mem_bugfix_pricing",
      category: "bug_fix",
      title: "Include interactive monthly/annual toggle and mobile stack on Pricing pages",
      content:
        "Caught by Quality Gate on Stripe-like startup site: always wire an interactive monthly/annual billing toggle and single-column 390px mobile pricing grid with zero horizontal overflow.",
      tags: ["pricing", "toggle", "mobile", "bugfix", "quality-gate"],
      taskId: "task_042",
      storage: "sprite_local",
      createdAt: "2026-12-28T14:25:00.000Z",
      updatedAt: "2026-12-28T14:25:00.000Z",
    },
  ],
]);

function getPineconeApiKey(): string {
  return (process.env.PINECONE_API_KEY || "").trim();
}

export function getPineconeIndexName(): string {
  return (process.env.PINECONE_INDEX || DEFAULT_INDEX_NAME).trim();
}

function getGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || "").trim();
}

function pineconeControlHeaders(): Record<string, string> {
  return {
    "Api-Key": getPineconeApiKey(),
    "Content-Type": "application/json",
    "X-Pinecone-API-Version": "2025-01",
  };
}

/**
 * Ensures the serverless Pinecone index `infinite-memory` (768-dim cosine) exists and is ready.
 * Returns its HTTPS data-plane host URL, or null if PINECONE_API_KEY is not configured.
 */
export async function ensurePineconeIndex(): Promise<string | null> {
  if (!getPineconeApiKey()) return null;
  if (process.env.PINECONE_HOST?.trim()) {
    return process.env.PINECONE_HOST.trim().replace(/\/+$/, "");
  }
  if (cachedHost) return cachedHost;

  const indexName = getPineconeIndexName();
  const describeUrl = `https://api.pinecone.io/indexes/${encodeURIComponent(indexName)}`;

  const existing = await fetch(describeUrl, {
    method: "GET",
    headers: pineconeControlHeaders(),
    signal: AbortSignal.timeout(8000),
  });

  if (existing.ok) {
    const data = (await existing.json()) as {
      host?: string;
      status?: { ready?: boolean };
    };
    if (data.host) {
      cachedHost = data.host.startsWith("http")
        ? data.host.replace(/\/+$/, "")
        : `https://${data.host.replace(/\/+$/, "")}`;
      return cachedHost;
    }
  }

  if (existing.status === 404) {
    // Auto-create free serverless index on AWS us-east-1
    const createRes = await fetch("https://api.pinecone.io/indexes", {
      method: "POST",
      headers: pineconeControlHeaders(),
      body: JSON.stringify({
        name: indexName,
        dimension: VECTOR_DIMENSION,
        metric: VECTOR_METRIC,
        spec: {
          serverless: {
            cloud: "aws",
            region: "us-east-1",
          },
        },
        deletion_protection: "disabled",
      }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!createRes.ok && createRes.status !== 409) {
      const txt = await createRes.text().catch(() => "");
      throw new Error(
        `Failed to create Pinecone index "${indexName}" (${createRes.status}): ${txt}`
      );
    }

    // Poll until serverless index reports ready (usually ~5-15s)
    for (let attempt = 0; attempt < 25; attempt++) {
      await new Promise((r) => setTimeout(r, 1500));
      const poll = await fetch(describeUrl, {
        method: "GET",
        headers: pineconeControlHeaders(),
        signal: AbortSignal.timeout(8000),
      });
      if (!poll.ok) continue;
      const info = (await poll.json()) as {
        host?: string;
        status?: { ready?: boolean };
      };
      if (info.host && info.status?.ready) {
        cachedHost = info.host.startsWith("http")
          ? info.host.replace(/\/+$/, "")
          : `https://${info.host.replace(/\/+$/, "")}`;
        return cachedHost;
      }
    }
  }

  return null;
}

/**
 * Generates a 768-dimensional semantic embedding via Google Gemini `gemini-embedding-001`.
 */
export async function embedMemoryText(text: string): Promise<number[] | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        model: `models/${EMBEDDING_MODEL}`,
        content: { parts: [{ text: text.slice(0, 3000) }] },
        outputDimensionality: VECTOR_DIMENSION,
      }),
      signal: AbortSignal.timeout(8000),
    }
  );

  if (!res.ok) return null;
  const data = (await res.json()) as { embedding?: { values?: number[] } };
  const vals = data.embedding?.values;
  return Array.isArray(vals) && vals.length === VECTOR_DIMENSION ? vals : null;
}

async function upsertEntryToPinecone(entry: MemoryEntry): Promise<boolean> {
  try {
    const host = await ensurePineconeIndex();
    if (!host) return false;
    const vector = await embedMemoryText(
      `[${entry.category}] ${entry.title}. ${entry.content}. Tags: ${entry.tags.join(", ")}`
    );
    if (!vector) return false;

    const res = await fetch(`${host}/vectors/upsert`, {
      method: "POST",
      headers: {
        "Api-Key": getPineconeApiKey(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        namespace: DEFAULT_NAMESPACE,
        vectors: [
          {
            id: entry.id,
            values: vector,
            metadata: {
              category: entry.category,
              title: entry.title,
              content: entry.content.slice(0, 1500),
              tags: entry.tags.join(","),
              taskId: entry.taskId || "",
              createdAt: entry.createdAt,
              updatedAt: entry.updatedAt,
            },
          },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function deleteEntryFromPinecone(id: string): Promise<boolean> {
  try {
    const host = await ensurePineconeIndex();
    if (!host) return false;
    const res = await fetch(`${host}/vectors/delete`, {
      method: "POST",
      headers: {
        "Api-Key": getPineconeApiKey(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ids: [id],
        namespace: DEFAULT_NAMESPACE,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function mirrorMemoryToSprite(): Promise<void> {
  if (!spriteRuntime.isLive) return;
  const payload = JSON.stringify(Array.from(memoryStore.values()));
  const b64 = Buffer.from(payload, "utf8").toString("base64");
  await spriteRuntime
    .execCommand(
      `mkdir -p /home/sprite/workspace/.infinite && printf '%s' '${b64}' | base64 -d > '${SPRITE_MEMORY_FILE}'`
    )
    .catch(() => undefined);
}

export async function syncStarterMemoriesToPinecone(): Promise<number> {
  if (seededToPinecone || !getPineconeApiKey()) return 0;
  seededToPinecone = true;
  let count = 0;
  for (const entry of memoryStore.values()) {
    const ok = await upsertEntryToPinecone(entry);
    if (ok) {
      entry.storage = "pinecone";
      count++;
    }
  }
  return count;
}

export function listMemories(category?: MemoryCategory): MemoryEntry[] {
  const all = Array.from(memoryStore.values());
  const filtered = category ? all.filter((m) => m.category === category) : all;
  return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function createMemory(input: {
  id?: string;
  category: MemoryCategory;
  title: string;
  content: string;
  tags?: string[];
  taskId?: string;
}): Promise<MemoryEntry> {
  const now = new Date().toISOString();
  const id =
    input.id ||
    `mem_${input.category}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

  const tags =
    input.tags && input.tags.length > 0
      ? input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)
      : `${input.title} ${input.content}`
          .toLowerCase()
          .replace(/[^a-z0-9\s]+/g, " ")
          .split(/\s+/)
          .filter((w) => w.length > 3)
          .slice(0, 6);

  const entry: MemoryEntry = {
    id,
    category: input.category,
    title: input.title.trim(),
    content: input.content.trim(),
    tags: Array.from(new Set(tags)),
    taskId: input.taskId,
    storage: "sprite_local",
    createdAt: now,
    updatedAt: now,
  };

  const synced = await upsertEntryToPinecone(entry);
  if (synced) entry.storage = "pinecone";

  memoryStore.set(entry.id, entry);
  void mirrorMemoryToSprite();
  return entry;
}

export async function updateMemory(
  id: string,
  patch: {
    category?: MemoryCategory;
    title?: string;
    content?: string;
    tags?: string[];
  }
): Promise<MemoryEntry | null> {
  const existing = memoryStore.get(id);
  if (!existing) return null;

  const updated: MemoryEntry = {
    ...existing,
    ...(patch.category ? { category: patch.category } : {}),
    ...(patch.title ? { title: patch.title.trim() } : {}),
    ...(patch.content ? { content: patch.content.trim() } : {}),
    ...(patch.tags
      ? { tags: patch.tags.map((t) => t.trim().toLowerCase()).filter(Boolean) }
      : {}),
    updatedAt: new Date().toISOString(),
  };

  const synced = await upsertEntryToPinecone(updated);
  if (synced) updated.storage = "pinecone";

  memoryStore.set(id, updated);
  void mirrorMemoryToSprite();
  return updated;
}

export async function deleteMemory(id: string): Promise<boolean> {
  const existedLocally = memoryStore.delete(id);
  const deletedRemote = await deleteEntryFromPinecone(id);
  if (existedLocally) void mirrorMemoryToSprite();
  return existedLocally || deletedRemote;
}

/**
 * Semantic vector recall from Pinecone (meaning-based search across 48h task context,
 * Hermes bug-fix lessons, and Muse-style user preferences).
 */
export async function recallMemories(
  query: string,
  options?: { topK?: number; category?: MemoryCategory }
): Promise<MemoryEntry[]> {
  const topK = Math.max(1, Math.min(options?.topK ?? 4, 15));

  try {
    const host = await ensurePineconeIndex();
    if (host) {
      const vector = await embedMemoryText(query);
      if (vector) {
        const body: Record<string, unknown> = {
          namespace: DEFAULT_NAMESPACE,
          vector,
          topK,
          includeMetadata: true,
        };
        if (options?.category) {
          body.filter = { category: { $eq: options.category } };
        }
        const res = await fetch(`${host}/query`, {
          method: "POST",
          headers: {
            "Api-Key": getPineconeApiKey(),
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            matches?: Array<{
              id: string;
              score?: number;
              metadata?: Record<string, string>;
            }>;
          };
          if (Array.isArray(data.matches) && data.matches.length > 0) {
            return data.matches.map((m) => ({
              id: m.id,
              category:
                (m.metadata?.category as MemoryCategory) || "task_context",
              title: m.metadata?.title || "Recalled memory",
              content: m.metadata?.content || "",
              tags: (m.metadata?.tags || "")
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
              taskId: m.metadata?.taskId || undefined,
              storage: "pinecone",
              score:
                typeof m.score === "number"
                  ? Number(m.score.toFixed(3))
                  : undefined,
              createdAt: m.metadata?.createdAt || new Date().toISOString(),
              updatedAt: m.metadata?.updatedAt || new Date().toISOString(),
            }));
          }
        }
      }
    }
  } catch {
    // Graceful local lexical fallback if Pinecone is unreachable
  }

  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);

  return listMemories(options?.category)
    .map((entry) => {
      const hay =
        `${entry.title} ${entry.content} ${entry.tags.join(" ")}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (entry.tags.includes(tok)) score += 3;
        else if (hay.includes(tok)) score += 1;
      }
      return { entry, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map((s) => ({ ...s.entry, score: Number(Math.min(0.99, s.score / 10).toFixed(3)) }));
}

export async function getPineconeMemoryStatus(): Promise<PineconeMemoryStatus> {
  const checkedAt = new Date().toISOString();
  const indexName = getPineconeIndexName();

  if (!getPineconeApiKey()) {
    return {
      connected: false,
      indexName,
      dimension: VECTOR_DIMENSION,
      metric: VECTOR_METRIC,
      namespace: DEFAULT_NAMESPACE,
      totalVectors: 0,
      localEntryCount: memoryStore.size,
      embeddingModel: EMBEDDING_MODEL,
      keysOutsideSprite: true,
      checkedAt,
      error: "PINECONE_API_KEY is not set in .env",
    };
  }

  try {
    const host = await ensurePineconeIndex();
    if (!host) {
      return {
        connected: false,
        indexName,
        dimension: VECTOR_DIMENSION,
        metric: VECTOR_METRIC,
        namespace: DEFAULT_NAMESPACE,
        totalVectors: 0,
        localEntryCount: memoryStore.size,
        embeddingModel: EMBEDDING_MODEL,
        keysOutsideSprite: true,
        checkedAt,
        error: `Pinecone index "${indexName}" is provisioning or unavailable`,
      };
    }

    const statsRes = await fetch(`${host}/describe_index_stats`, {
      method: "POST",
      headers: {
        "Api-Key": getPineconeApiKey(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(6000),
    });

    let totalVectors = 0;
    if (statsRes.ok) {
      const stats = (await statsRes.json()) as { totalVectorCount?: number };
      totalVectors = stats.totalVectorCount ?? 0;
    }

    return {
      connected: true,
      indexName,
      host,
      dimension: VECTOR_DIMENSION,
      metric: VECTOR_METRIC,
      namespace: DEFAULT_NAMESPACE,
      totalVectors,
      localEntryCount: memoryStore.size,
      embeddingModel: EMBEDDING_MODEL,
      keysOutsideSprite: true,
      checkedAt,
    };
  } catch (err) {
    return {
      connected: false,
      indexName,
      dimension: VECTOR_DIMENSION,
      metric: VECTOR_METRIC,
      namespace: DEFAULT_NAMESPACE,
      totalVectors: 0,
      localEntryCount: memoryStore.size,
      embeddingModel: EMBEDDING_MODEL,
      keysOutsideSprite: true,
      checkedAt,
      error: err instanceof Error ? err.message : "Pinecone status failed",
    };
  }
}
