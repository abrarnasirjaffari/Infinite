import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import {
  getBloodBrowserStatus,
  inspectHtmlFileWithBloodBrowser,
  installBloodBrowserOnSprite,
  readSpriteScreenshotPng,
} from "./bloodBrowser.js";
import { spriteRuntime } from "../sprites/service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

async function main() {
  const mode = process.argv[2] || "verify";
  console.log(
    `\n=== Infinite Primary Browser — Blood Browser (${mode.toUpperCase()}) ===\n`
  );

  // 1. Check / Install Blood Browser inside Fly.io Sprite
  let status = await getBloodBrowserStatus(true);
  if (!status.installed || mode === "install") {
    console.log(
      `Installing Blood Browser on ${spriteRuntime.spriteName} via sprite/browser/install-blood-browser.sh...`
    );
    const installed = await installBloodBrowserOnSprite({
      saveCheckpoint: true,
    });
    status = installed.status;
    console.log(
      `1. Installed Blood Browser: version=${status.version} | size=${status.sizeMb} MB | bin=${status.binaryPath}${installed.checkpointId ? ` | saved Sprite checkpoint=${installed.checkpointId}` : ""}`
    );
  } else {
    console.log(
      `1. Blood Browser Ready: version=${status.version} | size=${status.sizeMb} MB | bin=${status.binaryPath} | CDP=${status.cdpReady} | MCP=${status.mcpReady}`
    );
  }

  if (!status.installed) {
    throw new Error("Blood Browser is not installed on Sprite!");
  }

  if (mode === "install") {
    console.log("\n=== Blood Browser Install Complete ===\n");
    return;
  }

  // 2. Write a real responsive Startup Pricing HTML test page inside infinite-sprite-01
  const taskId = "blood_browser_verify";
  const sampleHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Acme Cloud — Stripe-Style Startup Pricing</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, sans-serif; background: #fafaf8; color: #111112; }
    main { max-width: 960px; margin: 0 auto; padding: 48px 20px; }
    h1 { font-size: 36px; margin: 0 0 12px; letter-spacing: -0.02em; }
    p { color: #52555a; line-height: 1.5; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin-top: 24px; }
    .card { background: #fff; border: 1px solid #e5e5e0; border-radius: 16px; padding: 24px; }
    .price { font-size: 28px; font-weight: 700; margin: 12px 0; }
    button { background: #2563eb; color: #fff; border: 0; border-radius: 999px; padding: 10px 18px; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <main>
    <h1>Acme Cloud Pricing</h1>
    <p>Verified live by Blood Browser inside Fly.io Sprite (desktop 1440px + mobile 390px).</p>
    <button id="billing-toggle" type="button">Switch to Annual (Save 20%)</button>
    <div class="grid">
      <div class="card"><h2>Starter</h2><div class="price" data-m="$19/mo" data-y="$15/mo">$19/mo</div><a href="#starter">Get started</a></div>
      <div class="card"><h2>Growth</h2><div class="price" data-m="$79/mo" data-y="$63/mo">$79/mo</div><a href="#growth">Start trial</a></div>
      <div class="card"><h2>Enterprise</h2><div class="price" data-m="Custom" data-y="Custom">Custom</div><a href="#contact">Contact sales</a></div>
    </div>
  </main>
  <script>
    let annual = false;
    document.getElementById('billing-toggle').addEventListener('click', () => {
      annual = !annual;
      document.querySelectorAll('.price').forEach(el => {
        el.textContent = annual ? el.dataset.y : el.dataset.m;
      });
    });
  </script>
</body>
</html>`;

  const b64 = Buffer.from(sampleHtml, "utf8").toString("base64");
  await spriteRuntime.execCommand(
    `mkdir -p /home/sprite/workspace/tasks/${taskId} && printf '%s' '${b64}' | base64 -d > /home/sprite/workspace/tasks/${taskId}/index.html`
  );

  // 3. Run real Blood Browser desktop (1440x900) + mobile (390x844) screenshot, JS eval & Markdown extraction!
  const result = await inspectHtmlFileWithBloodBrowser({
    taskId,
    htmlRelPath: "index.html",
    attemptNumber: 1,
  });

  if (!result.ok || result.viewports.length !== 2) {
    throw new Error(
      `Blood Browser inspection failed: ${result.error || JSON.stringify(result)}`
    );
  }

  console.log(
    `2. Rendered & Evaluated HTML (${result.durationMs}ms): title="${result.title}" | links=${result.linkCount} | interactive=${result.interactiveCount}`
  );
  for (const vp of result.viewports) {
    console.log(
      `   - ${vp.viewport.toUpperCase()} (${vp.width}x${vp.height}): ${vp.screenshotBytes} bytes PNG | overflow=${vp.horizontalOverflowPx}px | passed=${vp.passed} (${vp.durationMs}ms)`
    );
  }
  console.log(
    `3. Extracted Markdown Preview:\n   ${(result.markdownPreview || "").replace(/\n/g, "\n   ").slice(0, 260)}`
  );

  // 4. Verify PNG magic header by reading the real desktop PNG back from the Fly.io Sprite!
  const pngBuf = await readSpriteScreenshotPng(
    taskId,
    "attempt-1-desktop.png"
  );
  const isValidPng =
    Boolean(pngBuf) &&
    pngBuf!.length > 500 &&
    pngBuf![0] === 0x89 &&
    pngBuf![1] === 0x50 &&
    pngBuf![2] === 0x4e &&
    pngBuf![3] === 0x47;
  if (!isValidPng) {
    throw new Error("Captured desktop screenshot is not a valid PNG!");
  }
  console.log(
    `4. Verified Real PNG Magic Header (\\x89PNG) from Fly.io Sprite: ${pngBuf!.length} bytes`
  );

  console.log(
    "\n=== Blood Browser Primary Agent Browser Verification PASSED LIVE ===\n"
  );
}

main().catch((err) => {
  console.error("\nBlood Browser verification failed:", err);
  process.exit(1);
});
