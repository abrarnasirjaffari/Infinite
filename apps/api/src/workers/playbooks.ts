import type {
  ProjectMode,
  TeachPlaybook,
  WorkerCliEngine,
} from "@infinite/shared";
import { spriteRuntime } from "../sprites/service.js";

const SPRITE_SKILLS_ROOT = "/home/sprite/workspace/.infinite/skills";

function slugify(raw: string): string {
  return (
    raw
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || `playbook-${Date.now().toString().slice(-4)}`
  );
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

export function listPlaybooks(): TeachPlaybook[] {
  return Array.from(playbooks.values());
}

export function getPlaybook(slug: string): TeachPlaybook | null {
  return playbooks.get(slug) ?? null;
}

export function matchPlaybookForGoal(
  instruction: string,
  projectMode: ProjectMode
): TeachPlaybook | null {
  const lower = instruction.toLowerCase();
  let best: TeachPlaybook | null = null;
  let bestScore = 0;

  for (const pb of playbooks.values()) {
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
  const dir = `${SPRITE_SKILLS_ROOT}/${playbook.slug}`;
  const file = `${dir}/SKILL.md`;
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

  // Batch all SKILL.md writes in a single fast Sprite exec call
  const commands: string[] = [`mkdir -p '${SPRITE_SKILLS_ROOT}'`];
  for (const pb of playbooks.values()) {
    const dir = `${SPRITE_SKILLS_ROOT}/${pb.slug}`;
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
  const slug = slugify(input.slug || input.name);
  const triggers =
    input.triggers && input.triggers.length > 0
      ? input.triggers.map((t) => t.trim().toLowerCase()).filter(Boolean)
      : slug.split("-").filter((w) => w.length > 2);

  const playbook: TeachPlaybook = {
    slug,
    name: input.name.trim(),
    description: input.description.trim(),
    triggers,
    preferredEngine: input.preferredEngine,
    markdown: input.markdown.trim() + "\n",
    spritePath: `${SPRITE_SKILLS_ROOT}/${slug}/SKILL.md`,
    builtIn: playbooks.get(slug)?.builtIn ?? false,
    updatedAt: new Date().toISOString(),
  };

  playbooks.set(slug, playbook);
  const syncedToSprite = await syncPlaybookToSprite(playbook).catch(
    () => false
  );
  return { playbook, syncedToSprite };
}

export async function deletePlaybook(slug: string): Promise<boolean> {
  const existing = playbooks.get(slug);
  if (!existing || existing.builtIn) return false;
  playbooks.delete(slug);
  if (spriteRuntime.isLive) {
    await spriteRuntime
      .execCommand(`rm -rf '${SPRITE_SKILLS_ROOT}/${slugify(slug)}'`)
      .catch(() => undefined);
  }
  return true;
}
