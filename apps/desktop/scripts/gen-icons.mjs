import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const CHROME_PATH =
  "C:\\Users\\abrar\\AppData\\Local\\ms-playwright\\chromium-1223\\chrome-win64\\chrome.exe";
const svgPath = path.join(
  process.cwd(),
  "apps",
  "webapp",
  "public",
  "assets",
  "infinite-logo.svg"
);
const outDir = path.join(process.cwd(), "apps", "desktop", "src-tauri", "icons");
fs.mkdirSync(outDir, { recursive: true });

const svg = fs.readFileSync(svgPath, "utf8");

function renderPng(size, outFile) {
  const htmlFile = path.join(
    "C:\\Users\\abrar\\AppData\\Local\\Temp\\opencode",
    `icon-${size}.html`
  );
  fs.writeFileSync(
    htmlFile,
    `<!doctype html><html><body style="margin:0;padding:0;width:${size}px;height:${size}px;overflow:hidden;background:transparent;">${svg.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`
  );
  const res = spawnSync(CHROME_PATH, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--default-background-color=00000000",
    `--window-size=${size},${size}`,
    `--screenshot=${outFile}`,
    `file:///${htmlFile.replace(/\\/g, "/")}`,
  ]);
  if (res.status !== 0) {
    throw new Error(`Chromium icon render failed for ${size}px`);
  }
  fs.rmSync(htmlFile, { force: true });
}

const f32 = path.join(outDir, "32x32.png");
const f128 = path.join(outDir, "128x128.png");
const f256 = path.join(outDir, "icon.png");
const f256x2 = path.join(outDir, "128x128@2x.png");

renderPng(32, f32);
renderPng(128, f128);
renderPng(256, f256);
fs.copyFileSync(f256, f256x2);

// Valid Windows ICO wrapping the 256x256 PNG
const p256 = fs.readFileSync(f256);
const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0);
icoHeader.writeUInt16LE(1, 2);
icoHeader.writeUInt16LE(1, 4);
const entry = Buffer.alloc(16);
entry[0] = 0;
entry[1] = 0;
entry[2] = 0;
entry[3] = 0;
entry.writeUInt16LE(1, 4);
entry.writeUInt16LE(32, 6);
entry.writeUInt32LE(p256.length, 8);
entry.writeUInt32LE(22, 12);
fs.writeFileSync(
  path.join(outDir, "icon.ico"),
  Buffer.concat([icoHeader, entry, p256])
);

console.log("Generated exact SVG-based Tauri v2 icons:", fs.readdirSync(outDir));
