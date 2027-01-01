import path from "node:path";
import type {
  ProjectMode,
  TeachPlaybook,
  WorkerCliEngine,
} from "@infinite/shared";
import { spriteRuntime } from "../sprites/service.js";
import {
  canCurrentScopeInheritServerEnv,
  getCurrentUserScope,
} from "../workers/modelConfig.js";

const SPRITE_SKILLS_ROOT = "/home/sprite/workspace/.infinite/skills";

export const MAX_PLAYBOOK_NAME_CHARS = 80;
export const MAX_PLAYBOOK_DESCRIPTION_CHARS = 240;
export const MAX_PLAYBOOK_MARKDOWN_BYTES = 16 * 1024; // 16 KB safe Sprite sync cap
export const MAX_PLAYBOOK_TRIGGERS = 10;
export const SAFE_PLAYBOOK_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;

// Invisible zero-width, BiDi spoofing, and C0/C1 control characters
const INVISIBLE_PLAYBOOK_CHARS_RE =
  /[\u200B-\u200F\u061C\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

// Explicit path traversal, absolute path, home-dir, null-byte, or shell metacharacter rejection
const DANGEROUS_PLAYBOOK_NAME_RE =
  /(?:\.\.|[/\\~\0`$;|<>]|^\.)/;

export class PlaybookValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "PlaybookValidationError";
    this.statusCode = statusCode;
  }
}

function stripInvisible(raw: string): string {
  return raw.replace(INVISIBLE_PLAYBOOK_CHARS_RE, "");
}

export function validateAndSanitizePlaybookSlug(rawNameOrSlug: string): string {
  const cleaned = stripInvisible(rawNameOrSlug).trim();
  if (!cleaned) {
    throw new PlaybookValidationError(
      "Playbook name cannot be empty or whitespace-only.",
      400
    );
  }
  if (DANGEROUS_PLAYBOOK_NAME_RE.test(cleaned)) {
    throw new PlaybookValidationError(
      "Playbook name or slug cannot contain path traversal or shell characters (../, /, \\, ~, $, ;, |, <, >).",
      400
    );
  }
  const slug = cleaned
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");

  if (!slug || !SAFE_PLAYBOOK_SLUG_RE.test(slug)) {
    throw new PlaybookValidationError(
      "Playbook name must contain alphanumeric characters (2–48 slug characters).",
      400
    );
  }

  // Defense-in-depth POSIX containment check inside SPRITE_SKILLS_ROOT
  const resolved = path.posix.resolve(SPRITE_SKILLS_ROOT, slug, "SKILL.md");
  if (!resolved.startsWith(`${SPRITE_SKILLS_ROOT}/`) || resolved.includes("..")) {
    throw new PlaybookValidationError(
      "Resolved SKILL.md path escapes the Sprite skills directory.",
      400
    );
  }

  return slug;
}

const playbooks = new Map<string, TeachPlaybook>([
  [
    "stripe-landing-page",
    {
      slug: "stripe-landing-page",
      name: "Stripe-Grade Startup Website",
      description:
        "Builds crisp responsive Home, Pricing (with annual toggle), Docs & Contact pages with mobile verification.",
      triggers: ["website", "stripe", "landing", "pricing", "docs", "startup"],
      preferredEngine: "opencode",
      builtIn: true,
      spritePath: `${SPRITE_SKILLS_ROOT}/stripe-landing-page/SKILL.md`,
      updatedAt: new Date().toISOString(),
      markdown: `---
name: stripe-landing-page
description: Build a high-craft Stripe-inspired startup website on Fly.io Sprite
preferred_engine: opencode
---
# Stripe-Grade Startup Website Playbook
1. Create clean responsive pages: Home, Pricing (monthly/annual toggle), Docs, and Contact.
2. Verify typography, spacing, and mobile (390px) + desktop (1440px) contrast.
3. Run automated build/HTML verification before signaling ready.
4. Pause at Approval Firewall before any live Fly.io deploy and save a Sprite checkpoint.
`,
    },
  ],
  [
    "existing-repo-bugfix",
    {
      slug: "existing-repo-bugfix",
      name: "Existing Repo Safe Bugfix & Draft PR",
      description:
        "Inspects an existing GitHub or local repo, saves a pre-edit Sprite checkpoint, applies minimal fixes, runs tests, and prepares a Draft PR via infinite[bot].",
      triggers: ["fix", "bug", "repo", "github", "pr", "existing", "refactor", "sidebar", "mobile"],
      preferredEngine: "claude-code",
      builtIn: true,
      spritePath: `${SPRITE_SKILLS_ROOT}/existing-repo-bugfix/SKILL.md`,
      updatedAt: new Date().toISOString(),
      markdown: `---
name: existing-repo-bugfix
description: Safely modify an existing repository with pre-edit Sprite snapshot and infinite[bot] Draft PR
preferred_engine: claude-code
---
# Existing Repo Safe Bugfix Playbook
1. Confirm pre-edit Fly.io Sprite checkpoint is saved before editing any file.
2. Read existing conventions, package.json scripts, and TypeScript config.
3. Apply minimal, well-scoped edits on branch \`infinite/<taskId>\` authored by \`infinite[bot]\`.
4. Run typecheck/tests cleanly; never push directly to \`main\` — hold Draft PR at Approval Firewall.
`,
    },
  ],
  [
    "competitor-research-brief",
    {
      slug: "competitor-research-brief",
      name: "Competitor Pricing & Research Brief",
      description:
        "Compares competitor tiers, summarizes findings into a crisp structured report ready for Box Proof Vault.",
      triggers: ["competitor", "pricing", "research", "compare", "summary", "pdf", "report"],
      preferredEngine: "gemini",
      builtIn: true,
      spritePath: `${SPRITE_SKILLS_ROOT}/competitor-research-brief/SKILL.md`,
      updatedAt: new Date().toISOString(),
      markdown: `---
name: competitor-research-brief
description: Produce a structured competitor comparison brief and Box Proof artifact
preferred_engine: gemini
---
# Competitor Research Brief Playbook
1. Gather pricing tiers, positioning, and key differentiators in a crisp comparison table.
2. Write clean executive summary + markdown/HTML report to the Sprite task workspace.
3. Verify zero missing cells or broken links before pausing at Approval Firewall to share externally.
`,
    },
  ],
]);

