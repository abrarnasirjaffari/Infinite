import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { SpritesClient } from "@fly/sprites";
import { installBloodBrowserOnSprite } from "../browser/bloodBrowser.js";
import { SpriteRuntimeService } from "./service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.resolve(__dirname, "../../../../.env");
dotenv.config({ path: ENV_PATH });

const command = process.argv[2] || "status";
let runtime = new SpriteRuntimeService();

async function ensureSpritesTokenFromFlyToken(): Promise<boolean> {
  if (runtime.isLive) return true;
  const flyToken = (process.env.FLY_API_TOKEN || "").trim();
  if (!flyToken) return false;

  const authHeader = /^FlyV1\s+/i.test(flyToken)
    ? flyToken
    : `FlyV1 ${flyToken}`;
  const bareMacaroon = flyToken.replace(/^FlyV1\s+/i, "");

  // Discover Fly organization slug
  const orgRes = await fetch("https://api.fly.io/graphql", {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query: "{ organizations { nodes { slug name type } } }",
    }),
  });
  if (!orgRes.ok) {
    throw new Error(
      `Failed to verify FLY_API_TOKEN with Fly.io (${orgRes.status})`
    );
  }
  const orgJson = (await orgRes.json()) as {
    data?: { organizations?: { nodes?: Array<{ slug: string; name: string }> } };
  };
  const orgs = orgJson.data?.organizations?.nodes || [];
  const targetSlug =
    process.env.FLY_ORG_SLUG?.trim() || orgs[0]?.slug || "personal";

  console.log(
    `[Infinite] Verified FLY_API_TOKEN for Fly.io org "${targetSlug}" (${orgs[0]?.name || targetSlug}). Minting Sprites token...`
  );

  const minted = await SpritesClient.createToken(bareMacaroon, targetSlug);
  process.env.SPRITES_TOKEN = minted;

  if (fs.existsSync(ENV_PATH)) {
    let envText = fs.readFileSync(ENV_PATH, "utf8");
    const line = `SPRITES_TOKEN="${minted}"`;
    if (/^SPRITES_TOKEN=.*$/m.test(envText)) {
      envText = envText.replace(/^SPRITES_TOKEN=.*$/m, line);
    } else {
      envText += `\n${line}\n`;
    }
    fs.writeFileSync(ENV_PATH, envText, "utf8");
  }

  runtime = new SpriteRuntimeService();
  console.log("[Infinite] Minted and saved SPRITES_TOKEN to .env successfully.");
  return true;
}

async function requireToken() {
  if (!runtime.isLive) {
    await ensureSpritesTokenFromFlyToken();
  }
  if (!runtime.isLive) {
    console.error("\n[Infinite Sprite CLI] SPRITES_TOKEN is missing.\n");
    console.error("Add your Fly.io Sprites token (or FLY_API_TOKEN) to F:\\HackMas\\.env:");
    console.error("  SPRITES_TOKEN=fm2_...");
    console.error(
      "Create one at https://sprites.dev or https://fly.io/dashboard -> Sprites -> Tokens\n"
    );
    process.exit(1);
  }
}

