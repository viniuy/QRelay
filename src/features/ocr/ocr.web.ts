import { Asset } from 'expo-asset';

import { OCR_MODULES } from './assetModules';
import { createOcrClient, type OcrStep } from './client';
import { OCR_WORKER_SOURCE } from './workerSource';

// Web and desktop: the worker runs straight in the page.

export function useOcrWanted(): boolean {
  return false;
}

async function fetchAsset(module: number): Promise<Response> {
  const res = await fetch(Asset.fromModule(module).uri);
  if (!res.ok) throw new Error(`The text reader's files are missing (${res.status}).`);
  return res;
}

const client = createOcrClient({
  connect: async (onReply) => {
    const worker = new Worker(URL.createObjectURL(new Blob([OCR_WORKER_SOURCE], { type: 'text/javascript' })));
    worker.onmessage = (e) => onReply(e.data);
    worker.onerror = (e) => onReply({ type: 'error', message: e.message || 'The text reader stopped.' });
    return {
      post: (m) => {
        const transfer: Transferable[] = [];
        for (const v of [m.wasm, m.image, ...((m.langs as { data: unknown }[] | undefined)?.map((l) => l.data) ?? [])])
          if (v instanceof ArrayBuffer) transfer.push(v);
        worker.postMessage(m, transfer);
      },
    };
  },
  loadAssets: async () => {
    const [core, wasm, ...langs] = await Promise.all([fetchAsset(OCR_MODULES.core), fetchAsset(OCR_MODULES.wasm), ...OCR_MODULES.langs.map((l) => fetchAsset(l.module))]);
    return {
      core: await core.text(),
      wasm: await wasm.arrayBuffer(),
      langs: await Promise.all(langs.map(async (r, i) => ({ name: OCR_MODULES.langs[i].name, data: await r.arrayBuffer() }))),
    };
  },
  toBin: (bytes) => bytes.slice().buffer as ArrayBuffer,
});

export function prepareOcr(onStep?: (step: OcrStep) => void): Promise<void> {
  return client.prepare(onStep);
}

export function readText(image: Uint8Array, onProgress?: (fraction: number) => void): Promise<string> {
  return client.read(image, onProgress);
}

export const attachOcrHost = () => {};
export const detachOcrHost = () => {};
export const deliverOcrReply = () => {};
export const ocrHostLost = () => {};
export const markOcrUnavailable = (_reason: string) => {};