const customPlaybooksByScope = new Map<string, Map<string, TeachPlaybook>>();

function getScopedCustomPlaybooks(): Map<string, TeachPlaybook> {
  const scope = getCurrentUserScope();
  const key = canCurrentScopeInheritServerEnv() ? "default" : scope;
  let map = customPlaybooksByScope.get(key);
  if (!map) {
    map = new Map<string, TeachPlaybook>();
    customPlaybooksByScope.set(key, map);
  }
  return map;
}

function getMergedPlaybooks(): Map<string, TeachPlaybook> {
  const merged = new Map<string, TeachPlaybook>(playbooks);
  if (getCurrentUserScope() !== "anonymous") {
    for (const [slug, pb] of getScopedCustomPlaybooks()) {
      merged.set(slug, pb);
    }
  }
  return merged;
}

export function listPlaybooks(): TeachPlaybook[] {
  return Array.from(getMergedPlaybooks().values());
}

export function getPlaybook(slug: string): TeachPlaybook | null {
  return getMergedPlaybooks().get(slug) ?? null;
}

export function matchPlaybookForGoal(
  instruction: string,
  projectMode: ProjectMode
): TeachPlaybook | null {
  const lower = instruction.toLowerCase();
  let best: TeachPlaybook | null = null;
  let bestScore = 0;

  for (const pb of getMergedPlaybooks().values()) {
    let score = 0;
    for (const trig of pb.triggers) {
      if (lower.includes(trig.toLowerCase())) score += 2;
    }
    if (projectMode !== "new" && pb.slug === "existing-repo-bugfix") {
      score += 3;
    }
    if (score > bestScore) {
      bestScore = score;
      best = pb;
    }
  }
  return bestScore > 0 ? best : null;
}

