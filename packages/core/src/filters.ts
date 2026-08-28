/**
 * Pure, dependency-free pixel operations. Every function works on plain
 * `ImageData`, so they run in the main thread, a worker, or Node with a
 * canvas polyfill. All operations mutate and return the input unless noted.
 */

const clamp255 = (value: number): number => (value < 0 ? 0 : value > 255 ? 255 : value);

/** Rec. 709 luminance of a pixel. */
export function luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Collapses an image to grayscale in place. */
export function toGrayscale(image: ImageData): ImageData {
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    const value = luma(data[i], data[i + 1], data[i + 2]);
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
  }
  return image;
}

/** Extracts a single-channel luminance plane. */
export function grayscalePlane(image: ImageData): Uint8ClampedArray {
  const { data, width, height } = image;
  const out = new Uint8ClampedArray(width * height);
  for (let p = 0, i = 0; p < out.length; p += 1, i += 4) {
    out[p] = luma(data[i], data[i + 1], data[i + 2]);
  }
  return out;
}

/**
 * Separable box blur. Three passes closely approximate a Gaussian while
 * staying O(n) per pass — fast enough for interactive sliders.
 */
export function boxBlur(image: ImageData, radius: number, passes = 3): ImageData {
  const r = Math.max(0, Math.floor(radius));
  const fraction = radius - r;

  // Fractional radii are honoured by blending the two neighbouring integer
  // radii, so a slider at 3.4 lands genuinely between 3 and 4 instead of
  // silently snapping. The extra pass only runs when a fraction is present.
  if (fraction > 0.001) {
    const lower = cloneImageData(image);
    if (r > 0) boxBlurInt(lower, r, passes);
    boxBlurInt(image, r + 1, passes);
    blend(lower, image, fraction);
    image.data.set(lower.data);
    return image;
  }
  return boxBlurInt(image, r, passes);
}

function boxBlurInt(image: ImageData, radius: number, passes: number): ImageData {
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return image;
  const { width, height, data } = image;
  let src = data;
  let tmp = new Uint8ClampedArray(data.length);

  for (let pass = 0; pass < passes; pass += 1) {
    blurPass(src, tmp, width, height, r, true);
    blurPass(tmp, src, width, height, r, false);
  }
  tmp = null as unknown as Uint8ClampedArray;
  return image;
}

function blurPass(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  horizontal: boolean,
): void {
  const outer = horizontal ? height : width;
  const inner = horizontal ? width : height;
  const stepInner = horizontal ? 4 : width * 4;
  const stepOuter = horizontal ? width * 4 : 4;

  for (let o = 0; o < outer; o += 1) {
    const rowStart = o * stepOuter;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let sumA = 0;
    let count = 0;

    for (let i = 0; i <= radius && i < inner; i += 1) {
      const idx = rowStart + i * stepInner;
      sumR += src[idx];
      sumG += src[idx + 1];
      sumB += src[idx + 2];
      sumA += src[idx + 3];
      count += 1;
    }

    for (let i = 0; i < inner; i += 1) {
      const idx = rowStart + i * stepInner;
      dst[idx] = sumR / count;
      dst[idx + 1] = sumG / count;
      dst[idx + 2] = sumB / count;
      dst[idx + 3] = sumA / count;

      const addIndex = i + radius + 1;
      if (addIndex < inner) {
        const a = rowStart + addIndex * stepInner;
        sumR += src[a];
        sumG += src[a + 1];
        sumB += src[a + 2];
        sumA += src[a + 3];
        count += 1;
      }
      const removeIndex = i - radius;
      if (removeIndex >= 0) {
        const s = rowStart + removeIndex * stepInner;
        sumR -= src[s];
        sumG -= src[s + 1];
        sumB -= src[s + 2];
        sumA -= src[s + 3];
        count -= 1;
      }
    }
  }
}

/**
 * Kuwahara edge-preserving smoothing — the workhorse behind a clean cartoon /
 * painterly look. Each pixel takes the mean colour of whichever of its four
 * overlapping quadrant windows has the lowest luminance variance, so flat
 * regions flatten while edges stay razor sharp (unlike a plain blur, which
 * smears them and leaves posterization looking blotchy).
 *
 * Implemented with sliding-window box means, so it is O(width × height)
 * regardless of radius.
 */
