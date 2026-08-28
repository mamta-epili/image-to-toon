import { stylize, resolveConfig, DEFAULT_CONFIG, posterize, toGrayscale, adaptiveThresholdMask, grayscalePlane } from '../dist/index.js';

class ImageDataShim {
  constructor(data, width, height) {
    if (typeof data === 'number') { height = width; width = data; data = new Uint8ClampedArray(width * height * 4); }
    this.data = data; this.width = width; this.height = height;
  }
}
globalThis.ImageData = ImageDataShim;

function makeTestImage(w = 96, h = 96) {
  const img = new ImageDataShim(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const inSquare = x > 24 && x < 72 && y > 24 && y < 72;
    img.data[i] = inSquare ? 200 : 40 + Math.round((x / w) * 60);
    img.data[i + 1] = inSquare ? 60 : 90;
    img.data[i + 2] = inSquare ? 30 : 180;
    img.data[i + 3] = 255;
  }
  return img;
}
const uniq = (img) => { const s = new Set(); for (let i = 0; i < img.data.length; i += 4) s.add(`${img.data[i]},${img.data[i+1]},${img.data[i+2]}`); return s.size; };
const assert = (label, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'} — ${label}`); if (!cond) process.exitCode = 1; };

// 1. config clamping
const cfg = resolveConfig({ posterizeLevels: 999, saturation: -5, mode: 'grayscale', edgeStrength: 0.7 });
assert('clamps posterizeLevels to 32', cfg.posterizeLevels === 32);
assert('clamps saturation to 0', cfg.saturation === 0);
assert('keeps mode grayscale', cfg.mode === 'grayscale');

// 2. posterize reduces colour count
const before = makeTestImage(); const beforeCount = uniq(before);
posterize(before, 4);
assert(`posterize reduces unique colours (${beforeCount} -> ${uniq(before)})`, uniq(before) < beforeCount && uniq(before) <= 64);

// 3. grayscale collapses channels
const g = makeTestImage(); toGrayscale(g);
let grayOk = true; for (let i = 0; i < g.data.length; i += 4) if (g.data[i] !== g.data[i+1] || g.data[i+1] !== g.data[i+2]) grayOk = false;
assert('toGrayscale equalises channels', grayOk);

// 4. adaptive threshold finds a luminance edge (dark square on light ground)
function makeLumaImage(w = 96, h = 96) {
  const img = new ImageDataShim(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const inSquare = x > 24 && x < 72 && y > 24 && y < 72;
    const v = inSquare ? 30 : 220;
    img.data[i] = v; img.data[i+1] = v; img.data[i+2] = v; img.data[i+3] = 255;
  }
  return img;
}
const src = makeLumaImage();
const mask = adaptiveThresholdMask(grayscalePlane(src), src.width, src.height, 6, 0);
const inkPixels = mask.reduce((n, v) => n + (v > 0.3 ? 1 : 0), 0);
assert(`adaptive threshold detects edges (${inkPixels} ink px)`, inkPixels > 20 && inkPixels < src.width * src.height * 0.5);

// 5. full colour pipeline (ink off, so the palette count reflects posterization)
const colour = makeTestImage(); const colourBefore = uniq(colour);
const t0 = Date.now();
stylize(colour, resolveConfig({ mode: 'color', posterizeLevels: 5, edgeStrength: 0 }));
assert(`colour pipeline flattens palette (${colourBefore} -> ${uniq(colour)})`, uniq(colour) < colourBefore);
assert('colour pipeline keeps hue', (() => { for (let i = 0; i < colour.data.length; i += 4) if (colour.data[i] !== colour.data[i+2]) return true; return false; })());

// 6. full grayscale pipeline
const gray = makeTestImage();
stylize(gray, resolveConfig({ mode: 'grayscale' }));
let allGray = true; for (let i = 0; i < gray.data.length; i += 4) if (gray.data[i] !== gray.data[i+2]) allGray = false;
assert('grayscale pipeline is achromatic', allGray);

// 7. edge strength actually darkens
const noEdge = makeTestImage(); stylize(noEdge, resolveConfig({ edgeStrength: 0 }));
const withEdge = makeTestImage(); stylize(withEdge, resolveConfig({ edgeStrength: 1, edgeThickness: 2 }));
const mean = (img) => { let s = 0; for (let i = 0; i < img.data.length; i += 4) s += img.data[i]; return s / (img.data.length / 4); };
assert(`ink darkens output (${mean(noEdge).toFixed(1)} -> ${mean(withEdge).toFixed(1)})`, mean(withEdge) < mean(noEdge));

// 8. progress callback monotonic + reaches 1
const seen = []; stylize(makeTestImage(), resolveConfig({}), (p) => seen.push(p));
assert('progress is monotonic and completes', seen.length > 3 && seen.at(-1) === 1 && seen.every((v, i, a) => i === 0 || v >= a[i-1]));
assert(`96x96 pipeline is fast (${Date.now() - t0} ms for 8 runs)`, Date.now() - t0 < 5000);
assert('DEFAULT_CONFIG is exported intact', DEFAULT_CONFIG.mode === 'color' && DEFAULT_CONFIG.maxDimension === 1600);

// ---------------------------------------------------------------- styles ---
const { PRESETS, kuwahara, buildEllipseMask, applyBackground, parseColor } = await import('../dist/index.js');

const styles = ['cartoon', 'comic', 'painting', 'sketch'];
for (const style of styles) {
  const img = makeTestImage();
  const t = Date.now();
  stylize(img, resolveConfig({ style }));
  const ms = Date.now() - t;
  const changed = (() => { const ref = makeTestImage(); for (let i = 0; i < img.data.length; i += 4) if (img.data[i] !== ref.data[i]) return true; return false; })();
  assert(`style "${style}" renders (${ms} ms)`, changed && ms < 4000);
}

// sketch should be paper-bright on average, painting should stay mid-tone
const sketch = makeLumaImage(); stylize(sketch, resolveConfig({ style: 'sketch', mode: 'grayscale' }));
const painting = makeLumaImage(); stylize(painting, resolveConfig({ style: 'painting' }));
const meanOf = (img) => { let s = 0; for (let i = 0; i < img.data.length; i += 4) s += img.data[i]; return s / (img.data.length / 4); };
assert(`sketch renders on bright paper (corner ${sketch.data[0]})`, sketch.data[0] > 230);
assert('sketch draws dark strokes somewhere', (() => { for (let i = 0; i < sketch.data.length; i += 4) if (sketch.data[i] < 90) return true; return false; })());
assert(`painting keeps mid-tones (mean ${meanOf(painting).toFixed(0)})`, meanOf(painting) > 40 && meanOf(painting) < 230);

// kuwahara flattens while keeping the edge
const k = makeLumaImage(); kuwahara(k, 4);
const edgeKept = Math.abs(k.data[(48 * 96 + 10) * 4] - k.data[(48 * 96 + 48) * 4]) > 120;
assert('kuwahara preserves the hard edge', edgeKept);

// ------------------------------------------------------------ background ---
assert('parses #hex colours', JSON.stringify(parseColor('#f0b429')) === JSON.stringify([240, 180, 41]));
assert('parses short hex', JSON.stringify(parseColor('#fff')) === JSON.stringify([255, 255, 255]));
assert('parses rgb()', JSON.stringify(parseColor('rgb(10, 20, 30)')) === JSON.stringify([10, 20, 30]));

const cfg2 = resolveConfig({ background: 'solid', backgroundColor: '#ff0000' });
const subjectMask = buildEllipseMask(96, 96, cfg2);
assert('ellipse mask is opaque at the centre', subjectMask[48 * 96 + 48] === 1);
assert('ellipse mask is empty at the corner', subjectMask[0] === 0);

const bg = makeTestImage();
applyBackground(bg, subjectMask, cfg2);
const corner = [bg.data[0], bg.data[1], bg.data[2]];
assert(`solid background fills the corner (${corner.join(',')})`, corner[0] === 255 && corner[1] === 0 && corner[2] === 0);

const clear = makeTestImage();
applyBackground(clear, subjectMask, resolveConfig({ background: 'transparent' }));
assert('transparent background clears alpha outside the subject', clear.data[3] === 0 && clear.data[(48 * 96 + 48) * 4 + 3] === 255);

const grad = makeTestImage();
applyBackground(grad, subjectMask, resolveConfig({ background: 'gradient', backgroundGradientFrom: '#000000', backgroundGradientTo: '#ffffff', backgroundGradientAngle: 0 }));
assert('gradient background ramps across the frame', grad.data[0] < grad.data[(95 * 4)]);

// --------------------------------------------------------------- presets ---
assert('ships seven presets', Object.keys(PRESETS).length === 7);
for (const [name, preset] of Object.entries(PRESETS)) {
  const resolved = resolveConfig(preset);
  assert(`preset "${name}" resolves to a valid config`, styles.includes(resolved.style) && resolved.posterizeLevels >= 2);
}

// ------------------------------------------------------------- ink quality ---
const { hysteresis, nonMaxSuppress, sobelGradientColor } = await import('../dist/index.js');

// A frame with one real contour plus isolated specks (fabric weave / grain).
function speckledImage(w = 96, h = 96) {
  const img = new ImageDataShim(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const inShape = x > 20 && x < 76 && y > 20 && y < 76;
    let v = inShape ? 40 : 235;
    if (!inShape && (x % 7 === 0) && (y % 7 === 0)) v = 205;   // isolated specks
    img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  return img;
}

const speckled = speckledImage();
const field = sobelGradientColor(speckled);
const thinned = nonMaxSuppress(field, 96, 96);
const linked = hysteresis(thinned, 96, 96, 0.05, 0.3);

const countAbove = (arr, t) => arr.reduce((n, v) => n + (v > t ? 1 : 0), 0);
assert(
  `non-max suppression thins the contour (${countAbove(field.magnitude, 0.05)} -> ${countAbove(thinned, 0.05)} px)`,
  countAbove(thinned, 0.05) < countAbove(field.magnitude, 0.05),
);
assert(
  `hysteresis drops isolated specks (${countAbove(thinned, 0.05)} -> ${countAbove(linked, 0.05)} px)`,
  countAbove(linked, 0.05) < countAbove(thinned, 0.05) && countAbove(linked, 0.05) > 100,
);

// The speck region must stay clean paper in a sketch render.
const inked = speckledImage();
stylize(inked, resolveConfig({ style: 'sketch', mode: 'grayscale', sketchHatching: 0 }));
const speckPixel = inked.data[((7 * 96) + 7) * 4];        // an isolated speck location
const contourDark = (() => { for (let x = 14; x < 26; x++) if (inked.data[((48 * 96) + x) * 4] < 120) return true; return false; })();
assert(`speck stays paper (${speckPixel})`, speckPixel > 200);
assert('contour is inked', contourDark);

// Hatching should turn flat shadow fill into stroke texture — same overall
// density, far more local variation — and must not touch paper-bright areas.
const flat = makeLumaImage(); stylize(flat, resolveConfig({ style: 'sketch', mode: 'grayscale', sketchHatching: 0 }));
const hatched = makeLumaImage(); stylize(hatched, resolveConfig({ style: 'sketch', mode: 'grayscale', sketchHatching: 1 }));
const region = (img, x0, x1, y0, y1) => { const v = []; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) v.push(img.data[((y * 96) + x) * 4]); return v; };
const std = (v) => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
const flatStd = std(region(flat, 30, 66, 30, 66));
const hatchStd = std(region(hatched, 30, 66, 30, 66));
assert(`hatching textures the shadows (std ${flatStd.toFixed(1)} -> ${hatchStd.toFixed(1)})`, hatchStd > flatStd + 8);
assert('sketch ships without hatching by default', PRESETS.sketch.sketchHatching === 0 && DEFAULT_CONFIG.sketchHatching === 0);
assert('pencil is the hatched variant', PRESETS.pencil.sketchHatching > 0 && PRESETS.pencil.style === 'sketch');
const paperStd = std(region(hatched, 2, 14, 2, 14));
assert(`hatching leaves paper clean (std ${paperStd.toFixed(1)})`, paperStd < 4);

// ------------------------------------------------------ fractional controls ---
// Sliders expose decimals, so the filters must interpolate between integer
// radii instead of silently snapping.
const { posterizeCel } = await import('../dist/index.js');

const diff = (a, b) => { let d = 0; for (let i = 0; i < a.data.length; i += 4) d += Math.abs(a.data[i] - b.data[i]); return d / (a.data.length / 4); };

// A textured image — perfectly flat regions render identically at any radius.
function noisyImage(w = 96, h = 96) {
  const img = new ImageDataShim(w, h);
  let seed = 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const base = x > 40 ? 190 : 70;
    img.data[i] = base + (rnd() - 0.5) * 70;
    img.data[i + 1] = base + (rnd() - 0.5) * 70;
    img.data[i + 2] = base + (rnd() - 0.5) * 70;
    img.data[i + 3] = 255;
  }
  return img;
}