export async function syncPlaybookToSprite(
  playbook: TeachPlaybook
): Promise<boolean> {
  if (!spriteRuntime.isLive) return false;
  if (!SAFE_PLAYBOOK_SLUG_RE.test(playbook.slug)) {
    throw new PlaybookValidationError("Invalid playbook slug for Sprite sync.", 400);
  }
  const bodyBytes = Buffer.byteLength(playbook.markdown, "utf8");
  if (bodyBytes > MAX_PLAYBOOK_MARKDOWN_BYTES) {
    throw new PlaybookValidationError(
      `Playbook SKILL.md body exceeds the ${MAX_PLAYBOOK_MARKDOWN_BYTES / 1024} KB limit (${bodyBytes.toLocaleString()} bytes).`,
      413
    );
  }
  const dir = path.posix.resolve(SPRITE_SKILLS_ROOT, playbook.slug);
  const file = path.posix.resolve(dir, "SKILL.md");
  if (!file.startsWith(`${SPRITE_SKILLS_ROOT}/`)) {
    throw new PlaybookValidationError("Unsafe Sprite SKILL.md path.", 400);
  }
  const b64 = Buffer.from(playbook.markdown, "utf8").toString("base64");
  const res = await spriteRuntime.execCommand(
    `mkdir -p '${dir}' && printf '%s' '${b64}' | base64 -d > '${file}' && test -s '${file}' && echo OK`
  );
  return res.exitCode === 0 && res.stdout.includes("OK");
}

export async function syncAllPlaybooksToSprite(): Promise<{
  synced: string[];
  spriteRoot: string;
}> {
  const synced: string[] = [];
  if (!spriteRuntime.isLive) {
    return { synced, spriteRoot: SPRITE_SKILLS_ROOT };
  }

  // Batch all valid SKILL.md writes safely
  const commands: string[] = [`mkdir -p '${SPRITE_SKILLS_ROOT}'`];
  for (const pb of getMergedPlaybooks().values()) {
    if (!SAFE_PLAYBOOK_SLUG_RE.test(pb.slug)) continue;
    if (Buffer.byteLength(pb.markdown, "utf8") > MAX_PLAYBOOK_MARKDOWN_BYTES) {
      continue;
    }
    const dir = path.posix.resolve(SPRITE_SKILLS_ROOT, pb.slug);
    if (!dir.startsWith(`${SPRITE_SKILLS_ROOT}/`)) continue;
    const b64 = Buffer.from(pb.markdown, "utf8").toString("base64");
    commands.push(
      `mkdir -p '${dir}' && printf '%s' '${b64}' | base64 -d > '${dir}/SKILL.md'`
    );
    synced.push(pb.slug);
  }

  await spriteRuntime.execCommand(commands.join(" && "));
  return { synced, spriteRoot: SPRITE_SKILLS_ROOT };
}

