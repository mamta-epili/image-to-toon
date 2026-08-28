import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  PRESET_NAMES,
  type AIDriver,
  type BackgroundType,
  type CaricatureConfig,
  type CaricatureConfigInput,
  type CaricatureError,
  type CaricatureMode,
  type CaricatureResult,
  type CaricatureStyle,
  type ExportFormat,
  type PresetName,
  type SegmentationDriver,
  type ValidationOptionsInput,
} from '@code_with_me/image-to-toon-core';
import { PRESETS } from '@code_with_me/image-to-toon-core';
import { useCaricature } from './useCaricature';
import { ensureStyles } from './styles';

/**
 * A preset chip: either the name of a built-in preset, or your own — any partial
 * config, with an optional display label.
 *
 * ```tsx
 * presets={['cartoon', 'comic', { name: 'vintage', label: 'Vintage', config: { style: 'painting', saturation: 0.6 } }]}
 * ```
 */
export type PresetOption = PresetName | { name: string; label?: string; config: CaricatureConfigInput };

interface ResolvedPreset {
  name: string;
  label: string;
  config: CaricatureConfigInput;
}

export interface CaricatureGeneratorProps {
  config?: CaricatureConfigInput;
  validation?: ValidationOptionsInput;
  driver?: AIDriver | null;
  /** Subject matte provider for background replacement. */
  segmentation?: SegmentationDriver | null;
  /** Re-render on every control change. Default `true`. */
  autoProcess?: boolean;
  /** Render the style/mode and tuning controls. Default `true`. */
  showControls?: boolean;
  /** Render the Process / Reset / Download row. Default `true`. */
  showActions?: boolean;
  /** Render the preset chips. Default `true`. */
  showPresets?: boolean;
  /** Render the background controls. Default `true`. */
  showBackground?: boolean;
  /** Render the before/after preview. Default `true`. */
  showPreview?: boolean;
  /** Let the viewer pick the export format. Default `true`. */
  showFormatPicker?: boolean;
  /**
   * The preset chips to offer, in the order given — a mix of built-in names and
   * your own definitions. Omit for all seven built-ins; `[]` hides the row.
   *
   * ```tsx
   * <CaricatureGenerator
   *   presets={['cartoon', 'comic', { name: 'vintage', label: 'Vintage', config: { style: 'painting', saturation: 0.6 } }]}
   * />
   * ```
   */
  presets?: PresetOption[];
  /** Restrict which styles are offered, in the order given. Omit for all four. */
  styles?: CaricatureStyle[];
  /** Restrict which background treatments are offered. Omit for all five. */
  backgrounds?: BackgroundType[];
  /** Restrict the colour/grayscale choice. A single entry hides the toggle. */
  modes?: CaricatureMode[];
  /** Restrict which tuning sliders are shown, in the order given. */
  sliders?: Array<keyof CaricatureConfig>;
  /** Restrict which export formats are offered. Omit for png / jpeg / webp. */
  formats?: ExportFormat[];
  /** Initial export format. Default `png`. */
  downloadFormat?: ExportFormat;
  downloadFileName?: string;
  className?: string;
  style?: React.CSSProperties;
  onResult?: (result: CaricatureResult) => void;
  onError?: (error: CaricatureError) => void;
  onReset?: () => void;
  /** Rendered at the bottom — a good spot for your own "save to API" button. */
  children?: React.ReactNode;
}

interface SliderDef {
  key: keyof CaricatureConfig;
  label: string;
  min: number;
  max: number;
  step: number;
}

const TUNE_HEAD: SliderDef[] = [
  { key: 'edgeStrength', label: 'Edge strength', min: 0, max: 1, step: 0.01 },
  { key: 'edgeThickness', label: 'Edge thickness', min: 0, max: 4, step: 0.05 },
  { key: 'smoothness', label: 'Smoothness', min: 0, max: 12, step: 0.1 },
];

