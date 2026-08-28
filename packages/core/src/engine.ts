import {
  type AnyCanvas,
  canvasFromImageData,
  canvasToBlob,
  canvasToDataUrl,
  cloneCanvas,
  createCanvas,
  extensionFor,
  get2d,
  isBrowser,
  mimeFor,
  readImageData,
  resampleCanvas,
} from './canvas';
import { loadSource } from './ingest';
import { DEFAULT_CONFIG, resolveConfig, stylize } from './pipeline';
import { PRESETS } from './presets';
import { toMask } from './background';
import { DEFAULT_VALIDATION, resolveValidation } from './validation';
import {
  CaricatureError,
  type AIDriver,
  type AIDriverOutput,
  type CaricatureConfig,
  type CaricatureConfigInput,
  type CaricatureEngineOptions,
  type CaricatureEventHandler,
  type CaricatureEventName,
  type CaricatureEvents,
  type CaricatureMode,
  type CaricaturePayload,
  type CaricatureResult,
  type CaricatureState,
  type CaricatureStyle,
  type BackgroundType,
  type PresetName,
  type SegmentationDriver,
  type DownloadOptions,
  type ExportFormat,
  type ExportOptions,
  type FormDataOptions,
  type ImageSource,
  type LoadedImage,
  type Unsubscribe,
  type ValidationOptions,
  type ValidationOptionsInput,
} from './types';

/**
 * Framework-agnostic caricature engine.
 *
 * ```ts
 * const engine = new CaricatureEngine({ config: { mode: 'grayscale' } });
 * await engine.process(file);
 * await engine.downloadImage({ fileName: 'toon', format: 'png' });
 * ```
 */
export class CaricatureEngine {
  private config: CaricatureConfig;
  private validation: ValidationOptions;
  private driver: AIDriver | null;
  private segmentation: SegmentationDriver | null;
  private maskCache: { canvas: unknown; mask: Float32Array } | null = null;
  private state: CaricatureState;
  private listeners = new Map<CaricatureEventName, Set<(payload: never) => void>>();
  private stateListeners = new Set<(state: CaricatureState) => void>();
  private abortController: AbortController | null = null;
  private runToken = 0;

  constructor(options: CaricatureEngineOptions = {}) {
    this.config = resolveConfig(options.config);
    this.validation = resolveValidation(options.validation);
    this.driver = options.driver ?? null;
    this.segmentation = options.segmentation ?? null;
    this.state = {
      status: 'idle',
      isProcessing: false,
      progress: 0,
      error: null,
      result: null,
      source: null,
      config: this.config,
    };
    if (options.onStateChange) this.stateListeners.add(options.onStateChange);
  }

  // ---------------------------------------------------------------- state ---

  /** Immutable snapshot of the current engine state. */
  getState(): CaricatureState {
    return { ...this.state, config: { ...this.config } };
  }

  getConfig(): CaricatureConfig {
    return { ...this.config };
  }

  get isProcessing(): boolean {
    return this.state.isProcessing;
  }

  get progress(): number {
    return this.state.progress;
  }

  get error(): CaricatureError | null {
    return this.state.error;
  }

  get result(): CaricatureResult | null {
    return this.state.result;
  }

  /** Subscribes to every state transition. Returns an unsubscribe function. */
  subscribe(listener: (state: CaricatureState) => void): Unsubscribe {
    this.stateListeners.add(listener);
    listener(this.getState());
    return () => this.stateListeners.delete(listener);
  }

  /** Subscribes to a single lifecycle event. */
  on<K extends CaricatureEventName>(event: K, handler: CaricatureEventHandler<K>): Unsubscribe {
    const set = this.listeners.get(event) ?? new Set();
    set.add(handler as (payload: never) => void);
    this.listeners.set(event, set);
    return () => set.delete(handler as (payload: never) => void);
  }

  private emit<K extends CaricatureEventName>(event: K, payload: CaricatureEvents[K]): void {
    this.listeners.get(event)?.forEach((handler) => (handler as CaricatureEventHandler<K>)(payload));
  }

  private patch(partial: Partial<CaricatureState>): void {
    this.state = { ...this.state, ...partial, config: this.config };
    const snapshot = this.getState();
    this.stateListeners.forEach((listener) => listener(snapshot));
    this.emit('statechange', { state: snapshot });
  }

  // --------------------------------------------------------------- config ---

