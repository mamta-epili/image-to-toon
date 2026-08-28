import './shared.css';
import {
  CaricatureEngine,
  PRESETS,
  PRESET_NAMES,
  type BackgroundType,
  type CaricatureConfig,
  type CaricatureConfigInput,
  type CaricatureMode,
  type CaricatureState,
  type CaricatureStyle,
  type ExportFormat,
} from '@code_with_me/image-to-toon-core';

interface Slider {
  key: keyof CaricatureConfig;
  label: string;
  min: number;
  max: number;
  step: number;
  /** Only render for these styles. */
  styles?: CaricatureStyle[];
  /** Only render for these background types. */
  backgrounds?: BackgroundType[];
}

const TUNE_SLIDERS: Slider[] = [
  { key: 'edgeStrength', label: 'Edge strength', min: 0, max: 1, step: 0.01 },
  { key: 'edgeThickness', label: 'Edge thickness', min: 0, max: 4, step: 0.05 },
  { key: 'smoothness', label: 'Smoothness', min: 0, max: 12, step: 0.1 },
  { key: 'posterizeLevels', label: 'Posterize levels', min: 2, max: 32, step: 0.1, styles: ['cartoon', 'comic', 'painting'] },
  { key: 'saturation', label: 'Saturation', min: 0, max: 3, step: 0.05, styles: ['cartoon', 'comic', 'painting'] },
  { key: 'paperTone', label: 'Paper tone', min: 180, max: 255, step: 0.1, styles: ['sketch'] },
  { key: 'sketchWash', label: 'Colour wash', min: 0, max: 1, step: 0.01, styles: ['sketch'] },
  { key: 'sketchHatching', label: 'Hatching', min: 0, max: 1, step: 0.01, styles: ['sketch'] },
  { key: 'contrast', label: 'Contrast', min: 0, max: 3, step: 0.05 },
  { key: 'brightness', label: 'Brightness', min: -1, max: 1, step: 0.05 },
  { key: 'exaggeration', label: 'Exaggeration', min: 0, max: 1, step: 0.01 },
  { key: 'supersample', label: 'Supersample', min: 1, max: 3, step: 0.05 },
];

const BACKGROUND_SLIDERS: Slider[] = [
  { key: 'backgroundBlur', label: 'Blur radius', min: 0, max: 40, step: 0.1, backgrounds: ['blur'] },
  { key: 'backgroundGradientAngle', label: 'Gradient angle', min: 0, max: 360, step: 0.1, backgrounds: ['gradient'] },
  { key: 'subjectX', label: 'Subject X', min: 0, max: 1, step: 0.01 },
  { key: 'subjectY', label: 'Subject Y', min: 0, max: 1, step: 0.01 },
  { key: 'subjectRadiusX', label: 'Subject width', min: 0.05, max: 1.5, step: 0.05 },
  { key: 'subjectRadiusY', label: 'Subject height', min: 0.05, max: 1.5, step: 0.05 },
  { key: 'subjectFeather', label: 'Edge softness', min: 0.01, max: 1, step: 0.01 },
];

/**
 * A preset is only ever a partial config, so custom ones need no framework or
 * component support — they work straight against the engine.
 */
interface PresetChip {
  name: string;
  label: string;
  config: CaricatureConfigInput;
}

const HIDDEN_PRESETS = new Set(['sketch', 'pencil', 'marker']);

const PRESET_CHIPS: PresetChip[] = [
  ...PRESET_NAMES.filter((name) => !HIDDEN_PRESETS.has(name)).map((name) => ({ name: name as string, label: name as string, config: PRESETS[name] })),
  { name: 'vintage', label: 'Vintage', config: { style: 'painting', saturation: 0.55, contrast: 1.25, brightness: 0.05 } },
  { name: 'noir', label: 'Noir', config: { style: 'comic', mode: 'grayscale', contrast: 1.6, edgeStrength: 1 } },
];