const TUNE_TAIL: SliderDef[] = [
  { key: 'contrast', label: 'Contrast', min: 0, max: 3, step: 0.05 },
  { key: 'brightness', label: 'Brightness', min: -1, max: 1, step: 0.01 },
  { key: 'exaggeration', label: 'Exaggeration', min: 0, max: 1, step: 0.01 },
  { key: 'supersample', label: 'Supersample', min: 1, max: 3, step: 0.05 },
];

const PAINT_ONLY: SliderDef[] = [
  { key: 'posterizeLevels', label: 'Posterize levels', min: 2, max: 32, step: 0.1 },
  { key: 'saturation', label: 'Saturation', min: 0, max: 3, step: 0.05 },
];

const SKETCH_ONLY: SliderDef[] = [
  { key: 'paperTone', label: 'Paper tone', min: 180, max: 255, step: 0.1 },
  { key: 'sketchWash', label: 'Colour wash', min: 0, max: 1, step: 0.01 },
  { key: 'sketchHatching', label: 'Hatching', min: 0, max: 1, step: 0.01 },
];

const SUBJECT: SliderDef[] = [
  { key: 'subjectX', label: 'Subject X', min: 0, max: 1, step: 0.01 },
  { key: 'subjectY', label: 'Subject Y', min: 0, max: 1, step: 0.01 },
  { key: 'subjectRadiusX', label: 'Subject width', min: 0.05, max: 1.5, step: 0.01 },
  { key: 'subjectRadiusY', label: 'Subject height', min: 0.05, max: 1.5, step: 0.01 },
  { key: 'subjectFeather', label: 'Edge softness', min: 0.01, max: 1, step: 0.01 },
];

// Everything the engine supports — used to validate what a caller asks for.
const ALL_STYLES: CaricatureStyle[] = ['cartoon', 'comic', 'painting', 'sketch'];
const ALL_PRESETS: PresetName[] = [...PRESET_NAMES];

/**
 * What the widget offers when you do not narrow it. `sketch` and its presets are
 * supported by the engine but not surfaced by default; opt in with
 * `styles={['cartoon', 'comic', 'painting', 'sketch']}` and
 * `presets={['sketch', 'pencil', 'marker']}`.
 */
const DEFAULT_STYLES: CaricatureStyle[] = ['cartoon', 'comic', 'painting'];
const DEFAULT_PRESETS: PresetName[] = ['cartoon', 'comic', 'painting', 'portrait'];

const MODES: CaricatureMode[] = ['color', 'grayscale'];
const BACKGROUNDS: BackgroundType[] = ['original', 'blur', 'solid', 'gradient', 'transparent'];
const FORMATS: ExportFormat[] = ['png', 'jpeg', 'webp'];

/**
 * Applies an allow-list: an omitted list means "everything", a supplied one is
 * filtered against what actually exists and keeps the caller's ordering, so a
 * typo can never smuggle an unsupported value into the UI.
 */
function allow<T>(all: readonly T[], requested: T[] | undefined, fallback: readonly T[] = all): T[] {
  if (!requested) return [...fallback];
  // Validated against everything supported, so opting back into a style the
  // widget does not show by default still works.
  return requested.filter((item) => all.includes(item));
}

/** Normalizes built-in names and custom definitions into one list of chips. */
function resolvePresets(requested: PresetOption[] | undefined): ResolvedPreset[] {
  const source: PresetOption[] = requested ?? [...DEFAULT_PRESETS];
  return source
    .map((option): ResolvedPreset | null => {
      if (typeof option === 'string') {
        // Unknown names are dropped rather than rendered as a dead chip.
        return ALL_PRESETS.includes(option) ? { name: option, label: option, config: PRESETS[option] } : null;
      }
      return { name: option.name, label: option.label ?? option.name, config: option.config };
    })
    .filter((option): option is ResolvedPreset => option !== null);
}

/** Shows 2 decimals at most, without trailing zeros: 8, 8.4, 0.85. */
const format2 = (value: number): string => String(Number(value.toFixed(2)));

