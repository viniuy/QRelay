import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { OCR_MODULES } from './assetModules';
import { type Bin, createOcrClient, type OcrClient, type OcrStep, type OcrTransport, toBase64, type WorkerReply } from './client';

// Phones: Hermes cannot run WebAssembly, so the engine lives in a hidden WebView
// (<OcrHost />, mounted in the root layout). The WebView is only created once
// something asks for the text reader, and stays for the rest of the session.

type Host = { post: (json: string) => void };

let host: Host | null = null;
let wanted = false;
let unavailable: string | null = null;
let onReply: ((r: WorkerReply) => void) | null = null;
const hostWaiters: { resolve: (h: Host) => void; reject: (e: Error) => void }[] = [];
const listeners = new Set<() => void>();

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** True once something has asked for the text reader; OcrHost then mounts its WebView. */
export function useOcrWanted(): boolean {
  return useSyncExternalStore(subscribe, () => wanted);
}

/** Called by OcrHost when its page says hello (also after a reload, which loses the engine). */
export function attachOcrHost(h: Host): void {
  const reloaded = host !== null;
  host = h;
  if (reloaded) resetEngine('The text reader restarted. Try again.');
  for (const w of hostWaiters.splice(0)) w.resolve(h);
}

/** This app binary has no WebView module (built before the text reader existed). */
export function markOcrUnavailable(reason: string): void {
  unavailable = reason;
  for (const w of hostWaiters.splice(0)) w.reject(new Error(reason));
}

export function detachOcrHost(): void {
  host = null;
}

/** Messages from the WebView page, other than its hello. */
export function deliverOcrReply(reply: WorkerReply): void {
  onReply?.(reply);
}

/** The WebView's process died (memory pressure, usually). */
export function ocrHostLost(): void {
  host = null;
  resetEngine('The text reader stopped, probably for lack of memory. Try again with fewer pages.');
}

function waitForHost(): Promise<Host> {
  if (host) return Promise.resolve(host);
  if (unavailable) return Promise.reject(new Error(unavailable));
  if (!wanted) {
    wanted = true;
    for (const l of listeners) l();
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The text reader did not start.')), 20_000);
    hostWaiters.push({
      resolve: (h) => {
        clearTimeout(timer);
        resolve(h);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
  });
}

async function localFile(module: number): Promise<File> {
  const asset = Asset.fromModule(module);
  await asset.downloadAsync();
  return new File(asset.localUri ?? asset.uri);
}

function makeClient(): OcrClient {
  return createOcrClient({
    connect: async (reply) => {
      onReply = reply;
      const h = await waitForHost();
      const transport: OcrTransport = {
        post: (m) => {
          if (m.type !== 'init') {
            h.post(JSON.stringify(m));
            return;
          }
          // Each big asset crosses the bridge on its own, then init names them.
          const init = m as { core: string; wasm: Bin; langs: { name: string; data: Bin }[]; dpi: number };
          h.post(JSON.stringify({ type: 'asset', key: 'wasm', data: init.wasm }));
          for (const l of init.langs) h.post(JSON.stringify({ type: 'asset', key: `lang:${l.name}`, data: l.data }));
          h.post(JSON.stringify({ type: 'init', core: init.core, wasm: 'wasm', langs: init.langs.map((l) => ({ name: l.name, data: `lang:${l.name}` })), dpi: init.dpi }));
        },
      };
      return transport;
    },
    loadAssets: async () => {
      const [core, wasm, ...langs] = await Promise.all([localFile(OCR_MODULES.core), localFile(OCR_MODULES.wasm), ...OCR_MODULES.langs.map((l) => localFile(l.module))]);
      return {
        core: await core.text(),
        wasm: { b64: await wasm.base64() },
        langs: await Promise.all(langs.map(async (f, i) => ({ name: OCR_MODULES.langs[i].name, data: { b64: await f.base64() } }))),
      };
    },
    toBin: (bytes) => ({ b64: toBase64(bytes) }),
  });
}

let client = makeClient();

function resetEngine(message: string) {
  onReply?.({ type: 'error', message });
  client = makeClient();
}

export function prepareOcr(onStep?: (step: OcrStep) => void): Promise<void> {
  return client.prepare(onStep);
}

export function readText(image: Uint8Array, onProgress?: (fraction: number) => void): Promise<string> {
  return client.read(image, onProgress);
}
