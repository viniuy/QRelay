import { strToU8, zipSync } from 'fflate';
import {
  concatTransformationMatrix,
  drawObject,
  type PDFFont,
  PDFDocument,
  type PDFPage,
  popGraphicsState,
  pushGraphicsState,
  setTextRenderingMode,
  StandardFonts,
  TextRenderingMode,
} from 'pdf-lib';

import { escapeXml } from '../edit/xml';
import { type OcrPage, type OcrWord, paragraphsOf, paragraphText } from '../ocr/layout';
import type { Bilevel } from './bilevel';

/**
 * One page of a scan: either the photo (an upright JPEG) or its black-and-white
 * version, plus the words read from it when the text reader ran.
 */
export interface ScanPage {
  width: number;
  height: number;
  jpeg?: Uint8Array;
  bilevel?: Bilevel;
  words?: OcrWord[];
}

// A4 in points, with a small white border so printers do not clip the page.
const A4 = { w: 595.28, h: 841.89 };
const MARGIN = 8 * (72 / 25.4);

function fit(page: { width: number; height: number }, boxW: number, boxH: number): { w: number; h: number; scale: number } {
  const scale = Math.min(boxW / page.width, boxH / page.height);
  return { w: page.width * scale, h: page.height * scale, scale };
}

/**
 * One A4 page per photo; a landscape photo gets a landscape page. Black-and-white
 * pages go in as 1-bit images, about a tenth of the size of a photo. When words
 * were read, they sit on top as invisible text, so the PDF can be searched and
 * copied from while it looks exactly like the scan.
 */
export async function scanToPdf(pages: readonly ScanPage[], title: string): Promise<Uint8Array> {
  if (pages.length === 0) throw new Error('No pages to put in the PDF.');
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setCreator('QRelay');
  let font: PDFFont | null = null;
  for (const p of pages) {
    const landscape = p.width > p.height;
    const pw = landscape ? A4.h : A4.w;
    const ph = landscape ? A4.w : A4.h;
    const { w, h, scale } = fit(p, pw - MARGIN * 2, ph - MARGIN * 2);
    const x = (pw - w) / 2;
    const y = (ph - h) / 2;
    const page = doc.addPage([pw, ph]);
    if (p.bilevel) {
      const ref = doc.context.register(
        doc.context.flateStream(p.bilevel.bits, {
          Type: 'XObject',
          Subtype: 'Image',
          Width: p.bilevel.width,
          Height: p.bilevel.height,
          ColorSpace: 'DeviceGray',
          BitsPerComponent: 1,
        }),
      );
      const name = page.node.newXObject('Scan', ref);
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(w, 0, 0, h, x, y), drawObject(name), popGraphicsState());
    } else if (p.jpeg) {
      page.drawImage(await doc.embedJpg(p.jpeg), { x, y, width: w, height: h });
    } else {
      throw new Error('A page has no picture.');
    }
    if (p.words && p.words.length > 0) {
      font ??= await doc.embedFont(StandardFonts.Helvetica);
      textLayer(page, font, p.words, { x, y, h, scale });
    }
  }
  return doc.save({ useObjectStreams: true });
}

// The standard PDF fonts only cover Latin-1, so anything outside it is swapped
// for its nearest plain character. Invisible text only has to search and copy well.
export function pdfSafe(text: string): string {
  return text
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐‑‒–—―]/g, '-')
    .replace(/…/g, '...')
    .replace(/₱/g, 'P')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

function textLayer(page: PDFPage, font: PDFFont, words: readonly OcrWord[], at: { x: number; y: number; h: number; scale: number }) {
  // Rendering mode 3 = neither filled nor stroked: there to select, never seen.
  page.pushOperators(pushGraphicsState(), setTextRenderingMode(TextRenderingMode.Invisible));
  for (const word of words) {
    const text = pdfSafe(word.text);
    const boxW = word.width * at.scale;
    const boxH = word.height * at.scale;
    const unit = font.widthOfTextAtSize(text, 1);
    if (unit <= 0 || boxW <= 0) continue;
    // Size the word to its box width so a selection lines up with the ink.
    const size = Math.max(1, Math.min(boxW / unit, boxH * 1.6));
    const baseline = at.y + at.h - (word.top + word.height) * at.scale + boxH * 0.15;
    page.drawText(text, { x: at.x + word.left * at.scale, y: baseline, size, font });
  }
  page.pushOperators(popGraphicsState());
}

const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const TWIP_PER_PT = 20;

function packDocx(body: string, title: string): Uint8Array {
  const margin = Math.round(MARGIN * TWIP_PER_PT);
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        '</Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
        '</Relationships>',
    ),
    'docProps/core.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
        `<dc:title>${escapeXml(title)}</dc:title><dc:creator>QRelay</dc:creator></cp:coreProperties>`,
    ),
    'word/styles.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="${NS_W}">` +
        '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault>' +
        '<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
        '</w:styles>',
    ),
    'word/_rels/document.xml.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>',
    ),
    'word/document.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${NS_W}"><w:body>${body}` +
        `<w:sectPr><w:pgSz w:w="${Math.round(A4.w * TWIP_PER_PT)}" w:h="${Math.round(A4.h * TWIP_PER_PT)}"/>` +
        `<w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>` +
        '</w:body></w:document>',
    ),
  };
  return zipSync(files, { level: 6 });
}

const pageBreak = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

/**
 * A Word file with the words that were read, as editable paragraphs. Sizes and
 * left indents follow the page; tables and pictures do not come across.
 */
export function ocrToDocx(pages: readonly OcrPage[], title: string): Uint8Array {
  if (pages.length === 0) throw new Error('No pages to put in the document.');
  const body = pages
    .map((page) => {
      const ptPerPx = (A4.h - MARGIN * 2) / Math.max(page.height, page.width * (A4.h / A4.w));
      const paras = paragraphsOf(page.words);
      const minLeft = Math.min(...paras.map((p) => p.left));
      const xml = paras.map((p) => {
        const pt = Math.min(36, Math.max(8, Math.round(p.em * ptPerPx * 2) / 2));
        const indent = (p.left - minLeft) * ptPerPx;
        const ind = indent >= 18 ? `<w:ind w:left="${Math.round(indent * TWIP_PER_PT)}"/>` : '';
        const sz = Math.round(pt * 2);
        return `<w:p><w:pPr>${ind}</w:pPr><w:r><w:rPr><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr><w:t xml:space="preserve">${escapeXml(paragraphText(p))}</w:t></w:r></w:p>`;
      });
      return xml.length > 0 ? xml.join('') : '<w:p/>';
    })
    .join(pageBreak);
  return packDocx(body, title);
}

/** "Scan 2026-11-26 1405" */
export function scanName(at: number): string {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, '0');
  return `Scan ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}`;
}