  /** Merges a partial config; every numeric value is clamped to its valid range. */
  updateConfig(partial: CaricatureConfigInput): CaricatureConfig {
    this.config = resolveConfig(partial, this.config);
    this.patch({});
    this.emit('configchange', { config: this.getConfig() });
    if (partial.mode) this.emit('modechange', { mode: this.config.mode });
    return this.getConfig();
  }

  setMode(mode: CaricatureMode): CaricatureConfig {
    return this.updateConfig({ mode });
  }

  /** Switches the rendering algorithm: `cartoon`, `comic`, `painting` or `sketch`. */
  setStyle(style: CaricatureStyle): CaricatureConfig {
    return this.updateConfig({ style });
  }

  getStyle(): CaricatureStyle {
    return this.config.style;
  }

  /**
   * Replaces everything outside the subject.
   *
   * ```ts
   * engine.setBackground('gradient', { backgroundGradientFrom: '#4dabf7', backgroundGradientTo: '#f783ac' });
   * engine.setBackground('transparent');   // export a cut-out PNG
   * ```
   */
  setBackground(background: BackgroundType, options: CaricatureConfigInput = {}): CaricatureConfig {
    return this.updateConfig({ ...options, background });
  }

  /** Applies a tuned preset (`cartoon`, `comic`, `painting`, `sketch`, `pencil`, `marker`, `portrait`). */
  applyPreset(name: PresetName): CaricatureConfig {
    return this.updateConfig(PRESETS[name]);
  }

  getMode(): CaricatureMode {
    return this.config.mode;
  }

  /** Restores the shipped defaults without touching the loaded source. */
  resetConfig(): CaricatureConfig {
    this.config = { ...DEFAULT_CONFIG };
    this.patch({});
    this.emit('configchange', { config: this.getConfig() });
    return this.getConfig();
  }

  setValidation(options: ValidationOptionsInput): ValidationOptions {
    this.validation = resolveValidation({ ...this.validation, ...options });
    return { ...this.validation };
  }

  /** Swaps the AI backend at runtime. Pass `null` to return to local canvas processing. */
  setDriver(driver: AIDriver | null): void {
    this.driver = driver;
  }

  getDriver(): AIDriver | null {
    return this.driver;
  }

  /**
   * Supplies a subject matte provider so background replacement follows the
   * person instead of the built-in ellipse. Pass `null` to go back to the heuristic.
   */
  setSegmentation(segmentation: SegmentationDriver | null): void {
    this.segmentation = segmentation;
    this.maskCache = null;
  }

  getSegmentation(): SegmentationDriver | null {
    return this.segmentation;
  }

  // ------------------------------------------------------------ processing ---

  /** Decodes, validates and stores a source image without stylizing it. */
  async load(source: ImageSource): Promise<LoadedImage> {
    this.patch({ status: 'loading', error: null, progress: 0 });
    try {
      const loaded = await loadSource(source, {
        validation: this.validation,
        maxDimension: this.config.maxDimension,
      });
      this.maskCache = null;
      this.patch({ status: 'idle', source: loaded, result: null });
      return loaded;
    } catch (error) {
      const wrapped = toCaricatureError(error);
      this.patch({ status: 'error', error: wrapped, isProcessing: false });
      this.emit('error', { error: wrapped });
      throw wrapped;
    }
  }

