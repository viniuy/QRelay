import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type HistoryDirection = "sent" | "received" | "edited" | "scanned";

export interface HistoryEntry {
  id: string;
  name: string;
  size: number;
  direction: HistoryDirection;
  at: number;
  uri?: string;
  mime?: string;
  seconds?: number;
}

interface HistoryState {
  entries: HistoryEntry[];
  add: (entry: Omit<HistoryEntry, "id">) => void;
  remove: (id: string) => void;
}

export const useHistory = create<HistoryState>()(
  persist(
    (set) => ({
      entries: [],
      add: (entry) =>
        set((s) => ({
          entries: [
            {
              ...entry,
              id: `${entry.at}-${Math.random().toString(36).slice(2, 8)}`,
            },
            ...s.entries,
          ].slice(0, 200),
        })),
      remove: (id) =>
        set((s) => ({ entries: s.entries.filter((e) => e.id !== id) })),
    }),
    { name: "qrelay.history", storage: createJSONStorage(() => AsyncStorage) },
  ),
);

export type HistoryGroup = "week" | "months" | "longAgo";

export const GROUP_LABELS: Record<HistoryGroup, string> = {
  week: "Last 7 days",
  months: "Past months",
  longAgo: "A long time ago",
};

const DAY = 86_400_000;

/** Last 7 days, then up to six months back, then everything older. */
export function groupOf(at: number, now: number): HistoryGroup {
  const age = now - at;
  if (age < 7 * DAY) return "week";
  if (age < 182 * DAY) return "months";
  return "longAgo";
}

export function groupHistory(
  entries: readonly HistoryEntry[],
  now: number,
): { group: HistoryGroup; entries: HistoryEntry[] }[] {
  const order: HistoryGroup[] = ["week", "months", "longAgo"];
  const buckets = new Map<HistoryGroup, HistoryEntry[]>();
  for (const e of [...entries].sort((a, b) => b.at - a.at)) {
    const g = groupOf(e.at, now);
    const list = buckets.get(g) ?? [];
    list.push(e);
    buckets.set(g, list);
  }
  return order
    .filter((g) => buckets.has(g))
    .map((g) => ({ group: g, entries: buckets.get(g)! }));
}

// ---- Sorting and filtering for the Recent list ----

export type FileKind = "pdf" | "word" | "image" | "excel" | "powerpoint" | "other";
export type KindFilter = "all" | Exclude<FileKind, "other">;
export type HistorySort = "date" | "name" | "size";

export const KIND_LABELS: Record<KindFilter, string> = {
  all: "All files",
  pdf: "PDF",
  word: "Word",
  image: "Image",
  excel: "Excel",
  powerpoint: "PowerPoint",
};

export const SORT_LABELS: Record<HistorySort, string> = {
  date: "Newest",
  name: "A–Z",
  size: "Largest",
};

const KIND_BY_EXT: Record<string, FileKind> = {
  pdf: "pdf",
  doc: "word",
  docx: "word",
  odt: "word",
  rtf: "word",
  xls: "excel",
  xlsx: "excel",
  ods: "excel",
  csv: "excel",
  ppt: "powerpoint",
  pptx: "powerpoint",
  odp: "powerpoint",
  png: "image",
  jpg: "image",
  jpeg: "image",
  heic: "image",
  heif: "image",
  webp: "image",
  gif: "image",
  bmp: "image",
};

/** By extension first (always there), then by mime (older entries may lack it). */
export function kindOf(entry: Pick<HistoryEntry, "name" | "mime">): FileKind {
  const dot = entry.name.lastIndexOf(".");
  const ext = dot < 0 ? "" : entry.name.slice(dot + 1).toLowerCase();
  const byExt = KIND_BY_EXT[ext];
  if (byExt) return byExt;
  const m = entry.mime ?? "";
  if (m === "application/pdf") return "pdf";
  if (m.startsWith("image/")) return "image";
  if (m.includes("wordprocessing") || m === "application/msword") return "word";
  if (m.includes("spreadsheet") || m.includes("ms-excel") || m === "text/csv") return "excel";
  if (m.includes("presentation") || m.includes("ms-powerpoint")) return "powerpoint";
  return "other";
}

export function filterHistory(
  entries: readonly HistoryEntry[],
  kind: KindFilter,
): HistoryEntry[] {
  return kind === "all" ? [...entries] : entries.filter((e) => kindOf(e) === kind);
}

export function sortHistory(
  entries: readonly HistoryEntry[],
  by: HistorySort,
): HistoryEntry[] {
  const out = [...entries];
  if (by === "name")
    out.sort(
      (a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }) ||
        b.at - a.at,
    );
  else if (by === "size") out.sort((a, b) => b.size - a.size || b.at - a.at);
  else out.sort((a, b) => b.at - a.at);
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "26 Nov 2026, 14:05" in the phone's own time zone. */
export function fullDate(at: number): string {
  const d = new Date(at);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}
