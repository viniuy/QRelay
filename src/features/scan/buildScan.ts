import { parseTsv } from '../ocr/layout';
import { prepareOcr, readText } from '../ocr/ocr';
import { bilevelPng, cleanPage } from './bilevel';
import { type ScanPage, scanToPdf } from './scanDocument';

export interface ScanOptions {
  /** Turn each photo into a clean black-and-white page. */
  blackAndWhite: boolean;
  /** Read the words and lay them invisibly under each page, so the PDF can be searched. */
  readText: boolean;
}

export interface ShotPage {
  jpeg: Uint8Array;
  width: number;
  height: number;
}

export interface BuiltScan {
  bytes: Uint8Array;
  words: number;
}

export class NoTextFound extends Error {
  constructor() {
    super('No words could be read in that picture. Try more light, and hold the phone flat over the page.');
    this.name = 'NoTextFound';
  }
}

// Lets the progress text paint between the heavy, synchronous steps.
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

export async function buildScan(shots: readonly ShotPage[], options: ScanOptions, title: string, onStep: (label: string, fraction: number) => void): Promise<BuiltScan> {
  const n = shots.length;
  const needText = options.readText;
  // Rough shares of the total time, for one honest bar across the whole job.
  const share = { clean: options.blackAndWhite ? 0.25 : 0, read: needText ? 0.65 : 0 };
  const scale = 1 / Math.max(0.01, share.clean + share.read + 0.1);

  const pages: ScanPage[] = [];
  for (let i = 0; i < n; i++) {
    const s = shots[i];
    if (options.blackAndWhite) {
      onStep(`Cleaning page ${i + 1} of ${n}`, ((share.clean * i) / n) * scale);
      await breathe();
      const bilevel = cleanPage(s.jpeg);
      pages.push({ width: bilevel.width, height: bilevel.height, bilevel });
    } else {
      pages.push({ width: s.width, height: s.height, jpeg: s.jpeg });
    }
  }

  let words = 0;
  if (needText) {
    const base = share.clean * scale;
    await prepareOcr((step) => onStep(step === 'loading' ? 'Loading the text reader' : 'Starting the text reader', base));
    for (let i = 0; i < n; i++) {
      const p = pages[i];
      const at = (f: number) => base + ((share.read * (i + f)) / n) * scale;
      onStep(`Reading page ${i + 1} of ${n}`, at(0));
      const image = p.bilevel ? bilevelPng(p.bilevel) : p.jpeg!;
      const tsv = await readText(image, (f) => onStep(`Reading page ${i + 1} of ${n}`, at(f)));
      p.words = parseTsv(tsv);
      words += p.words.length;
    }
  }

  onStep('Writing the PDF', 0.92);
  await breathe();
  const bytes = await scanToPdf(pages, title);
  onStep('Done', 1);
  return { bytes, words };
}
