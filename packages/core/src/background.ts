import { boxBlur, cloneImageData } from './filters';
import type { CaricatureConfig } from './types';

export type RGB = [number, number, number];

const NAMED: Record<string, RGB> = {
  white: [255, 255, 255],
  black: [0, 0, 0],
  transparent: [0, 0, 0],
};

/** Parses `#rgb`, `#rrggbb`, `rgb()` / `rgba()` and a few names. Falls back to white. */
export function parseColor(input: string, fallback: RGB = [255, 255, 255]): RGB {
  if (!input) return fallback;
  const value = input.trim().toLowerCase();

  if (NAMED[value]) return NAMED[value];

  if (value.startsWith('#')) {
    const hex = value.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ];
    }
    if (hex.length === 6 || hex.length === 8) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
      ];
    }
    return fallback;
  }

  const match = /rgba?\(([^)]+)\)/.exec(value);
  if (match) {
    const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    if (parts.length >= 3 && parts.every((n) => Number.isFinite(n))) {
      return [parts[0], parts[1], parts[2]];
    }
  }
  return fallback;
}

/**
 * Heuristic portrait matte: a feathered ellipse over the subject area.
 * Zero dependencies and instant, but it follows an oval rather than the person —
 * supply a `SegmentationDriver` when you need a pixel-accurate cutout.
 */
export function buildEllipseMask(width: number, height: number, config: CaricatureConfig): Float32Array {
  const mask = new Float32Array(width * height);
  const cx = config.subjectX * width;
  const cy = config.subjectY * height;
  const rx = Math.max(1, config.subjectRadiusX * width);
  const ry = Math.max(1, config.subjectRadiusY * height);
  const feather = Math.max(0.001, config.subjectFeather);

  for (let y = 0; y < height; y += 1) {
    const dy = (y - cy) / ry;
    for (let x = 0; x < width; x += 1) {
      const dx = (x - cx) / rx;
      const distance = Math.sqrt(dx * dx + dy * dy);
      // 1 well inside the ellipse, ramping to 0 across the feather band.
      const value = (1 + feather - distance) / feather;
      mask[y * width + x] = value <= 0 ? 0 : value >= 1 ? 1 : value;
    }
  }
  return mask;
}

/** Normalizes whatever a `SegmentationDriver` returned into a 0..1 matte. */
export function toMask(
  output: Float32Array | ImageData,
  width: number,
  height: number,
): Float32Array {
  if (output instanceof Float32Array) {
    if (output.length === width * height) return output;
    return resampleMask(output, Math.round(Math.sqrt((output.length * width) / height)), output.length, width, height);
  }

  const { data, width: sw, height: sh } = output;
  const plane = new Float32Array(sw * sh);
  let opaque = true;
  for (let p = 0, i = 3; p < plane.length; p += 1, i += 4) {
    if (data[i] < 250) opaque = false;
  }
  for (let p = 0, i = 0; p < plane.length; p += 1, i += 4) {
    // Alpha mattes are the common case; fall back to luminance for opaque masks.
    plane[p] = opaque ? (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255 : data[i + 3] / 255;
  }
  if (sw === width && sh === height) return plane;
  return resampleMask(plane, sw, sh, width, height);
}

/** Nearest-neighbour matte resize — masks are soft, so this is plenty. */
function resampleMask(src: Float32Array, sw: number, sh: number, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  if (sw <= 0 || sh <= 0) return out;
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(sh - 1, Math.floor((y * sh) / height));
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(sw - 1, Math.floor((x * sw) / width));
      out[y * width + x] = src[sy * sw + sx];
    }
  }
  return out;
}

/**
 * Replaces everything outside the matte with the configured background:
 * a blurred copy of the image, a solid fill, a linear gradient, or transparency.
 * Mutates and returns `image`.
 */
export function applyBackground(image: ImageData, mask: Float32Array, config: CaricatureConfig): ImageData {
  const type = config.background;
  if (type === 'original') return image;

  const { width, height, data } = image;

  let blurred: Uint8ClampedArray | null = null;
  if (type === 'blur') {
    const copy = cloneImageData(image);
    boxBlur(copy, Math.max(1, Math.round(config.backgroundBlur)), 3);
    blurred = copy.data;
  }

  const solid = parseColor(config.backgroundColor);
  const from = parseColor(config.backgroundGradientFrom);
  const to = parseColor(config.backgroundGradientTo);

  // Precompute the gradient axis so the per-pixel work stays a lerp.
  const angle = ((config.backgroundGradientAngle % 360) + 360) % 360;
  const radians = (angle * Math.PI) / 180;
  const dirX = Math.cos(radians);
  const dirY = Math.sin(radians);
  const projections = [0, dirX * (width - 1), dirY * (height - 1), dirX * (width - 1) + dirY * (height - 1)];
  const min = Math.min(...projections);
  const span = Math.max(...projections) - min || 1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = y * width + x;
      const subject = mask[p];
      if (subject >= 0.999) continue;
      const i = p * 4;

      if (type === 'transparent') {
        data[i + 3] = Math.round(subject * 255);
        continue;
      }

      let r: number;
      let g: number;
      let b: number;
      if (type === 'blur' && blurred) {
        r = blurred[i];
        g = blurred[i + 1];
        b = blurred[i + 2];
      } else if (type === 'gradient') {
        const t = (dirX * x + dirY * y - min) / span;
        r = from[0] + (to[0] - from[0]) * t;
        g = from[1] + (to[1] - from[1]) * t;
        b = from[2] + (to[2] - from[2]) * t;
      } else {
        r = solid[0];
        g = solid[1];
        b = solid[2];
      }

      const inverse = 1 - subject;
      data[i] = data[i] * subject + r * inverse;
      data[i + 1] = data[i + 1] * subject + g * inverse;
      data[i + 2] = data[i + 2] * subject + b * inverse;
    }
  }
  return image;
}
