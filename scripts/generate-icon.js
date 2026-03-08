// Generates a 512x512 PNG app icon: dark rounded rect with amber "T" letter.
// Run: node scripts/generate-icon.js

const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

const SIZE = 512;
const BG = [15, 15, 22];
const ACCENT = [245, 158, 11];

const pixels = Buffer.alloc(SIZE * SIZE * 4);

function setPixel(x, y, r, g, b, a = 255) {
  if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) return;
  const i = (y * SIZE + x) * 4;
  pixels[i] = r; pixels[i + 1] = g; pixels[i + 2] = b; pixels[i + 3] = a;
}

function dist(x1, y1, x2, y2) {
  return Math.sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2);
}

function inRoundedRect(x, y, rx, ry, rw, rh, radius) {
  if (x < rx || y < ry || x >= rx + rw || y >= ry + rh) return false;
  const lx = x - rx, ly = y - ry;
  if (lx < radius && ly < radius) return dist(lx, ly, radius, radius) <= radius;
  if (lx >= rw - radius && ly < radius) return dist(lx, ly, rw - radius, radius) <= radius;
  if (lx < radius && ly >= rh - radius) return dist(lx, ly, radius, rh - radius) <= radius;
  if (lx >= rw - radius && ly >= rh - radius) return dist(lx, ly, rw - radius, rh - radius) <= radius;
  return true;
}

// Fill transparent
pixels.fill(0);

// Dark rounded rectangle background
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    if (inRoundedRect(x, y, 20, 20, SIZE - 40, SIZE - 40, 80)) {
      setPixel(x, y, ...BG);
    }
  }
}

// "T" letter — crossbar and stem with rounded corners
const shapes = [
  { x: 100, y: 135, w: 312, h: 65, r: 18 },  // crossbar
  { x: 222, y: 135, w: 68,  h: 262, r: 18 },  // stem
];

for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    for (const s of shapes) {
      if (inRoundedRect(x, y, s.x, s.y, s.w, s.h, s.r)) {
        setPixel(x, y, ...ACCENT);
        break;
      }
    }
  }
}

// --- PNG encoding ---

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[n] = c;
}

function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
  const td = Buffer.concat([Buffer.from(type), data]);
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA

const rows = [];
for (let y = 0; y < SIZE; y++) {
  rows.push(Buffer.from([0])); // filter: None
  rows.push(pixels.subarray(y * SIZE * 4, (y + 1) * SIZE * 4));
}
const compressed = zlib.deflateSync(Buffer.concat(rows), { level: 9 });

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', compressed),
  chunk('IEND', Buffer.alloc(0)),
]);

const outDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon.png'), png);
console.log(`Icon generated: assets/icon.png (${png.length} bytes)`);
