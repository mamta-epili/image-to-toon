import { useCallback, useRef, useState } from 'react';
import {
  PRESETS,
  PRESET_NAMES,
  type BackgroundType,
  type CaricatureConfig,
  type CaricatureConfigInput,
  type CaricatureStyle,
  type ExportFormat,
} from '@code_with_me/image-to-toon-core';
import { CaricatureGenerator, useCaricature } from '@code_with_me/image-to-toon-react';

interface Slider {
  key: keyof CaricatureConfig;
  label: string;
  min: number;
  max: number;
  step: number;
}

const BASE_SLIDERS: Slider[] = [
  { key: 'edgeStrength', label: 'Edge strength', min: 0, max: 1, step: 0.01 },
  { key: 'edgeThickness', label: 'Edge thickness', min: 0, max: 4, step: 0.05 },
  { key: 'smoothness', label: 'Smoothness', min: 0, max: 12, step: 0.1 },
  { key: 'contrast', label: 'Contrast', min: 0, max: 3, step: 0.05 },
  { key: 'brightness', label: 'Brightness', min: -1, max: 1, step: 0.05 },
  { key: 'exaggeration', label: 'Exaggeration', min: 0, max: 1, step: 0.01 },
  { key: 'supersample', label: 'Supersample', min: 1, max: 3, step: 0.05 },
];

const PAINT_SLIDERS: Slider[] = [
  { key: 'posterizeLevels', label: 'Posterize levels', min: 2, max: 32, step: 0.1 },
  { key: 'saturation', label: 'Saturation', min: 0, max: 3, step: 0.05 },
];

const SKETCH_SLIDERS: Slider[] = [
  { key: 'paperTone', label: 'Paper tone', min: 180, max: 255, step: 0.1 },
  { key: 'sketchWash', label: 'Colour wash', min: 0, max: 1, step: 0.01 },
  { key: 'sketchHatching', label: 'Hatching', min: 0, max: 1, step: 0.01 },
];

const SUBJECT_SLIDERS: Slider[] = [
  { key: 'subjectX', label: 'Subject X', min: 0, max: 1, step: 0.01 },
  { key: 'subjectY', label: 'Subject Y', min: 0, max: 1, step: 0.01 },
  { key: 'subjectRadiusX', label: 'Subject width', min: 0.05, max: 1.5, step: 0.05 },
  { key: 'subjectRadiusY', label: 'Subject height', min: 0.05, max: 1.5, step: 0.05 },
  { key: 'subjectFeather', label: 'Edge softness', min: 0.01, max: 1, step: 0.01 },
];

/** Shows 2 decimals at most, without trailing zeros: 8, 8.4, 0.85. */
const formatValue = (value: number): string => String(Number(value.toFixed(2)));

/**
 * A preset is only ever a partial config, so custom ones need no component
 * support — they work the same in the hook, the service and the engine.
 */
interface PresetChip {
  name: string;
  label: string;
  config: CaricatureConfigInput;
}

const HIDDEN_PRESETS = new Set(['sketch', 'pencil', 'marker']);

const PRESET_CHIPS: PresetChip[] = [
  ...PRESET_NAMES.filter((name) => !HIDDEN_PRESETS.has(name)).map((name) => ({ name, label: name, config: PRESETS[name] })),
  { name: 'vintage', label: 'Vintage', config: { style: 'painting', saturation: 0.55, contrast: 1.25, brightness: 0.05 } },
  { name: 'noir', label: 'Noir', config: { style: 'comic', mode: 'grayscale', contrast: 1.6, edgeStrength: 1 } },
];

// `sketch` is supported by the engine but parked for now.
const STYLES: CaricatureStyle[] = ['cartoon', 'comic', 'painting'];
const BACKGROUNDS: BackgroundType[] = ['original', 'blur', 'solid', 'gradient', 'transparent'];