  /**
   * Runs the full pipeline. Pass a source to load it first, or omit it to
   * re-render the already loaded image with the current config.
   */
  async process(source?: ImageSource): Promise<CaricatureResult> {
    if (source !== undefined) await this.load(source);
    const loaded = this.state.source;
    if (!loaded) {
      const error = new CaricatureError('NO_SOURCE', 'Call load(source) or process(source) before processing.');
      this.patch({ status: 'error', error });
      this.emit('error', { error });
      throw error;
    }

    this.abortController?.abort();
    this.abortController = new AbortController();
    const token = ++this.runToken;
    const startedAt = now();

    this.patch({ status: 'processing', isProcessing: true, progress: 0, error: null });
    this.emit('start', { source: loaded });

    const onProgress = (progress: number) => {
      if (token !== this.runToken) return;
      const clamped = Math.max(0, Math.min(1, progress));
      this.patch({ progress: clamped });
      this.emit('progress', { progress: clamped });
    };

    try {
      const config = this.getConfig();
      let canvas: AnyCanvas;

      if (this.driver) {
        const blob = await canvasToBlob(loaded.canvas, 'png');
        const output = await this.driver.process(blob, {
          config,
          mode: config.mode,
          source: loaded,
          signal: this.abortController.signal,
          onProgress,
        });
        canvas = await normalizeDriverOutput(output);
      } else {
        // Supersampling: stylize at a multiple of the output size, then average
        // back down. Strokes and hatching land on a finer grid, so they arrive
        // anti-aliased instead of snapping to whole pixels.
        const scale = Math.max(1, Math.min(3, config.supersample));
        const workWidth = Math.round(loaded.width * scale);
        const workHeight = Math.round(loaded.height * scale);

        const mask =
          config.background === 'original' ? null : await this.resolveMask(loaded, workWidth, workHeight);

        // Yield once so a spinner can paint before the synchronous pixel work.
        await nextTick();
        const source =
          scale > 1 ? resampleCanvas(loaded.canvas, workWidth, workHeight) : cloneCanvas(loaded.canvas);
        const working = readImageData(source);
        stylize(working, config, onProgress, mask);

        canvas = canvasFromImageData(working);
        if (scale > 1) canvas = resampleCanvas(canvas, loaded.width, loaded.height);
      }

      if (token !== this.runToken) {
        throw new CaricatureError('ABORTED', 'Processing was superseded by a newer run.');
      }

      const result: CaricatureResult = {
        canvas,
        width: canvas.width,
        height: canvas.height,
        mode: config.mode,
        config,
        durationMs: Math.round(now() - startedAt),
        driver: this.driver?.name,
      };
      this.patch({ status: 'success', isProcessing: false, progress: 1, result, error: null });
      this.emit('complete', { result });
      return result;
    } catch (error) {
      const wrapped = toCaricatureError(error);
      if (token === this.runToken) {
        this.patch({ status: 'error', isProcessing: false, error: wrapped });
        this.emit('error', { error: wrapped });
      }
      throw wrapped;
    }
  }

  /** Cancels an in-flight run (AI drivers receive the abort signal). */
  cancel(): void {
    this.abortController?.abort();
    this.runToken += 1;
    if (this.state.isProcessing) {
      this.patch({ status: 'idle', isProcessing: false, progress: 0 });
    }
  }

  /**
   * Clears source, result, error and progress.
   * @param options.keepSource keep the loaded image and drop only the result.
   * @param options.keepConfig keep the current config (default `true`).
   */
  reset(options: { keepSource?: boolean; keepConfig?: boolean } = {}): void {
    const { keepSource = false, keepConfig = true } = options;
    this.cancel();
    if (!keepConfig) this.config = { ...DEFAULT_CONFIG };
    this.state = {
      status: 'idle',
      isProcessing: false,
      progress: 0,
      error: null,
      result: null,
      source: keepSource ? this.state.source : null,
      config: this.config,
    };
    this.patch({});
    this.emit('reset', {} as Record<string, never>);
  }

  // ---------------------------------------------------------------- export ---

  /** The processed canvas. Throws if nothing has been processed yet. */
  getCanvasElement(): AnyCanvas {
    const result = this.state.result;
    if (!result) throw new CaricatureError('NO_RESULT', 'Nothing has been processed yet.');
    return result.canvas;
  }

  /** The decoded source canvas, useful for a before/after preview. */
  getSourceCanvas(): AnyCanvas | null {
    return this.state.source?.canvas ?? null;
  }

  getImageData(): ImageData {
    return readImageData(this.getCanvasElement());
  }

  async getBlob(options: ExportOptions = {}): Promise<Blob> {
    const { format = 'png', quality = 0.92 } = options;
    return canvasToBlob(this.getCanvasElement(), format, quality);
  }

  /** Full `data:` URL of the processed image. */
  async getBase64(options: ExportOptions = {}): Promise<string> {
    const { format = 'png', quality = 0.92 } = options;
    return canvasToDataUrl(this.getCanvasElement(), format, quality);
  }

  /** Object URL for the processed image — remember to `URL.revokeObjectURL()`. */
  async getObjectUrl(options: ExportOptions = {}): Promise<string> {
    return URL.createObjectURL(await this.getBlob(options));
  }

  async getFile(options: ExportOptions & { fileName?: string } = {}): Promise<File> {
    const { format = 'png', quality = 0.92 } = options;
    const blob = await this.getBlob({ format, quality });
    return new File([blob], this.buildFileName(options.fileName, format), { type: mimeFor(format) });
  }

  /** Triggers a browser download of the processed image. */
  async downloadImage(options: DownloadOptions = {}): Promise<Blob> {
    const { format = 'png', quality = 0.92 } = options;
    const blob = await this.getBlob({ format, quality });
    if (!isBrowser()) {
      throw new CaricatureError('EXPORT_FAILED', 'downloadImage() requires a browser environment.');
    }
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = this.buildFileName(options.fileName, format);
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return blob;
  }

