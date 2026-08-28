import { applyBackground, buildEllipseMask } from './background';
import {
  adaptiveThresholdMask,
  adjustColor,
  boxBlur,
  cloneImageData,
  compositeInk,
  dilate,
  grayscalePlane,
  hysteresis,
  kuwahara,
  luma,
  nonMaxSuppress,
  orientationField,
  posterizeCel,
  radialExaggeration,
  sobelGradientColor,
  softenMask,
  type OrientationField,
  toGrayscale,
} from './filters';
import type { BackgroundType, CaricatureConfig, CaricatureConfigInput, CaricatureStyle } from './types';

/** Sensible, photo-friendly starting point. */
export const DEFAULT_CONFIG: CaricatureConfig = {
  mode: 'color',
  style: 'cartoon',
  edgeStrength: 0.8,
  edgeThickness: 1,
  posterizeLevels: 8,
  saturation: 1.3,
  contrast: 1.1,
  brightness: 0.02,
  smoothness: 3,
  adaptiveThreshold: true,
  thresholdBias: 0.02,
  exaggeration: 0,
  maxDimension: 1600,
  supersample: 1,

  paperTone: 253,
  sketchWash: 0.22,
  sketchHatching: 0,

  background: 'original',
  backgroundColor: '#f0b429',
  backgroundGradientFrom: '#4dabf7',
  backgroundGradientTo: '#f783ac',
  backgroundGradientAngle: 135,
  backgroundBlur: 14,

  subjectX: 0.5,
  subjectY: 0.44,
  subjectRadiusX: 0.36,
  subjectRadiusY: 0.48,
  subjectFeather: 0.18,
};

const RANGES: Record<string, [number, number]> = {
  edgeStrength: [0, 1],
  edgeThickness: [0, 4],
  posterizeLevels: [2, 32],
  saturation: [0, 3],
  contrast: [0, 3],
  brightness: [-1, 1],
  smoothness: [0, 12],
  thresholdBias: [-0.5, 0.5],
  exaggeration: [0, 1],
  maxDimension: [64, 8192],
  supersample: [1, 3],
  paperTone: [180, 255],
  sketchWash: [0, 1],
  sketchHatching: [0, 1],
  backgroundGradientAngle: [0, 360],
  backgroundBlur: [0, 40],
  subjectX: [0, 1],
  subjectY: [0, 1],
  subjectRadiusX: [0.05, 1.5],
  subjectRadiusY: [0.05, 1.5],
  subjectFeather: [0.01, 1],
};

const STYLES: CaricatureStyle[] = ['cartoon', 'comic', 'painting', 'sketch'];
const BACKGROUNDS: BackgroundType[] = ['original', 'blur', 'solid', 'gradient', 'transparent'];
const COLOR_KEYS = ['backgroundColor', 'backgroundGradientFrom', 'backgroundGradientTo'] as const;

const clampTo = (key: string, value: number): number => {
  const range = RANGES[key];
  if (!range) return value;
  return Math.max(range[0], Math.min(range[1], value));
};

/** Merges a partial config onto a base, clamping numbers and validating enums. */
export function resolveConfig(input?: CaricatureConfigInput, base: CaricatureConfig = DEFAULT_CONFIG): CaricatureConfig {
  const merged = { ...base, ...(input ?? {}) } as CaricatureConfig;
  const out = { ...merged };

  for (const key of Object.keys(RANGES)) {
    const value = (merged as unknown as Record<string, unknown>)[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      (out as unknown as Record<string, number>)[key] = clampTo(key, value);
    } else {
      (out as unknown as Record<string, unknown>)[key] = (DEFAULT_CONFIG as unknown as Record<string, unknown>)[key];
    }
  }
  for (const key of COLOR_KEYS) {
    if (typeof merged[key] !== 'string' || !merged[key]) out[key] = DEFAULT_CONFIG[key];
  }

  out.mode = merged.mode === 'grayscale' ? 'grayscale' : 'color';
  out.style = STYLES.includes(merged.style) ? merged.style : DEFAULT_CONFIG.style;
  out.background = BACKGROUNDS.includes(merged.background) ? merged.background : DEFAULT_CONFIG.background;
  out.adaptiveThreshold = Boolean(merged.adaptiveThreshold);
  return out;
}

/** Multiplier turning raw Sobel response into ink coverage. */
const EDGE_GAIN = 2.4;

export type ProgressCallback = (progress: number) => void;

/**
 * The stylization pipeline:
 *
 * 1. optional radial caricature warp
 * 2. edge-preserving smoothing (Kuwahara) so regions flatten but edges survive
 * 3. ink extraction — colour-aware Sobel, optionally combined with local-mean
 *    adaptive thresholding
 * 4. colour grading and posterization (style dependent)
 * 5. style rendering — cel shading, comic ink, painterly regions, or paper + strokes
 * 6. background replacement using the supplied matte (or the heuristic ellipse)
 *
 * Mutates and returns `image`.
 */
