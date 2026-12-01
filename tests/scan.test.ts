import { strFromU8, unzipSync } from 'fflate';
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';

import { docxToPdf } from '../src/features/edit/docxToPdf';
import { paragraphText, paragraphsOf, parseTsv } from '../src/features/ocr/layout';
import { threshold } from '../src/features/scan/bilevel';
import { ocrToDocx, pdfSafe, scanName, scanToPdf } from '../src/features/scan/scanDocument';

function jpegStub(width: number, height: number, components: number, padding = 0): Uint8Array {
  const sof = [0xff, 0xc0, 0x00, 8 + 3 * components, 8, height >> 8, height & 0xff, width >> 8, width & 0xff, components];
  for (let i = 0; i < components; i++) sof.push(i + 1, 0x11, 0);
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const pad = Array.from({ length: padding }, (_, i) => i & 0x7f);
  const body = padding > 0 ? [0xff, 0xfe, (padding + 2) >> 8, (padding + 2) & 0xff, ...pad] : [];
  return Uint8Array.from([0xff, 0xd8, ...app0, ...sof, ...body, 0xff, 0xd9]);
}

const page = (w: number, h: number) => ({ jpeg: jpegStub(w, h, 3, 64), width: w, height: h });

describe('scan to PDF', () => {
  it('makes one A4 page per photo, landscape for wide photos', async () => {
    const bytes = await scanToPdf([page(1200, 1600), page(1600, 1200), page(900, 1200)], 'Scan');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(3);
    const sizes = doc.getPages().map((p) => p.getSize());
    expect(sizes[0].width).toBeLessThan(sizes[0].height);
    expect(sizes[1].width).toBeGreaterThan(sizes[1].height);
    expect(doc.getTitle()).toBe('Scan');
  });

  it('refuses an empty scan', async () => {
    await expect(scanToPdf([], 'x')).rejects.toThrow();
  });
});

describe('scan name', () => {
  it('uses the local date and time', () => {
    expect(scanName(new Date(2026, 10, 26, 14, 5).getTime())).toBe('Scan 2026-11-26 1405');
  });
});

// Two paragraphs: a heading line, then two body lines with a hyphenated word.
const TSV = [
  '1\t1\t0\t0\t0\t0\t0\t0\t1000\t1400\t-1\t',
  '5\t1\t1\t1\t1\t1\t100\t100\t300\t60\t95\tStatement',
  '5\t1\t1\t1\t1\t2\t420\t100\t200\t60\t93\tof₱',
  '4\t1\t2\t1\t1\t0\t100\t300\t700\t30\t-1\t',
  '5\t1\t2\t1\t1\t1\t100\t300\t240\t30\t91\tElectricity',
  '5\t1\t2\t1\t1\t2\t360\t300\t220\t30\t90\tconsump-',
  '5\t1\t2\t1\t2\t1\t160\t340\t100\t30\t92\ttion',
  '5\t1\t2\t1\t2\t2\t270\t340\t100\t30\t88\t“high”',
  '5\t1\t2\t1\t2\t3\t380\t340\t60\t30\t-1\t ',
].join('\n');