// `sketch` is supported by the engine but parked for now.
const STYLES: CaricatureStyle[] = ['cartoon', 'comic', 'painting'];
const BACKGROUNDS: BackgroundType[] = ['original', 'blur', 'solid', 'gradient', 'transparent'];

/** Shows 2 decimals at most, without trailing zeros: 8, 8.4, 0.85. */
const formatValue = (value: number): string => String(Number(value.toFixed(2)));

const sliderMarkup = (item: Slider): string => `
  <label class="field" data-field="${item.key}">
    <span class="label"><span>${item.label}</span><b data-value="${item.key}"></b></span>
    <input type="range" min="${item.min}" max="${item.max}" step="${item.step}" data-slider="${item.key}" />
  </label>`;

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <div class="wrap">
    <header class="hero">
      <h1>image&#8209;to&#8209;<span>toon</span> · vanilla playground</h1>
      <p>Framework-free demo driving <code>@code_with_me/image-to-toon-core</code> directly.</p>
    </header>

    <div class="grid">
      <div>
        <div class="card">
          <h2>1 · Upload</h2>
          <div class="dropzone" id="drop">
            <strong>Drop an image</strong>
            <small>or click to browse — PNG, JPEG, WebP · max 10 MB</small>
          </div>
          <input id="file" type="file" accept="image/png,image/jpeg,image/webp" hidden />
          <div class="row" style="margin-top:12px">
            <button class="btn" id="sample" type="button">Load sample image</button>
          </div>
        </div>

        <div class="card">
          <h2>2 · Look</h2>
          <p class="hint">
            Presets are tuned starting points — pick one, then keep tweaking. <b>Vintage</b> and <b>Noir</b> are
            defined in this playground: a preset is just a partial config, so no framework support is needed.
          </p>
          <div class="chips" id="presets" style="margin-bottom:16px">
            ${PRESET_CHIPS.map((chip) => `<button type="button" data-preset="${chip.name}">${chip.label}</button>`).join('')}
          </div>
          <div class="field">
            <span class="label"><span>Style</span></span>
            <div class="chips" id="styles">
              ${STYLES.map((style) => `<button type="button" data-style="${style}">${style}</button>`).join('')}
            </div>
          </div>
          <div class="field">
            <span class="label"><span>Mode</span></span>
            <div class="seg" id="modes">
              <button data-mode="color" type="button">color</button>
              <button data-mode="grayscale" type="button">grayscale</button>
            </div>
          </div>
          <label class="field" style="margin-bottom:0">
            <span class="label"><span>Adaptive threshold</span></span>
            <span><input type="checkbox" id="adaptive" /> cleaner ink on uneven lighting</span>
          </label>
        </div>

        <div class="card">
          <h2>3 · Tune</h2>
          <div id="sliders">${TUNE_SLIDERS.map(sliderMarkup).join('')}</div>
          <div class="row">
            <button class="btn" id="defaults" type="button">Restore defaults</button>
          </div>
        </div>

        <div class="card">
          <h2>4 · Background</h2>
          <div class="chips" id="backgrounds" style="margin-bottom:14px">
            ${BACKGROUNDS.map((type) => `<button type="button" data-background="${type}">${type}</button>`).join('')}
          </div>
          <div class="swatches" id="solid-swatch" style="margin-bottom:14px">
            <input type="color" id="bg-color" /> <span>Fill colour</span>
          </div>
          <div class="swatches" id="gradient-swatch" style="margin-bottom:14px">
            <input type="color" id="bg-from" /> <input type="color" id="bg-to" /> <span>From → to</span>
          </div>
          <p class="hint" id="subject-hint">
            No segmentation model is loaded, so the subject is a feathered ellipse — drag these to fit your photo.
            Call <code>engine.setSegmentation()</code> with the MediaPipe driver for a pixel-accurate cutout.
          </p>
          <div id="background-sliders">${BACKGROUND_SLIDERS.map(sliderMarkup).join('')}</div>
        </div>
      </div>

      <div class="sticky">
        <div class="card">
          <h2>Live preview</h2>
          <div class="previews">
            <div class="preview">
              <span class="cap">Original</span>
              <div class="frame" id="frame-src"><span class="empty">No image loaded yet</span></div>
            </div>
            <div class="preview">
              <span class="cap">Caricature</span>
              <div class="frame" id="frame-out"><span class="empty">Processed output appears here</span></div>
            </div>
          </div>
          <div class="progress" id="progress" style="display:none"><i style="width:0%"></i></div>
          <div id="alert"></div>
          <div class="meta" id="meta"></div>
          <div class="row" style="margin-top:14px">
            <button class="btn" id="process" type="button" disabled>Process</button>
            <button class="btn" id="reset" type="button" disabled>Reset</button>
            <select class="btn" id="format">
              <option value="png">PNG</option>
              <option value="jpeg">JPEG</option>
              <option value="webp">WebP</option>
            </select>
            <button class="btn primary" id="download" type="button" disabled>Download</button>
          </div>
        </div>

        <div class="card">
          <h2>Export &amp; API simulator</h2>
          <div class="row" style="margin-bottom:12px">
            <button class="btn" id="show-base64" type="button" disabled>getBase64()</button>
            <button class="btn" id="show-blob" type="button" disabled>getBlob()</button>
            <button class="btn" id="show-json" type="button" disabled>toJSON()</button>
            <button class="btn" id="send-api" type="button" disabled>Send to API (mock)</button>
          </div>
          <pre class="payload" id="payload">Process an image to inspect the export payloads.</pre>
        </div>
      </div>
    </div>
  </div>
