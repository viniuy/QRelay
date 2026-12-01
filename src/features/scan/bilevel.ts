import { zlibSync } from 'fflate';
import { decode as decodeJpegJs } from 'jpeg-js';

import { pngFromIdat } from '../edit/imageBytes';

/**
 * A black-and-white page: 1 bit per pixel, rows padded to whole bytes, most
 * significant bit first, 1 = white. PNG (grayscale, bit depth 1) and PDF
 * (DeviceGray, BitsPerComponent 1) both read this layout as it is.
 */
export interface Bilevel {
  width: number;
  height: number;
  stride: number;
  bits: Uint8Array;
}

export function toGray(pixels: Uint8Array, width: number, height: number, channels: 1 | 3 | 4): Uint8Array {
  if (channels === 1) return pixels;
  const out = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += channels) {
    // Rec. 601 luma in integer maths: 0.299 R + 0.587 G + 0.114 B.
    out[i] = (pixels[p] * 77 + pixels[p + 1] * 150 + pixels[p + 2] * 29) >> 8;
  }
  return out;
}

/**
 * Bradley's adaptive threshold: a pixel turns black when it is clearly darker
 * than the average of the square around it. Unlike one global cut-off, this
 * keeps text readable across shadows and uneven light, and turns flat areas
 * (paper, a shadowed corner) white.
 */
export function threshold(gray: Uint8Array, width: number, height: number, options: { window?: number; sensitivity?: number } = {}): Bilevel {
  const half = Math.max(7, Math.round((options.window ?? Math.max(width, height) / 14) / 2));
  const t = options.sensitivity ?? 0.15;
  const iw = width + 1;
  // Summed-area table; a full page of 255s fits in 32 bits.
  const sum = new Uint32Array(iw * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    const g = y * width;
    const s = (y + 1) * iw;
    for (let x = 0; x < width; x++) {
      row += gray[g + x];
      sum[s + x + 1] = sum[s - iw + x + 1] + row;
    }
  }
  const stride = (width + 7) >> 3;
  const bits = new Uint8Array(stride * height).fill(0xff);
  const keep = 1 - t;
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - half);
    const y1 = Math.min(height - 1, y + half);
    const top = y0 * iw;
    const bottom = (y1 + 1) * iw;
    const rows = y1 - y0 + 1;
    const g = y * width;
    const b = y * stride;
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - half);
      const x1 = Math.min(width - 1, x + half);
      const area = rows * (x1 - x0 + 1);
      const total = sum[bottom + x1 + 1] - sum[bottom + x0] - sum[top + x1 + 1] + sum[top + x0];
      if (gray[g + x] * area < total * keep) bits[b + (x >> 3)] &= ~(0x80 >> (x & 7));
    }
  }
  // Padding bits past the right edge were never cleared, so they stay white.
  return { width, height, stride, bits };
}

export function bilevelPng(page: Bilevel): Uint8Array {
  const { width, height, stride, bits } = page;
  const lines = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) lines.set(bits.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  return pngFromIdat(zlibSync(lines, { level: 9 }), width, height, 1, 1);
}

export function decodeJpeg(bytes: Uint8Array): { gray: Uint8Array; width: number; height: number } {
  const img = decodeJpegJs(bytes, { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 256 });
  return { gray: toGray(img.data, img.width, img.height, 3), width: img.width, height: img.height };
}

/** JPEG photo of a page → black-and-white page. */
export function cleanPage(jpeg: Uint8Array): Bilevel {
  const { gray, width, height } = decodeJpeg(jpeg);
  return threshold(gray, width, height);
}