describe('reading Tesseract output', () => {
  it('keeps words only and groups lines into paragraphs', () => {
    const words = parseTsv(TSV);
    expect(words.map((w) => w.text)).toEqual(['Statement', 'of₱', 'Electricity', 'consump-', 'tion', '“high”']);
    const paras = paragraphsOf(words);
    expect(paras).toHaveLength(2);
    expect(paras[1].lines).toHaveLength(2);
    expect(paras[0].lineHeight).toBe(60);
  });

  it('joins words split with a hyphen at a line end', () => {
    expect(paragraphsOf(parseTsv(TSV)).map(paragraphText)).toEqual(['Statement of₱', 'Electricity consumption “high”']);
  });

  it('makes a Word file that the Word to PDF converter opens', async () => {
    const report = await docxToPdf(ocrToDocx([{ width: 1000, height: 1400, words: parseTsv(TSV) }], 'Bill'), 'Bill');
    expect((await PDFDocument.load(report.bytes)).getPageCount()).toBe(1);
  });

  it('makes Word paragraphs with a bigger size for the heading', () => {
    const files = unzipSync(ocrToDocx([{ width: 1000, height: 1400, words: parseTsv(TSV) }], 'Bill'));
    const doc = strFromU8(files['word/document.xml']);
    expect(doc.match(/<w:p>/g)).toHaveLength(2);
    expect(doc).toContain('Electricity consumption “high”');
    const sizes = [...doc.matchAll(/<w:sz w:val="(\d+)"/g)].map((m) => Number(m[1]));
    expect(sizes[0]).toBeGreaterThan(sizes[1]);
    expect(strFromU8(files['[Content_Types].xml'])).toContain('styles+xml');
  });

  it('turns text the standard PDF fonts cannot draw into plain characters', () => {
    expect(pdfSafe('“₱1,200” – done… 中')).toBe('"P1,200" - done... ?');
  });
});

async function pageOps(bytes: Uint8Array, i = 0): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  const contents = doc.getPage(i).node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((r) => doc.context.lookup(r)) : [contents];
  let ops = '';
  for (const st of streams) if (st instanceof PDFRawStream) ops += new TextDecoder('latin1').decode(decodePDFRawStream(st).decode());
  return ops;
}

describe('searchable black-and-white PDF', () => {
  it('embeds a 1-bit page and an invisible text layer', async () => {
    const W = 1000;
    const H = 1400;
    const gray = new Uint8Array(W * H).fill(230);
    for (let y = 100; y < 160; y++) for (let x = 100; x < 400; x++) gray[y * W + x] = 20;
    const bilevel = threshold(gray, W, H);
    const bytes = await scanToPdf([{ width: W, height: H, bilevel, words: parseTsv(TSV) }], 'Bill');
    // A whole 1000 x 1400 page, as 1-bit, compresses to a few KB.
    expect(bytes.length).toBeLessThan(12_000);
    const ops = await pageOps(bytes);
    expect(ops).toContain('3 Tr');
    expect(ops).toMatch(/\/Scan-?\d* Do/);
    expect(ops).toContain('<');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
  });
});

describe('paragraph splits and sizes', () => {
  const w = (text: string, line: number, top: number, height: number, left = 100) => ({ text, left, top, width: 200, height, conf: 90, block: 1, par: 1, line });
  it('splits a heading from the body, and wide gaps into paragraphs', () => {
    // Tesseract put all four lines in one paragraph.
    const words = [w('STATEMENT', 1, 130, 46), w('Account', 2, 296, 25), w('name', 2, 304, 17), w('Billing', 3, 366, 32), w('lower', 4, 404, 25)];
    const paras = paragraphsOf(words);
    expect(paras.map((p) => p.lines.length)).toEqual([1, 1, 2]);
    // Capitals 46 px tall and "Account" 25 px tall are both read as their font size.
    expect(Math.round(paras[0].em)).toBe(64);
    expect(Math.round(paras[1].em)).toBe(35);
  });
});

describe('wrapped lines', () => {
  const w = (text: string, par: number, top: number, left: number, width: number) => ({ text, left, top, width, height: 22, conf: 90, block: 1, par, line: 1 });
  it('joins wrapped lines Tesseract split up, and keeps an address block apart', () => {
    const wrapped = [w('This text is at the', 1, 800, 100, 560), w('whole width of the', 2, 828, 100, 580), w('end.', 3, 856, 100, 60)];
    expect(paragraphsOf(wrapped).map((p) => p.lines.length)).toEqual([3]);
    // An address block above body text of the same size: its lines are short against that column.
    const address = [w('Maria Santos', 1, 500, 100, 200), w('12 Rizal Avenue', 2, 528, 100, 260), w('Metro Manila 1100', 3, 556, 100, 250)];
    expect(paragraphsOf([...address, ...wrapped]).map((p) => p.lines.length)).toEqual([1, 1, 1, 3]);
  });
});
