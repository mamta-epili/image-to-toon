/**
 * Public type surface for @code_with_me/image-to-toon-core.
 */

/** Rendering mode of the stylization pipeline. */
export type CaricatureMode = 'color' | 'grayscale';

/**
 * Which rendering algorithm to run.
 *
 * - `cartoon` — flat cel-shaded regions with clean ink outlines.
 * - `comic` — fewer colour bands, heavier ink; a printed-comic look.
 * - `painting` — soft painterly brush regions, minimal ink.
 * - `sketch` — pencil/marker strokes on paper, with an optional colour wash.
 */
export type CaricatureStyle = 'cartoon' | 'comic' | 'painting' | 'sketch';

/** How the area outside the subject is rendered. */
export type BackgroundType = 'original' | 'blur' | 'solid' | 'gradient' | 'transparent';

/** Built-in configuration presets. */
export type PresetName = 'cartoon' | 'comic' | 'painting' | 'sketch' | 'pencil' | 'marker' | 'portrait';

/** Any value the engine knows how to turn into pixels. */
export type ImageSource =
  | File
  | Blob
  | string // http(s) URL, blob: URL or `data:` base64 string
  | HTMLImageElement
  | HTMLCanvasElement
  | ImageBitmap
  | ImageData;

/** Output encodings supported by the exporters. */
export type ExportFormat = 'png' | 'jpeg' | 'webp';

/** Tunable parameters of the stylization pipeline. */
export interface CaricatureConfig {
  /** `color` keeps hue, `grayscale` renders an inked pencil look. */
  mode: CaricatureMode;
  /** Opacity of the detected ink lines. `0` disables edges. Range 0..1. */
  edgeStrength: number;
  /** Line thickness in pixels (dilation radius). Range 0..4. */
  edgeThickness: number;
  /** Number of quantization steps per channel. Range 2..32. */
  posterizeLevels: number;
  /** Saturation multiplier applied before quantization. Range 0..3. */
  saturation: number;
  /** Contrast multiplier. Range 0..3. */
  contrast: number;
  /** Additive brightness. Range -1..1. */
  brightness: number;
  /** Pre-blur radius that flattens noise into cartoon regions. Range 0..12. */
  smoothness: number;
  /** Use local-mean adaptive thresholding for the ink pass (better on uneven light). */
  adaptiveThreshold: boolean;
  /** Bias applied to the adaptive threshold. Range -0.5..0.5. */
  thresholdBias: number;
  /** Radial caricature warp around the image centre. Range 0..1. */
  exaggeration: number;
  /** Longest output edge in pixels; larger inputs are downscaled. */
  maxDimension: number;

  /**
   * Render at this multiple of the output size, then downscale the result.
   *
   * Strokes and hatching land on a finer grid and are averaged down, so lines
   * come out properly anti-aliased instead of snapping to whole pixels. `1`
   * disables it; `2` costs roughly four times the processing. Range 1..3.
   */
  supersample: number;

  /** Rendering algorithm. Default `cartoon`. */
  style: CaricatureStyle;

  /** Paper tone for `sketch` (0–255). Lower values give toned paper. */
  paperTone: number;
  /** Strength of the colour wash under `sketch` strokes. Range 0..1. */
  sketchWash: number;
  /**
   * Pencil hatching in the shaded areas of `sketch`. Defaults to `0`: clean
   * line art with smooth tone. Raise it for drawn strokes — `0.5` is a worked
   * pencil study, `1` is dense cross-hatching. Range 0..1.
   */
  sketchHatching: number;

  /** How to render the area outside the subject. Default `original`. */
  background: BackgroundType;
  /** Fill colour when `background` is `solid`. Any CSS hex / rgb() string. */
  backgroundColor: string;
  /** Gradient start colour when `background` is `gradient`. */
  backgroundGradientFrom: string;
  /** Gradient end colour when `background` is `gradient`. */
  backgroundGradientTo: string;
  /** Gradient direction in degrees. Range 0..360. */
  backgroundGradientAngle: number;
  /** Blur radius when `background` is `blur`. Range 0..40. */
  backgroundBlur: number;

  /**
   * Heuristic subject region, used when no `SegmentationDriver` is supplied.
   * All values are fractions of the image size.
   */
  subjectX: number;
  subjectY: number;
  subjectRadiusX: number;
  subjectRadiusY: number;
  /** Softness of the subject edge. Range 0..1. */
  subjectFeather: number;
}

export type CaricatureConfigInput = Partial<CaricatureConfig>;

/** Rules applied to incoming files before any pixel work happens. */
export interface ValidationOptions {
  /** Maximum accepted byte size. Default 10 MB. */
  maxSizeBytes: number;
  /** Accepted MIME types. Default png / jpeg / webp. */
  acceptedTypes: string[];
  /** Reject images whose longest edge exceeds this value. `0` disables. */
  maxSourceDimension: number;
}

export type ValidationOptionsInput = Partial<ValidationOptions>;