const k3 = noisyImage(); kuwahara(k3, 3);
const k35 = noisyImage(); kuwahara(k35, 3.5);
const k4 = noisyImage(); kuwahara(k4, 4);
assert(`kuwahara honours a fractional radius (Δ3 ${diff(k35, k3).toFixed(2)}, Δ4 ${diff(k35, k4).toFixed(2)})`,
  diff(k35, k3) > 0.05 && diff(k35, k4) > 0.05);

const p6 = makeTestImage(); posterizeCel(p6, 6);
const p65 = makeTestImage(); posterizeCel(p65, 6.5);
assert(`posterizeCel honours fractional levels (Δ ${diff(p65, p6).toFixed(2)})`, diff(p65, p6) > 0.05);

const thin = makeLumaImage(); stylize(thin, resolveConfig({ edgeThickness: 1 }));
const between = makeLumaImage(); stylize(between, resolveConfig({ edgeThickness: 1.5 }));
const thick = makeLumaImage(); stylize(thick, resolveConfig({ edgeThickness: 2 }));
const darkPixels = (img) => { let n = 0; for (let i = 0; i < img.data.length; i += 4) if (img.data[i] < 100) n++; return n; };
assert(`edge thickness is continuous (${darkPixels(thin)} → ${darkPixels(between)} → ${darkPixels(thick)} ink px)`,
  darkPixels(between) >= darkPixels(thin) && darkPixels(between) <= darkPixels(thick) && darkPixels(thick) > darkPixels(thin));