export async function savePlaybook(input: {
  slug?: string;
  name: string;
  description: string;
  triggers?: string[];
  preferredEngine?: WorkerCliEngine;
  markdown: string;
}): Promise<{ playbook: TeachPlaybook; syncedToSprite: boolean }> {
  if (typeof input.name !== "string") {
    throw new PlaybookValidationError("Playbook name must be a string.", 400);
  }
  if (typeof input.markdown !== "string") {
    throw new PlaybookValidationError("Playbook SKILL.md body must be a string.", 400);
  }

  const cleanName = stripInvisible(input.name).trim();
  if (!cleanName || cleanName.length < 2) {
    throw new PlaybookValidationError(
      "Playbook name is required (at least 2 visible characters).",
      400
    );
  }
  if (cleanName.length > MAX_PLAYBOOK_NAME_CHARS) {
    throw new PlaybookValidationError(
      `Playbook name cannot exceed ${MAX_PLAYBOOK_NAME_CHARS} characters.`,
      400
    );
  }
  // Reject traversal/shell patterns in BOTH name and optional explicit slug
  if (DANGEROUS_PLAYBOOK_NAME_RE.test(cleanName)) {
    throw new PlaybookValidationError(
      "Playbook name cannot contain path traversal or shell characters (../, /, \\, ~, $, ;, |, <, >).",
      400
    );
  }

  const rawSlugSource =
    input.slug !== undefined && input.slug !== "" ? String(input.slug) : cleanName;
  const slug = validateAndSanitizePlaybookSlug(rawSlugSource);

  const existingBySlug = playbooks.get(slug);
  const existingByName = Array.from(playbooks.values()).find(
    (p) => p.name.trim().toLowerCase() === cleanName.toLowerCase()
  );
  const existing = existingBySlug ?? existingByName;
  if (existing) {
    if (existing.builtIn) {
      throw new PlaybookValidationError(
        `Cannot overwrite protected built-in playbook "${existing.slug}". Choose a different name.`,
        409
      );
    }
    throw new PlaybookValidationError(
      `A playbook named "${existing.name}" (slug "${existing.slug}") already exists. Delete it first or choose a unique name.`,
      409
    );
  }

  const cleanMarkdown = stripInvisible(input.markdown).trim();
  if (!cleanMarkdown) {
    throw new PlaybookValidationError(
      "Playbook SKILL.md body cannot be empty or whitespace-only.",
      400
    );
  }
  const markdownBytes = Buffer.byteLength(cleanMarkdown + "\n", "utf8");
  if (markdownBytes > MAX_PLAYBOOK_MARKDOWN_BYTES) {
    throw new PlaybookValidationError(
      `Playbook SKILL.md body exceeds the ${MAX_PLAYBOOK_MARKDOWN_BYTES / 1024} KB limit (${markdownBytes.toLocaleString()} bytes).`,
      413
    );
  }

  const cleanDescription = (
    typeof input.description === "string"
      ? stripInvisible(input.description).trim()
      : cleanName
  ).slice(0, MAX_PLAYBOOK_DESCRIPTION_CHARS) || cleanName;

  const triggers =
    input.triggers && input.triggers.length > 0
      ? Array.from(
          new Set(
            input.triggers
              .map((t) => stripInvisible(String(t)).trim().toLowerCase())
              .filter((t) => t.length > 0 && t.length <= 40)
          )
        ).slice(0, MAX_PLAYBOOK_TRIGGERS)
      : slug.split("-").filter((w) => w.length > 2);

  const playbook: TeachPlaybook = {
    slug,
    name: cleanName,
    description: cleanDescription,
    triggers,
    preferredEngine: input.preferredEngine,
    markdown: cleanMarkdown + "\n",
    spritePath: `${SPRITE_SKILLS_ROOT}/${slug}/SKILL.md`,
    builtIn: false,
    updatedAt: new Date().toISOString(),
  };

  getScopedCustomPlaybooks().set(slug, playbook);
  const syncedToSprite = await syncPlaybookToSprite(playbook).catch(
    () => false
  );
  return { playbook, syncedToSprite };
}

export async function deletePlaybook(slug: string): Promise<boolean> {
  if (!SAFE_PLAYBOOK_SLUG_RE.test(slug)) return false;
  const scoped = getScopedCustomPlaybooks();
  const existing = scoped.get(slug);
  if (!existing || existing.builtIn) return false;
  scoped.delete(slug);
  if (spriteRuntime.isLive) {
    const dir = path.posix.resolve(SPRITE_SKILLS_ROOT, slug);
    if (dir.startsWith(`${SPRITE_SKILLS_ROOT}/`)) {
      await spriteRuntime
        .execCommand(`rm -rf '${dir}'`)
        .catch(() => undefined);
    }
  }
  return true;
}