`;

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const ALL_SLIDERS = [...TUNE_SLIDERS, ...BACKGROUND_SLIDERS];

const engine = new CaricatureEngine();
let activePreset: string | null = null;
let debounce: ReturnType<typeof setTimeout> | null = null;

// ---------------------------------------------------------------- controls ---

document.querySelectorAll<HTMLInputElement>('input[data-slider]').forEach((input) => {
  input.addEventListener('input', () => {
    engine.updateConfig({ [input.dataset.slider as string]: Number(input.value) });
    scheduleProcess();
  });
});

$('presets').querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
  button.addEventListener('click', () => {
    const chip = PRESET_CHIPS.find((item) => item.name === button.dataset.preset);
    if (!chip) return;
    activePreset = chip.name;
    engine.updateConfig(chip.config);
    scheduleProcess();
  });
});

$('styles').querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
  button.addEventListener('click', () => {
    engine.setStyle(button.dataset.style as CaricatureStyle);
    scheduleProcess();
  });
});

$('modes').querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
  button.addEventListener('click', () => {
    engine.setMode(button.dataset.mode as CaricatureMode);
    scheduleProcess();
  });
});

$('backgrounds').querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
  button.addEventListener('click', () => {
    engine.setBackground(button.dataset.background as BackgroundType);
    scheduleProcess();
  });
});

$<HTMLInputElement>('adaptive').addEventListener('change', (event) => {
  engine.updateConfig({ adaptiveThreshold: (event.target as HTMLInputElement).checked });
  scheduleProcess();
});

const colorInputs: Array<[string, keyof CaricatureConfig]> = [
  ['bg-color', 'backgroundColor'],
  ['bg-from', 'backgroundGradientFrom'],
  ['bg-to', 'backgroundGradientTo'],
];
for (const [id, key] of colorInputs) {
  $<HTMLInputElement>(id).addEventListener('input', (event) => {
    engine.updateConfig({ [key]: (event.target as HTMLInputElement).value });
    scheduleProcess();
  });
}

$('defaults').addEventListener('click', () => {
  activePreset = null;
  engine.resetConfig();
  scheduleProcess();
});

// ------------------------------------------------------------------ upload ---

const fileInput = $<HTMLInputElement>('file');
const drop = $('drop');

drop.addEventListener('click', () => fileInput.click());
drop.addEventListener('dragover', (event) => {
  event.preventDefault();
  drop.classList.add('dragging');
});
drop.addEventListener('dragleave', () => drop.classList.remove('dragging'));
drop.addEventListener('drop', (event) => {
  event.preventDefault();
  drop.classList.remove('dragging');
  const file = event.dataTransfer?.files?.[0];
  if (file) void run(file);
});
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) void run(file);
});

$('sample').addEventListener('click', () => void run(sampleDataUrl()));
$('process').addEventListener('click', () => void run());
$('reset').addEventListener('click', () => {
  activePreset = null;
  engine.reset();
  fileInput.value = '';
  $('payload').textContent = 'Process an image to inspect the export payloads.';
});
$('download').addEventListener('click', () => {
  void engine.downloadImage({ format: currentFormat(), fileName: 'my-caricature' });
});

// --------------------------------------------------------- export simulator ---

$('show-base64').addEventListener('click', async () => {
  const base64 = await engine.getBase64({ format: currentFormat() });
  print(`// getBase64({ format: '${currentFormat()}' })\n${base64.slice(0, 900)}…\n\n[${base64.length} characters]`);
});

