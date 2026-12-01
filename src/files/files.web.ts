// Web and desktop file layer. Inside the desktop app (desktop/preload.cjs) the
// bridge writes real files to Documents\QRelay; in a plain browser tab files
// stay in memory and Save a copy downloads them.
import { mimeFor } from './mime';

export { mimeFor };

export interface PickedFile {
  name: string;
  mime: string;
  bytes: Uint8Array;
  uri?: string;
}

export interface SavedFile {
  uri: string;
  name: string;
}

export type PickResult =
  | { kind: 'picked'; files: PickedFile[] }
  | { kind: 'cancelled' }
  | { kind: 'tooLarge'; name: string; size: number };

export type ExportResult = 'saved' | 'shared' | 'cancelled';

interface DesktopBridge {
  saveReceived(name: string, bytes: Uint8Array, sub: string): { path: string; name: string };
  exists(path: string): boolean;
  open(path: string): Promise<'opened' | 'revealed'>;
  reveal(path: string): Promise<void>;
  saveAs(name: string, bytes: Uint8Array): Promise<'saved' | 'cancelled'>;
}

const desktop = (globalThis as { qrelayDesktop?: DesktopBridge }).qrelayDesktop;

export function pickFiles(options: { maxBytes?: number; mimeTypes?: string | string[] } = {}): Promise<PickResult> {
  const max = options.maxBytes ?? Number.POSITIVE_INFINITY;
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    if (options.mimeTypes) input.accept = Array.isArray(options.mimeTypes) ? options.mimeTypes.join(',') : options.mimeTypes;
    input.addEventListener('cancel', () => resolve({ kind: 'cancelled' }));
    input.addEventListener('change', async () => {
      const list = Array.from(input.files ?? []);
      if (list.length === 0) return resolve({ kind: 'cancelled' });
      for (const f of list) if (f.size > max) return resolve({ kind: 'tooLarge', name: f.name, size: f.size });
      const files: PickedFile[] = [];
      for (const f of list) {
        const type = f.type;
        files.push({
          name: f.name,
          mime: type && type !== 'application/octet-stream' ? type : mimeFor(f.name),
          bytes: new Uint8Array(await f.arrayBuffer()),
        });
      }
      resolve({ kind: 'picked', files });
    });
    input.click();
  });
}

// Browser-only: received files live as blob URLs until the tab closes.
const blobs = new Map<string, Blob>();

export function saveBytes(bytes: Uint8Array, name: string, sub: 'received' | 'edited' | 'scanned'): SavedFile {
  if (desktop) {
    const saved = desktop.saveReceived(name, bytes, sub);
    return { uri: saved.path, name: saved.name };
  }
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mimeFor(name) });
  const uri = URL.createObjectURL(blob);
  blobs.set(uri, blob);
  return { uri, name };
}

function download(bytes: Uint8Array, name: string, mime: string) {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function exportCopy(bytes: Uint8Array, name: string, mime: string): Promise<ExportResult> {
  if (desktop) return desktop.saveAs(name, bytes);
  download(bytes, name, mime);
  return 'saved';
}

export function fileExists(uri: string): boolean {
  if (desktop) {
    try {
      return desktop.exists(uri);
    } catch {
      return false;
    }
  }
  return blobs.has(uri);
}

// No share sheet on a computer: show the file in its folder instead.
export async function shareFile(uri: string, _mime: string): Promise<void> {
  if (desktop) return desktop.reveal(uri);
  window.open(uri, '_blank', 'noopener');
}

export async function openFile(uri: string, _mime: string): Promise<void> {
  if (desktop) {
    await desktop.open(uri);
    return;
  }
  window.open(uri, '_blank', 'noopener');
}