export function kuwahara(image: ImageData, radius: number): ImageData {
  // The quadrant window is half the radius. Interpolating on the window size
  // (rather than on the radius) means every step of the control changes the
  // result — rounding the radius would make 3 and 4 render identically.
  const window = Math.max(1, radius / 2);
  const whole = Math.floor(window);
  const fraction = window - whole;

  if (fraction > 0.001) {
    const lower = cloneImageData(image);
    kuwaharaWindow(lower, whole);
    kuwaharaWindow(image, whole + 1);
    blend(lower, image, fraction);
    image.data.set(lower.data);
    return image;
  }
  return kuwaharaWindow(image, whole);
}

function kuwaharaWindow(image: ImageData, windowSize: number): ImageData {
  const { width, height, data } = image;
  const count = width * height;
  const q = Math.max(1, Math.round(windowSize));

  const meanOf = (channel: 0 | 1 | 2 | 3 | 4): Float32Array => {
    const plane = new Float32Array(count);
    for (let p = 0, i = 0; p < count; p += 1, i += 4) {
      if (channel < 3) {
        plane[p] = data[i + channel];
      } else {
        const l = luma(data[i], data[i + 1], data[i + 2]);
        plane[p] = channel === 3 ? l : l * l;
      }
    }
    return boxMeanPlane(plane, width, height, q);
  };

  const mR = meanOf(0);
  const mG = meanOf(1);
  const mB = meanOf(2);
  const mL = meanOf(3);
  const mL2 = meanOf(4);

  const variance = new Float32Array(count);
  for (let p = 0; p < count; p += 1) {
    const v = mL2[p] - mL[p] * mL[p];
    variance[p] = v > 0 ? v : 0;
  }

  for (let y = 0; y < height; y += 1) {
    const up = Math.max(0, y - q);
    const down = Math.min(height - 1, y + q);
    for (let x = 0; x < width; x += 1) {
      const left = Math.max(0, x - q);
      const right = Math.min(width - 1, x + q);

      let best = up * width + left;
      let bestVariance = variance[best];
      const candidates = [up * width + right, down * width + left, down * width + right];
      for (let c = 0; c < 3; c += 1) {
        const idx = candidates[c];
        if (variance[idx] < bestVariance) {
          bestVariance = variance[idx];
          best = idx;
        }
      }

      const i = (y * width + x) * 4;
      data[i] = mR[best];
      data[i + 1] = mG[best];
      data[i + 2] = mB[best];
    }
  }
  return image;
}

/** Sliding-window box mean of a single plane, with edge-clamped window sizes. */
export function boxMeanPlane(src: Float32Array, width: number, height: number, radius: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let sum = 0;
    let n = 0;
    for (let x = 0; x <= radius && x < width; x += 1) {
      sum += src[row + x];
      n += 1;
    }
    for (let x = 0; x < width; x += 1) {
      tmp[row + x] = sum / n;
      const add = x + radius + 1;
      if (add < width) {
        sum += src[row + add];
        n += 1;
      }
      const drop = x - radius;
      if (drop >= 0) {
        sum -= src[row + drop];
        n -= 1;
      }
    }
  }

  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    let n = 0;
    for (let y = 0; y <= radius && y < height; y += 1) {
      sum += tmp[y * width + x];
      n += 1;
    }
    for (let y = 0; y < height; y += 1) {
      out[y * width + x] = sum / n;
      const add = y + radius + 1;
      if (add < height) {
        sum += tmp[add * width + x];
        n += 1;
      }
      const drop = y - radius;
      if (drop >= 0) {
        sum -= tmp[drop * width + x];
        n -= 1;
      }
    }
  }
  return out;
}

export interface ColorAdjustment {
  brightness?: number;
  contrast?: number;
  saturation?: number;
}

/** Brightness (-1..1), contrast (0..3) and saturation (0..3) in one pass. */
export function adjustColor(image: ImageData, { brightness = 0, contrast = 1, saturation = 1 }: ColorAdjustment): ImageData {
  const { data } = image;
  const shift = brightness * 255;
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    if (saturation !== 1) {
      const l = luma(r, g, b);
      r = l + (r - l) * saturation;
      g = l + (g - l) * saturation;
      b = l + (b - l) * saturation;
    }
    if (contrast !== 1) {
      r = (r - 128) * contrast + 128;
      g = (g - 128) * contrast + 128;
      b = (b - 128) * contrast + 128;
    }
    data[i] = clamp255(r + shift);
    data[i + 1] = clamp255(g + shift);
    data[i + 2] = clamp255(b + shift);
  }
  return image;
}

