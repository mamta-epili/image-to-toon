import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CaricatureEngine,
  type AIDriver,
  type AnyCanvas,
  type CaricatureConfig,
  type CaricatureConfigInput,
  type CaricatureError,
  type CaricatureMode,
  type CaricaturePayload,
  type CaricatureResult,
  type CaricatureState,
  type CaricatureStatus,
  type DownloadOptions,
  type ExportOptions,
  type FormDataOptions,
  type ImageSource,
  type ValidationOptionsInput,
  type CaricatureStyle,
  type BackgroundType,
  type PresetName,
  type SegmentationDriver,
} from '@code_with_me/image-to-toon-core';

export interface UseCaricatureOptions {
  config?: CaricatureConfigInput;
  validation?: ValidationOptionsInput;
  driver?: AIDriver | null;
  /** Subject matte provider used by background replacement. */
  segmentation?: SegmentationDriver | null;
  /** Re-run automatically whenever the config changes and a source is loaded. */
  autoProcess?: boolean;
  /** Debounce for `autoProcess`, in ms. Default 250. */
  debounceMs?: number;
  onComplete?: (result: CaricatureResult) => void;
  onError?: (error: CaricatureError) => void;
}

export interface UseCaricatureReturn {
  /** The underlying engine — every core API is reachable from here. */
  engine: CaricatureEngine;
  status: CaricatureStatus;
  isProcessing: boolean;
  progress: number;
  error: CaricatureError | null;
  result: CaricatureResult | null;
  config: CaricatureConfig;
  mode: CaricatureMode;
  style: CaricatureStyle;
  /** Object URL of the original image (revoked automatically). */
  sourceUrl: string | null;
  /** Object URL of the processed image (revoked automatically). */
  resultUrl: string | null;
  hasSource: boolean;

  load: (source: ImageSource) => Promise<void>;
  process: (source?: ImageSource) => Promise<CaricatureResult | null>;
  reset: (options?: { keepSource?: boolean; keepConfig?: boolean }) => void;
  cancel: () => void;
  setMode: (mode: CaricatureMode) => void;
  /** Switch the rendering algorithm: `cartoon`, `comic`, `painting` or `sketch`. */
  setStyle: (style: CaricatureStyle) => void;
  /** Replace everything outside the subject. */
  setBackground: (background: BackgroundType, options?: CaricatureConfigInput) => void;
  /** Apply a tuned preset (`cartoon`, `comic`, `painting`, `sketch`, `pencil`, `marker`, `portrait`). */
  applyPreset: (name: PresetName) => void;
  updateConfig: (partial: CaricatureConfigInput) => void;
  resetConfig: () => void;
  setDriver: (driver: AIDriver | null) => void;
  setSegmentation: (segmentation: SegmentationDriver | null) => void;

  downloadImage: (options?: DownloadOptions) => Promise<Blob>;
  getBlob: (options?: ExportOptions) => Promise<Blob>;
  getBase64: (options?: ExportOptions) => Promise<string>;
  getCanvasElement: () => AnyCanvas;
  toFormData: (options?: FormDataOptions) => Promise<FormData>;
  toJSON: (options?: ExportOptions & { fileName?: string }) => Promise<CaricaturePayload>;
}

/**
 * React binding for the caricature engine.
 *
 * ```tsx
 * const toon = useCaricature({ config: { mode: 'grayscale' }, autoProcess: true });
 * <input type="file" onChange={(e) => e.target.files?.[0] && toon.process(e.target.files[0])} />
 * ```
 */
