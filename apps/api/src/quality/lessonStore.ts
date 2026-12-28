import type { BugFixLesson } from "@infinite/shared";
import { spriteRuntime } from "../sprites/service.js";

const SPRITE_LESSONS_FILE = "/home/sprite/workspace/.infinite/lessons.json";
const PINECONE_NAMESPACE = "infinite-bugfix-lessons";

const lessons = new Map<string, BugFixLesson>([
  [
    "lesson_pricing_toggle",
    {
      id: "lesson_pricing_toggle",
      title: "Always wire working monthly/annual pricing toggle & mobile card stack",
      defectPattern:
        "Pricing page draft omitted interactive annual toggle or overflowed horizontally at 390px mobile width.",
      fixApplied:
        "Added explicit monthly/annual state toggle with discount badge and single-column responsive grid below 768px.",
      tags: ["pricing", "mobile", "responsive", "toggle", "website", "stripe"],
      taskId: "task_042",
      storage: "sprite_local",
      createdAt: "2026-12-28T14:25:00.000Z",
    },
  ],
  [
    "lesson_zero_secrets_log",
    {
      id: "lesson_zero_secrets_log",
      title: "Scrub auth headers and verify zero raw API keys before Box Proof export",
      defectPattern:
        "Test logs risked including raw Authorization headers or local .env variable names.",
      fixApplied:
        "Route external APIs exclusively through Fly.io Sprites Connectors and run zero-raw-key audit prior to archiving.",
      tags: ["security", "secrets", "sprite", "connector", "box", "audit"],
      taskId: "task_042",
      storage: "sprite_local",
      createdAt: "2026-12-28T14:26:00.000Z",
    },
  ],
]);

let cachedPineconeHost: string | null = null;

function pineconeApiKey(): string {
  return (process.env.PINECONE_API_KEY || "").trim();
}

function pineconeIndexName(): string {
  return (process.env.PINECONE_INDEX || "infinite-memory").trim();
}

async function resolvePineconeHost(): Promise<string | null> {
  if (!pineconeApiKey()) return null;
  if (process.env.PINECONE_HOST?.trim()) {
    return process.env.PINECONE_HOST.trim().replace(/\/+$/, "");
  }
  if (cachedPineconeHost) return cachedPineconeHost;

  try {
    const res = await fetch(
      `https://api.pinecone.io/indexes/${encodeURIComponent(pineconeIndexName())}`,
      {
        headers: { "Api-Key": pineconeApiKey() },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { host?: string };
    if (data.host) {
      cachedPineconeHost = data.host.startsWith("http")
        ? data.host.replace(/\/+$/, "")
        : `https://${data.host.replace(/\/+$/, "")}`;
      return cachedPineconeHost;
    }
  } catch {
    return null;
  }
  return null;
}

async function embedText(text: string): Promise<number[] | null> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;
  try {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          model: "models/gemini-embedding-001",
          content: { parts: [{ text: text.slice(0, 2000) }] },
        }),
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      embedding?: { values?: number[] };
    };
    return Array.isArray(data.embedding?.values) ? data.embedding!.values : null;
  } catch {
    return null;
  }
}