/** Quantizes each channel into `levels` steps — the flat-shading cartoon look. */
export function posterize(image: ImageData, levels: number): ImageData {
  const steps = Math.max(2, Math.min(64, levels));
  const size = 255 / (steps - 1);
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v += 1) lut[v] = Math.round(Math.round(v / size) * size);

  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = lut[data[i]];
    data[i + 1] = lut[data[i + 1]];
    data[i + 2] = lut[data[i + 2]];
  }
  return image;
}

/**
 * Cel-shading quantizer that works in luma/chroma space instead of per-channel RGB.
 *
 * Quantizing R, G and B independently is what makes naive cartoon filters look
 * blotchy: sensor noise pushes neighbouring pixels across different channel
 * boundaries, so flat surfaces break into rainbow patches. Here luminance is
 * quantized into `levels` bands, chroma is de-noised and quantized far more
 * coarsely, and hue therefore stays stable across a region.
 */
export function posterizeCel(image: ImageData, levels: number, chromaSmoothing = 3): ImageData {
  const { width, height, data } = image;
  const count = width * height;
  const steps = Math.max(2, Math.min(64, levels));

  const y = new Float32Array(count);
  const cb = new Float32Array(count);
  const cr = new Float32Array(count);

  for (let p = 0, i = 0; p < count; p += 1, i += 4) {
    const l = luma(data[i], data[i + 1], data[i + 2]);
    y[p] = l;
    cb[p] = data[i + 2] - l;
    cr[p] = data[i] - l;
  }

  // Chroma carries most of the noise and almost none of the detail — blurring it
  // is invisible to the eye but removes the colour speckle before quantization.
  if (chromaSmoothing > 0) {
    const smoothed = [cb, cr].map((plane) => blurPlane(plane, width, height, Math.round(chromaSmoothing)));
    smoothed[0].forEach((v, idx) => (cb[idx] = v));
    smoothed[1].forEach((v, idx) => (cr[idx] = v));
  }

  const lumaStep = 255 / (steps - 1);
  // Chroma is quantized far more finely than luma: heavy chroma banding reads as
  // washed-out or wrongly-tinted skin, while the eye reads the cel-shading from
  // the luma bands anyway.
  const chromaStep = 255 / Math.max(8, steps * 3);

  for (let p = 0, i = 0; p < count; p += 1, i += 4) {
    const qy = Math.round(y[p] / lumaStep) * lumaStep;
    const qcb = Math.round(cb[p] / chromaStep) * chromaStep;
    const qcr = Math.round(cr[p] / chromaStep) * chromaStep;

    const r = qy + qcr;
    const b = qy + qcb;
    const g = (qy - 0.2126 * r - 0.0722 * b) / 0.7152;

    data[i] = clamp255(r);
    data[i + 1] = clamp255(g);
    data[i + 2] = clamp255(b);
  }
  return image;
}

/** Separable box blur over a single float plane. */
function blurPlane(src: Float32Array, width: number, height: number, radius: number): Float32Array {
  const r = Math.max(1, radius);
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let sum = 0;
    let n = 0;
    for (let x = 0; x <= r && x < width; x += 1) {
      sum += src[row + x];
      n += 1;
    }
    for (let x = 0; x < width; x += 1) {
      tmp[row + x] = sum / n;
      const add = x + r + 1;
      if (add < width) {
        sum += src[row + add];
        n += 1;
      }
      const drop = x - r;
      if (drop >= 0) {
        sum -= src[row + drop];
        n -= 1;
      }
    }
  }

  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    let n = 0;
    for (let y = 0; y <= r && y < height; y += 1) {
      sum += tmp[y * width + x];
      n += 1;
    }
    for (let y = 0; y < height; y += 1) {
      out[y * width + x] = sum / n;
      const add = y + r + 1;
      if (add < height) {
        sum += tmp[add * width + x];
        n += 1;
      }
      const drop = y - r;
      if (drop >= 0) {
        sum -= tmp[drop * width + x];
        n -= 1;
      }
    }
  }
  return out;
}

/** Sobel gradient magnitude, normalized to 0..1. */
export function sobelMagnitude(plane: Uint8ClampedArray, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const tl = plane[i - width - 1];
      const t = plane[i - width];
      const tr = plane[i - width + 1];
      const l = plane[i - 1];
      const r = plane[i + 1];
      const bl = plane[i + width - 1];
      const b = plane[i + width];
      const br = plane[i + width + 1];

      const gx = tl + 2 * l + bl - (tr + 2 * r + br);
      const gy = tl + 2 * t + tr - (bl + 2 * b + br);
      out[i] = Math.min(1, Math.sqrt(gx * gx + gy * gy) / 1020);
    }
  }
  return out;
}

