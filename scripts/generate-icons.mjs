import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iconsDir = resolve(__dirname, '../public/icons');
mkdirSync(iconsDir, { recursive: true });

// CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function isInsideBookmark(nx, ny) {
  const left = 0.26;
  const right = 0.74;
  const top = 0.17;
  const bottom = 0.83;
  const notchDepth = 0.16;
  const topRadius = 0.045;

  if (nx < left || nx > right || ny < top || ny > bottom) {
    return false;
  }

  // Subtle rounded top corners
  if (ny < top + topRadius) {
    if (nx < left + topRadius) {
      return Math.hypot(nx - (left + topRadius), ny - (top + topRadius)) <= topRadius;
    }
    if (nx > right - topRadius) {
      return Math.hypot(nx - (right - topRadius), ny - (top + topRadius)) <= topRadius;
    }
  }

  // V-notch at the bottom
  const halfWidth = (right - left) * 0.5;
  const notchY = bottom - (halfWidth - Math.abs(nx - 0.5)) * (notchDepth / halfWidth);
  return ny <= notchY;
}

function renderIcon(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const r = size * 0.22;
  const samples = 4;
  const totalSamples = samples * samples;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const pxPos = x + (sx + 0.5) / samples;
          const pyPos = y + (sy + 0.5) / samples;
          const nx = pxPos / size;
          const ny = pyPos / size;

          // Rounded rect distance
          const cx = Math.max(r, Math.min(size - r, pxPos));
          const cy = Math.max(r, Math.min(size - r, pyPos));
          const dist = Math.hypot(pxPos - cx, pyPos - cy);

          if (dist > r) {
            continue;
          }

          let R;
          let G;
          let B;
          if (isInsideBookmark(nx, ny)) {
            R = 255;
            G = 255;
            B = 255;
          } else {
            // Indigo-to-blue gradient background
            const t = (nx + ny) * 0.5;
            R = 37 + (79 - 37) * t;
            G = 99 + (70 - 99) * t;
            B = 235 + (229 - 235) * t;
          }

          sumR += R;
          sumG += G;
          sumB += B;
          sumA += 255;
        }
      }

      if (sumA === 0) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
      } else {
        const covered = sumA / 255;
        raw[px] = Math.round(sumR / covered);
        raw[px + 1] = Math.round(sumG / covered);
        raw[px + 2] = Math.round(sumB / covered);
        raw[px + 3] = Math.round(sumA / totalSamples);
      }
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [16, 48, 128]) {
  const out = resolve(iconsDir, `icon-${size}.png`);
  writeFileSync(out, renderIcon(size));
  console.log(`Generated ${out} (${size}x${size})`);
}

const storeAssetsDir = resolve(__dirname, '../store-assets');
mkdirSync(storeAssetsDir, { recursive: true });
const edgeLogoOut = resolve(storeAssetsDir, 'edge-logo-300x300.png');
writeFileSync(edgeLogoOut, renderIcon(300));
console.log(`Generated ${edgeLogoOut} (300x300)`);
