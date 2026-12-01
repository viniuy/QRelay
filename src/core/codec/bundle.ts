/**
 * Several files in one payload, so one key and one stream carry them all.
 *
 * Layout (big-endian):
 *   'Q' 'B' version(1) count(1)
 *   count × [ nameLen(1) name  mimeLen(1) mime  size(4) ]
 *   file bytes, concatenated in the same order
 *
 * The key frame of a bundle carries BUNDLE_MIME and the file names joined by
 * newlines, so the receiver can show what is coming before it accepts.
 */

export const BUNDLE_MIME = 'application/x-qrelay-bundle';
export const MAX_BUNDLE_FILES = 3;

const MAGIC = [0x51, 0x42];
const VERSION = 1;
const TITLE_BYTES = 255;

const utf8 = new TextEncoder();
const utf8d = new TextDecoder();

export interface BundleEntry {
  name: string;
  mime: string;
  bytes: Uint8Array;
}

export function encodeBundle(entries: readonly BundleEntry[]): Uint8Array {
  if (entries.length < 1 || entries.length > 255) throw new Error('bundle needs 1 to 255 files');
  const heads = entries.map((e) => ({ name: clip(utf8.encode(e.name), 255), mime: clip(utf8.encode(e.mime), 255), size: e.bytes.length }));
  const headLength = heads.reduce((n, h) => n + 1 + h.name.length + 1 + h.mime.length + 4, 4);
  const total = headLength + entries.reduce((n, e) => n + e.bytes.length, 0);
  const out = new Uint8Array(total);
  let p = 0;
  out[p++] = MAGIC[0];
  out[p++] = MAGIC[1];
  out[p++] = VERSION;
  out[p++] = entries.length;
  for (const h of heads) {
    out[p++] = h.name.length;
    out.set(h.name, p); p += h.name.length;
    out[p++] = h.mime.length;
    out.set(h.mime, p); p += h.mime.length;
    out[p++] = (h.size >>> 24) & 0xff;
    out[p++] = (h.size >>> 16) & 0xff;
    out[p++] = (h.size >>> 8) & 0xff;
    out[p++] = h.size & 0xff;
  }
  for (const e of entries) {
    out.set(e.bytes, p);
    p += e.bytes.length;
  }
  return out;
}

export function decodeBundle(bytes: Uint8Array): BundleEntry[] {
  const fail = (why: string): never => {
    throw new Error(`not a QRelay bundle: ${why}`);
  };
  if (bytes.length < 4 || bytes[0] !== MAGIC[0] || bytes[1] !== MAGIC[1]) fail('bad magic');
  if (bytes[2] !== VERSION) fail(`version ${bytes[2]}`);
  const count = bytes[3];
  if (count === 0) fail('no files');
  let p = 4;
  const need = (n: number) => {
    if (p + n > bytes.length) fail('truncated header');
  };
  const heads: { name: string; mime: string; size: number }[] = [];
  for (let i = 0; i < count; i++) {
    need(1);
    const nameLen = bytes[p++];
    need(nameLen + 1);
    const name = utf8d.decode(bytes.subarray(p, p + nameLen)); p += nameLen;
    const mimeLen = bytes[p++];
    need(mimeLen + 4);
    const mime = utf8d.decode(bytes.subarray(p, p + mimeLen)); p += mimeLen;
    const size = ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0;
    p += 4;
    heads.push({ name, mime, size });
  }
  const body = heads.reduce((n, h) => n + h.size, 0);
  if (p + body !== bytes.length) fail('sizes do not add up');
  return heads.map((h) => {
    const entry = { name: h.name, mime: h.mime, bytes: bytes.slice(p, p + h.size) };
    p += h.size;
    return entry;
  });
}

/** Names joined by newlines, each shortened so the whole thing fits the key frame's 255-byte name field. */
export function bundleTitle(names: readonly string[]): string {
  const budget = Math.floor((TITLE_BYTES - (names.length - 1)) / names.length);
  return names.map((n) => fitName(n.replace(/\n/g, ' '), budget)).join('\n');
}

export function bundleNames(title: string): string[] {
  return title.split('\n').filter((n) => n.length > 0);
}

function fitName(name: string, maxBytes: number): string {
  if (utf8.encode(name).length <= maxBytes) return name;
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 && name.length - dot <= 8 ? name.slice(dot) : '';
  let stem = ext ? name.slice(0, dot) : name;
  while (stem.length > 0 && utf8.encode(`${stem}…${ext}`).length > maxBytes) stem = stem.slice(0, -1);
  return `${stem}…${ext}`;
}

function clip(bytes: Uint8Array, max: number): Uint8Array {
  if (bytes.length <= max) return bytes;
  let end = max;
  // step back so a multi-byte character is not cut in half
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--;
  return bytes.subarray(0, end);
}
