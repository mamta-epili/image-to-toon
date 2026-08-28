import { Injectable, OnDestroy, signal, type Signal, type WritableSignal } from '@angular/core';
import { BehaviorSubject, type Observable } from 'rxjs';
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

/**
 * Injectable wrapper around `CaricatureEngine`, exposing state as both an RxJS
 * observable and an Angular signal. Provide it in a component to get an
 * instance scoped to that component, or inject the root singleton.
 */
@Injectable({ providedIn: 'root' })
export class CaricatureService implements OnDestroy {
  private readonly engine = new CaricatureEngine();

  private readonly stateSubject: BehaviorSubject<CaricatureState>;
  private readonly stateSignal: WritableSignal<CaricatureState>;
  private readonly sourceUrlSignal = signal<string | null>(null);
  private readonly resultUrlSignal = signal<string | null>(null);

  private lastSourceCanvas: AnyCanvas | null = null;
  private lastResultCanvas: AnyCanvas | null = null;

  constructor() {
    const initial = this.engine.getState();
    this.stateSubject = new BehaviorSubject<CaricatureState>(initial);
    this.stateSignal = signal<CaricatureState>(initial);
    this.engine.subscribe((state) => {
      this.stateSubject.next(state);
      this.stateSignal.set(state);
      void this.syncPreviewUrls(state);
    });
  }

  /** Live engine state as an observable. */
  get state$(): Observable<CaricatureState> {
    return this.stateSubject.asObservable();
  }

  /** Live engine state as a signal (Angular 16+). */
  get state(): Signal<CaricatureState> {
    return this.stateSignal.asReadonly();
  }

  /** Object URL of the decoded source image. */
  get sourceUrl(): Signal<string | null> {
    return this.sourceUrlSignal.asReadonly();
  }

  /** Object URL of the processed image. */
  get resultUrl(): Signal<string | null> {
    return this.resultUrlSignal.asReadonly();
  }

  get snapshot(): CaricatureState {
    return this.engine.getState();
  }

  get isProcessing(): boolean {
    return this.engine.isProcessing;
  }

  get progress(): number {
    return this.engine.progress;
  }

  get error(): CaricatureError | null {
    return this.engine.error;
  }

  get result(): CaricatureResult | null {
    return this.engine.result;
  }

  /** Escape hatch to the underlying engine. */
  get instance(): CaricatureEngine {
    return this.engine;
  }

  configure(options: {
    config?: CaricatureConfigInput;
    validation?: ValidationOptionsInput;
    driver?: AIDriver | null;
    segmentation?: SegmentationDriver | null;
  }): void {
    if (options.config) this.engine.updateConfig(options.config);
    if (options.validation) this.engine.setValidation(options.validation);
    if (options.driver !== undefined) this.engine.setDriver(options.driver);
    if (options.segmentation !== undefined) this.engine.setSegmentation(options.segmentation);
  }

  load(source: ImageSource): Promise<unknown> {
    return this.engine.load(source);
  }

  process(source?: ImageSource): Promise<CaricatureResult> {
    return this.engine.process(source);
  }

  reset(options?: { keepSource?: boolean; keepConfig?: boolean }): void {
    this.engine.reset(options);
  }

  cancel(): void {
    this.engine.cancel();
  }

  setMode(mode: CaricatureMode): CaricatureConfig {
    return this.engine.setMode(mode);
  }

  /** Switches the rendering algorithm: `cartoon`, `comic`, `painting` or `sketch`. */
  setStyle(style: CaricatureStyle): CaricatureConfig {
    return this.engine.setStyle(style);
  }

  /** Replaces everything outside the subject. */
  setBackground(background: BackgroundType, options?: CaricatureConfigInput): CaricatureConfig {
    return this.engine.setBackground(background, options);
  }

  /** Applies a tuned preset (`cartoon`, `comic`, `painting`, `sketch`, `pencil`, `marker`, `portrait`). */
  applyPreset(name: PresetName): CaricatureConfig {
    return this.engine.applyPreset(name);
  }

  /** Supplies a subject matte provider for background replacement. */
  setSegmentation(segmentation: SegmentationDriver | null): void {
    this.engine.setSegmentation(segmentation);
  }

  updateConfig(partial: CaricatureConfigInput): CaricatureConfig {
    return this.engine.updateConfig(partial);
  }

  resetConfig(): CaricatureConfig {
    return this.engine.resetConfig();
  }

  setDriver(driver: AIDriver | null): void {
    this.engine.setDriver(driver);
  }

  getCanvasElement(): AnyCanvas {
    return this.engine.getCanvasElement();
  }

  getBlob(options?: ExportOptions): Promise<Blob> {
    return this.engine.getBlob(options);
  }

  getBase64(options?: ExportOptions): Promise<string> {
    return this.engine.getBase64(options);
  }

  downloadImage(options?: DownloadOptions): Promise<Blob> {
    return this.engine.downloadImage(options);
  }

  toFormData(options?: FormDataOptions): Promise<FormData> {
    return this.engine.toFormData(options);
  }

  toJSON(options?: ExportOptions & { fileName?: string }): Promise<CaricaturePayload> {
    return this.engine.toJSON(options);
  }

  ngOnDestroy(): void {
    this.revoke(this.sourceUrlSignal);
    this.revoke(this.resultUrlSignal);
    this.engine.destroy();
    this.stateSubject.complete();
  }

  private async syncPreviewUrls(state: CaricatureState): Promise<void> {
    const source = state.source?.canvas ?? null;
    if (source !== this.lastSourceCanvas) {
      this.lastSourceCanvas = source;
      this.revoke(this.sourceUrlSignal);
      this.sourceUrlSignal.set(source ? await canvasToObjectUrl(source) : null);
    }
    const result = state.result?.canvas ?? null;
    if (result !== this.lastResultCanvas) {
      this.lastResultCanvas = result;
      this.revoke(this.resultUrlSignal);
      this.resultUrlSignal.set(result ? await canvasToObjectUrl(result) : null);
    }
  }

  private revoke(target: WritableSignal<string | null>): void {
    const url = target();
    if (url) URL.revokeObjectURL(url);
    target.set(null);
  }
}

async function canvasToObjectUrl(canvas: AnyCanvas): Promise<string> {
  if (typeof (canvas as OffscreenCanvas).convertToBlob === 'function') {
    const blob = await (canvas as OffscreenCanvas).convertToBlob({ type: 'image/png' });
    return URL.createObjectURL(blob);
  }
  return new Promise<string>((resolve) => {
    (canvas as HTMLCanvasElement).toBlob((blob) => resolve(URL.createObjectURL(blob as Blob)), 'image/png');
  });
}