export function stylize(
  image: ImageData,
  config: CaricatureConfig,
  onProgress: ProgressCallback = () => {},
  subjectMask?: Float32Array | null,
): ImageData {
  const { width, height } = image;
  const style = config.style;

  if (config.exaggeration > 0) radialExaggeration(image, config.exaggeration);
  onProgress(0.12);

  smoothForStyle(image, config);
  onProgress(0.45);

  const ink = config.edgeStrength > 0 ? buildInkMask(image, config) : null;
  onProgress(0.66);

  adjustColor(image, {
    brightness: config.brightness,
    contrast: config.contrast,
    saturation: config.mode === 'grayscale' ? 1 : config.saturation,
  });

  // Chroma smoothing scales with the requested smoothness — more flattening
  // means we can afford (and want) more colour de-noising.
  const chromaSmoothing = Math.max(2, config.smoothness * 0.8);
  if (style === 'cartoon') posterizeCel(image, config.posterizeLevels, chromaSmoothing);
  else if (style === 'comic') posterizeCel(image, Math.max(2, config.posterizeLevels * 0.6), chromaSmoothing + 1);
  else if (style === 'painting') posterizeCel(image, Math.min(32, config.posterizeLevels * 2.5), chromaSmoothing);

  if (config.mode === 'grayscale' && style !== 'sketch') toGrayscale(image);
  onProgress(0.82);

  if (style === 'sketch') {
    // Strokes follow the form, so they need the image's structure direction.
    const flow =
      config.sketchHatching > 0
        ? orientationField(image, Math.max(16, Math.round(Math.max(width, height) / 10)))
        : null;
    renderSketch(image, ink, config, flow);
  }
  else if (ink) compositeInk(image, ink, inkStrengthFor(style, config.edgeStrength));
  onProgress(0.92);

  if (config.background !== 'original') {
    applyBackground(image, subjectMask ?? buildEllipseMask(width, height, config), config);
  }
  onProgress(1);

  return image;
}

/** Each style wants a different amount (and kind) of smoothing. */
function smoothForStyle(image: ImageData, config: CaricatureConfig): void {
  // Radii stay fractional all the way down — the filters interpolate between
  // integer radii, so every slider responds continuously.
  const radius = config.smoothness;
  if (radius <= 0) return;

  switch (config.style) {
    case 'painting':
      // Two passes build up visible brush-like regions.
      kuwahara(image, radius + 3);
      kuwahara(image, Math.max(2, (radius + 3) / 2));
      break;
    case 'comic':
      kuwahara(image, Math.max(2, radius + 1));
      break;
    case 'sketch':
      // Strokes come from gradients, so keep de-noising light — a wide blur
      // flattens the very edges the strokes are traced from.
      boxBlur(image, Math.max(1, Math.min(3, radius / 3)), 2);
      break;
    case 'cartoon':
    default:
      kuwahara(image, Math.max(1, radius));
      break;
  }
}

/**
 * Ink coverage mask in 0..1, traced on the already-smoothed image.
 *
 * This is a Canny-shaped pipeline rather than a raw threshold:
 * gradient → non-maximum suppression → hysteresis linking → response curve.
 * Thinning gives drawn lines instead of smears, and linking is what stops fabric
 * weave and skin texture from surviving as isolated dots.
 */
