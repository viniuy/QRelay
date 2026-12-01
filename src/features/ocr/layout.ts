/** A word Tesseract found, in image pixels. */
export interface OcrWord {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
  conf: number;
  block: number;
  par: number;
  line: number;
}

/** What one page read as, with the size of the image that was read. */
export interface OcrPage {
  width: number;
  height: number;
  words: OcrWord[];
}

/**
 * Tesseract's TSV: level, page, block, paragraph, line, word, left, top, width,
 * height, confidence, text. Level 5 rows are words.
 */
export function parseTsv(tsv: string): OcrWord[] {
  const words: OcrWord[] = [];
  for (const row of tsv.split('\n')) {
    const f = row.split('\t');
    if (f.length < 12 || f[0] !== '5') continue;
    const text = f.slice(11).join('\t').trim();
    if (text === '') continue;
    words.push({
      block: Number(f[2]),
      par: Number(f[3]),
      line: Number(f[4]),
      left: Number(f[6]),
      top: Number(f[7]),
      width: Number(f[8]),
      height: Number(f[9]),
      conf: Number(f[10]),
      text,
    });
  }
  return words;
}

export interface OcrLine {
  words: OcrWord[];
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface OcrParagraph {
  lines: OcrLine[];
  left: number;
  top: number;
  /** Median line height in pixels. */
  lineHeight: number;
  /** Estimated font size (em) in pixels. */
  em: number;
}

// Rough proportions of a Latin typeface, as a share of the em: capitals and
// ascenders reach 0.72, lowercase without them 0.5, descenders add 0.22.
const ASCENDS = /[A-Z0-9bdfhiklt'"!?$%&#@()[\]{}\/|]/;
const DESCENDS = /[gjpqy,;()[\]{}\/|@$]/;

/** A word's box height says little alone ("was" vs "Billing"); scaled by its letters it says the font size. */
export function emOf(word: Pick<OcrWord, 'text' | 'height'>): number {
  const share = (ASCENDS.test(word.text) ? 0.72 : 0.5) + (DESCENDS.test(word.text) ? 0.22 : 0);
  return word.height / share;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const v = [...values].sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}

/**
 * Words grouped into lines and paragraphs, in Tesseract's reading order.
 * Tesseract's own paragraphs are split again where the type size jumps (a
 * heading over body text) or where the gap between lines is wider than a
 * blank line would leave.
 */
export function paragraphsOf(words: readonly OcrWord[]): OcrParagraph[] {
  const paras = tesseractParagraphs(words).flatMap(splitParagraph);
  // How far right text of a given size reaches anywhere on the page: the column a wrapped line fills.
  const sized = paras.flatMap((p) => p.lines.map((l) => ({ em: median(l.words.map(emOf)), right: l.right })));
  const columnRight = (em: number) => Math.max(...sized.filter((l) => Math.max(l.em, em) / Math.max(1, Math.min(l.em, em)) < 1.15).map((l) => l.right));
  return joinWrapped(paras, columnRight);
}

/**
 * Tesseract often gives each line of a wrapped paragraph its own paragraph.
 * Join the next one on when it is set tight underneath in the same size, starts
 * at the same left edge, and the line above ran (nearly) full width, which is
 * what wrapping looks like. Short lines such as an address block stay apart.
 */
function joinWrapped(paras: OcrParagraph[], columnRight: (em: number) => number): OcrParagraph[] {
  const out: OcrParagraph[] = [];
  for (const p of paras) {
    const prev = out[out.length - 1];
    if (prev) {
      const last = prev.lines[prev.lines.length - 1];
      const first = p.lines[0];
      const em = Math.max(prev.em, p.em);
      const sameSize = em / Math.max(1, Math.min(prev.em, p.em)) < 1.15;
      const tight = first.top - last.bottom < 0.5 * em && first.top > last.top;
      const aligned = Math.abs(first.left - last.left) < 1.5 * em;
      const full = last.right - prev.left >= 0.8 * (columnRight(prev.em) - prev.left);
      if (sameSize && tight && aligned && full) {
        out[out.length - 1] = finish([...prev.lines, ...p.lines]);
        continue;
      }
    }
    out.push(p);
  }
  return out;
}

function finish(lines: OcrLine[]): OcrParagraph {
  return {
    lines,
    left: Math.min(...lines.map((l) => l.left)),
    top: Math.min(...lines.map((l) => l.top)),
    lineHeight: median(lines.map((l) => l.bottom - l.top)),
    em: median(lines.flatMap((l) => l.words.map(emOf))),
  };
}

function splitParagraph(p: OcrParagraph): OcrParagraph[] {
  const out: OcrLine[][] = [[p.lines[0]]];
  for (let i = 1; i < p.lines.length; i++) {
    const prev = p.lines[i - 1];
    const line = p.lines[i];
    const emPrev = median(prev.words.map(emOf));
    const em = median(line.words.map(emOf));
    const sizeJump = Math.max(em, emPrev) / Math.max(1, Math.min(em, emPrev)) > 1.3;
    const gap = line.top - prev.bottom;
    if (sizeJump || gap > 0.75 * Math.max(em, emPrev)) out.push([line]);
    else out[out.length - 1].push(line);
  }
  return out.map(finish);
}

function tesseractParagraphs(words: readonly OcrWord[]): OcrParagraph[] {
  const paras: OcrParagraph[] = [];
  let lastPara = '';
  let lastLine = '';
  for (const w of words) {
    const pKey = `${w.block}.${w.par}`;
    const lKey = `${pKey}.${w.line}`;
    if (pKey !== lastPara) {
      paras.push({ lines: [], left: Infinity, top: Infinity, lineHeight: 0, em: 0 });
      lastPara = pKey;
      lastLine = '';
    }
    const para = paras[paras.length - 1];
    if (lKey !== lastLine) {
      para.lines.push({ words: [], left: Infinity, top: Infinity, right: 0, bottom: 0 });
      lastLine = lKey;
    }
    const line = para.lines[para.lines.length - 1];
    line.words.push(w);
    line.left = Math.min(line.left, w.left);
    line.top = Math.min(line.top, w.top);
    line.right = Math.max(line.right, w.left + w.width);
    line.bottom = Math.max(line.bottom, w.top + w.height);
  }
  return paras.map((p) => finish(p.lines));
}

const lineText = (l: OcrLine) => l.words.map((w) => w.text).join(' ');

/** A paragraph's lines joined into running text, rejoining words split with a hyphen. */
export function paragraphText(p: OcrParagraph): string {
  let out = '';
  for (const l of p.lines) {
    const t = lineText(l);
    if (out === '') out = t;
    else if (/\p{L}-$/u.test(out) && /^\p{Ll}/u.test(t)) out = out.slice(0, -1) + t;
    else out += ` ${t}`;
  }
  return out;
}