$('show-blob').addEventListener('click', async () => {
  const blob = await engine.getBlob({ format: currentFormat() });
  print(`// getBlob({ format: '${currentFormat()}' })\nBlob { type: "${blob.type}", size: ${blob.size} bytes }`);
});

$('show-json').addEventListener('click', async () => {
  const payload = await engine.toJSON({ format: currentFormat() });
  print(JSON.stringify({ ...payload, base64: `${payload.base64.slice(0, 80)}… (${payload.base64.length} chars)` }, null, 2));
});

$('send-api').addEventListener('click', async () => {
  const form = await engine.toFormData({ format: currentFormat(), fieldName: 'file', extraFields: { userId: 'demo-user' } });
  const lines: string[] = ['// POST /api/caricatures  (multipart/form-data)'];
  form.forEach((value, key) => {
    lines.push(
      value instanceof Blob
        ? `${key}: Blob { type: "${value.type}", size: ${value.size} }`
        : `${key}: ${String(value).slice(0, 400)}`,
    );
  });
  lines.push('', '// mock response');
  await new Promise((resolve) => setTimeout(resolve, 450));
  lines.push(JSON.stringify({ ok: true, id: crypto.randomUUID(), storedAt: new Date().toISOString() }, null, 2));
  print(lines.join('\n'));
});

// ------------------------------------------------------------------ engine ---

engine.subscribe((state) => render(state));

async function run(source?: File | string): Promise<void> {
  try {
    await engine.process(source);
  } catch {
    // Rendered from state.
  }
}

function scheduleProcess(): void {
  if (!engine.getState().source) return;
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(() => void run(), 220);
}