  /** Multipart payload ready to `fetch(url, { method: 'POST', body })`. */
  async toFormData(options: FormDataOptions = {}): Promise<FormData> {
    const { format = 'png', quality = 0.92, fieldName = 'file', includeMetadata = true, extraFields } = options;
    const fileName = this.buildFileName(options.fileName, format);
    const blob = await this.getBlob({ format, quality });
    const form = new FormData();
    form.append(fieldName, blob, fileName);
    if (includeMetadata) {
      const payload = await this.toJSON({ format, quality, fileName: options.fileName });
      const { base64: _omit, ...metadata } = payload;
      form.append('metadata', JSON.stringify(metadata));
    }
    for (const [key, value] of Object.entries(extraFields ?? {})) form.append(key, value);
    return form;
  }

  /** JSON payload (base64 included) ready for an API call or a DB column. */
  async toJSON(options: ExportOptions & { fileName?: string } = {}): Promise<CaricaturePayload> {
    const { format = 'png', quality = 0.92 } = options;
    const result = this.state.result;
    if (!result) throw new CaricatureError('NO_RESULT', 'Nothing has been processed yet.');
    const base64 = await this.getBase64({ format, quality });
    const blob = await this.getBlob({ format, quality });
    return {
      fileName: this.buildFileName(options.fileName, format),
      mimeType: mimeFor(format),
      width: result.width,
      height: result.height,
      mode: result.mode,
      config: result.config,
      base64,
      size: blob.size,
      createdAt: new Date().toISOString(),
      driver: result.driver,
    };
  }

  /** Releases listeners and in-flight work. */
  destroy(): void {
    this.cancel();
    this.listeners.clear();
    this.stateListeners.clear();
    this.state = { ...this.state, source: null, result: null };
  }

  /**
   * Runs the segmentation driver once per loaded image and caches the matte.
   * A failing driver never fails the render — the heuristic ellipse takes over.
   */
  private async resolveMask(source: LoadedImage, width: number, height: number): Promise<Float32Array | null> {
    if (!this.segmentation) return null;
    // Cached per source *and* per working size — supersampling changes the size.
    if (this.maskCache && this.maskCache.canvas === source.canvas && this.maskCache.mask.length === width * height) {
      return this.maskCache.mask;
    }
    try {
      const output = await this.segmentation.segment(source, this.abortController?.signal);
      const mask = toMask(output, width, height);
      this.maskCache = { canvas: source.canvas, mask };
      return mask;
    } catch (error) {
      this.patch({
        error: new CaricatureError(
          'SEGMENTATION_FAILED',
          `Segmentation driver "${this.segmentation.name}" failed; falling back to the heuristic subject mask.`,
          error,
        ),
      });
      return null;
    }
  }

  private buildFileName(requested: string | undefined, format: ExportFormat): string {
    const ext = extensionFor(format);
    if (requested) return requested.includes('.') ? requested : `${requested}.${ext}`;
    const original = this.state.source?.fileName;
    const stem = original ? original.replace(/\.[^.]+$/, '') : 'caricature';
    return `${stem}-toon.${ext}`;
  }
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function nextTick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function toCaricatureError(error: unknown): CaricatureError {
  if (error instanceof CaricatureError) return error;
  if (error instanceof DOMException && error.name === 'AbortError') {
    return new CaricatureError('ABORTED', 'Processing was cancelled.', error);
  }
  return new CaricatureError('DRIVER_FAILED', error instanceof Error ? error.message : String(error), error);
}

async function normalizeDriverOutput(output: AIDriverOutput): Promise<AnyCanvas> {
  const loaded = await loadSource(output as ImageSource, {
    validation: { maxSizeBytes: 0, acceptedTypes: [], maxSourceDimension: 0 },
  });
  return loaded.canvas;
}

/** One-shot helper: source in, stylized canvas out. */
export async function toonify(
  source: ImageSource,
  config?: CaricatureConfigInput,
): Promise<CaricatureResult> {
  const engine = new CaricatureEngine({ config });
  return engine.process(source);
}

/** One-shot helper returning a `data:` URL. */
export async function toonifyToDataUrl(
  source: ImageSource,
  config?: CaricatureConfigInput,
  exportOptions?: ExportOptions,
): Promise<string> {
  const engine = new CaricatureEngine({ config });
  await engine.process(source);
  return engine.getBase64(exportOptions);
}

export { DEFAULT_CONFIG, DEFAULT_VALIDATION, createCanvas, get2d };
