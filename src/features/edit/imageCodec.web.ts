import { jpegInfo, type LevelSpec, type RecodedImage } from './imageBytes';

export type { CompressLevel, LevelSpec, RecodedImage } from './imageBytes';
export { IMAGE_LEVELS, PDF_LEVELS } from './imageBytes';

const MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  heic: 'image/heic',
};

// Same contract as the native recoder, done with a canvas. HEIC only decodes
// where the platform has a codec for it; elsewhere this throws and the edit
// screen shows the error.
export async function recodeToJpeg(source: Uint8Array | string, ext: string, spec: LevelSpec): Promise<RecodedImage> {
  const blob =
    typeof source === 'string'
      ? await (await fetch(source)).blob()
      : new Blob([source as Uint8Array<ArrayBuffer>], { type: MIME[ext.toLowerCase()] ?? 'application/octet-stream' });
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw new Error(`this computer cannot decode .${ext} images`);
  }
  const longest = Math.max(bitmap.width, bitmap.height);
  const resized = longest > spec.maxEdge;
  const scale = resized ? spec.maxEdge / longest : 1;
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2D canvas available');
  // JPEG has no alpha; paint white under transparent PNGs instead of black.
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: spec.quality });
  const bytes = new Uint8Array(await out.arrayBuffer());
  const info = jpegInfo(bytes);
  if (info === null) throw new Error('the image codec returned something that is not a JPEG');
  return { bytes, width: info.width, height: info.height, components: info.components, resized };
}