async function main() {
  if (command === "status") {
    const status = await runtime.getStatus();
    console.log(JSON.stringify(status, null, 2));
    return;
  }

  if (command === "provision") {
    await requireToken();
    console.log(
      `\n[Infinite] Provisioning Fly.io Sprite "${runtime.spriteName}" (API ${runtime.apiVersion})...`
    );
    const result = await runtime.provisionAll();
    console.log(
      `  Sprite: ${result.status.spriteName} (${result.created ? "newly created" : "existing"}, backend: ${result.status.backend})`
    );
    console.log(
      `  Egress policy: ${result.status.egressPolicyMode} (${result.status.networkPolicyRuleCount} rules)`
    );
    console.log(
      `  Initial checkpoint: ${result.initialCheckpoint.id} — ${result.initialCheckpoint.note}`
    );
    console.log(
      `  Connectors synced (${result.syncedConnectors.length}): ${result.syncedConnectors.join(", ") || "none yet"}`
    );
    if (result.skippedConnectorEnvVars.length > 0) {
      console.log(
        `  Skipped connectors (set in .env later to sync): ${result.skippedConnectorEnvVars.join(", ")}`
      );
    }

    console.log("\n[Infinite] Running native Checkpoint & Restore self-test...");
    const test = await runtime.runCheckpointRestoreSelfTest();
    for (const step of test.steps) {
      const icon = step.passed ? "PASS" : "FAIL";
      console.log(
        `  [${icon}] ${step.name} (${step.durationMs}ms) — ${step.detail}`
      );
    }
    if (!test.passed) {
      console.error(`\nSelf-test failed: ${test.error || "Unknown error"}`);
      process.exit(1);
    }

    console.log("\n[Infinite] Installing primary agent browser (Blood Browser)...");
    try {
      const bb = await installBloodBrowserOnSprite({ saveCheckpoint: true });
      console.log(
        `  Blood Browser: ${bb.status.version || "installed"} (${bb.status.sizeMb ?? 26} MB) · CDP + MCP ready${bb.checkpointId ? ` · checkpoint ${bb.checkpointId}` : ""}`
      );
    } catch (err) {
      console.warn(
        `  Blood Browser install skipped (${err instanceof Error ? err.message : String(err)}) — run pnpm browser:install anytime.`
      );
    }

    console.log(
      `\n[Infinite] Fly.io Sprite + Connectors + Native Checkpoint/Restore verified in ${test.durationMs}ms!\n`
    );
    return;
  }

  if (command === "test-checkpoint") {
    await requireToken();
    console.log(
      `\n[Infinite] Testing native Checkpoint & Restore on "${runtime.spriteName}"...`
    );
    const test = await runtime.runCheckpointRestoreSelfTest();
    for (const step of test.steps) {
      const icon = step.passed ? "PASS" : "FAIL";
      console.log(
        `  [${icon}] ${step.name} (${step.durationMs}ms) — ${step.detail}`
      );
    }
    if (!test.passed) {
      console.error(`\nSelf-test failed: ${test.error || "Unknown error"}`);
      process.exit(1);
    }
    console.log(`\nVerified in ${test.durationMs}ms.\n`);
    return;
  }

  if (command === "sync-connectors") {
    await requireToken();
    console.log(
      `\n[Infinite] Syncing Fly.io Sprites Connectors from sprite/connectors.json...`
    );
    const res = await runtime.syncConnectors();
    console.log(
      `  Synced (${res.synced.length}): ${res.synced.join(", ") || "none"}`
    );
    if (res.skippedMissingEnv.length > 0) {
      console.log(
        `  Missing env vars (skipped): ${res.skippedMissingEnv.join(", ")}`
      );
    }
    console.log("\nActive Connectors:");
    for (const c of res.connectors) {
      console.log(`  - ${c.name}: ${c.status} -> ${c.gatewayUrl}`);
    }
    return;
  }

  if (command === "verify-connectors") {
    await requireToken();
    console.log(
      `\n[Infinite] Testing live Sprites Connectors from INSIDE "${runtime.spriteName}" (0 raw keys in VM)...`
    );
    const status = await runtime.getStatus();
    for (const def of runtime.manifest.connectors) {
      const conn = status.connectors.find((c) => c.name === def.displayName);
      if (!conn || conn.status !== "connected") {
        console.log(`  [SKIP] ${def.displayName} — not connected yet`);
        continue;
      }
      const testPath =
        def.name === "infinite-fly-deploy"
          ? "/v1/apps?org_slug=personal"
          : def.name === "infinite-gemini-brain"
            ? "/v1beta/models?pageSize=1"
            : def.testPath || "/";
      const targetUrl = `${conn.gatewayUrl}${testPath}`;
      const res = await runtime.execCommand(
        `curl -sS -o /tmp/conn_out.txt -w '%{http_code}' '${targetUrl}' && printf '|' && head -c 160 /tmp/conn_out.txt`
      );
      const [httpCode, preview = ""] = res.stdout.trim().split("|");
      const ok = httpCode === "200";
      console.log(
        `  [${ok ? "PASS" : "WARN"}] ${def.displayName} -> HTTP ${httpCode} via ${conn.gatewayUrl}`
      );
      if (!ok) {
        console.log(`         preview: ${preview}`);
      }
    }
    return;
  }

  console.error(
    `Unknown command "${command}". Use: status | provision | test-checkpoint | sync-connectors | verify-connectors`
  );
  process.exit(1);
}

main().catch((err) => {
  console.error("\n[Infinite Sprite CLI Error]", err instanceof Error ? err.message : err);
  process.exit(1);
});
