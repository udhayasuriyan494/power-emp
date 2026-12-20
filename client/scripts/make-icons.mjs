// Generates PNG app icons with no dependencies (zlib only). Run: node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = resolve(dirname(fileURLToPath(import.meta.url)), '../public/icons');
mkdirSync(out, { recursive: true });

const BRAND = [15, 118, 96];
const PAPER = [246, 243, 236];

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};

/** Ledger glyph: a bold "L" with a rule line, in unit coordinates (kept inside the maskable safe zone). */
const inGlyph = (x, y) =>
  (x >= 0.3 && x <= 0.42 && y >= 0.24 && y <= 0.76) || // spine
  (x >= 0.3 && x <= 0.7 && y >= 0.64 && y <= 0.76) || // base
  (x >= 0.5 && x <= 0.7 && y >= 0.3 && y <= 0.38); // ledger rule

function render(size, { rounded }) {
  const SS = 3;
  const radius = rounded ? size * 0.22 : 0;
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < size; x++) {
      let cover = 0;
      let glyph = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS;
          const py = y + (sy + 0.5) / SS;
          const dx = Math.max(radius - px, px - (size - radius), 0);
          const dy = Math.max(radius - py, py - (size - radius), 0);
          if (dx * dx + dy * dy <= radius * radius) {
            cover++;
            if (inGlyph(px / size, py / size)) glyph++;
          }
        }
      const g = cover ? glyph / cover : 0;
      const i = y * stride + 1 + x * 4;
      for (let c = 0; c < 3; c++) raw[i + c] = Math.round(BRAND[c] * (1 - g) + PAPER[c] * g);
      raw[i + 3] = Math.round((cover / (SS * SS)) * 255);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const files = [
  ['icon-192.png', 192, true],
  ['icon-512.png', 512, true],
  ['icon-maskable-512.png', 512, false],
  ['apple-touch-icon.png', 180, false],
];
for (const [name, size, rounded] of files) {
  writeFileSync(resolve(out, name), render(size, { rounded }));
  console.log('wrote', name);
}
