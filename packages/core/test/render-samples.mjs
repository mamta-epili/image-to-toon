/**
 * Renders a synthetic portrait through every preset and writes PNGs to
 * `packages/core/samples/` — a quick visual regression check that needs no
 * browser and no test image. Run with: npm run samples
 */
import zlib from 'node:zlib';
import fs from 'node:fs';
import { stylize, resolveConfig, PRESETS } from '../dist/index.js';

class ID {
  constructor(d, w, h) { if (typeof d === 'number') { h = w; w = d; d = new Uint8ClampedArray(w * h * 4); } this.data = d; this.width = w; this.height = h; }
}
globalThis.ImageData = ID;

// ---- minimal PNG encoder -------------------------------------------------
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = c ^ (crc >>> 8); }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function writePng(path, img) {
  const { width: w, height: h, data } = img;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; for (let x = 0; x < w * 4; x++) raw[y * (w * 4 + 1) + 1 + x] = data[y * w * 4 + x]; }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  fs.writeFileSync(path, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]));
}

// ---- synthetic "photo": soft bokeh background + a lit portrait -----------
const W = 420, H = 520;
function photo() {
  const im = new ID(W, H); const d = im.data;
  const rnd = (() => { let s = 7; return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); })();
  const put = (x, y, r, g, b) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; };

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = y / H, u = x / W;
    put(x, y, 96 + 60 * t + 24 * Math.sin(u * 7), 104 + 46 * t, 118 + 30 * t + 20 * Math.cos(u * 5));
  }
  for (let k = 0; k < 26; k++) {                        // bokeh blobs
    const bx = rnd() * W, by = rnd() * H * 0.8, br = 18 + rnd() * 46;
    const cr = 150 + rnd() * 90, cg = 140 + rnd() * 80, cb = 130 + rnd() * 100;
    for (let y = by - br; y < by + br; y++) for (let x = bx - br; x < bx + br; x++) {
      const dd = Math.hypot(x - bx, y - by); if (dd > br) continue;
      const a = 0.35 * (1 - dd / br); const i = ((y | 0) * W + (x | 0)) * 4; if (i < 0 || i >= d.length) continue;
      d[i] = d[i] * (1 - a) + cr * a; d[i + 1] = d[i + 1] * (1 - a) + cg * a; d[i + 2] = d[i + 2] * (1 - a) + cb * a;
    }
  }
  const ell = (cx, cy, rx, ry, fn) => { for (let y = cy - ry; y <= cy + ry; y++) for (let x = cx - rx; x <= cx + rx; x++) { const nx = (x - cx) / rx, ny = (y - cy) / ry; if (nx * nx + ny * ny <= 1) fn(x | 0, y | 0, nx, ny); } };

  ell(210, 470, 165, 130, (x, y) => put(x, y, 54, 58, 74));                                   // shoulders
  ell(210, 210, 118, 140, (x, y) => put(x, y, 46, 36, 34));                                   // hair
  ell(208, 232, 92, 116, (x, y, nx, ny) => {                                                  // face, lit from the left
    const shade = 1 - 0.28 * nx + 0.12 * ny;
    put(x, y, 214 * shade, 168 * shade, 138 * shade);
  });
  ell(178, 214, 17, 10, (x, y) => put(x, y, 250, 248, 246));                                  // eye whites
  ell(240, 214, 17, 10, (x, y) => put(x, y, 250, 248, 246));
  ell(178, 214, 7, 7, (x, y) => put(x, y, 42, 34, 30));                                       // irises
  ell(240, 214, 7, 7, (x, y) => put(x, y, 42, 34, 30));
  ell(209, 258, 11, 18, (x, y) => put(x, y, 196, 146, 120));                                  // nose
  ell(209, 300, 30, 13, (x, y) => put(x, y, 168, 84, 88));                                    // mouth
  for (let x = 152; x < 204; x++) for (let y = 192; y < 198; y++) put(x, y, 58, 44, 40);      // brows
  for (let x = 216; x < 268; x++) for (let y = 192; y < 198; y++) put(x, y, 58, 44, 40);

  for (let i = 0; i < d.length; i += 4) {                                                     // sensor noise
    const n = (rnd() - 0.5) * 26;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  return im;
}

const out = new URL('../samples/', import.meta.url).pathname;
fs.mkdirSync(out, { recursive: true });
writePng(`${out}/00-original.png`, photo());

const cases = [
  ['01-cartoon', PRESETS.cartoon],
  ['02-comic', PRESETS.comic],
  ['03-painting', PRESETS.painting],
  ['04-sketch', PRESETS.sketch],
  ['05-marker', PRESETS.marker],
  ['06-portrait-solid-bg', PRESETS.portrait],
  ['07-cartoon-gradient-bg', { ...PRESETS.cartoon, background: 'gradient', backgroundGradientFrom: '#ffd8a8', backgroundGradientTo: '#d0bfff' }],
  ['08-cartoon-blur-bg', { ...PRESETS.cartoon, background: 'blur', backgroundBlur: 18 }],
];
for (const [name, cfg] of cases) {
  const img = photo();
  const t = Date.now();
  stylize(img, resolveConfig(cfg));
  writePng(`${out}/${name}.png`, img);
  console.log(name.padEnd(24), `${Date.now() - t} ms`);
}
