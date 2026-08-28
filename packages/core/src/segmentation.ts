import { canvasToBlob, readImageData } from './canvas';
import { loadSource } from './ingest';
import { CaricatureError, type LoadedImage, type SegmentationDriver } from './types';

/**
 * Imports an optional peer dependency at runtime. The specifier is a variable so
 * bundlers leave it alone and apps that never call these factories never pay for it.
 */
async function optionalImport(specifier: string): Promise<Record<string, unknown>> {
  try {
    return (await import(/* @vite-ignore */ /* webpackIgnore: true */ specifier)) as Record<string, unknown>;
  } catch (error) {
    throw new CaricatureError(
      'SEGMENTATION_FAILED',
      `This segmentation driver needs "${specifier}". Install it: npm i ${specifier}`,
      error,
    );
  }
}

async function decodeToImageData(source: Blob | string): Promise<ImageData> {
  const loaded = await loadSource(source, {
    validation: { maxSizeBytes: 0, acceptedTypes: [], maxSourceDimension: 0 },
  });
  return readImageData(loaded.canvas);
}

export interface MediaPipeSegmentationOptions {
  /** `.tflite` model. Defaults to Google's hosted selfie segmenter. */
  modelAssetPath?: string;
  /** Folder holding the tasks-vision WASM files. */
  wasmPath?: string;
  /** `GPU` (default) or `CPU`. */
  delegate?: 'GPU' | 'CPU';
  name?: string;
}

/**
 * Pixel-accurate person cutout via MediaPipe Selfie Segmentation.
 *
 * ```bash
 * npm i @mediapipe/tasks-vision       # optional peer dependency
 * ```
 *
 * ```ts
 * engine.setSegmentation(createMediaPipeSegmentation());
 * engine.setBackground('gradient');
 * ```
 *
 * The model and WASM runtime are fetched at first use (~2 MB, cached by the
 * browser). Self-host both by passing `modelAssetPath` / `wasmPath`.
 */
export function createMediaPipeSegmentation(options: MediaPipeSegmentationOptions = {}): SegmentationDriver {
  const {
    modelAssetPath = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
    wasmPath = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm',
    delegate = 'GPU',
    name = 'mediapipe-selfie',
  } = options;

  let segmenter: { segment: (input: unknown) => unknown; close?: () => void } | null = null;

  return {
    name,
    async segment(source: LoadedImage): Promise<Float32Array> {
      if (!segmenter) {
        const vision = await optionalImport('@mediapipe/tasks-vision');
        const FilesetResolver = vision.FilesetResolver as {
          forVisionTasks: (path: string) => Promise<unknown>;
        };
        const ImageSegmenter = vision.ImageSegmenter as {
          createFromOptions: (fileset: unknown, config: unknown) => Promise<typeof segmenter>;
        };
        const fileset = await FilesetResolver.forVisionTasks(wasmPath);
        segmenter = await ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath, delegate },
          runningMode: 'IMAGE',
          outputCategoryMask: true,
          outputConfidenceMasks: true,
        });
      }

      const result = segmenter!.segment(source.canvas as unknown) as {
        confidenceMasks?: Array<{ getAsFloat32Array: () => Float32Array; close?: () => void }>;
        categoryMask?: { getAsUint8Array: () => Uint8Array; close?: () => void };
        close?: () => void;
      };

      let mask: Float32Array;
      const confidence = result.confidenceMasks?.[result.confidenceMasks.length - 1];
      if (confidence) {
        mask = Float32Array.from(confidence.getAsFloat32Array());
      } else if (result.categoryMask) {
        const categories = result.categoryMask.getAsUint8Array();
        mask = new Float32Array(categories.length);
        for (let i = 0; i < categories.length; i += 1) mask[i] = categories[i] > 0 ? 1 : 0;
      } else {
        throw new CaricatureError('SEGMENTATION_FAILED', 'MediaPipe returned no mask.');
      }

      result.confidenceMasks?.forEach((m) => m.close?.());
      result.categoryMask?.close?.();
      result.close?.();
      return mask;
    },
  };
}

/**
 * Person cutout via `@imgly/background-removal` (runs a local ONNX model).
 *
 * ```bash
 * npm i @imgly/background-removal     # optional peer dependency
 * ```
 */
export function createImglySegmentation(options: { name?: string; config?: unknown } = {}): SegmentationDriver {
  const { name = 'imgly-background-removal', config } = options;

  return {
    name,
    async segment(source: LoadedImage): Promise<ImageData> {
      const mod = await optionalImport('@imgly/background-removal');
      const removeBackground = mod.removeBackground as (input: Blob, config?: unknown) => Promise<Blob>;
      const input = await canvasToBlob(source.canvas, 'png');
      const cutout = await removeBackground(input, config);
      // The returned PNG carries the matte in its alpha channel.
      return decodeToImageData(cutout);
    },
  };
}

export interface RemoteSegmentationOptions {
  url: string;
  name?: string;
  method?: string;
  fieldName?: string;
  headers?: Record<string, string> | (() => Record<string, string> | Promise<Record<string, string>>);
}

/**
 * Delegates the cutout to your own endpoint. It receives the image as multipart
 * form data and should answer with a mask image — either a PNG whose alpha is
 * the matte, or a grayscale image where white is the subject.
 */
export function createRemoteSegmentation(options: RemoteSegmentationOptions): SegmentationDriver {
  const { url, name = 'remote-segmentation', method = 'POST', fieldName = 'image' } = options;

  return {
    name,
    async segment(source: LoadedImage, signal?: AbortSignal): Promise<ImageData> {
      const headers = typeof options.headers === 'function' ? await options.headers() : { ...(options.headers ?? {}) };
      const form = new FormData();
      form.append(fieldName, await canvasToBlob(source.canvas, 'png'), source.fileName ?? 'source.png');

      const response = await fetch(url, { method, headers, body: form, signal });
      if (!response.ok) {
        throw new CaricatureError('SEGMENTATION_FAILED', `Segmentation endpoint answered HTTP ${response.status}.`);
      }
      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        const body = (await response.json()) as Record<string, unknown>;
        const value = body.mask ?? body.image ?? body.output ?? body.url;
        if (typeof value !== 'string') {
          throw new CaricatureError('SEGMENTATION_FAILED', 'Segmentation response contained no mask field.');
        }
        return decodeToImageData(value);
      }
      return decodeToImageData(await response.blob());
    },
  };
}

/** Wraps any async function as a segmentation driver. */
export function createCustomSegmentation(
  name: string,
  segment: (source: LoadedImage, signal?: AbortSignal) => Promise<Float32Array | ImageData>,
): SegmentationDriver {
  return { name, segment };
}
