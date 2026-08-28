import type { CaricatureConfigInput, PresetName } from './types';

/**
 * Tuned starting points. Apply one, then keep tweaking — a preset is just a
 * partial config, so anything you set afterwards wins.
 *
 * ```ts
 * engine.applyPreset('marker');
 * engine.updateConfig({ edgeThickness: 3 });
 * ```
 */
export const PRESETS: Record<PresetName, CaricatureConfigInput> = {
  /** Flat cel-shaded colour with clean outlines. */
  cartoon: {
    style: 'cartoon',
    mode: 'color',
    edgeStrength: 0.8,
    edgeThickness: 1,
    posterizeLevels: 8,
    smoothness: 3,
    saturation: 1.3,
    contrast: 1.1,
    adaptiveThreshold: true,
  },
  /** Printed-comic look: fewer colours, heavier ink. */
  comic: {
    style: 'comic',
    mode: 'color',
    edgeStrength: 0.95,
    edgeThickness: 2,
    posterizeLevels: 6,
    smoothness: 4,
    saturation: 1.55,
    contrast: 1.3,
    adaptiveThreshold: true,
  },
  /** Soft painterly regions, barely any ink. */
  painting: {
    style: 'painting',
    mode: 'color',
    edgeStrength: 0.4,
    edgeThickness: 1,
    posterizeLevels: 10,
    smoothness: 5,
    saturation: 1.45,
    contrast: 1.05,
    adaptiveThreshold: false,
  },
  /** Clean line drawing on paper with a light colour wash — no hatching. */
  sketch: {
    style: 'sketch',
    mode: 'color',
    edgeStrength: 0.9,
    edgeThickness: 0.6,
    smoothness: 3,
    sketchWash: 0.22,
    sketchHatching: 0,
    paperTone: 253,
    adaptiveThreshold: true,
  },
  /** The same drawing, shaded with drawn pencil strokes. */
  pencil: {
    style: 'sketch',
    mode: 'color',
    edgeStrength: 0.85,
    edgeThickness: 0.5,
    smoothness: 3,
    sketchWash: 0.18,
    sketchHatching: 0.5,
    paperTone: 253,
    adaptiveThreshold: true,
  },
  /** Bold black marker strokes on white — no colour. */
  marker: {
    style: 'sketch',
    mode: 'grayscale',
    edgeStrength: 1,
    edgeThickness: 1,
    smoothness: 4,
    sketchWash: 0,
    sketchHatching: 0,
    paperTone: 255,
    thresholdBias: 0.06,
    adaptiveThreshold: true,
  },
  /** Cartoon subject on a warm solid backdrop, like a caricature stall print. */
  portrait: {
    style: 'cartoon',
    mode: 'color',
    edgeStrength: 0.85,
    edgeThickness: 1,
    posterizeLevels: 7,
    smoothness: 3,
    saturation: 1.35,
    exaggeration: 0.15,
    background: 'solid',
    backgroundColor: '#f0b429',
    subjectRadiusX: 0.38,
    subjectRadiusY: 0.5,
    subjectFeather: 0.16,
  },
};

export const PRESET_NAMES = Object.keys(PRESETS) as PresetName[];