/**
 * Batteries-included caricature widget: drag-and-drop upload, live before/after
 * preview, presets, style and background controls, effect sliders, reset and download.
 *
 * Restyle it by overriding the `--itt-*` custom properties on any ancestor:
 *
 * ```css
 * .my-app { --itt-accent: #6366f1; --itt-radius: 8px; }
 * ```
 */
export function CaricatureGenerator({
  config,
  validation,
  driver,
  segmentation,
  autoProcess = true,
  showControls = true,
  showActions = true,
  showPresets = true,
  showBackground = true,
  showPreview = true,
  showFormatPicker = true,
  presets: allowedPresets,
  styles: allowedStyles,
  backgrounds: allowedBackgrounds,
  modes: allowedModes,
  sliders: allowedSliders,
  formats: allowedFormats,
  downloadFormat = 'png',
  downloadFileName,
  className,
  style,
  onResult,
  onError,
  onReset,
  children,
}: CaricatureGeneratorProps): React.ReactElement {
  useEffect(ensureStyles, []);

  const toon = useCaricature({ config, validation, driver, segmentation, autoProcess, onComplete: onResult, onError });
  const [dragging, setDragging] = useState(false);
  const [preset, setPreset] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<ExportFormat>(downloadFormat);
  const inputRef = useRef<HTMLInputElement>(null);

  const isSketch = toon.style === 'sketch';
  const presetList = resolvePresets(allowedPresets);
  const styleList = allow(ALL_STYLES, allowedStyles, DEFAULT_STYLES);
  const modeList = allow(MODES, allowedModes);
  const backgroundList = allow(BACKGROUNDS, allowedBackgrounds);
  const formatList = allow(FORMATS, allowedFormats);

  const defaultSliders = [
    ...TUNE_HEAD,
    ...(isSketch ? SKETCH_ONLY : PAINT_ONLY).filter((item) => item.key !== 'saturation' || toon.mode === 'color'),
    ...TUNE_TAIL,
  ];
  const sliders = allowedSliders
    ? (allowedSliders
        .map((key) => [...TUNE_HEAD, ...PAINT_ONLY, ...SKETCH_ONLY, ...TUNE_TAIL].find((item) => item.key === key))
        .filter(Boolean) as SliderDef[])
    : defaultSliders;

  // Steps are numbered by what is actually rendered, so hiding a section never
  // leaves a gap in the sequence.
  let step = 0;
  const nextStep = (): string => `${(step += 1)} · `;

  const handleFiles = useCallback(
    (files: FileList | null) => {
      const file = files?.[0];
      if (file) void toon.process(file);
    },
    [toon],
  );

  const handleReset = useCallback(() => {
    setPreset(null);
    toon.reset();
    if (inputRef.current) inputRef.current.value = '';
    onReset?.();
  }, [toon, onReset]);

  const slider = (item: SliderDef): React.ReactElement => (
    <label className="itt-field" key={String(item.key)}>
      <span>
        <span>{item.label}</span>
        <b>{format2(Number(toon.config[item.key]))}</b>
      </span>
      <input
        type="range"
        min={item.min}
        max={item.max}
        step={item.step}
        value={Number(toon.config[item.key])}
        onChange={(event) => toon.updateConfig({ [item.key]: Number(event.target.value) } as CaricatureConfigInput)}
      />
    </label>
  );

  return (
    <div className={className ? `itt-root ${className}` : 'itt-root'} style={style}>
      <div className="itt-layout">
        <div className="itt-col">
          <div className="itt-section">
            <h3 className="itt-title">{nextStep()}Upload</h3>
            <div
              role="button"
              tabIndex={0}
              className={dragging ? 'itt-drop itt-drop--drag' : 'itt-drop'}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(event) => (event.key === 'Enter' || event.key === ' ') && inputRef.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                handleFiles(event.dataTransfer.files);
              }}
            >
              <input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                onChange={(event) => handleFiles(event.target.files)}
              />
              <strong>Drop an image</strong>
              <small>or click to browse — PNG, JPEG, WebP</small>
            </div>
          </div>

          {(showPresets || showControls) && (
            <div className="itt-section">
              <h3 className="itt-title">{nextStep()}Look</h3>

              {showPresets && presetList.length > 0 && (
                <>
                  <p className="itt-hint">Presets are tuned starting points — pick one, then keep tweaking.</p>
                  <div className="itt-chips" style={{ marginBottom: 16 }}>
                    {presetList.map((option) => (
                      <button
                        key={option.name}
                        type="button"
                        className={preset === option.name ? 'itt-chip itt-chip--active' : 'itt-chip'}
                        onClick={() => {
                          setPreset(option.name);
                          toon.updateConfig(option.config);
                        }}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {showControls && (
                <>
                  {styleList.length > 1 && (
                  <div className="itt-field">
                    <span>
                      <span>Style</span>
                    </span>
                    <div className="itt-chips">
                      {styleList.map((item) => (
                        <button
                          key={item}
                          type="button"
                          className={toon.style === item ? 'itt-chip itt-chip--active' : 'itt-chip'}
                          onClick={() => toon.setStyle(item)}
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  </div>
                  )}

                  {modeList.length > 1 && (
                  <div className="itt-field">
                    <span>
                      <span>Mode</span>
                    </span>
                    <div className="itt-seg">
                      {modeList.map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          className={toon.mode === mode ? 'itt-seg--active' : undefined}
                          onClick={() => toon.setMode(mode)}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  </div>
                  )}

                  <label className="itt-field" style={{ marginBottom: 0 }}>
                    <span>
                      <span>Adaptive threshold</span>
                    </span>
                    <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <input
                        type="checkbox"
                        checked={toon.config.adaptiveThreshold}
                        onChange={(event) => toon.updateConfig({ adaptiveThreshold: event.target.checked })}
                      />
                      cleaner ink on uneven lighting
                    </span>
                  </label>
                </>
              )}
            </div>
          )}

          {showControls && (
            <div className="itt-section">
              <h3 className="itt-title">{nextStep()}Tune</h3>
              <div className="itt-stack">{sliders.map(slider)}</div>
              <button
                type="button"
                className="itt-btn"
                style={{ marginTop: 14 }}
                onClick={() => {
                  setPreset(null);
                  toon.resetConfig();
                }}
              >
                Restore defaults
              </button>
            </div>
          )}

          {showBackground && backgroundList.length > 0 && (
            <div className="itt-section">
              <h3 className="itt-title">{nextStep()}Background</h3>
              <div className="itt-chips" style={{ marginBottom: 14 }}>
                {backgroundList.map((type) => (
                  <button
                    key={type}
                    type="button"
                    className={toon.config.background === type ? 'itt-chip itt-chip--active' : 'itt-chip'}
                    onClick={() => toon.setBackground(type)}
                  >
                    {type}
                  </button>
                ))}
              </div>

              {toon.config.background === 'solid' && (
                <div className="itt-row" style={{ marginBottom: 14 }}>
                  <input
                    type="color"
                    className="itt-swatch"
                    value={toon.config.backgroundColor}
                    onChange={(event) => toon.updateConfig({ backgroundColor: event.target.value })}
                  />
                  <span className="itt-cap">Fill colour</span>
                </div>
              )}

              {toon.config.background === 'gradient' && (
                <div className="itt-row" style={{ marginBottom: 14 }}>
                  <input
                    type="color"
                    className="itt-swatch"
                    value={toon.config.backgroundGradientFrom}
                    onChange={(event) => toon.updateConfig({ backgroundGradientFrom: event.target.value })}
                  />
                  <input
                    type="color"
                    className="itt-swatch"
                    value={toon.config.backgroundGradientTo}
                    onChange={(event) => toon.updateConfig({ backgroundGradientTo: event.target.value })}
                  />
                  <span className="itt-cap">From → to</span>
                </div>
              )}

              {toon.config.background !== 'original' && (
                <>
                  <p className="itt-hint">
                    Without a segmentation driver the subject is a feathered ellipse — drag these to fit your photo.
                  </p>
                  <div className="itt-stack">
                    {[
                      ...(toon.config.background === 'blur'
                        ? [{ key: 'backgroundBlur', label: 'Blur radius', min: 0, max: 40, step: 0.1 } as SliderDef]
                        : []),
                      ...(toon.config.background === 'gradient'
                        ? [
                            {
                              key: 'backgroundGradientAngle',
                              label: 'Gradient angle',
                              min: 0,
                              max: 360,
                              step: 0.1,
                            } as SliderDef,
                          ]
                        : []),
                      ...SUBJECT,
                    ].map(slider)}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <div className="itt-col itt-preview-col">
          {showPreview && (
            <div className="itt-section">
              <h3 className="itt-title">Live preview</h3>
              <div className="itt-previews">
                <div className="itt-preview">
                  <span className="itt-cap">Original</span>
                  <div className="itt-frame">
                    {toon.sourceUrl ? <img src={toon.sourceUrl} alt="Original" /> : <span>No image loaded yet</span>}
                  </div>
                </div>
                <div className="itt-preview">
                  <span className="itt-cap">Caricature</span>
                  <div className="itt-frame">
                    {toon.resultUrl ? (
                      <img src={toon.resultUrl} alt="Caricature" />
                    ) : (
                      <span>Processed output appears here</span>
                    )}
                  </div>
                </div>
              </div>

              {toon.isProcessing && (
                <div className="itt-progress" style={{ marginTop: 12 }}>
                  <i style={{ width: `${Math.round(toon.progress * 100)}%` }} />
                </div>
              )}
              {toon.error && (
                <div className="itt-alert" style={{ marginTop: 12 }}>
                  <b>{toon.error.code}</b> — {toon.error.message}
                </div>
              )}

              <div className="itt-meta" style={{ marginTop: 12 }}>
                {toon.result && (
                  <>
                    <span>
                      Size <b>{toon.result.width}×{toon.result.height}</b>
                    </span>
                    <span>
                      Style <b>{toon.result.config.style}</b>
                    </span>
                    <span>
                      Pipeline <b>{toon.result.durationMs} ms</b>
                    </span>
                  </>
                )}
                <span>
                  Status <b>{toon.status}</b>
                </span>
              </div>

              {showActions && (
                <div className="itt-row" style={{ marginTop: 14 }}>
                  <button
                    type="button"
                    className="itt-btn"
                    onClick={() => void toon.process()}
                    disabled={!toon.hasSource || toon.isProcessing}
                  >
                    {toon.isProcessing ? 'Processing…' : 'Process'}
                  </button>
                  <button type="button" className="itt-btn" onClick={handleReset} disabled={!toon.hasSource}>
                    Reset
                  </button>
                  {showFormatPicker && formatList.length > 1 && (
                    <select
                      className="itt-select"
                      value={exportFormat}
                      onChange={(event) => setExportFormat(event.target.value as ExportFormat)}
                    >
                      {formatList.map((value) => (
                        <option key={value} value={value}>
                          {value.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    className="itt-btn itt-btn--primary"
                    onClick={() => void toon.downloadImage({ format: exportFormat, fileName: downloadFileName })}
                    disabled={!toon.result}
                  >
                    Download
                  </button>
                </div>
              )}
            </div>
          )}

          {!showPreview && showActions && (
            <div className="itt-row">
              <button
                type="button"
                className="itt-btn"
                onClick={() => void toon.process()}
                disabled={!toon.hasSource || toon.isProcessing}
              >
                {toon.isProcessing ? 'Processing…' : 'Process'}
              </button>
              <button type="button" className="itt-btn" onClick={handleReset} disabled={!toon.hasSource}>
                Reset
              </button>
              <button
                type="button"
                className="itt-btn itt-btn--primary"
                onClick={() => void toon.downloadImage({ format: exportFormat, fileName: downloadFileName })}
                disabled={!toon.result}
              >
                Download
              </button>
            </div>
          )}

          {children}
        </div>
      </div>
    </div>
  );
}

export default CaricatureGenerator;