/** Gradient magnitude (0..1) plus its direction, per pixel. */
export interface GradientField {
  magnitude: Float32Array;
  /** Radians, `-PI/2 .. PI/2`, perpendicular to the edge. */
  angle: Float32Array;
}

/**
 * Colour-aware Sobel that also reports edge direction, so strokes can be thinned
 * with non-maximum suppression. The channel with the strongest response wins,
 * which keeps edges between equally-bright colours.
 */
export function sobelGradientColor(image: ImageData): GradientField {
  const { data, width, height } = image;
  const magnitude = new Float32Array(width * height);
  const angle = new Float32Array(width * height);
  const stride = width * 4;

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      let best = 0;
      let bestGx = 0;
      let bestGy = 0;

      for (let c = 0; c < 3; c += 1) {
        const p = i * 4 + c;
        const tl = data[p - stride - 4];
        const t = data[p - stride];
        const tr = data[p - stride + 4];
        const l = data[p - 4];
        const r = data[p + 4];
        const bl = data[p + stride - 4];
        const b = data[p + stride];
        const br = data[p + stride + 4];

        const gx = tl + 2 * l + bl - (tr + 2 * r + br);
        const gy = tl + 2 * t + tr - (bl + 2 * b + br);
        const mag = Math.sqrt(gx * gx + gy * gy);
        if (mag > best) {
          best = mag;
          bestGx = gx;
          bestGy = gy;
        }
      }

      magnitude[i] = Math.min(1, best / 1020);
      angle[i] = Math.atan2(bestGy, bestGx);
    }
  }
  return { magnitude, angle };
}

/**
 * Non-maximum suppression: keeps a pixel only where it is the local peak along
 * the gradient direction. This is what turns a fat smear of "edginess" into a
 * one-pixel drawn line — thickness is then a deliberate choice, not a by-product.
 */
export function nonMaxSuppress(field: GradientField, width: number, height: number): Float32Array {
  const { magnitude, angle } = field;
  const out = new Float32Array(magnitude.length);

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const value = magnitude[i];
      if (value <= 0) continue;

      // Quantize the direction to one of four neighbour pairs.
      let deg = (angle[i] * 180) / Math.PI;
      if (deg < 0) deg += 180;
      let a: number;
      let b: number;
      if (deg < 22.5 || deg >= 157.5) {
        a = magnitude[i - 1];
        b = magnitude[i + 1];
      } else if (deg < 67.5) {
        a = magnitude[i - width - 1];
        b = magnitude[i + width + 1];
      } else if (deg < 112.5) {
        a = magnitude[i - width];
        b = magnitude[i + width];
      } else {
        a = magnitude[i - width + 1];
        b = magnitude[i + width - 1];
      }
      if (value >= a && value >= b) out[i] = value;
    }
  }
  return out;
}

/**
 * Hysteresis edge linking: keeps pixels above `high`, plus anything above `low`
 * that connects to them. Isolated specks — fabric weave, film grain, skin pores —
 * never reach a strong edge, so they disappear instead of becoming halftone dots.
 */
export function hysteresis(mask: Float32Array, width: number, height: number, low: number, high: number): Float32Array {
  const out = new Float32Array(mask.length);
  const stack: number[] = [];

  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i] >= high) {
      out[i] = mask[i];
      stack.push(i);
    }
  }

  while (stack.length > 0) {
    const i = stack.pop() as number;
    const x = i % width;
    const y = (i / width) | 0;

    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const n = ny * width + nx;
        if (out[n] === 0 && mask[n] >= low) {
          out[n] = mask[n];
          stack.push(n);
        }
      }
    }
  }
  return out;
}

/** A smoothed local orientation, with a confidence weight per pixel. */
export interface OrientationField {
  /** Radians. The direction to draw *along* — i.e. following the form. */
  angle: Float32Array;
  /** 0..1 — how strongly the local structure agrees on that direction. */
  weight: Float32Array;
}

/**
 * Builds a smoothed orientation field from image structure.
 *
 * Directions are averaged as doubled angles (`2θ` vectors) rather than raw
 * radians: orientation is 180°-periodic, so averaging 179° and 1° directly gives
 * 90° — exactly wrong — while the doubled-angle form gives 0°, which is right.
 * The result is the direction that runs *along* edges, so strokes drawn on it
 * wrap around a form instead of cutting across it.
 */