export function useCaricature(options: UseCaricatureOptions = {}): UseCaricatureReturn {
  const { autoProcess = false, debounceMs = 250, onComplete, onError } = options;

  const engineRef = useRef<CaricatureEngine | null>(null);
  if (engineRef.current === null) {
    engineRef.current = new CaricatureEngine({
      config: options.config,
      validation: options.validation,
      driver: options.driver ?? null,
      segmentation: options.segmentation ?? null,
    });
  }
  const engine = engineRef.current;

  const [state, setState] = useState<CaricatureState>(() => engine.getState());
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);

  const callbacks = useRef({ onComplete, onError });
  callbacks.current = { onComplete, onError };

  useEffect(() => engine.subscribe(setState), [engine]);

  useEffect(() => {
    const offComplete = engine.on('complete', ({ result }) => callbacks.current.onComplete?.(result));
    const offError = engine.on('error', ({ error }) => callbacks.current.onError?.(error));
    return () => {
      offComplete();
      offError();
    };
  }, [engine]);

  useEffect(() => () => engine.destroy(), [engine]);

  // Preview URLs, revoked on every swap and on unmount.
  useEffect(() => {
    let revoked = false;
    let url: string | null = null;
    const canvas = state.source?.canvas ?? null;
    if (canvas) {
      canvasToUrl(canvas).then((next) => {
        if (revoked) {
          URL.revokeObjectURL(next);
          return;
        }
        url = next;
        setSourceUrl(next);
      });
    } else {
      setSourceUrl(null);
    }
    return () => {
      revoked = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [state.source]);

  useEffect(() => {
    let revoked = false;
    let url: string | null = null;
    const canvas = state.result?.canvas ?? null;
    if (canvas) {
      canvasToUrl(canvas).then((next) => {
        if (revoked) {
          URL.revokeObjectURL(next);
          return;
        }
        url = next;
        setResultUrl(next);
      });
    } else {
      setResultUrl(null);
    }
    return () => {
      revoked = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [state.result]);

  const swallow = useCallback(async <T,>(run: () => Promise<T>): Promise<T | null> => {
    try {
      return await run();
    } catch {
      // The error already lives in engine state and fired `onError`.
      return null;
    }
  }, []);

  const load = useCallback(
    async (source: ImageSource) => {
      await swallow(() => engine.load(source));
    },
    [engine, swallow],
  );

  const process = useCallback(
    (source?: ImageSource) => swallow(() => engine.process(source)),
    [engine, swallow],
  );

  const updateConfig = useCallback((partial: CaricatureConfigInput) => engine.updateConfig(partial), [engine]);
  const setMode = useCallback((mode: CaricatureMode) => void engine.setMode(mode), [engine]);
  const setStyle = useCallback((style: CaricatureStyle) => void engine.setStyle(style), [engine]);
  const setBackground = useCallback(
    (background: BackgroundType, opts?: CaricatureConfigInput) => void engine.setBackground(background, opts),
    [engine],
  );
  const applyPreset = useCallback((name: PresetName) => void engine.applyPreset(name), [engine]);
  const setSegmentation = useCallback(
    (segmentation: SegmentationDriver | null) => engine.setSegmentation(segmentation),
    [engine],
  );
  const resetConfig = useCallback(() => void engine.resetConfig(), [engine]);
  const reset = useCallback((opts?: { keepSource?: boolean; keepConfig?: boolean }) => engine.reset(opts), [engine]);
  const cancel = useCallback(() => engine.cancel(), [engine]);
  const setDriver = useCallback((driver: AIDriver | null) => engine.setDriver(driver), [engine]);

  // Auto re-render on config change.
  const configKey = useMemo(() => JSON.stringify(state.config), [state.config]);
  const firstRun = useRef(true);
  useEffect(() => {
    if (!autoProcess || !state.source) return;
    if (firstRun.current) {
      firstRun.current = false;
      if (state.result) return;
    }
    const timer = setTimeout(() => {
      void process();
    }, debounceMs);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoProcess, configKey, state.source, debounceMs]);

  return {
    engine,
    status: state.status,
    isProcessing: state.isProcessing,
    progress: state.progress,
    error: state.error,
    result: state.result,
    config: state.config,
    mode: state.config.mode,
    style: state.config.style,
    sourceUrl,
    resultUrl,
    hasSource: Boolean(state.source),

    load,
    process,
    reset,
    cancel,
    setMode,
    setStyle,
    setBackground,
    applyPreset,
    updateConfig,
    resetConfig,
    setDriver,
    setSegmentation,

    downloadImage: (opts) => engine.downloadImage(opts),
    getBlob: (opts) => engine.getBlob(opts),
    getBase64: (opts) => engine.getBase64(opts),
    getCanvasElement: () => engine.getCanvasElement(),
    toFormData: (opts) => engine.toFormData(opts),
    toJSON: (opts) => engine.toJSON(opts),
  };
}

async function canvasToUrl(canvas: AnyCanvas): Promise<string> {
  if (typeof (canvas as OffscreenCanvas).convertToBlob === 'function') {
    const blob = await (canvas as OffscreenCanvas).convertToBlob({ type: 'image/png' });
    return URL.createObjectURL(blob);
  }
  return new Promise((resolve) => {
    (canvas as HTMLCanvasElement).toBlob((blob) => resolve(URL.createObjectURL(blob as Blob)), 'image/png');
  });
}