function buildInkMask(image: ImageData, config: CaricatureConfig): Float32Array {
  const { width, height } = image;
  // A sketch wants contours, not every strand and pore, so its ink is traced
  // on an extra-softened copy. The other styles ink the working image directly.
  let source = image;
  if (config.style === 'sketch') {
    source = cloneImageData(image);
    boxBlur(source, Math.max(1, Math.round(Math.max(image.width, image.height) / 900)), 2);
  }

  const bold = config.style === 'sketch' || config.style === 'comic';
  const gain = bold ? EDGE_GAIN * 1.4 : EDGE_GAIN;

  const field = sobelGradientColor(source);
  for (let i = 0; i < field.magnitude.length; i += 1) {
    field.magnitude[i] = Math.min(1, field.magnitude[i] * gain);
  }

  const thinned = nonMaxSuppress(field, width, height);

  // Thresholds are derived from this image's own gradient distribution, not
  // fixed constants. A soft, back-lit photo has an order of magnitude weaker
  // gradients than a contrasty one — with absolute thresholds it draws almost
  // nothing, which is not "no edges", it is the wrong question. Taking the top
  // N% of responses keeps line density roughly constant across photographs.
  const strongFraction = bold ? 0.05 : 0.035;
  const high = Math.max(0.06, Math.min(0.5, percentile(thinned, strongFraction)));
  const low = high * 0.4;
  const linked = hysteresis(thinned, width, height, low, high);

  let mask = new Float32Array(linked.length);
  for (let i = 0; i < linked.length; i += 1) {
    mask[i] = smoothstep(low, high, linked[i]);
  }

  if (config.adaptiveThreshold) {
    // Local-mean ink fills gaps in soft, evenly-lit areas — but only next to a
    // contour the gradient already found, otherwise every textile weave and
    // pore turns into stipple.
    const radius = Math.max(2, Math.round(Math.max(width, height) / 180));
    const adaptive = adaptiveThresholdMask(grayscalePlane(source), width, height, radius, config.thresholdBias);
    const nearContour = dilate(mask, width, height, 2);
    for (let i = 0; i < mask.length; i += 1) {
      const gated = Math.min(smoothstep(low, high, adaptive[i] * (bold ? 1.6 : 1.2)), nearContour[i]);
      if (gated > mask[i]) mask[i] = gated;
    }
  }

  if (config.edgeThickness > 0) {
    mask = dilate(mask, width, height, config.edgeThickness);
  }
  // Thinning leaves hard 1px steps; a light blur restores anti-aliased strokes.
  return softenMask(mask, width, height, 1);
}

/**
 * Value at the top `fraction` of non-zero entries, via a 256-bin histogram —
 * O(n) and allocation-free, where a sort would be O(n log n) on millions of
 * pixels.
 */
function percentile(values: Float32Array, fraction: number): number {
  const bins = new Uint32Array(256);
  let count = 0;
  for (let i = 0; i < values.length; i += 1) {
    const value = values[i];
    if (value <= 0) continue;
    bins[Math.min(255, (value * 255) | 0)] += 1;
    count += 1;
  }
  if (count === 0) return 1;

  const target = Math.max(1, Math.round(count * fraction));
  let seen = 0;
  for (let bin = 255; bin >= 0; bin -= 1) {
    seen += bins[bin];
    if (seen >= target) return bin / 255;
  }
  return 0;
}

/** Hermite ramp: 0 below `edge0`, 1 above `edge1`, smooth in between. */
function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function inkStrengthFor(style: CaricatureStyle, edgeStrength: number): number {
  if (style === 'painting') return edgeStrength * 0.35;
  if (style === 'comic') return Math.min(1, edgeStrength * 1.15);
  return edgeStrength;
}

/**
 * Paper-and-strokes rendering: the image becomes light paper, the ink mask
 * becomes the drawing, and (in colour mode) a light wash of the stylized
 * colours tints it like a marker sketch.
 */