export function App() {
  const [tab, setTab] = useState<'hook' | 'component'>('hook');

  return (
    <div className="wrap">
      <header className="hero">
        <h1>
          image&#8209;to&#8209;<span>toon</span> · React playground
        </h1>
        <p>
          <code>useCaricature()</code> for full control, or the drop-in <code>&lt;CaricatureGenerator /&gt;</code>.
        </p>
      </header>

      <div className="seg" style={{ width: 'fit-content', marginBottom: 20 }}>
        <button className={tab === 'hook' ? 'active' : ''} onClick={() => setTab('hook')} type="button">
          useCaricature()
        </button>
        <button className={tab === 'component' ? 'active' : ''} onClick={() => setTab('component')} type="button">
          &lt;CaricatureGenerator /&gt;
        </button>
      </div>

      {tab === 'hook' ? <HookDemo /> : <ComponentDemo />}
    </div>
  );
}

function HookDemo() {
  const toon = useCaricature({ config: { style: 'cartoon' }, autoProcess: true, debounceMs: 220 });
  const [format, setFormat] = useState<ExportFormat>('png');
  const [preset, setPreset] = useState<string | null>(null);
  const [payload, setPayload] = useState('Process an image to inspect the export payloads.');
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const isSketch = toon.config.style === 'sketch';
  const sliders = [...BASE_SLIDERS.slice(0, 3), ...(isSketch ? SKETCH_SLIDERS : PAINT_SLIDERS), ...BASE_SLIDERS.slice(3)];

  const upload = useCallback(
    (files: FileList | null) => {
      const file = files?.[0];
      if (file) void toon.process(file);
    },
    [toon],
  );

  const applyPreset = (chip: PresetChip) => {
    setPreset(chip.name);
    toon.updateConfig(chip.config);
  };

  const slider = (item: Slider) => (
    <label className="field" key={String(item.key)}>
      <span className="label">
        <span>{item.label}</span>
        <b>{formatValue(Number(toon.config[item.key]))}</b>
      </span>
      <input
        type="range"
        min={item.min}
        max={item.max}
        step={item.step}
        value={Number(toon.config[item.key])}
        onChange={(event) => toon.updateConfig({ [item.key]: Number(event.target.value) })}
      />
    </label>
  );

  const showBase64 = async () => {
    const base64 = await toon.getBase64({ format });
    setPayload(`// getBase64({ format: '${format}' })\n${base64.slice(0, 900)}…\n\n[${base64.length} characters]`);
  };

  const showBlob = async () => {
    const blob = await toon.getBlob({ format });
    setPayload(`// getBlob({ format: '${format}' })\nBlob { type: "${blob.type}", size: ${blob.size} bytes }`);
  };

  const showJson = async () => {
    const json = await toon.toJSON({ format });
    setPayload(JSON.stringify({ ...json, base64: `${json.base64.slice(0, 80)}… (${json.base64.length} chars)` }, null, 2));
  };

  const sendToApi = async () => {
    const form = await toon.toFormData({ format, fieldName: 'file', extraFields: { userId: 'demo-user' } });
    const lines = ['// POST /api/caricatures  (multipart/form-data)'];
    form.forEach((value, key) => {
      lines.push(
        value instanceof Blob
          ? `${key}: Blob { type: "${value.type}", size: ${value.size} }`
          : `${key}: ${String(value).slice(0, 400)}`,
      );
    });
    setPayload([...lines, '', '// sending…'].join('\n'));
    await new Promise((resolve) => setTimeout(resolve, 450));
    setPayload(
      [
        ...lines,
        '',
        '// mock response',
        JSON.stringify({ ok: true, id: crypto.randomUUID(), storedAt: new Date().toISOString() }, null, 2),
      ].join('\n'),
    );
  };

  return (
    <div className="grid">
      <div>
        <div className="card">
          <h2>1 · Upload</h2>
          <div
            className={`dropzone${dragging ? ' dragging' : ''}`}
            onClick={() => inputRef.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              upload(event.dataTransfer.files);
            }}
          >
            <strong>Drop an image</strong>
            <small>or click to browse — PNG, JPEG, WebP · max 10 MB</small>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(event) => upload(event.target.files)}
          />
        </div>

        <div className="card">
          <h2>2 · Look</h2>
          <p className="hint">
            Presets are tuned starting points — pick one, then keep tweaking. <b>Vintage</b> and <b>Noir</b> are
            defined in this playground: a preset is just a partial config, so no component support is needed.
          </p>
          <div className="chips" style={{ marginBottom: 16 }}>
            {PRESET_CHIPS.map((chip) => (
              <button
                key={chip.name}
                type="button"
                className={preset === chip.name ? 'active' : ''}
                onClick={() => applyPreset(chip)}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="field">
            <span className="label">
              <span>Style</span>
            </span>
            <div className="chips">
              {STYLES.map((style) => (
                <button
                  key={style}
                  type="button"
                  className={toon.config.style === style ? 'active' : ''}
                  onClick={() => toon.setStyle(style)}
                >
                  {style}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span className="label">
              <span>Mode</span>
            </span>
            <div className="seg">
              {(['color', 'grayscale'] as const).map((mode) => (
                <button key={mode} type="button" className={toon.mode === mode ? 'active' : ''} onClick={() => toon.setMode(mode)}>
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <label className="field" style={{ marginBottom: 0 }}>
            <span className="label">
              <span>Adaptive threshold</span>
            </span>
            <span>
              <input
                type="checkbox"
                checked={toon.config.adaptiveThreshold}
                onChange={(event) => toon.updateConfig({ adaptiveThreshold: event.target.checked })}
              />{' '}
              cleaner ink on uneven lighting
            </span>
          </label>
        </div>

        <div className="card">
          <h2>3 · Tune</h2>
          {sliders.filter((item) => item.key !== 'saturation' || toon.mode === 'color').map(slider)}
          <div className="row">
            <button
              className="btn"
              type="button"
              onClick={() => {
                setPreset(null);
                toon.resetConfig();
              }}
            >
              Restore defaults
            </button>
          </div>
        </div>

        <div className="card">
          <h2>4 · Background</h2>
          <div className="chips" style={{ marginBottom: 14 }}>
            {BACKGROUNDS.map((type) => (
              <button
                key={type}
                type="button"
                className={toon.config.background === type ? 'active' : ''}
                onClick={() => toon.setBackground(type)}
              >
                {type}
              </button>
            ))}
          </div>

          {toon.config.background === 'solid' && (
            <div className="swatches" style={{ marginBottom: 14 }}>
              <input
                type="color"
                value={toon.config.backgroundColor}
                onChange={(event) => toon.updateConfig({ backgroundColor: event.target.value })}
              />
              <span>Fill colour</span>
            </div>
          )}

          {toon.config.background === 'gradient' && (
            <>
              <div className="swatches" style={{ marginBottom: 12 }}>
                <input
                  type="color"
                  value={toon.config.backgroundGradientFrom}
                  onChange={(event) => toon.updateConfig({ backgroundGradientFrom: event.target.value })}
                />
                <input
                  type="color"
                  value={toon.config.backgroundGradientTo}
                  onChange={(event) => toon.updateConfig({ backgroundGradientTo: event.target.value })}
                />
                <span>From → to</span>
              </div>
              {slider({ key: 'backgroundGradientAngle', label: 'Angle', min: 0, max: 360, step: 0.1 })}
            </>
          )}

          {toon.config.background === 'blur' && slider({ key: 'backgroundBlur', label: 'Blur radius', min: 0, max: 40, step: 0.1 })}

          {toon.config.background !== 'original' && (
            <>
              <p className="hint">
                No segmentation model is loaded, so the subject is a feathered ellipse — drag these to fit your photo.
                Call <code>setSegmentation()</code> with the MediaPipe driver for a pixel-accurate cutout.
              </p>
              {SUBJECT_SLIDERS.map(slider)}
            </>
          )}
        </div>
      </div>

      <div className="sticky">
        <div className="card">
          <h2>Live preview</h2>
          <div className="previews">
            <div className="preview">
              <span className="cap">Original</span>
              <div className="frame">
                {toon.sourceUrl ? <img src={toon.sourceUrl} alt="Original" /> : <span className="empty">No image loaded yet</span>}
              </div>
            </div>
            <div className="preview">
              <span className="cap">Caricature</span>
              <div className="frame">
                {toon.resultUrl ? (
                  <img src={toon.resultUrl} alt="Caricature" />
                ) : (
                  <span className="empty">Processed output appears here</span>
                )}
              </div>
            </div>
          </div>

          {toon.isProcessing && (
            <div className="progress">
              <i style={{ width: `${Math.round(toon.progress * 100)}%` }} />
            </div>
          )}
          {toon.error && (
            <div className="alert">
              <b>{toon.error.code}</b> — {toon.error.message}
            </div>
          )}

          <div className="meta">
            {toon.result ? (
              <>
                <span>
                  Size <b>{toon.result.width}×{toon.result.height}</b>
                </span>
                <span>
                  Style <b>{toon.result.config.style}</b>
                </span>
                <span>
                  Mode <b>{toon.result.mode}</b>
                </span>
                <span>
                  Pipeline <b>{toon.result.durationMs} ms</b>
                </span>
              </>
            ) : null}
            <span>
              Status <b className={toon.status === 'success' ? 'ok' : ''}>{toon.status}</b>
            </span>
          </div>

          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn" type="button" disabled={!toon.hasSource || toon.isProcessing} onClick={() => void toon.process()}>
              Process
            </button>
            <button
              className="btn"
              type="button"
              disabled={!toon.hasSource}
              onClick={() => {
                toon.reset();
                setPreset(null);
                if (inputRef.current) inputRef.current.value = '';
              }}
            >
              Reset
            </button>
            <select className="btn" value={format} onChange={(event) => setFormat(event.target.value as ExportFormat)}>
              <option value="png">PNG</option>
              <option value="jpeg">JPEG</option>
              <option value="webp">WebP</option>
            </select>
            <button
              className="btn primary"
              type="button"
              disabled={!toon.result}
              onClick={() => void toon.downloadImage({ format, fileName: 'my-caricature' })}
            >
              Download
            </button>
          </div>
        </div>

        <div className="card">
          <h2>Export &amp; API simulator</h2>
          <div className="row" style={{ marginBottom: 12 }}>
            <button className="btn" type="button" disabled={!toon.result} onClick={() => void showBase64()}>
              getBase64()
            </button>
            <button className="btn" type="button" disabled={!toon.result} onClick={() => void showBlob()}>
              getBlob()
            </button>
            <button className="btn" type="button" disabled={!toon.result} onClick={() => void showJson()}>
              toJSON()
            </button>
            <button className="btn" type="button" disabled={!toon.result} onClick={() => void sendToApi()}>
              Send to API (mock)
            </button>
          </div>
          <pre className="payload">{payload}</pre>
        </div>
      </div>
    </div>
  );
}

function ComponentDemo() {
  const [log, setLog] = useState('Waiting for a result…');
  return (
    <div className="card">
      <h2>Drop-in component</h2>
      <p className="hint">
        Everything below is rendered by <code>&lt;CaricatureGenerator /&gt;</code> — upload, preview, presets, style and
        background controls, reset and download included.
      </p>
      <p className="hint">
        Every list is restrictable — <code>presets</code>, <code>styles</code>, <code>backgrounds</code>,{' '}
        <code>modes</code>, <code>sliders</code> and <code>formats</code> each take a subset, in the order you give.
        Omit one and you get everything. <code>presets</code> also accepts your own definitions — the{' '}
        <b>Vintage</b> and <b>Noir</b> chips below are defined right here in the playground, not in the package.
      </p>
      <CaricatureGenerator
        config={{ style: 'cartoon' }}
        presets={[
          'cartoon',
          'comic',
          'painting',
          { name: 'vintage', label: 'Vintage', config: { style: 'painting', saturation: 0.55, contrast: 1.25, brightness: 0.05 } },
          { name: 'noir', label: 'Noir', config: { style: 'comic', mode: 'grayscale', contrast: 1.6, edgeStrength: 1 } },
        ]}
        onResult={(result) => setLog(`Result: ${result.width}×${result.height} · ${result.config.style} · ${result.durationMs} ms`)}
        onError={(error) => setLog(`${error.code}: ${error.message}`)}
      >
        <pre className="payload">{log}</pre>
      </CaricatureGenerator>
    </div>
  );
}