/** Lifecycle status of the engine. */
export type CaricatureStatus = 'idle' | 'loading' | 'processing' | 'success' | 'error';

/** A normalized, decoded source image. */
export interface LoadedImage {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  width: number;
  height: number;
  /** Original file name when the source was a `File`. */
  fileName?: string;
  /** Original MIME type when known. */
  mimeType?: string;
  /** Original byte size when known. */
  size?: number;
}

/** Result of a successful `process()` call. */
export interface CaricatureResult {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  width: number;
  height: number;
  mode: CaricatureMode;
  config: CaricatureConfig;
  /** Wall clock duration of the pipeline in milliseconds. */
  durationMs: number;
  /** Name of the AI driver used, when one handled the transformation. */
  driver?: string;
}

/** Snapshot of everything a UI needs to render. */
export interface CaricatureState {
  status: CaricatureStatus;
  isProcessing: boolean;
  /** 0..1 */
  progress: number;
  error: CaricatureError | null;
  result: CaricatureResult | null;
  source: LoadedImage | null;
  config: CaricatureConfig;
}

export type CaricatureErrorCode =
  | 'INVALID_SOURCE'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_TYPE'
  | 'DIMENSION_EXCEEDED'
  | 'DECODE_FAILED'
  | 'NO_SOURCE'
  | 'NO_RESULT'
  | 'ABORTED'
  | 'DRIVER_FAILED'
  | 'SEGMENTATION_FAILED'
  | 'EXPORT_FAILED'
  | 'CANVAS_UNAVAILABLE';

/** Error thrown / surfaced by every public API of the engine. */
export class CaricatureError extends Error {
  readonly code: CaricatureErrorCode;
  readonly cause?: unknown;

  constructor(code: CaricatureErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'CaricatureError';
    this.code = code;
    this.cause = cause;
  }
}

/** Options accepted by `downloadImage()`. */
export interface DownloadOptions {
  fileName?: string;
  format?: ExportFormat;
  /** 0..1, applies to jpeg / webp. */
  quality?: number;
}

export interface ExportOptions {
  format?: ExportFormat;
  quality?: number;
}

/** Payload shape produced by `toJSON()` — ready for a REST/DB write. */
export interface CaricaturePayload {
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  mode: CaricatureMode;
  config: CaricatureConfig;
  /** Full `data:` URL. */
  base64: string;
  /** Byte length of the encoded image. */
  size: number;
  createdAt: string;
  driver?: string;
}

/** Options for `toFormData()`. */
export interface FormDataOptions extends ExportOptions {
  fileName?: string;
  /** Form field that carries the binary. Default `file`. */
  fieldName?: string;
  /** Also append a JSON `metadata` field. Default `true`. */
  includeMetadata?: boolean;
  /** Extra fields appended verbatim. */
  extraFields?: Record<string, string>;
}

/** Context handed to an AI driver. */
export interface AIDriverContext {
  config: CaricatureConfig;
  mode: CaricatureMode;
  source: LoadedImage;
  signal?: AbortSignal;
  onProgress: (progress: number) => void;
}

/** Anything an AI driver may hand back. */
export type AIDriverOutput = Blob | string | ImageData | HTMLCanvasElement | ImageBitmap;

/**
 * Pluggable transformation backend. Implement this to route processing through
 * Replicate, HuggingFace, or your own endpoint instead of the local canvas pipeline.
 */
export interface AIDriver {
  readonly name: string;
  process(input: Blob, context: AIDriverContext): Promise<AIDriverOutput>;
}

/**
 * Produces a subject/background matte so `background` treatments can follow the
 * person instead of an ellipse. Return `1` for subject, `0` for background —
 * either as a `Float32Array` of `width × height`, or as an `ImageData` whose
 * alpha (or luminance, when fully opaque) carries the matte.
 */
export interface SegmentationDriver {
  readonly name: string;
  segment(source: LoadedImage, signal?: AbortSignal): Promise<Float32Array | ImageData>;
}

export interface CaricatureEvents {
  start: { source: LoadedImage };
  progress: { progress: number };
  complete: { result: CaricatureResult };
  error: { error: CaricatureError };
  reset: Record<string, never>;
  configchange: { config: CaricatureConfig };
  modechange: { mode: CaricatureMode };
  statechange: { state: CaricatureState };
}

export type CaricatureEventName = keyof CaricatureEvents;
export type CaricatureEventHandler<K extends CaricatureEventName> = (payload: CaricatureEvents[K]) => void;
export type Unsubscribe = () => void;

export interface CaricatureEngineOptions {
  config?: CaricatureConfigInput;
  validation?: ValidationOptionsInput;
  /** Route processing through an external AI backend. */
  driver?: AIDriver | null;
  /** Subject matte provider for background replacement. */
  segmentation?: SegmentationDriver | null;
  /** Called on every state transition — the easiest hook for a UI layer. */
  onStateChange?: (state: CaricatureState) => void;
}
