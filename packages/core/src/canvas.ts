import { CaricatureError, type ExportFormat } from './types';

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
export type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const MIME: Record<ExportFormat, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export function mimeFor(format: ExportFormat): string {
  return MIME[format] ?? MIME.png;
}

export function extensionFor(format: ExportFormat): string {
  return format === 'jpeg' ? 'jpg' : format;
}

export function isBrowser(): boolean {
  return typeof document !== 'undefined';
}

/** Creates a canvas, transparently falling back to `OffscreenCanvas` (workers). */
export function createCanvas(width: number, height: number): AnyCanvas {
  if (isBrowser()) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    return canvas;
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  }
  throw new CaricatureError('CANVAS_UNAVAILABLE', 'No canvas implementation available in this environment.');
}

export function get2d(canvas: AnyCanvas, willReadFrequently = true): AnyCtx {
  const ctx = (canvas as HTMLCanvasElement).getContext('2d', { willReadFrequently }) as AnyCtx | null;
  if (!ctx) throw new CaricatureError('CANVAS_UNAVAILABLE', 'Could not acquire a 2D canvas context.');
  return ctx;
}

export function cloneCanvas(source: AnyCanvas): AnyCanvas {
  const out = createCanvas(source.width, source.height);
  get2d(out).drawImage(source as CanvasImageSource, 0, 0);
  return out;
}

export function readImageData(canvas: AnyCanvas): ImageData {
  return get2d(canvas).getImageData(0, 0, canvas.width, canvas.height);
}

export function writeImageData(canvas: AnyCanvas, data: ImageData): AnyCanvas {
  canvas.width = data.width;
  canvas.height = data.height;
  get2d(canvas).putImageData(data, 0, 0);
  return canvas;
}

export function canvasFromImageData(data: ImageData): AnyCanvas {
  return writeImageData(createCanvas(data.width, data.height), data);
}

/** Encodes a canvas to a Blob across both canvas flavours. */
export async function canvasToBlob(canvas: AnyCanvas, format: ExportFormat, quality = 0.92): Promise<Blob> {
  const type = mimeFor(format);
  if (typeof (canvas as OffscreenCanvas).convertToBlob === 'function') {
    return (canvas as OffscreenCanvas).convertToBlob({ type, quality });
  }
  return new Promise<Blob>((resolve, reject) => {
    (canvas as HTMLCanvasElement).toBlob(
      (blob) => (blob ? resolve(blob) : reject(new CaricatureError('EXPORT_FAILED', 'Canvas encoding returned no data.'))),
      type,
      quality,
    );
  });
}

export async function canvasToDataUrl(canvas: AnyCanvas, format: ExportFormat, quality = 0.92): Promise<string> {
  if (typeof (canvas as HTMLCanvasElement).toDataURL === 'function') {
    return (canvas as HTMLCanvasElement).toDataURL(mimeFor(format), quality);
  }
  const blob = await canvasToBlob(canvas, format, quality);
  return blobToDataUrl(blob);
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader === 'undefined') {
    return blob.arrayBuffer().then((buf) => {
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
      const base64 = encodeBase64(binary);
      return `data:${blob.type || 'application/octet-stream'};base64,${base64}`;
    });
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new CaricatureError('EXPORT_FAILED', 'Could not read blob as data URL.'));
    reader.readAsDataURL(blob);
  });
}

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** `btoa` with a dependency-free fallback for non-browser runtimes. */
function encodeBase64(binary: string): string {
  if (typeof btoa !== 'undefined') return btoa(binary);
  let out = '';
  for (let i = 0; i < binary.length; i += 3) {
    const c1 = binary.charCodeAt(i);
    const c2 = binary.charCodeAt(i + 1);
    const c3 = binary.charCodeAt(i + 2);
    out += B64_ALPHABET[c1 >> 2];
    out += B64_ALPHABET[((c1 & 3) << 4) | (Number.isNaN(c2) ? 0 : c2 >> 4)];
    out += Number.isNaN(c2) ? '=' : B64_ALPHABET[((c2 & 15) << 2) | (Number.isNaN(c3) ? 0 : c3 >> 6)];
    out += Number.isNaN(c3) ? '=' : B64_ALPHABET[c3 & 63];
  }
  return out;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, body] = dataUrl.split(',');
  const mime = /:(.*?);/.exec(header)?.[1] ?? 'image/png';
  const binary = header.includes('base64') ? atob(body) : decodeURIComponent(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Downscales so that the longest edge is at most `maxDimension`. */
export function fitDimensions(width: number, height: number, maxDimension: number): { width: number; height: number } {
  if (!maxDimension || maxDimension <= 0) return { width, height };
  const longest = Math.max(width, height);
  if (longest <= maxDimension) return { width, height };
  const scale = maxDimension / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Resamples a canvas to an exact size with high-quality smoothing.
 * Used by supersampling to average the oversized render back down, which is
 * what turns hard stroke edges into anti-aliased ones.
 */
export function resampleCanvas(source: AnyCanvas, width: number, height: number): AnyCanvas {
  const target = createCanvas(width, height);
  const ctx = get2d(target, false);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source as CanvasImageSource, 0, 0, width, height);
  return target;
}
