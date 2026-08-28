# image-to-toon

Cross-framework caricature / cartoon image transformation toolkit — a framework-agnostic
Canvas engine plus first-class React and Angular bindings, and three interactive playgrounds.

[![npm](https://img.shields.io/npm/v/image-to-toon?color=14b8a6&label=image-to-toon)](https://www.npmjs.com/package/image-to-toon)
[![npm](https://img.shields.io/npm/v/image-to-toon-react?color=14b8a6&label=image-to-toon-react)](https://www.npmjs.com/package/image-to-toon-react)
[![npm](https://img.shields.io/npm/v/ngx-image-to-toon?color=14b8a6&label=ngx-image-to-toon)](https://www.npmjs.com/package/ngx-image-to-toon)
[![CI](https://github.com/mamta-epili/image-to-toon/actions/workflows/ci.yml/badge.svg)](https://github.com/mamta-epili/image-to-toon/actions/workflows/ci.yml)

### ▶︎ [Try it in the live playground →](https://mamta-epili.github.io/image-to-toon/)

Upload a photo, switch styles, drag the sliders, download the result. Everything runs in your
browser — no upload, no account, no key.


| Package | Install | What it gives you |
| --- | --- | --- |
| [`image-to-toon`](packages/core) | `npm i image-to-toon` | `CaricatureEngine`, the pixel pipeline, exports, AI driver interface |
| [`image-to-toon-react`](packages/react) | `npm i image-to-toon-react` | `useCaricature()` hook + `<CaricatureGenerator />` |
| [`ngx-image-to-toon`](packages/angular) | `npm i ngx-image-to-toon` | `CaricatureService` + standalone `<ngx-caricature-generator>` |

Every package ships ESM **and** CJS builds with complete `.d.ts` declarations
(the Angular package ships Ivy partial-compiled FESM2022 via ng-packagr).

## Features

- **Upload anything** — `File`, `Blob`, drag-and-drop, base64 data URL, or a remote image URL.
- **Validation built in** — size limit, MIME allow-list and maximum source dimensions, with typed error codes.
- **Four styles** — `cartoon` (flat cel shading), `comic` (heavy ink), `painting` (soft brush regions)
  and `sketch` (line drawing on paper), plus seven tuned presets.
- **Real stylization** — Kuwahara edge-preserving smoothing, luma/chroma cel quantization, colour-aware
  Sobel edges with a smoothstep ink curve, adaptive thresholding, and a radial "big head" warp.
- **Background replacement** — `blur`, `solid`, `gradient` or `transparent`, using a tunable subject
  ellipse out of the box or a real cutout via a `SegmentationDriver` (MediaPipe / imgly / your endpoint).
- **Two modes** — `color` and `grayscale`, switchable at runtime.
- **Tunable** — edges, posterization, smoothness, contrast, saturation, brightness, exaggeration,
  paper tone, colour wash, background colours and subject region.
- **Pluggable AI drivers** — ready-made Replicate and HuggingFace drivers (for genuinely redrawn
  caricatures), a generic HTTP driver, or your own implementation.
- **State you can bind to** — `status`, `isProcessing`, `progress`, `error`, `result`, plus lifecycle events.
- **Export & persist** — `downloadImage()`, `getBlob()`, `getBase64()`, `getCanvasElement()`,
  `toFormData()` and `toJSON()` payloads ready for an API call or a database column.

## Repository layout

```
├── packages/
│   ├── core/        # Pure TypeScript Canvas image-processing engine  (tsup → ESM + CJS + d.ts)
│   ├── react/       # React component & useCaricature hook            (tsup → ESM + CJS + d.ts)
│   └── angular/     # Angular standalone component & service          (ng-packagr → FESM2022)
├── playground/
│   ├── vanilla/     # Vite + TypeScript demo (core only)              → http://localhost:5170
│   ├── react/       # Vite + React demo                               → http://localhost:5171
│   └── angular/     # Angular CLI (Vite dev server) demo              → http://localhost:5172
├── package.json     # npm workspaces + pnpm workspaces + Turborepo
├── pnpm-workspace.yaml
├── turbo.json
└── tsconfig.base.json
```

## Getting started

The workspace works with **pnpm** (recommended) or plain **npm workspaces** — both configs are committed.

```bash
# pnpm (Turborepo task graph)
pnpm install
pnpm build            # turbo run build — packages, then playgrounds
pnpm test             # core pixel-pipeline smoke tests

# plain npm workspaces (no Turborepo needed)
npm install
npm run build:npm     # or build:packages / build:playgrounds
npm test

pnpm dev:vanilla      # or: npm run dev:vanilla     → :5170
pnpm dev:react        # or: npm run dev:react       → :5171
pnpm dev:angular      # or: npm run dev:angular     → :5172
```

> `turbo` needs the `packageManager` field, which is pinned to pnpm. If you drive the repo with npm,
> use the `:npm` script variants above — they call the workspaces directly and skip Turborepo.

Playgrounds alias the package **sources**, so edits to `packages/*` hot-reload without a rebuild.

## Quickstart — React

```bash
npm install image-to-toon-react
```

Drop-in component:

```tsx
import { CaricatureGenerator } from 'image-to-toon-react';

export default function App() {
  return (
    <CaricatureGenerator
      config={{ mode: 'color', posterizeLevels: 6, edgeStrength: 0.85 }}
      onResult={(result) => console.log(result.width, result.height, result.durationMs)}
    />
  );
}
```

Or your own UI with the hook:

```tsx
import { useCaricature } from 'image-to-toon-react';

export function Toonify() {
  const toon = useCaricature({ config: { mode: 'grayscale' }, autoProcess: true });

  const save = async () => {
    const body = await toon.toFormData({ format: 'png', fieldName: 'file' });
    await fetch('/api/caricatures', { method: 'POST', body });
  };

  return (
    <>
      <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && toon.process(e.target.files[0])} />

      {toon.isProcessing && <progress value={toon.progress} />}
      {toon.error && <p role="alert">{toon.error.message}</p>}

      {toon.sourceUrl && <img src={toon.sourceUrl} alt="Original" />}
      {toon.resultUrl && <img src={toon.resultUrl} alt="Caricature" />}

      <input
        type="range" min={0} max={1} step={0.05}
        value={toon.config.edgeStrength}
        onChange={(e) => toon.updateConfig({ edgeStrength: Number(e.target.value) })}
      />

      <button onClick={() => toon.setMode(toon.mode === 'color' ? 'grayscale' : 'color')}>Toggle mode</button>
      <button onClick={() => toon.reset()}>Reset</button>
      <button onClick={() => toon.downloadImage({ fileName: 'my-toon', format: 'png' })}>Download</button>
      <button onClick={save}>Save to API</button>
    </>
  );
}
```

## Quickstart — Angular

```bash
npm install ngx-image-to-toon
```

Drop-in standalone component:

```ts
import { Component } from '@angular/core';
import { NgxCaricatureGeneratorComponent, type CaricatureResult } from 'ngx-image-to-toon';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [NgxCaricatureGeneratorComponent],
  template: `
    <ngx-caricature-generator
      [config]="{ mode: 'color', posterizeLevels: 6 }"
      (processed)="onProcessed($event)"
      (failed)="onFailed($event)"
    />
  `,
})
export class AppComponent {
  onProcessed(result: CaricatureResult) { console.log(result.durationMs); }
  onFailed(error: unknown) { console.error(error); }
}
```

Or your own UI with the service:

```ts
import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CaricatureService } from 'ngx-image-to-toon';

@Component({
  selector: 'app-toonify',
  standalone: true,
  imports: [CommonModule],
  providers: [CaricatureService],   // one instance per component
  template: `
    <input type="file" accept="image/*" (change)="onFile($event)" />
    <img *ngIf="toon.resultUrl() as url" [src]="url" alt="Caricature" />
    <button (click)="toon.setMode('grayscale')">Grayscale</button>
    <button (click)="toon.reset()">Reset</button>
    <button (click)="toon.downloadImage({ fileName: 'my-toon' })">Download</button>
  `,
})
export class ToonifyComponent {
  readonly toon = inject(CaricatureService);

  onFile(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) this.toon.process(file);
  }
}
```

`CaricatureService` exposes state as **both** a signal (`toon.state()`) and an observable
(`toon.state$`), so it fits zoneless signal apps and classic RxJS apps alike.

## Quickstart — any framework (or none)

```ts
import { CaricatureEngine } from 'image-to-toon';

const engine = new CaricatureEngine({
  config: { mode: 'color', edgeStrength: 0.9, posterizeLevels: 6 },
  validation: { maxSizeBytes: 5 * 1024 * 1024 },
});

engine.subscribe((state) => render(state));          // every transition
await engine.process(file);                          // File | Blob | dataURL | URL | Canvas | ImageData
await engine.downloadImage({ fileName: 'toon', format: 'webp' });
```

One-shot helpers:

```ts
import { toonify, toonifyToDataUrl } from 'image-to-toon';

const { canvas } = await toonify(file, { mode: 'grayscale' });
const dataUrl = await toonifyToDataUrl('https://example.com/photo.jpg', { posterizeLevels: 4 });
```

## API

### `new CaricatureEngine(options)`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `config` | `Partial<CaricatureConfig>` | see below | Initial pipeline settings |
| `validation` | `Partial<ValidationOptions>` | 10 MB · png/jpeg/webp · ≤ 8192 px | Upload rules |
| `driver` | `AIDriver \| null` | `null` | Route processing to an external AI backend |
| `onStateChange` | `(state) => void` | — | Convenience state subscription |

### `CaricatureConfig`

| Field | Type | Default | Range | Effect |
| --- | --- | --- | --- | --- |
| `mode` | `'color' \| 'grayscale'` | `'color'` | — | Colour cartoon or inked pencil look |
| `edgeStrength` | `number` | `0.85` | 0–1 | Opacity of the ink lines (`0` disables edges) |
| `edgeThickness` | `number` | `1` | 0–4 | Line dilation radius, in pixels |
| `posterizeLevels` | `number` | `6` | 2–32 | Flat colour bands per channel |
| `saturation` | `number` | `1.35` | 0–3 | Colour punch (ignored in grayscale) |
| `contrast` | `number` | `1.15` | 0–3 | Contrast multiplier |
| `brightness` | `number` | `0.02` | −1–1 | Additive brightness |
| `smoothness` | `number` | `3` | 0–12 | Pre-blur that flattens detail into cartoon regions |
| `adaptiveThreshold` | `boolean` | `true` | — | Adds local-mean ink strokes on unevenly lit photos |
| `thresholdBias` | `number` | `0.02` | −0.5–0.5 | Bias for the adaptive threshold |
| `exaggeration` | `number` | `0` | 0–1 | Radial caricature warp around the frame centre |
| `maxDimension` | `number` | `1600` | 64–8192 | Longest output edge; bigger inputs are downscaled |
| `supersample` | `number` | `1` | 1–3 | Render at N× then downscale — anti-aliases strokes; `2` costs ~4× |
| `style` | `CaricatureStyle` | `'cartoon'` | cartoon / comic / painting / sketch | Rendering algorithm |
| `paperTone` | `number` | `253` | 180–255 | Paper brightness for `sketch` |
| `sketchWash` | `number` | `0.22` | 0–1 | Colour wash under `sketch` strokes |
| `sketchHatching` | `number` | `0` | 0–1 | Pencil hatching in shaded areas — off by default, raise for drawn strokes |
| `background` | `BackgroundType` | `'original'` | original / blur / solid / gradient / transparent | Treatment outside the subject |
| `backgroundColor` | `string` | `'#f0b429'` | CSS colour | Fill for `solid` |
| `backgroundGradientFrom` / `To` | `string` | blue → pink | CSS colour | Gradient stops |
| `backgroundGradientAngle` | `number` | `135` | 0–360 | Gradient direction |
| `backgroundBlur` | `number` | `14` | 0–40 | Blur radius for `blur` |
| `subjectX` / `subjectY` | `number` | `0.5` / `0.44` | 0–1 | Centre of the heuristic subject ellipse |
| `subjectRadiusX` / `RadiusY` | `number` | `0.36` / `0.48` | 0.05–1.5 | Size of that ellipse |
| `subjectFeather` | `number` | `0.18` | 0.01–1 | Softness of the subject edge |

Out-of-range numbers are clamped rather than rejected — the engine is always the source of truth,
so binding sliders straight to `state.config` is safe.

**Every numeric control is continuous**, including the ones that look like counts. `posterizeLevels`
accepts `6.5`, and `smoothness`, `edgeThickness` and `backgroundBlur` accept fractional radii — the
filters interpolate between the two neighbouring integer radii rather than snapping, so a slider set
to `3.4` genuinely lands between `3` and `4`. The extra interpolation pass only runs when a fraction
is actually present, so integer values cost exactly what they did before.

### Styles and presets

```ts
engine.setStyle('sketch');          // cartoon | comic | painting | sketch
engine.applyPreset('marker');       // cartoon | comic | painting | sketch | pencil | marker | portrait
```

| Preset | Look |
| --- | --- |
| `cartoon` | Flat cel-shaded colour with clean outlines |
| `comic` | Fewer colour bands, heavy ink — printed-comic feel |
| `painting` | Soft painterly regions, barely any ink |
| `sketch` † | Clean line drawing on paper with a light colour wash — no hatching |
| `pencil` † | The same drawing, shaded with drawn pencil strokes |
| `marker` † | Bold black marker line art on white |
| `portrait` | Cartoon subject on a warm solid backdrop |

A preset is just a partial config, so anything you set afterwards wins.

† The `sketch` style and its three presets are fully supported by the engine but **not offered by the
UI components or playgrounds at the moment**. Opt back in per instance:

```tsx
<CaricatureGenerator
  styles={['cartoon', 'comic', 'painting', 'sketch']}
  presets={['cartoon', 'sketch', 'pencil', 'marker']}
/>
```

or straight from the engine, which never hid it: `engine.setStyle('sketch')`.

### Background replacement

```ts
engine.setBackground('blur', { backgroundBlur: 20 });
engine.setBackground('solid', { backgroundColor: '#f0b429' });
engine.setBackground('gradient', { backgroundGradientFrom: '#ffd8a8', backgroundGradientTo: '#d0bfff' });
engine.setBackground('transparent');                 // export a cut-out PNG
```

Out of the box the subject is a **feathered ellipse** you position with `subjectX` / `subjectY` /
`subjectRadiusX` / `subjectRadiusY` / `subjectFeather` — zero dependencies, instant, but it follows an
oval rather than the person. For a pixel-accurate cutout, plug in a segmentation driver:

```bash
npm i @mediapipe/tasks-vision          # optional peer dependency
```

```ts
import { createMediaPipeSegmentation } from 'image-to-toon';

engine.setSegmentation(createMediaPipeSegmentation());
engine.setBackground('gradient');
```

Also available: `createImglySegmentation()` (`@imgly/background-removal`),
`createRemoteSegmentation({ url })` for your own endpoint, and `createCustomSegmentation(name, fn)`.
If a driver fails the render still succeeds — the heuristic ellipse takes over and the error is
surfaced on `state.error`.

### True caricatures (facial exaggeration)

Filters can restyle a photo; they cannot redraw a face with an exaggerated head, jaw and features the
way a caricature artist does. That needs a generative model, which is what the driver interface is for:

```ts
import { createReplicateDriver, createHuggingFaceDriver } from 'image-to-toon';

// Keep the token server-side and point the driver at your own proxy route.
engine.setDriver(createReplicateDriver({ url: '/api/replicate', version: '<model-version-id>' }));
engine.setDriver(createHuggingFaceDriver({ model: 'owner/cartoonizer', apiToken }));

await engine.process(file);          // same state, progress and export APIs
engine.setDriver(null);              // back to local canvas processing
```

Browsers cannot call `api.replicate.com` directly (no CORS headers), so proxy it through your backend —
which is where an API token belongs anyway.

### Methods

| Method | Returns | Notes |
| --- | --- | --- |
| `load(source)` | `Promise<LoadedImage>` | Validate + decode without stylizing |
| `process(source?)` | `Promise<CaricatureResult>` | Full pipeline; omit `source` to re-render with the current config |
| `cancel()` | `void` | Aborts an in-flight run (AI drivers get the `AbortSignal`) |
| `reset({ keepSource?, keepConfig? })` | `void` | Clears source, result, error and progress |
| `setMode(mode)` / `getMode()` | `CaricatureConfig` / `CaricatureMode` | Runtime mode switch |
| `setStyle(style)` / `getStyle()` | `CaricatureConfig` / `CaricatureStyle` | Runtime style switch |
| `applyPreset(name)` | `CaricatureConfig` | Apply a tuned preset |
| `setBackground(type, options?)` | `CaricatureConfig` | Background treatment + its options |
| `setSegmentation(driver \| null)` | `void` | Subject matte provider |
| `updateConfig(partial)` / `getConfig()` / `resetConfig()` | `CaricatureConfig` | Merged and clamped |
| `setValidation(partial)` | `ValidationOptions` | Change upload rules at runtime |
| `setDriver(driver \| null)` | `void` | Swap the AI backend at runtime |
| `getState()` | `CaricatureState` | `{ status, isProcessing, progress, error, result, source, config }` |
| `subscribe(listener)` | `Unsubscribe` | Fires immediately, then on every transition |
| `on(event, handler)` | `Unsubscribe` | `start`, `progress`, `complete`, `error`, `reset`, `configchange`, `modechange`, `statechange` |
| `destroy()` | `void` | Release listeners and in-flight work |

### Export & persistence

| Method | Returns |
| --- | --- |
| `downloadImage({ fileName, format, quality })` | `Promise<Blob>` — also triggers the browser download |
| `getBlob({ format, quality })` | `Promise<Blob>` |
| `getBase64({ format, quality })` | `Promise<string>` — full `data:` URL |
| `getFile({ fileName, format })` | `Promise<File>` |
| `getObjectUrl({ format })` | `Promise<string>` — remember to `URL.revokeObjectURL()` |
| `getCanvasElement()` / `getSourceCanvas()` | `HTMLCanvasElement \| OffscreenCanvas` |
| `getImageData()` | `ImageData` |
| `toFormData({ fieldName, includeMetadata, extraFields, format })` | `Promise<FormData>` |
| `toJSON({ format, fileName })` | `Promise<CaricaturePayload>` |

`format` is `'png' \| 'jpeg' \| 'webp'` (default `'png'`), `quality` is `0–1` for jpeg/webp.

```ts
// Multipart upload
const body = await engine.toFormData({ fieldName: 'file', extraFields: { userId } });
await fetch('/api/caricatures', { method: 'POST', body });

// JSON / database row
const payload = await engine.toJSON({ format: 'webp', quality: 0.85 });
// { fileName, mimeType, width, height, mode, config, base64, size, createdAt, driver? }
await db.caricatures.insert(payload);
```

### Errors

Every failure surfaces as a `CaricatureError` with a typed `code`:
`INVALID_SOURCE`, `FILE_TOO_LARGE`, `UNSUPPORTED_TYPE`, `DIMENSION_EXCEEDED`, `DECODE_FAILED`,
`NO_SOURCE`, `NO_RESULT`, `ABORTED`, `DRIVER_FAILED`, `EXPORT_FAILED`, `CANVAS_UNAVAILABLE`.

### AI drivers

Any HTTP endpoint can replace the local pipeline:

```ts
import { CaricatureEngine, createRemoteAIDriver } from 'image-to-toon';

const driver = createRemoteAIDriver({
  url: '/api/toonify',                       // your backend, proxying Replicate / HuggingFace
  headers: () => ({ Authorization: `Bearer ${getToken()}` }),
  fieldName: 'image',
  extra: (ctx) => ({ style: ctx.mode }),
});

const engine = new CaricatureEngine({ driver });
```

The endpoint receives multipart `image` + `mode` + `config` (or JSON with `json: true`) and may answer with
binary image data, or JSON containing `image` / `output` / `url` / `result` as a URL or data URL.
For a custom SDK, implement the interface directly:

```ts
import { createCustomDriver } from 'image-to-toon';

const driver = createCustomDriver('replicate', async (blob, ctx) => {
  ctx.onProgress(0.3);
  const output = await replicate.run('owner/model', { input: { image: blob, mode: ctx.mode } });
  return output[0];                          // Blob | data URL | URL | ImageData | Canvas
});
```

### Pixel utilities

The filters are exported individually and work on plain `ImageData`, in the main thread, a worker,
or Node: `stylize`, `boxBlur`, `posterize`, `adjustColor`, `toGrayscale`, `grayscalePlane`,
`sobelMagnitude`, `sobelMagnitudeColor`, `adaptiveThresholdMask`, `dilate`, `compositeInk`,
`radialExaggeration`, `blend`, `cloneImageData`.

### Getting a sharper result

Three levers, in order of impact:

```ts
engine.updateConfig({
  supersample: 2,          // render at 2×, average back down — anti-aliased strokes
  maxDimension: 2400,      // or 0 to disable the cap entirely
  smoothness: 2.5,         // less flattening
  posterizeLevels: 14,     // finer shading
  edgeThickness: 0.5,
});
```

`supersample` is the one that improves *line quality* rather than just retaining
detail: strokes and hatching are rendered on a finer grid and averaged down, so they
arrive anti-aliased instead of snapping to whole pixels. It is quadratic — `2` is
roughly four times the work — so it suits a final export more than live slider
dragging. A practical pattern is to preview at `1` and export at `2`:

```ts
engine.updateConfig({ supersample: 2 });
await engine.process();                    // re-render at full quality
await engine.downloadImage({ format: 'png' });
engine.updateConfig({ supersample: 1 });   // back to responsive editing
```

`maxDimension` caps the working size — anything larger is downscaled before
processing, so raising it retains detail from big photos at a quadratic cost.

## How the pipeline works

1. Optional radial caricature warp (`exaggeration`).
2. **Kuwahara edge-preserving smoothing** — each pixel takes the mean of its lowest-variance quadrant,
   so regions flatten while edges stay sharp. Implemented with sliding-window box means, so it is O(n)
   regardless of radius. (A plain blur here is what makes naive cartoon filters look smeared.)
3. Ink extraction, shaped like Canny rather than a raw threshold, with
   **thresholds derived from each image's own gradient distribution** (the top ~4% of responses
   become strong edges). Absolute thresholds look fine on a contrasty photo and draw almost nothing
   on a soft, back-lit one — whose gradients are an order of magnitude weaker. Percentiles keep line
   density roughly constant across photographs. The stages:
   **colour-aware Sobel** (catches edges between colours of equal brightness) →
   **non-maximum suppression** (thins smears into one-pixel drawn lines, so thickness becomes a
   deliberate choice) → **hysteresis linking** (keeps weak edges only where they connect to strong
   ones, which is what stops fabric weave and skin texture from surviving as halftone stipple) →
   a **smoothstep response curve**. Local-mean adaptive ink is then added, but only adjacent to a
   contour the gradient already found.
4. Colour grading — `brightness`, `contrast`, `saturation`.
5. **Luma/chroma cel quantization** — luminance is banded into `posterizeLevels`, chroma is de-noised
   and quantized far more finely. Quantizing R, G and B independently is what turns sensor noise into
   rainbow blotches; this keeps hue stable across a region.
6. Style rendering — cel shading, comic ink, painterly regions, or for `sketch`: **form-following
   pencil hatching**. Three things make it read as drawn rather than filtered:

   - **Strokes follow the form.** A smoothed orientation field steers each stroke along the local
     structure, so hatching wraps a cheek or a sphere instead of cutting across it. Orientations are
     averaged as doubled angles (`2θ` vectors), because orientation is 180°-periodic — averaging 179°
     and 1° as raw radians gives 90°, exactly wrong. Bend is capped at ~40° from the house angle and
     weighted by structure confidence; unbounded rotation makes the stroke phase field non-monotonic,
     which shows up as swirls around highlights.
   - **Strokes go where there is form.** Shading is gated on local structure, not luminance alone —
     a flat wall or an empty background stays bare paper while a modelled cheek gets worked, and
     genuinely dark areas are shaded regardless. Luminance alone hatches everything equally, which is
     what makes a filter read as blanket texture rather than a drawing.
   - **Tone builds by adding strokes, not fattening them.** Three tiers gate in as shadow deepens:
     one family, then the same direction at half-phase, then a cross direction at a different spacing.
     Highlights above ~86% luminance stay bare paper.
   - **Strokes are hand-drawn, not printed.** They wobble along their length, break into long dashes
     of varying weight, and taper at the ends. Evenly-weighted continuous lines at fixed spacing are
     what make hatching read as a halftone screen.

   Hatching is **off by default** (`sketchHatching: 0`) — `sketch` renders as a clean line drawing with
   smooth tone. Raise it, or pick the `pencil` preset, when you want the drawn strokes.
7. Background replacement using the segmentation matte, or the heuristic ellipse.

## Playgrounds

Each demo has a live before/after preview, a controls panel (drag-and-drop uploader, colour/grayscale
toggle, effect sliders, reset and download) and an **Export & API simulator** panel that shows the real
`getBase64()` / `getBlob()` / `toJSON()` / `toFormData()` payloads with a mock "Send to API" round-trip.

```bash
pnpm dev:vanilla    # core engine, no framework
pnpm dev:react      # useCaricature() + <CaricatureGenerator />
pnpm dev:angular    # CaricatureService + <ngx-caricature-generator>
```

## Publishing

```bash
pnpm build
npm publish packages/core
npm publish packages/react
npm publish packages/angular/dist   # ng-packagr writes the publishable package here
```

Bump the three `version` fields together; `react` and `angular` depend on core by exact version.

## Browser support

Modern evergreen browsers. The engine uses `OffscreenCanvas` when `document` is unavailable
(web workers) and falls back to an `<img>` decode path when `createImageBitmap` is missing.

## License

MIT
