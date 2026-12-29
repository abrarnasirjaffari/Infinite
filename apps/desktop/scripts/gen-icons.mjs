import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const dir = path.join(process.cwd(), "apps", "desktop", "src-tauri", "icons");
fs.mkdirSync(dir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function makeOrbPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const r = size * 0.44;

  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const off = row + 1 + x * 4;
      if (dist <= r) {
        const edge = Math.min(1, Math.max(0, (r - dist) * 1.4));
        const nx = (x - cx) / r;
        const ny = (y - cy) / r;
        const glow = Math.max(0, 1 - Math.hypot(nx + 0.3, ny + 0.35) * 0.9);
        const R = Math.min(255, Math.round(12 + glow * 105 + (nx > 0 ? nx * 45 : 0)));
        const G = Math.min(255, Math.round(92 + glow * 135));
        const B = Math.min(255, Math.round(218 + glow * 37));
        raw[off] = R;
        raw[off + 1] = G;
        raw[off + 2] = B;
        raw[off + 3] = Math.round(edge * 255);
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const p32 = makeOrbPng(32);
const p128 = makeOrbPng(128);
const p256 = makeOrbPng(256);

fs.writeFileSync(path.join(dir, "32x32.png"), p32);
fs.writeFileSync(path.join(dir, "128x128.png"), p128);
fs.writeFileSync(path.join(dir, "128x128@2x.png"), p256);
fs.writeFileSync(path.join(dir, "icon.png"), p256);

// Valid Windows ICO wrapping PNG (256x256)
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
fs.writeFileSync(path.join(dir, "icon.ico"), Buffer.concat([icoHeader, entry, p256]));

console.log("Generated Tauri v2 icons:", fs.readdirSync(dir));