function render(state: CaricatureState): void {
  // Controls reflect the (clamped) engine config — the engine is the source of truth.
  for (const item of ALL_SLIDERS) {
    const input = document.querySelector<HTMLInputElement>(`input[data-slider="${item.key}"]`);
    const value = Number(state.config[item.key]);
    if (input && document.activeElement !== input) input.value = String(value);
    const badge = document.querySelector<HTMLElement>(`b[data-value="${item.key}"]`);
    if (badge) badge.textContent = formatValue(value);

    const field = document.querySelector<HTMLElement>(`[data-field="${item.key}"]`);
    if (field) {
      const styleOk = !item.styles || item.styles.includes(state.config.style);
      const backgroundOk = !item.backgrounds || item.backgrounds.includes(state.config.background);
      const colourOk = item.key !== 'saturation' || state.config.mode === 'color';
      field.style.display = styleOk && backgroundOk && colourOk ? '' : 'none';
    }
  }

  toggleActive('presets', 'preset', activePreset ?? '');
  toggleActive('styles', 'style', state.config.style);
  toggleActive('modes', 'mode', state.config.mode);
  toggleActive('backgrounds', 'background', state.config.background);

  $<HTMLInputElement>('adaptive').checked = state.config.adaptiveThreshold;
  $<HTMLInputElement>('bg-color').value = state.config.backgroundColor;
  $<HTMLInputElement>('bg-from').value = state.config.backgroundGradientFrom;
  $<HTMLInputElement>('bg-to').value = state.config.backgroundGradientTo;

  const custom = state.config.background !== 'original';
  $('solid-swatch').style.display = state.config.background === 'solid' ? '' : 'none';
  $('gradient-swatch').style.display = state.config.background === 'gradient' ? '' : 'none';
  $('subject-hint').style.display = custom ? '' : 'none';
  $('background-sliders').style.display = custom ? '' : 'none';

  void paint('frame-src', state.source?.canvas ?? null, 'No image loaded yet');
  void paint('frame-out', state.result?.canvas ?? null, 'Processed output appears here');

  const progress = $('progress');
  progress.style.display = state.isProcessing ? '' : 'none';
  progress.querySelector('i')!.style.width = `${Math.round(state.progress * 100)}%`;

  $('alert').innerHTML = state.error ? `<div class="alert"><b>${state.error.code}</b> — ${state.error.message}</div>` : '';

  $('meta').innerHTML = state.result
    ? `<span>Size <b>${state.result.width}×${state.result.height}</b></span>
       <span>Style <b>${state.result.config.style}</b></span>
       <span>Mode <b>${state.result.mode}</b></span>
       <span>Pipeline <b>${state.result.durationMs} ms</b></span>
       <span>Status <b class="ok">${state.status}</b></span>`
    : `<span>Status <b>${state.status}</b></span>`;

  const hasSource = Boolean(state.source);
  const hasResult = Boolean(state.result);
  $<HTMLButtonElement>('process').disabled = !hasSource || state.isProcessing;
  $<HTMLButtonElement>('reset').disabled = !hasSource;
  for (const id of ['download', 'show-base64', 'show-blob', 'show-json', 'send-api']) {
    $<HTMLButtonElement>(id).disabled = !hasResult;
  }
}

function toggleActive(containerId: string, attribute: string, value: string): void {
  $(containerId)
    .querySelectorAll<HTMLButtonElement>('button')
    .forEach((button) => button.classList.toggle('active', button.dataset[attribute] === value));
}

async function paint(
  frameId: string,
  canvas: HTMLCanvasElement | OffscreenCanvas | null,
  emptyLabel: string,
): Promise<void> {
  const frame = $(frameId);
  const previous = frame.querySelector('img')?.src ?? null;
  if (!canvas) {
    if (previous) URL.revokeObjectURL(previous);
    frame.innerHTML = `<span class="empty">${emptyLabel}</span>`;
    return;
  }
  const blob = await new Promise<Blob>((resolve) =>
    (canvas as HTMLCanvasElement).toBlob((value) => resolve(value as Blob), 'image/png'),
  );
  const url = URL.createObjectURL(blob);
  frame.innerHTML = `<img src="${url}" alt="" />`;
  if (previous) URL.revokeObjectURL(previous);
}

function currentFormat(): ExportFormat {
  return $<HTMLSelectElement>('format').value as ExportFormat;
}

function print(text: string): void {
  $('payload').textContent = text;
}

/** A generated stand-in so the demo works offline. */
function sampleDataUrl(): string {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const sky = ctx.createLinearGradient(0, 0, 0, size);
  sky.addColorStop(0, '#3b5bdb');
  sky.addColorStop(1, '#f783ac');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#ffd43b';
  ctx.beginPath();
  ctx.arc(150, 130, 60, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#2b8a3e';
  ctx.beginPath();
  ctx.moveTo(0, size);
  ctx.lineTo(180, 250);
  ctx.lineTo(330, size);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1864ab';
  ctx.beginPath();
  ctx.moveTo(220, size);
  ctx.lineTo(400, 190);
  ctx.lineTo(size, size);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(400, 190, 34, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillStyle = '#101216';
  ctx.fillText('sample', 30, 480);
  return canvas.toDataURL('image/png');
}
