import { createCanvas, fitDimensions, get2d, isBrowser, dataUrlToBlob } from './canvas';
import { resolveValidation, validateBlob, validateDimensions } from './validation';
import {
  CaricatureError,
  type ImageSource,
  type LoadedImage,
  type ValidationOptions,
  type ValidationOptionsInput,
} from './types';

function isBlobLike(value: unknown): value is Blob {
  return typeof Blob !== 'undefined' && value instanceof Blob;
}

function isImageData(value: unknown): value is ImageData {
  return typeof ImageData !== 'undefined' && value instanceof ImageData;
}

function isImageBitmap(value: unknown): value is ImageBitmap {
  return typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap;
}

function isCanvasElement(value: unknown): value is HTMLCanvasElement {
  return isBrowser() && typeof HTMLCanvasElement !== 'undefined' && value instanceof HTMLCanvasElement;
}

function isImageElement(value: unknown): value is HTMLImageElement {
  return isBrowser() && typeof HTMLImageElement !== 'undefined' && value instanceof HTMLImageElement;
}

/** Decodes a Blob into a drawable bitmap, with an `<img>` fallback for older browsers. */
async function decodeBlob(blob: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch (error) {
      if (!isBrowser()) {
        throw new CaricatureError('DECODE_FAILED', 'Could not decode the supplied image data.', error);
      }
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    return await loadImageElement(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = (event) =>
      reject(new CaricatureError('DECODE_FAILED', `Could not load the image at "${url}".`, event));
    img.src = url;
  });
}

async function fetchAsBlob(url: string): Promise<Blob> {
  const response = await fetch(url, { mode: 'cors' });
  if (!response.ok) {
    throw new CaricatureError('DECODE_FAILED', `Fetching "${url}" failed with HTTP ${response.status}.`);
  }
  return response.blob();
}

/**
 * Normalizes any supported source into a canvas of bounded size.
 * Validation (size / MIME / dimensions) runs before decoding whenever possible.
 */
export async function loadSource(
  source: ImageSource,
  options?: { validation?: ValidationOptionsInput; maxDimension?: number },
): Promise<LoadedImage> {
  const validation: ValidationOptions = resolveValidation(options?.validation);
  const maxDimension = options?.maxDimension ?? 0;

  let fileName: string | undefined;
  let mimeType: string | undefined;
  let size: number | undefined;
  let drawable: CanvasImageSource & { width: number; height: number };

  if (source == null) {
    throw new CaricatureError('INVALID_SOURCE', 'No image source was provided.');
  }

  if (isImageData(source)) {
    const canvas = createCanvas(source.width, source.height);
    get2d(canvas).putImageData(source, 0, 0);
    drawable = canvas as unknown as CanvasImageSource & { width: number; height: number };
  } else if (isCanvasElement(source) || isImageBitmap(source)) {
    drawable = source as CanvasImageSource & { width: number; height: number };
  } else if (isImageElement(source)) {
    if (!source.complete || source.naturalWidth === 0) {
      await loadImageElement(source.src);
    }
    drawable = Object.assign(source, {
      width: source.naturalWidth || source.width,
      height: source.naturalHeight || source.height,
    });
  } else if (isBlobLike(source)) {
    const file = source as File;
    fileName = typeof file.name === 'string' ? file.name : undefined;
    mimeType = source.type || undefined;
    size = source.size;
    validateBlob(source, validation, fileName);
    drawable = await decodeBlob(source);
  } else if (typeof source === 'string') {
    const trimmed = source.trim();
    if (!trimmed) throw new CaricatureError('INVALID_SOURCE', 'The supplied image string is empty.');
    const blob = trimmed.startsWith('data:') ? dataUrlToBlob(trimmed) : await fetchAsBlob(trimmed);
    mimeType = blob.type || undefined;
    size = blob.size;
    fileName = trimmed.startsWith('data:') ? undefined : trimmed.split('/').pop()?.split('?')[0];
    validateBlob(blob, validation, fileName);
    drawable = await decodeBlob(blob);
  } else {
    throw new CaricatureError('INVALID_SOURCE', 'Unsupported image source type.');
  }

  const sourceWidth = drawable.width;
  const sourceHeight = drawable.height;
  if (!sourceWidth || !sourceHeight) {
    throw new CaricatureError('DECODE_FAILED', 'Decoded image has no dimensions.');
  }
  validateDimensions(sourceWidth, sourceHeight, validation);

  const { width, height } = fitDimensions(sourceWidth, sourceHeight, maxDimension);
  const canvas = createCanvas(width, height);
  const ctx = get2d(canvas);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(drawable, 0, 0, width, height);

  if (isImageBitmap(drawable)) drawable.close();

  return { canvas, width, height, fileName, mimeType, size };
}