export function orientationField(image: ImageData, smoothing = 12): OrientationField {
  const { width, height } = image;
  const field = sobelGradientColor(image);
  const count = width * height;

  const doubledX = new Float32Array(count);
  const doubledY = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const magnitude = field.magnitude[i];
    const doubled = 2 * field.angle[i];
    doubledX[i] = Math.cos(doubled) * magnitude;
    doubledY[i] = Math.sin(doubled) * magnitude;
  }

  const smoothX = boxMeanPlane(doubledX, width, height, smoothing);
  const smoothY = boxMeanPlane(doubledY, width, height, smoothing);

  const rawWeight = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    // Only genuine structure earns the right to bend a stroke. Weak, noisy
    // orientation (flat regions, specular highlights) would otherwise swirl.
    const magnitude = Math.hypot(smoothX[i], smoothY[i]);
    const confidence = (magnitude * 8 - 0.08) / 0.27;
    const clamped = confidence < 0 ? 0 : confidence > 1 ? 1 : confidence;
    rawWeight[i] = clamped * clamped * (3 - 2 * clamped);
  }

  // The weight is smoothed as hard as the angle. Anything that modulates stroke
  // direction must be low-frequency: a direction that jitters pixel to pixel
  // turns the stroke phase field into noise, which shows up as moiré — extra
  // lines at a fraction of the intended spacing.
  const weight = boxMeanPlane(rawWeight, width, height, smoothing);

  const angle = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    // Perpendicular to the gradient == along the edge.
    angle[i] = 0.5 * Math.atan2(smoothY[i], smoothX[i]) + Math.PI / 2;
  }
  return { angle, weight };
}

/** Blurs a 0..1 mask so thinned strokes regain anti-aliased edges. */
export function softenMask(mask: Float32Array, width: number, height: number, radius = 1): Float32Array {
  return blurPlane(mask instanceof Float32Array ? mask : Float32Array.from(mask), width, height, radius);
}

/**
 * Adaptive (local mean) threshold using an integral image. Produces far cleaner
 * ink lines than a global threshold on unevenly lit photographs.
 */
export function adaptiveThresholdMask(
  plane: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  bias: number,
): Float32Array {
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let rowSum = 0;
    for (let x = 0; x < width; x += 1) {
      rowSum += plane[y * width + x];
      integral[(y + 1) * (width + 1) + (x + 1)] = integral[y * (width + 1) + (x + 1)] + rowSum;
    }
  }

  const out = new Float32Array(width * height);
  const r = Math.max(1, Math.round(radius));
  const offset = bias * 255;

  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(height - 1, y + r);
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[(y1 + 1) * (width + 1) + (x1 + 1)] -
        integral[y0 * (width + 1) + (x1 + 1)] -
        integral[(y1 + 1) * (width + 1) + x0] +
        integral[y0 * (width + 1) + x0];
      const mean = sum / area;
      const value = plane[y * width + x];
      // How far below the local mean this pixel sits => ink coverage.
      out[y * width + x] = Math.max(0, Math.min(1, (mean - offset - value) / 32));
    }
  }
  return out;
}

/**
 * Per-channel Sobel, keeping the strongest response. Unlike a luma-only
 * gradient this also finds edges between colours of similar brightness
 * (red on blue, for example), which matters a lot for cartoon outlines.
 */
export function sobelMagnitudeColor(image: ImageData): Float32Array {
  const { data, width, height } = image;
  const out = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      let best = 0;
      for (let c = 0; c < 3; c += 1) {
        const p = i * 4 + c;
        const w = width * 4;
        const tl = data[p - w - 4];
        const t = data[p - w];
        const tr = data[p - w + 4];
        const l = data[p - 4];
        const r = data[p + 4];
        const bl = data[p + w - 4];
        const b = data[p + w];
        const br = data[p + w + 4];
        const gx = tl + 2 * l + bl - (tr + 2 * r + br);
        const gy = tl + 2 * t + tr - (bl + 2 * b + br);
        const mag = Math.sqrt(gx * gx + gy * gy) / 1020;
        if (mag > best) best = mag;
      }
      out[i] = best > 1 ? 1 : best;
    }
  }
  return out;
}

/** Grayscale dilation — thickens the ink strokes. */
export function dilate(mask: Float32Array, width: number, height: number, radius: number): Float32Array {
  const whole = Math.max(0, Math.floor(radius));
  const fraction = radius - whole;

  // Fractional line thickness: interpolate between the two integer dilations.
  if (fraction > 0.001) {
    const lower = whole === 0 ? mask : dilateInt(mask, width, height, whole);
    const upper = dilateInt(mask, width, height, whole + 1);
    const out = new Float32Array(mask.length);
    for (let i = 0; i < out.length; i += 1) {
      out[i] = lower[i] * (1 - fraction) + upper[i] * fraction;
    }
    return out;
  }
  return dilateInt(mask, width, height, whole);
}

