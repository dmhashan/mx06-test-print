import UPNG from 'upng-js';
import { Bitmap, PAPER_WIDTH, ROW_BYTES } from './protocol';

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/** Scale RGBA pixels to the paper width, then turn them into black/white dots. */
export function rgbaToBitmap(
  rgba: Uint8Array,
  width: number,
  height: number,
  threshold = 150,
): Bitmap {
  const scale = width / PAPER_WIDTH;
  const outH = Math.max(1, Math.round(height / scale));
  const data = new Uint8Array(outH * ROW_BYTES);

  for (let y = 0; y < outH; y++) {
    const y0 = Math.min(height - 1, Math.floor(y * scale));
    const y1 = Math.min(height, Math.max(y0 + 1, Math.floor((y + 1) * scale)));
    for (let x = 0; x < PAPER_WIDTH; x++) {
      const x0 = Math.floor(x * scale);
      const x1 = Math.min(width, Math.max(x0 + 1, Math.floor((x + 1) * scale)));
      let sum = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * width + sx) * 4;
          const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
          const a = rgba[i + 3] / 255;
          sum += lum * a + 255 * (1 - a); // transparent counts as white paper
        }
      }
      if (sum / ((y1 - y0) * (x1 - x0)) < threshold) {
        data[y * ROW_BYTES + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }
  return { height: outH, data };
}

export function pngBase64ToBitmap(b64: string): Bitmap {
  const bytes = base64ToBytes(b64);
  const png = UPNG.decode(bytes.buffer as ArrayBuffer);
  const rgba = new Uint8Array(UPNG.toRGBA8(png)[0]);
  return rgbaToBitmap(rgba, png.width, png.height);
}

/** Border, a solid square at TOP LEFT, a diagonal, a checkerboard and bars. */
export function testPattern(): Bitmap {
  const height = 240;
  const data = new Uint8Array(height * ROW_BYTES);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < PAPER_WIDTH; x++) {
      const border = x < 4 || x >= PAPER_WIDTH - 4 || y < 4 || y >= height - 4;
      const corner = x >= 16 && x < 64 && y >= 16 && y < 64;
      const diagonal = y >= 16 && y < 112 && Math.abs(x - 96 - (y - 16) * 2.7) < 3;
      const checker = y >= 124 && y < 172 && x >= 16 && x < 368 && ((x >> 3) + (y >> 3)) % 2 === 0;
      const bar = Math.floor((x - 16) / 44); // each bar's lines get thicker
      const bars = y >= 184 && y < 224 && x >= 16 && x < 368 && (x - 16) % 12 < bar + 1;
      if (border || corner || diagonal || checker || bars) {
        data[y * ROW_BYTES + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }
  return { height, data };
}
