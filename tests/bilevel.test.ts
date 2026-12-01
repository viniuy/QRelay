import { encode as encodeJpeg } from 'jpeg-js';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';

import { bilevelPng, cleanPage, threshold, toGray } from '../src/features/scan/bilevel';

const W = 200;
const H = 120;

// Paper that gets darker to the right (a shadow), with a dark "word" in the shadow
// and one in the light.
function page(): Uint8Array {
  const g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const paper = 235 - Math.round((x / W) * 140); // 235 → 95
      const ink = (y >= 50 && y < 60 && ((x >= 20 && x < 50) || (x >= 150 && x < 180)));
      g[y * W + x] = ink ? Math.round(paper * 0.35) : paper;
    }
  return g;
}

const isBlack = (b: { stride: number; bits: Uint8Array }, x: number, y: number) => (b.bits[y * b.stride + (x >> 3)] & (0x80 >> (x & 7))) === 0;

describe('black and white', () => {
  it('keeps text black in light and shadow, and the shadowed paper white', () => {
    const b = threshold(page(), W, H);
    expect(isBlack(b, 30, 55)).toBe(true);
    expect(isBlack(b, 165, 55)).toBe(true);
    expect(isBlack(b, 30, 10)).toBe(false);
    expect(isBlack(b, 190, 10)).toBe(false); // dark paper in the shadow
    let black = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (isBlack(b, x, y)) black++;
    expect(black).toBeGreaterThan(400);
    expect(black).toBeLessThan(1000);
  });

  it('pads rows to whole bytes and leaves the padding white', () => {
    const b = threshold(new Uint8Array(13 * 3).fill(0), 13, 3);
    expect(b.stride).toBe(2);
    expect(b.bits[1] & 0b00000111).toBe(0b00000111);
  });

  it('writes a 1-bit grayscale PNG that a PDF library can read', async () => {
    const png = bilevelPng(threshold(page(), W, H));
    expect(png[24]).toBe(1); // bit depth
    expect(png[25]).toBe(0); // grayscale
    const doc = await PDFDocument.create();
    const img = await doc.embedPng(png);
    expect([img.width, img.height]).toEqual([W, H]);
    expect(png.length).toBeLessThan(1200);
  });

  it('decodes a JPEG photo end to end', () => {
    const g = page();
    const rgba = new Uint8Array(W * H * 4);
    for (let i = 0; i < g.length; i++) rgba.set([g[i], g[i], g[i], 255], i * 4);
    const jpeg = encodeJpeg({ data: rgba, width: W, height: H }, 90).data;
    const b = cleanPage(new Uint8Array(jpeg));
    expect([b.width, b.height]).toEqual([W, H]);
    expect(isBlack(b, 35, 55)).toBe(true);
    expect(isBlack(b, 100, 20)).toBe(false);
  });

  it('weights green most when going to gray', () => {
    expect(Array.from(toGray(Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 0, 255]), 3, 1, 3))).toEqual([76, 149, 28]);
  });
});