const smooth3 = makeTestImage(); stylize(smooth3, resolveConfig({ smoothness: 3 }));
const smooth34 = makeTestImage(); stylize(smooth34, resolveConfig({ smoothness: 3.4 }));
assert(`smoothness is continuous (Δ ${diff(smooth34, smooth3).toFixed(2)})`, diff(smooth34, smooth3) > 0.05);

// ------------------------------------------------------------ supersample ---
// Supersampling happens in the engine (it needs canvas resampling), so the
// pipeline itself is unaffected — what must hold here is the config contract.
assert('supersample defaults to 1', DEFAULT_CONFIG.supersample === 1);
assert('supersample clamps to its range', resolveConfig({ supersample: 9 }).supersample === 3 && resolveConfig({ supersample: 0.1 }).supersample === 1);
assert('supersample accepts fractional values', resolveConfig({ supersample: 1.5 }).supersample === 1.5);
assert('supersample survives a preset merge', resolveConfig({ ...PRESETS.sketch, supersample: 2 }).supersample === 2);

// ------------------------------------------------- contrast independence ---
// The same subject at full contrast and hazed toward white must both produce
// line work. Fixed thresholds pass the first and silently fail the second.
function hazedCopy(img, strength) {
  const out = new ImageDataShim(new Uint8ClampedArray(img.data), img.width, img.height);
  for (let i = 0; i < out.data.length; i += 4) {
    for (let c = 0; c < 3; c++) out.data[i + c] = out.data[i + c] * (1 - strength) + 235 * strength;
  }
  return out;
}
const inkCount = (img) => { let n = 0; for (let i = 0; i < img.data.length; i += 4) if (img.data[i] < 140) n++; return n; };

const crisp = makeLumaImage();
const hazed = hazedCopy(makeLumaImage(), 0.72);
const crispOut = crisp; stylize(crispOut, resolveConfig({ ...PRESETS.sketch, mode: 'grayscale' }));
const hazedOut = hazed; stylize(hazedOut, resolveConfig({ ...PRESETS.sketch, mode: 'grayscale' }));
const crispInk = inkCount(crispOut);
const hazedInk = inkCount(hazedOut);
assert(`hazy images still get line work (${crispInk} vs ${hazedInk} ink px)`, hazedInk > crispInk * 0.4);
assert('line density stays in a sane band', hazedInk > 50 && hazedInk < crisp.width * crisp.height * 0.4);