function renderSketch(
  image: ImageData,
  ink: Float32Array | null,
  config: CaricatureConfig,
  flow: OrientationField | null,
): void {
  const { data, width, height } = image;
  const paper = config.paperTone;
  const wash = config.mode === 'grayscale' ? 0 : config.sketchWash;
  const strength = Math.min(1, config.edgeStrength * 1.25);
  const hatching = config.sketchHatching;

  // Stroke geometry. Spacing scales with the image so the texture reads the same
  // at any size; a regular grid at small spacing reads as a printed halftone
  // screen rather than pencil, so the strokes are wide, wobbled and anti-aliased.
  const period = Math.max(6, Math.round(Math.max(width, height) / 70));
  const wobble = period * 0.22;
  const baseAngle = 0.62;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = y * width + x;
      const i = p * 4;
      const shade = luma(data[i], data[i + 1], data[i + 2]) / 255;

      // Tone spans the mid-range, not just the shadows — stopping at 50%
      // luminance is what leaves faces as blank paper. Highlights above ~86%
      // stay bare, the way an artist leaves the lit side of a face empty.
      const depth = smoothstep(0.86, 0.08, shade);

      // Flat tone is a whisper: the strokes carry the shading.
      const structureHint = flow ? flow.weight[p] : 1;
      const flatGate = Math.max(0.35, Math.max(structureHint, smoothstep(0.55, 0.85, depth)));
      let tone = paper * (1 - depth * (0.34 - 0.28 * hatching) * flatGate);

      // Where to shade at all. Luminance alone hatches flat walls and empty
      // backgrounds as eagerly as a modelled cheek, which is what makes the
      // result read as blanket texture. Strokes go where there is *form* —
      // local structure — or where the image is genuinely dark.
      const structure = flow ? flow.weight[p] : 1;
      const shading = Math.max(smoothstep(0.22, 0.6, structure), smoothstep(0.72, 0.95, depth));

      if (hatching > 0 && depth > 0.08 && shading > 0.02) {
        // Follow the local structure where there is any, drift back to the
        // house angle where the image is flat.
        let cos = Math.cos(baseAngle);
        let sin = Math.sin(baseAngle);
        if (flow) {
          // Bend toward the local structure, but never more than ~40° off the
          // house angle. Unbounded rotation makes the stroke phase field
          // non-monotonic, which shows up as swirls and crowding.
          let delta = flow.angle[p] - baseAngle;
          delta = wrapOrientation(delta);
          // ~25° of bend, applied through a heavily smoothed weight. Spacing
          // is only preserved exactly for a constant direction, so the field is
          // kept low-frequency: it distorts gradually instead of interfering.
          const bend = Math.max(-0.45, Math.min(0.45, delta)) * flow.weight[p] * 0.7;
          cos = Math.cos(baseAngle + bend);
          sin = Math.sin(baseAngle + bend);
        }

        // Three tiers: tone builds by *adding* strokes, the way hatching works,
        // rather than by fattening the same ones into a blob.
        const first = smoothstep(0.1, 0.38, depth);
        const second = smoothstep(0.42, 0.68, depth);
        const third = smoothstep(0.84, 0.99, depth);
        const halfWidth = 0.45 + depth * 0.85;

        let coverage = strokeCoverage(x, y, cos, sin, period, wobble, halfWidth, 0) * first;
        if (second > 0) {
          // Same direction, half-phase — doubles the density in the mid-tones.
          coverage += strokeCoverage(x, y, cos, sin, period, wobble, halfWidth, period * 0.5) * second;
        }
        if (third > 0) {
          // Cross direction at a different spacing and phase, deep shadow only.
          coverage += strokeCoverage(x, y, cos, -sin, period * 1.37, wobble * 0.8, halfWidth, period * 0.41) * third * 0.8;
        }
        tone *= 1 - Math.min(1, coverage) * hatching * shading * 0.55;
      }

      // A touch of grain keeps large flat areas from looking like a fill.
      tone += (hash(x, y) - 0.5) * 2.5;

      let r = tone;
      let g = tone;
      let b = tone;
      if (wash > 0) {
        // Wash tints with the subject's own colour, scaled to the paper so it
        // reads as watercolour rather than a faded photograph.
        const scale = tone / 255;
        r = tone * (1 - wash) + (data[i] + 40) * wash * scale;
        g = tone * (1 - wash) + (data[i + 1] + 40) * wash * scale;
        b = tone * (1 - wash) + (data[i + 2] + 40) * wash * scale;
      }

      const coverage = ink ? Math.min(1, ink[p] * strength) : 0;
      const keep = 1 - coverage;
      data[i] = r * keep + 26 * coverage;
      data[i + 1] = g * keep + 28 * coverage;
      data[i + 2] = b * keep + 34 * coverage;
    }
  }
}

/**
 * Anti-aliased coverage of a hand-drawn stroke field.
 *
 * Three things separate this from a hatch pattern: strokes wobble along their
 * length, they break into dashes of varying length, and each dash carries its
 * own weight. Continuous, evenly-weighted lines read as a printed screen.
 */
function strokeCoverage(
  x: number,
  y: number,
  cos: number,
  sin: number,
  period: number,
  wobble: number,
  halfWidth: number,
  offset: number,
): number {
  const along = x * -sin + y * cos;
  const across = x * cos + y * sin + offset + Math.sin(along * 0.035) * wobble;

  const index = Math.floor(across / period);
  const distance = Math.abs(across - index * period - period / 2);
  const coverage = smoothstep(halfWidth + 1, halfWidth, distance);
  if (coverage <= 0) return 0;

  // Break the line into dashes, each with its own presence and weight. Long
  // dashes read as drawn strokes; short ones read as stipple.
  const dashLength = period * 7;
  const position = along / dashLength;
  const dash = Math.floor(position);
  const jitter = hash(index * 31 + 7, dash * 17 + 3);
  if (jitter < 0.1) return 0;

  // Fade the dash in and out so it tapers like a pencil lift.
  const t = position - dash;
  const taper = smoothstep(0, 0.07, t) * smoothstep(1, 0.93, t);
  return coverage * taper * (0.62 + jitter * 0.38);
}

/** Folds an angle difference into ±90° — orientation is 180°-periodic. */
function wrapOrientation(delta: number): number {
  let value = delta;
  while (value > Math.PI / 2) value -= Math.PI;
  while (value < -Math.PI / 2) value += Math.PI;
  return value;
}

/** Cheap deterministic 0..1 hash — stable grain, no allocation. */
function hash(x: number, y: number): number {
  const value = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return value - Math.floor(value);
}
