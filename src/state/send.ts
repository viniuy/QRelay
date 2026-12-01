import { create } from "zustand";

import {
  BUNDLE_MIME,
  bundleTitle,
  encodeBundle,
  MAX_BUNDLE_FILES,
} from "../core/codec/bundle";
import { type Packed, packAsync } from "../core/codec/pack";
import {
  MAX_FILE_BYTES,
  type PresetId,
  presetById,
} from "../core/transfer/presets";
import {
  type PrepareProgress,
  SenderSession,
} from "../core/transfer/senderSession";
import { type PickedFile, pickFiles } from "../files/files";
import { useSettings } from "./settings";

export const MAX_FILES = MAX_BUNDLE_FILES;

export type PickOutcome = "picked" | "trimmed" | "cancelled" | "error";

export interface SendItem {
  id: string;
  file: PickedFile;
  /** The file as picked, kept while an edit is applied so it can be undone. */
  original: PickedFile | null;
  packed: Packed | null;
}

interface SendState {
  items: SendItem[];
  preset: PresetId;
  session: SenderSession | null;
  error: string | null;
  /** Adds files to the list, up to MAX_FILES in total. */
  pick: () => Promise<PickOutcome>;
  /** Adds a file made inside the app (a scan, an edit). False when it does not fit. */
  addFile: (file: PickedFile) => boolean;
  remove: (id: string) => void;
  setFile: (id: string, file: PickedFile, keepOriginal?: boolean) => void;
  undoEdit: (id: string) => void;
  setPreset: (preset: PresetId) => void;
  prepare: (onProgress?: PrepareProgress) => Promise<SenderSession>;
  endSession: () => void;
  reset: () => void;
}

const mb = (n: number) => (n / (1024 * 1024)).toFixed(1);
let nextId = 1;

export const useSend = create<SendState>((set, get) => {
  const startPacking = (id: string, file: PickedFile) => {
    void packAsync(file.bytes)
      .catch(
        (): Packed => ({
          method: "none",
          bytes: file.bytes,
          rawSize: file.bytes.length,
        }),
      )
      .then((packed) => {
        set((s) => ({
          items: s.items.map((it) =>
            it.id === id && it.file === file ? { ...it, packed } : it,
          ),
        }));
      });
  };

  const replace = (id: string, file: PickedFile, original: PickedFile | null) => {
    set((s) => ({
      items: s.items.map((it) =>
        it.id === id ? { id, file, original, packed: null } : it,
      ),
      session: null,
      error: null,
    }));
    startPacking(id, file);
  };

  return {
    items: [],
    preset: useSettings.getState().preset,
    session: null,
    error: null,

    pick: async () => {
      const have = get().items;
      const room = MAX_FILES - have.length;
      if (room <= 0) {
        set({ error: `${MAX_FILES} files is the most one stream carries. Remove one to add another.` });
        return "error";
      }
      try {
        const result = await pickFiles({ maxBytes: MAX_FILE_BYTES });
        if (result.kind === "cancelled") return "cancelled";
        if (result.kind === "tooLarge") {
          set({
            error: `${result.name} is ${mb(result.size)} MB. QRelay stops at 20 MB; a QR stream would take over an hour.`,
          });
          return "error";
        }
        const picked = result.files;
        if (picked.some((f) => f.bytes.length === 0)) {
          set({
            error:
              picked.length === 1
                ? "That file is empty."
                : "One of those files is empty.",
          });
          return "error";
        }
        const kept = picked.slice(0, room);
        const total =
          have.reduce((n, it) => n + it.file.bytes.length, 0) +
          kept.reduce((n, f) => n + f.bytes.length, 0);
        if (total > MAX_FILE_BYTES) {
          set({
            error: `Together those come to ${mb(total)} MB. QRelay stops at 20 MB per send.`,
          });
          return "error";
        }
        const added: SendItem[] = kept.map((file) => ({
          id: `f${nextId++}`,
          file,
          original: null,
          packed: null,
        }));
        set((s) => ({
          items: [...s.items, ...added],
          session: null,
          error: null,
        }));
        for (const it of added) startPacking(it.id, it.file);
        return kept.length < picked.length ? "trimmed" : "picked";
      } catch (e) {
        set({
          error:
            `That file could not be read. ${e instanceof Error ? e.message : ""}`.trim(),
        });
        return "error";
      }
    },

    addFile: (file) => {
      const have = get().items;
      if (have.length >= MAX_FILES) {
        set({ error: `${MAX_FILES} files is the most one stream carries. Remove one to add another.` });
        return false;
      }
      const total = have.reduce((n, it) => n + it.file.bytes.length, 0) + file.bytes.length;
      if (total > MAX_FILE_BYTES) {
        set({ error: `That comes to ${mb(total)} MB. QRelay stops at 20 MB per send.` });
        return false;
      }
      const item: SendItem = { id: `f${nextId++}`, file, original: null, packed: null };
      set((s) => ({ items: [...s.items, item], session: null, error: null }));
      startPacking(item.id, file);
      return true;
    },

    remove: (id) =>
      set((s) => ({
        items: s.items.filter((it) => it.id !== id),
        session: null,
      })),

    setFile: (id, file, keepOriginal = true) => {
      const it = get().items.find((x) => x.id === id);
      if (!it) return;
      replace(id, file, keepOriginal ? (it.original ?? it.file) : null);
    },

    undoEdit: (id) => {
      const it = get().items.find((x) => x.id === id);
      if (it?.original) replace(id, it.original, null);
    },

    setPreset: (preset) =>
      set((s) => (s.preset === preset ? {} : { preset, session: null })),

    prepare: async (onProgress) => {
      const s = get();
      if (s.session && s.session.preset.id === s.preset) return s.session;
      const items = s.items;
      if (items.length === 0) throw new Error("no file");
      onProgress?.("packing", 0);
      let session: SenderSession;
      if (items.length === 1) {
        const it = items[0];
        const packed = it.packed ?? (await packAsync(it.file.bytes));
        session = await SenderSession.create(
          it.file,
          presetById(get().preset),
          onProgress,
          packed,
        );
      } else {
        const bytes = encodeBundle(
          items.map((it) => ({
            name: it.file.name,
            mime: it.file.mime,
            bytes: it.file.bytes,
          })),
        );
        session = await SenderSession.create(
          {
            bytes,
            mime: BUNDLE_MIME,
            name: bundleTitle(items.map((it) => it.file.name)),
          },
          presetById(get().preset),
          onProgress,
        );
      }
      if (get().items === items) set({ session });
      return session;
    },

    endSession: () => set({ session: null }),

    reset: () =>
      set({
        items: [],
        session: null,
        error: null,
        preset: useSettings.getState().preset,
      }),
  };
});

export function rawBytes(items: readonly SendItem[]): number {
  return items.reduce((n, it) => n + it.file.bytes.length, 0);
}

/** Bytes the stream will carry: each file after packing, or as-is while packing runs. */
export function streamBytes(items: readonly SendItem[]): number {
  return items.reduce(
    (n, it) => n + (it.packed?.bytes.length ?? it.file.bytes.length),
    0,
  );
}

export function isPacking(items: readonly SendItem[]): boolean {
  return items.some((it) => it.packed === null);
}

export function sendTitle(items: readonly SendItem[]): string {
  return items.length === 1 ? items[0].file.name : `${items.length} files`;
}