function dilateInt(mask: Float32Array, width: number, height: number, radius: number): Float32Array {
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return mask;
  const tmp = new Float32Array(mask.length);
  const out = new Float32Array(mask.length);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let max = 0;
      for (let k = -r; k <= r; k += 1) {
        const xx = x + k;
        if (xx < 0 || xx >= width) continue;
        const v = mask[y * width + xx];
        if (v > max) max = v;
      }
      tmp[y * width + x] = max;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let max = 0;
      for (let k = -r; k <= r; k += 1) {
        const yy = y + k;
        if (yy < 0 || yy >= height) continue;
        const v = tmp[yy * width + x];
        if (v > max) max = v;
      }
      out[y * width + x] = max;
    }
  }
  return out;
}

/** Multiplies dark ink over the image using the supplied 0..1 coverage mask. */
export function compositeInk(image: ImageData, mask: Float32Array, strength: number): ImageData {
  if (strength <= 0) return image;
  const { data } = image;
  for (let p = 0, i = 0; p < mask.length; p += 1, i += 4) {
    const ink = mask[p] * strength;
    if (ink <= 0) continue;
    const keep = 1 - ink;
    data[i] = data[i] * keep;
    data[i + 1] = data[i + 1] * keep;
    data[i + 2] = data[i + 2] * keep;
  }
  return image;
}

/**
 * Radial caricature warp: bulges the centre of the frame and gently pinches the
 * edges, the classic "big head" exaggeration. Bilinear sampled.
 */
export function radialExaggeration(image: ImageData, strength: number): ImageData {
  if (strength <= 0) return image;
  const { width, height, data } = image;
  const src = new Uint8ClampedArray(data);
  const cx = width / 2;
  const cy = height / 2;
  const maxR = Math.sqrt(cx * cx + cy * cy);
  const amount = Math.min(1, strength) * 0.6;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const idx = (y * width + x) * 4;
      if (dist < 0.0001) {
        data[idx] = src[idx];
        data[idx + 1] = src[idx + 1];
        data[idx + 2] = src[idx + 2];
        data[idx + 3] = src[idx + 3];
        continue;
      }
      const norm = dist / maxR;
      // norm^(1+amount) < norm for norm<1 => sample closer to the centre => magnify.
      const warped = Math.pow(norm, 1 + amount) * maxR;
      const scale = warped / dist;
      const sx = cx + dx * scale;
      const sy = cy + dy * scale;
      sampleBilinear(src, width, height, sx, sy, data, idx);
    }
  }
  return image;
}

function sampleBilinear(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  dst: Uint8ClampedArray,
  dstIndex: number,
): void {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const cx0 = Math.max(0, Math.min(width - 1, x0));
  const cy0 = Math.max(0, Math.min(height - 1, y0));

  const i00 = (cy0 * width + cx0) * 4;
  const i10 = (cy0 * width + x1) * 4;
  const i01 = (y1 * width + cx0) * 4;
  const i11 = (y1 * width + x1) * 4;

  for (let c = 0; c < 4; c += 1) {
    const top = src[i00 + c] * (1 - fx) + src[i10 + c] * fx;
    const bottom = src[i01 + c] * (1 - fx) + src[i11 + c] * fx;
    dst[dstIndex + c] = top * (1 - fy) + bottom * fy;
  }
}

/** Blends `overlay` into `base` by `alpha` (0..1). Both must share dimensions. */
export function blend(base: ImageData, overlay: ImageData, alpha: number): ImageData {
  const a = Math.max(0, Math.min(1, alpha));
  if (a === 0) return base;
  const bd = base.data;
  const od = overlay.data;
  for (let i = 0; i < bd.length; i += 4) {
    bd[i] = bd[i] * (1 - a) + od[i] * a;
    bd[i + 1] = bd[i + 1] * (1 - a) + od[i + 1] * a;
    bd[i + 2] = bd[i + 2] * (1 - a) + od[i + 2] * a;
  }
  return base;
}

export function cloneImageData(image: ImageData): ImageData {
  if (typeof ImageData !== 'undefined') {
    return new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
  }
  return { data: new Uint8ClampedArray(image.data), width: image.width, height: image.height } as ImageData;
}
