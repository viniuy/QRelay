/** Binary data on its way to the worker: an ArrayBuffer, or base64 across the WebView bridge. */
export type Bin = ArrayBuffer | { b64: string };

export interface OcrAssets {
  core: string;
  wasm: Bin;
  langs: { name: string; data: Bin }[];
}

export type WorkerReply =
  | { type: 'ready' }
  | { type: 'progress'; id: number; value: number }
  | { type: 'result'; id: number; tsv: string }
  | { type: 'error'; id?: number; message: string };

export interface OcrTransport {
  /** Sends a message (with any Bin values as they are) to the worker. */
  post: (message: Record<string, unknown>) => void;
}

export interface OcrPlatform {
  connect: (onReply: (reply: WorkerReply) => void) => Promise<OcrTransport>;
  loadAssets: () => Promise<OcrAssets>;
  toBin: (bytes: Uint8Array) => Bin;
}

export type OcrStep = 'loading' | 'starting';

export interface OcrClient {
  /** Loads the engine and language data once; later calls return at once. */
  prepare: (onStep?: (step: OcrStep) => void) => Promise<void>;
  /** Reads one picture (PNG or JPEG bytes) and returns Tesseract's TSV. */
  read: (image: Uint8Array, onProgress?: (fraction: number) => void) => Promise<string>;
}

export function createOcrClient(platform: OcrPlatform): OcrClient {
  let transport: OcrTransport | null = null;
  let preparing: Promise<void> | null = null;
  let ready: { resolve: () => void; reject: (e: Error) => void } | null = null;
  let nextId = 1;
  const jobs = new Map<number, { resolve: (tsv: string) => void; reject: (e: Error) => void; onProgress?: (f: number) => void }>();

  const onReply = (r: WorkerReply) => {
    if (r.type === 'ready') {
      ready?.resolve();
      ready = null;
    } else if (r.type === 'progress') {
      jobs.get(r.id)?.onProgress?.(r.value);
    } else if (r.type === 'result') {
      jobs.get(r.id)?.resolve(r.tsv);
      jobs.delete(r.id);
    } else if (r.type === 'error') {
      const err = new Error(r.message);
      if (r.id !== undefined && jobs.has(r.id)) {
        jobs.get(r.id)!.reject(err);
        jobs.delete(r.id);
      } else if (ready) {
        ready.reject(err);
        ready = null;
      } else {
        for (const j of jobs.values()) j.reject(err);
        jobs.clear();
      }
    }
  };

  const prepare = (onStep?: (step: OcrStep) => void) => {
    preparing ??= (async () => {
      onStep?.('loading');
      const [t, assets] = await Promise.all([platform.connect(onReply), platform.loadAssets()]);
      transport = t;
      onStep?.('starting');
      await new Promise<void>((resolve, reject) => {
        ready = { resolve, reject };
        t.post({ type: 'init', core: assets.core, wasm: assets.wasm, langs: assets.langs, dpi: 200 });
      });
    })().catch((e: unknown) => {
      preparing = null;
      transport = null;
      throw e instanceof Error ? e : new Error(String(e));
    });
    return preparing;
  };

  const read = async (image: Uint8Array, onProgress?: (fraction: number) => void) => {
    await prepare();
    const id = nextId++;
    return new Promise<string>((resolve, reject) => {
      jobs.set(id, { resolve, reject, onProgress });
      transport!.post({ type: 'recognize', id, image: platform.toBin(image) });
    });
  };

  return { prepare, read };
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 without btoa, for bytes headed across the WebView bridge. */
export function toBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  const CHUNK = 3 * 4096;
  for (let start = 0; start < bytes.length; start += CHUNK) {
    const end = Math.min(bytes.length, start + CHUNK);
    let s = '';
    let i = start;
    for (; i + 2 < end; i += 3) {
      const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
      s += B64[n >> 18] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
    }
    if (i < end) {
      const n = (bytes[i] << 16) | ((i + 1 < end ? bytes[i + 1] : 0) << 8);
      s += B64[n >> 18] + B64[(n >> 12) & 63] + (i + 1 < end ? B64[(n >> 6) & 63] : '=') + '=';
    }
    parts.push(s);
  }
  return parts.join('');
}
