export type PresetId = 'reliable' | 'balanced' | 'fast';

export interface Preset {
  id: PresetId;
  label: string;
  blockSize: number;
  fps: number;
  qrVersion: number;
  when: string;
  /** One-line summary for people who have never heard of a QR stream. */
  summary: string;
  /** When to pick it, and what to do if it goes wrong. */
  advice: string;
}

export const PRESETS: readonly Preset[] = [
  { id: 'reliable', label: 'Reliable', blockSize: 300, fps: 8, qrVersion: 13, when: 'Older cameras, cracked screens, low light',
    summary: 'Slowest, but the hardest to break.',
    advice: 'Bigger, simpler codes, 8 a second. Pick this if the receiving phone is old, its camera is scratched, the room is dim, or Balanced kept getting stuck.' },
  { id: 'balanced', label: 'Balanced', blockSize: 500, fps: 10, qrVersion: 18, when: 'Any phone from 2019 on',
    summary: 'The safe default. Start here.',
    advice: 'Works on most phones from the last five years. If the receiver’s squares stop filling for more than a few seconds, switch to Reliable and start again.' },
  { id: 'fast', label: 'Fast', blockSize: 900, fps: 12, qrVersion: 25, when: 'Recent phones, steady hands, 20 cm',
    summary: 'About twice as quick as Balanced, and fussier.',
    advice: 'Denser codes, 12 a second. Both phones need good cameras, a bright room and steady hands about 20 cm apart. A phone stand helps. If it stalls, drop to Balanced.' },
];

/** Bytes per second the stream carries at this preset. */
export function bytesPerSecond(preset: Preset): number {
  return preset.blockSize * preset.fps;
}

export function presetById(id: PresetId): Preset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[1];
}

export function blocksFor(fileSize: number, preset: Preset): number {
  return Math.max(1, Math.ceil((fileSize + 16) / preset.blockSize));
}

export function estimateSeconds(fileSize: number, preset: Preset, keySeconds = 3): number {
  return keySeconds + (blocksFor(fileSize, preset) * 1.05) / preset.fps + 0.4;
}

export const WARN_ABOVE_BYTES = 1024 * 1024;

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