async function upsertLessonToPinecone(lesson: BugFixLesson): Promise<boolean> {
  const host = await resolvePineconeHost();
  if (!host) return false;
  const vector = await embedText(
    `${lesson.title}. Defect: ${lesson.defectPattern}. Fix: ${lesson.fixApplied}. Tags: ${lesson.tags.join(", ")}`
  );
  if (!vector) return false;

  try {
    const res = await fetch(`${host}/vectors/upsert`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Api-Key": pineconeApiKey(),
      },
      body: JSON.stringify({
        namespace: PINECONE_NAMESPACE,
        vectors: [
          {
            id: lesson.id,
            values: vector,
            metadata: {
              title: lesson.title,
              defectPattern: lesson.defectPattern,
              fixApplied: lesson.fixApplied,
              tags: lesson.tags.join(","),
              taskId: lesson.taskId,
              createdAt: lesson.createdAt,
            },
          },
        ],
      }),
      signal: AbortSignal.timeout(6000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function mirrorLessonsToSprite(): Promise<void> {
  if (!spriteRuntime.isLive) return;
  const payload = JSON.stringify(Array.from(lessons.values()), null, 2);
  const b64 = Buffer.from(payload, "utf8").toString("base64");
  await spriteRuntime
    .execCommand(
      `mkdir -p /home/sprite/workspace/.infinite && printf '%s' '${b64}' | base64 -d > '${SPRITE_LESSONS_FILE}'`
    )
    .catch(() => undefined);
}

export function listLessons(): BugFixLesson[] {
  return Array.from(lessons.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

/**
 * Hermes-style Self-Saving Bug-Fix Lesson:
 * Stores defect pattern + verified fix persistently on Fly.io Sprite disk
 * and upserts to Pinecone long-horizon vector memory when PINECONE_API_KEY is configured.
 */
export async function saveBugFixLesson(input: {
  title: string;
  defectPattern: string;
  fixApplied: string;
  tags?: string[];
  taskId: string;
}): Promise<BugFixLesson> {
  const id = `lesson_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const rawTags =
    input.tags && input.tags.length > 0
      ? input.tags
      : `${input.title} ${input.defectPattern}`
          .toLowerCase()
          .replace(/[^a-z0-9\s]+/g, " ")
          .split(/\s+/)
          .filter((w) => w.length > 3)
          .slice(0, 6);

  const lesson: BugFixLesson = {
    id,
    title: input.title.trim(),
    defectPattern: input.defectPattern.trim(),
    fixApplied: input.fixApplied.trim(),
    tags: Array.from(new Set(rawTags.map((t) => t.toLowerCase()))),
    taskId: input.taskId,
    storage: "sprite_local",
    createdAt: new Date().toISOString(),
  };

  const savedInPinecone = await upsertLessonToPinecone(lesson);
  if (savedInPinecone) {
    lesson.storage = "pinecone";
  }

  lessons.set(lesson.id, lesson);
  await mirrorLessonsToSprite();
  return lesson;
}

export async function updateBugFixLesson(
  id: string,
  patch: {
    title?: string;
    defectPattern?: string;
    fixApplied?: string;
    tags?: string[];
  }
): Promise<BugFixLesson | null> {
  const existing = lessons.get(id);
  if (!existing) return null;
  const updated: BugFixLesson = {
    ...existing,
    ...(patch.title ? { title: patch.title.trim() } : {}),
    ...(patch.defectPattern
      ? { defectPattern: patch.defectPattern.trim() }
      : {}),
    ...(patch.fixApplied ? { fixApplied: patch.fixApplied.trim() } : {}),
    ...(patch.tags ? { tags: patch.tags.map((t) => t.toLowerCase()) } : {}),
  };
  const synced = await upsertLessonToPinecone(updated);
  if (synced) updated.storage = "pinecone";
  lessons.set(id, updated);
  await mirrorLessonsToSprite();
  return updated;
}

export async function deleteBugFixLesson(id: string): Promise<boolean> {
  if (!lessons.has(id)) return false;
  lessons.delete(id);
  await mirrorLessonsToSprite();
  return true;
}

/**
 * Recalls relevant Hermes bug-fix lessons for a goal or step.
 * Queries Pinecone vector similarity when configured, and falls back
 * smoothly to local lexical/tag relevance scoring.
 */
export async function recallBugFixLessons(
  queryText: string,
  topK = 3
): Promise<BugFixLesson[]> {
  const host = await resolvePineconeHost();
  if (host) {
    const vector = await embedText(queryText);
    if (vector) {
      try {
        const res = await fetch(`${host}/query`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Api-Key": pineconeApiKey(),
          },
          body: JSON.stringify({
            namespace: PINECONE_NAMESPACE,
            vector,
            topK,
            includeMetadata: true,
          }),
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            matches?: Array<{
              id: string;
              metadata?: Record<string, string>;
            }>;
          };
          if (Array.isArray(data.matches) && data.matches.length > 0) {
            return data.matches.map((m) => ({
              id: m.id,
              title: m.metadata?.title || "Saved bug-fix lesson",
              defectPattern: m.metadata?.defectPattern || "",
              fixApplied: m.metadata?.fixApplied || "",
              tags: (m.metadata?.tags || "")
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
              taskId: m.metadata?.taskId || "pinecone",
              storage: "pinecone",
              createdAt: m.metadata?.createdAt || new Date().toISOString(),
            }));
          }
        }
      } catch {
        // fall through to local recall
      }
    }
  }

  const tokens = queryText
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const scored = Array.from(lessons.values()).map((lesson) => {
    const haystack =
      `${lesson.title} ${lesson.defectPattern} ${lesson.fixApplied} ${lesson.tags.join(" ")}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (lesson.tags.includes(tok)) score += 3;
      else if (haystack.includes(tok)) score += 1;
    }
    return { lesson, score };
  });

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map((s) => s.lesson);
}
