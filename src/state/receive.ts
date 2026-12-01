import { create } from 'zustand';

import { BUNDLE_MIME, bundleNames, decodeBundle } from '../core/codec/bundle';
import { sessionLabel } from '../core/codec/framing';
import { VerificationError } from '../core/crypto/sessionCrypto';
import { ReceiverSession } from '../core/transfer/receiverSession';
import { saveBytes, type SavedFile } from '../files/files';
import { useHistory } from './history';

export interface ReceivedFile {
  name: string;
  mime: string;
  bytes: Uint8Array;
  saved: SavedFile;
}

export type ReceivePhase = 'searching' | 'keyLocked' | 'receiving' | 'verifying' | 'done' | 'failed';

interface ReceiveState {
  phase: ReceivePhase;
  name: string | null;
  mime: string | null;
  size: number | null;
  label: string | null;
  /** Names announced by the key frame, shown before the receiver accepts. */
  incoming: string[];
  /** Nothing past the key is read until the receiver says yes. */
  accepted: boolean;
  blockCount: number;
  blockSize: number;
  solved: number;
  pending: number;
  frames: number;
  duplicates: number;
  decodeFps: number;
  otherSessionSeen: boolean;
  needKeySeen: boolean;
  startedAt: number;
  dataStartedAt: number | null;
  finishedAt: number | null;
  files: ReceivedFile[];
  error: string | null;
  solvedMap: Uint8Array;
  reset: () => void;
  accept: () => void;
  feed: (raw: string) => void;
}

let session = new ReceiverSession();
let decodeTimes: number[] = [];
let finishing = false;
let lastPublish = 0;
let publishTimer: ReturnType<typeof setTimeout> | null = null;

const initial = () => ({
  phase: 'searching' as ReceivePhase,
  name: null,
  mime: null,
  size: null,
  label: null,
  incoming: [] as string[],
  accepted: false,
  blockCount: 0,
  blockSize: 0,
  solved: 0,
  pending: 0,
  frames: 0,
  duplicates: 0,
  decodeFps: 0,
  otherSessionSeen: false,
  needKeySeen: false,
  startedAt: Date.now(),
  dataStartedAt: null,
  finishedAt: null,
  files: [] as ReceivedFile[],
  error: null,
  solvedMap: new Uint8Array(0),
});

export const useReceive = create<ReceiveState>((set, get) => ({
  ...initial(),

  reset: () => {
    session = new ReceiverSession();
    decodeTimes = [];
    finishing = false;
    lastPublish = 0;
    if (publishTimer) clearTimeout(publishTimer);
    publishTimer = null;
    set(initial());
  },

  accept: () => set({ accepted: true }),

  feed: (raw) => {
    const s = get();
    if (s.phase === 'verifying' || s.phase === 'done' || s.phase === 'failed') return;
    if (session.hasKey && !s.accepted) return;
    const event = session.feed(raw);
    const now = Date.now();

    switch (event) {
      case 'ignored':
        return;
      case 'needKey':
        if (!s.needKeySeen) set({ needKeySeen: true });
        return;
      case 'otherSession':
        if (!s.otherSessionSeen) set({ otherSessionSeen: true });
        return;
      case 'keyLocked': {
        const key = session.key!;
        set({
          phase: 'keyLocked',
          name: key.name,
          mime: key.mime,
          size: key.rawSize,
          label: sessionLabel(key.sessionId),
          incoming: key.mime === BUNDLE_MIME ? bundleNames(key.name) : [key.name],
          blockCount: key.blockCount,
          blockSize: key.blockSize,
          solvedMap: new Uint8Array(key.blockCount),
          needKeySeen: false,
        });
        return;
      }
      case 'duplicate':
      case 'frame':
      case 'complete': {
        decodeTimes.push(now);
        while (decodeTimes.length > 0 && now - decodeTimes[0] > 1000) decodeTimes.shift();
        const publish = () =>
          set((prev) => ({
            phase: event === 'complete' ? 'verifying' : 'receiving',
            solved: session.solvedCount,
            pending: session.pendingCount,
            frames: session.framesSeen,
            duplicates: session.duplicates,
            decodeFps: decodeTimes.length,
            dataStartedAt: prev.dataStartedAt ?? now,
            solvedMap: prev.solved === session.solvedCount ? prev.solvedMap : session.solvedMap(),
          }));
        if (event === 'complete' || now - lastPublish > 90) {
          lastPublish = now;
          if (publishTimer) clearTimeout(publishTimer);
          publishTimer = null;
          publish();
        } else if (!publishTimer) {
          publishTimer = setTimeout(() => {
            publishTimer = null;
            lastPublish = Date.now();
            publish();
          }, 100);
        }
        if (event === 'complete') void finish(set);
        return;
      }
    }
  },
}));

async function finish(set: (partial: Partial<ReceiveState>) => void): Promise<void> {
  if (finishing) return;
  finishing = true;
  const key = session.key!;
  try {
    await new Promise((r) => setTimeout(r, 30));
    const bytes = await session.finish();
    let parts: { name: string; mime: string; bytes: Uint8Array }[];
    if (key.mime === BUNDLE_MIME) {
      try {
        parts = decodeBundle(bytes);
      } catch (e) {
        throw new VerificationError(e instanceof Error ? e.message : String(e));
      }
    } else {
      parts = [{ name: key.name, mime: key.mime, bytes }];
    }
    const files = parts.map((p) => ({ ...p, saved: saveBytes(p.bytes, p.name, 'received') }));
    const finishedAt = Date.now();
    set({ phase: 'done', files, finishedAt });
    const st = useReceive.getState();
    for (const f of files) {
      useHistory.getState().add({
        name: f.saved.name,
        size: f.bytes.length,
        direction: 'received',
        at: finishedAt,
        uri: f.saved.uri,
        mime: f.mime,
        seconds: (finishedAt - st.startedAt) / 1000,
      });
    }
  } catch (e) {
    const verification = e instanceof VerificationError;
    set({
      phase: 'failed',
      finishedAt: Date.now(),
      error: verification
        ? 'The file did not verify. Nothing was saved. Ask the sender to start again, and try the Reliable preset.'
        : `Could not save the file. ${e instanceof Error ? e.message : ''}`.trim(),
    });
  }
}

export function etaSeconds(s: ReceiveState, now: number): number | null {
  const recovered = Math.min(s.blockCount, s.solved + s.pending);
  if (s.dataStartedAt === null || recovered < 2) return null;
  const secs = (now - s.dataStartedAt) / 1000;
  if (secs < 0.5) return null;
  const rate = recovered / secs;
  return Math.ceil((s.blockCount - recovered) / rate);
}

export function goodputBytesPerSecond(s: ReceiveState, now: number): number {
  const recovered = Math.min(s.blockCount, s.solved + s.pending);
  if (s.dataStartedAt === null || recovered === 0) return 0;
  const secs = ((s.finishedAt ?? now) - s.dataStartedAt) / 1000;
  if (secs < 0.3) return 0;
  return (recovered * s.blockSize) / secs;
}

export function repairFraction(s: ReceiveState): number {
  const holes = s.blockCount - s.solved;
  return holes <= 0 ? 0 : Math.min(1, s.pending / holes);
}
