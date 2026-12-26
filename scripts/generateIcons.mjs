/**
 * 依存ゼロの純粋 Node.js (node:zlib) でオリジナル幾何学モチーフの PWA 用 PNG アイコンを生成するスクリプト
 * 生成物: public/icons/icon-192.png, icon-512.png, icon-maskable-512.png
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUT_DIR = path.resolve(__dirname, '../public/icons');

// CRC32 テーブル
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter: None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixel(buf, width, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width) return;
  const idx = (y * width + x) * 4;
  if (idx < 0 || idx + 3 >= buf.length) return;
  const srcA = a / 255;
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function renderIconRgba(size, { maskable }) {
  const buf = Buffer.alloc(size * size * 4);
  // 512 座標系へ正規化（maskable 時は安全領域 80% に縮小）
  const scale = maskable ? 0.78 : 1.0;
  const offset = (512 * (1 - scale)) / 2;

  const distSegment = (px, py, x1, y1, x2, y2) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  };

  const spokes = [
    [256, 92, 256, 124],
    [256, 348, 256, 380],
    [112, 236, 144, 236],
    [368, 236, 400, 236],
    [154, 134, 177, 157],
    [335, 315, 358, 338],
    [358, 134, 335, 157],
    [177, 315, 154, 338],
  ];

  const chips = [
    { cx: 164, cy: 408, rgb: [34, 211, 238] }, // cyan
    { cx: 256, cy: 408, rgb: [232, 121, 249] }, // fuchsia
    { cx: 348, cy: 408, rgb: [251, 191, 36] }, // amber
  ];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 背景塗りつぶし（シアン #0891B2）
      const ux = ((x + 0.5) / size) * 512;
      const uy = ((y + 0.5) / size) * 512;

      // 非 maskable の場合は角丸矩形でクリップ
      if (!maskable) {
        const r = 112;
        const cx = Math.max(r, Math.min(512 - r, ux));
        const cy = Math.max(r, Math.min(512 - r, uy));
        const dCorner = Math.hypot(ux - cx, uy - cy);
        if (dCorner > r + 1.5) continue;
        const alpha = dCorner <= r ? 255 : Math.max(0, Math.round((1 - (dCorner - r) / 1.5) * 255));
        blendPixel(buf, size, x, y, 8, 145, 178, alpha);
      } else {
        blendPixel(buf, size, x, y, 8, 145, 178, 255);
      }

      // モチーフ座標へ変換
      const mx = (ux - offset) / scale;
      const my = (uy - offset) / scale;

      // 設計図グリッド線
      if (mx >= 64 && mx <= 448 && my >= 64 && my <= 448) {
        const onGrid =
          Math.abs(mx - 128) < 2.2 ||
          Math.abs(mx - 256) < 2.2 ||
          Math.abs(mx - 384) < 2.2 ||
          Math.abs(my - 128) < 2.2 ||
          Math.abs(my - 256) < 2.2 ||
          Math.abs(my - 384) < 2.2;
        if (onGrid) {
          blendPixel(buf, size, x, y, 224, 242, 254, 56);
        }
      }

      // 中央歯車リング＆中心ドット
      const dCenter = Math.hypot(mx - 256, my - 236);
      if (Math.abs(dCenter - 108) <= 13 || dCenter <= 36) {
        blendPixel(buf, size, x, y, 255, 255, 255, 255);
      }

      // 歯車スポーク
      for (const [x1, y1, x2, y2] of spokes) {
        if (distSegment(mx, my, x1, y1, x2, y2) <= 12) {
          blendPixel(buf, size, x, y, 255, 255, 255, 255);
          break;
        }
      }

      // 下部の3色ギアチップ（白縁＋アクセント色）
      for (const chip of chips) {
        const dc = Math.hypot(mx - chip.cx, my - chip.cy);
        if (dc <= 24) {
          blendPixel(buf, size, x, y, chip.rgb[0], chip.rgb[1], chip.rgb[2], 255);
        } else if (dc <= 32) {
          blendPixel(buf, size, x, y, 255, 255, 255, 255);
        }
      }
    }
  }

  return buf;
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const specs = [
    { file: 'icon-192.png', size: 192, maskable: false },
    { file: 'icon-512.png', size: 512, maskable: false },
    { file: 'icon-maskable-512.png', size: 512, maskable: true },
  ];

  for (const spec of specs) {
    const rgba = renderIconRgba(spec.size, { maskable: spec.maskable });
    const png = encodePngRgba(spec.size, spec.size, rgba);
    await writeFile(path.join(OUT_DIR, spec.file), png);
    console.log(`[generateIcons] Generated ${spec.file} (${png.length} bytes)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
