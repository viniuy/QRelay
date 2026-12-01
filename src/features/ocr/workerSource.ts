/**
 * The text reader's worker, as source text. It runs inside a Web Worker made
 * from a Blob: in a hidden WebView on phones (Hermes cannot run WebAssembly) and
 * directly in the page on the web and desktop. Everything it needs arrives by
 * message; it never fetches anything.
 *
 * In:  { type: 'init', core, wasm, langs: [{ name, data }], dpi }
 *      { type: 'recognize', id, image }
 * Out: { type: 'ready' } | { type: 'progress', id, value } | { type: 'result', id, tsv }
 *      | { type: 'error', id?, message }
 */
export const OCR_WORKER_SOURCE = String.raw`
'use strict';
let M = null;
let api = null;
let current = null;

async function gunzip(buf) {
  const u = new Uint8Array(buf);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return u;
  if (typeof DecompressionStream === 'undefined') throw new Error('This device is too old to unpack the language data.');
  const stream = new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function init(m) {
  if (api) return;
  if (typeof WebAssembly !== 'object') throw new Error('This device cannot run the text reader (no WebAssembly).');
  // importScripts of a blob, not eval: the desktop app's CSP allows blob: scripts but not eval.
  importScripts(URL.createObjectURL(new Blob([m.core], { type: 'text/javascript' })));
  const factory = self.TesseractCore;
  if (typeof factory !== 'function') throw new Error('The text reader engine did not load.');
  M = await factory({
    wasmBinary: new Uint8Array(m.wasm),
    TesseractProgress: function (p) {
      if (current !== null) postMessage({ type: 'progress', id: current, value: p / 100 });
    },
  });
  for (const l of m.langs) M.FS.writeFile('./' + l.name + '.traineddata', await gunzip(l.data));
  api = new M.TessBaseAPI();
  // OEM 1 = the LSTM engine only, which is all this build of Tesseract carries.
  if (api.Init(null, m.langs.map(function (l) { return l.name; }).join('+'), 1) === -1) {
    api = null;
    throw new Error('The text reader could not load its language data.');
  }
  api.SetVariable('user_defined_dpi', String(m.dpi || 200));
}

function recognize(m) {
  current = m.id;
  try {
    M.FS.writeFile('/input', new Uint8Array(m.image));
    if (api.SetImageFile(1, 0) === 1) throw new Error('The text reader could not open that picture.');
    api.Recognize(null);
    return api.GetTSVText();
  } finally {
    api.Clear();
    current = null;
  }
}

self.onmessage = async function (e) {
  const m = e.data;
  try {
    if (m.type === 'init') {
      await init(m);
      postMessage({ type: 'ready' });
    } else if (m.type === 'recognize') {
      if (!api) throw new Error('The text reader is not ready.');
      postMessage({ type: 'result', id: m.id, tsv: recognize(m) });
    }
  } catch (err) {
    postMessage({ type: 'error', id: m.id, message: String((err && err.message) || err) });
  }
};
`;
