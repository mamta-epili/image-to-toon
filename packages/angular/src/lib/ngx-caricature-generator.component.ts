import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
  inject,
} from '@angular/core';
import {
  PRESETS,
  PRESET_NAMES,
  type AIDriver,
  type BackgroundType,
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
import { CaricatureService } from './caricature.service';

/**
 * Batteries-included Angular widget: drag-and-drop upload, live before/after
 * preview, mode toggle, effect sliders, reset and download.
 *
 * ```html
 * <ngx-caricature-generator [config]="{ mode: 'grayscale' }" (processed)="onDone($event)" />
 * ```
 */
/**
 * A preset chip: either the name of a built-in preset, or your own — any partial
 * config, with an optional display label.
 */
export type PresetOption = PresetName | { name: string; label?: string; config: CaricatureConfigInput };

interface ResolvedPreset {
  name: string;
  label: string;
  config: CaricatureConfigInput;
}

@Component({
  selector: 'ngx-caricature-generator',
  standalone: true,
  imports: [CommonModule],
  providers: [CaricatureService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ngx-toon">
      <div class="ngx-toon__layout">
        <div class="ngx-toon__col">
          <div class="ngx-toon__section">
            <h3 class="ngx-toon__title">{{ steps.upload }}Upload</h3>
            <div
              class="ngx-toon__drop"
              [class.is-dragging]="dragging"
              role="button"
              tabindex="0"
              (click)="fileInput.click()"
              (keydown.enter)="fileInput.click()"
              (keydown.space)="fileInput.click()"
              (dragover)="onDragOver($event)"
              (dragleave)="dragging = false"
              (drop)="onDrop($event)"
            >
              <input
                #fileInput
                type="file"
                hidden
                accept="image/png,image/jpeg,image/webp"
                (change)="onFileSelected($event)"
              />
              <strong>Drop an image</strong>
              <small>or click to browse — PNG, JPEG, WebP</small>
            </div>
          </div>

          <div class="ngx-toon__section" *ngIf="showPresets || showControls">
            <h3 class="ngx-toon__title">{{ steps.look }}Look</h3>

            <ng-container *ngIf="showPresets && presetList.length > 0">
              <p class="ngx-toon__hint">Presets are tuned starting points — pick one, then keep tweaking.</p>
              <div class="ngx-toon__chips" style="margin-bottom: 16px">
                <button
                  type="button"
                  *ngFor="let option of presetList"
                  [class.is-active]="activePreset === option.name"
                  (click)="applyPreset(option)"
                >
                  {{ option.label }}
                </button>
              </div>
            </ng-container>

            <ng-container *ngIf="showControls">
              <div class="ngx-toon__field" *ngIf="styleList.length > 1">
                <span>Style</span>
                <div class="ngx-toon__chips">
                  <button
                    type="button"
                    *ngFor="let option of styleList"
                    [class.is-active]="service.state().config.style === option"
                    (click)="setStyle(option)"
                  >
                    {{ option }}
                  </button>
                </div>
              </div>

              <div class="ngx-toon__field" *ngIf="modeList.length > 1">
                <span>Mode</span>
                <div class="ngx-toon__seg">
                  <button
                    type="button"
                    *ngFor="let option of modeList"
                    [class.is-active]="service.state().config.mode === option"
                    (click)="setMode(option)"
                  >
                    {{ option }}
                  </button>
                </div>
              </div>

              <label class="ngx-toon__field">
                <span>Adaptive threshold</span>
                <span class="ngx-toon__row">
                  <input
                    type="checkbox"
                    [checked]="service.state().config.adaptiveThreshold"
                    (change)="onAdaptive($event)"
                  />
                  cleaner ink on uneven lighting
                </span>
              </label>
            </ng-container>
          </div>

          <div class="ngx-toon__section" *ngIf="showControls">
            <h3 class="ngx-toon__title">{{ steps.tune }}Tune</h3>
            <label class="ngx-toon__field" *ngFor="let slider of visibleSliders()">
              <span class="ngx-toon__label">
                {{ slider.label }}
                <b>{{ formatValue(slider.key) }}</b>
              </span>
              <input
                type="range"
                [min]="slider.min"
                [max]="slider.max"
                [step]="slider.step"
                [value]="valueOf(slider.key)"
                (input)="onSlider(slider.key, $event)"
              />
            </label>
            <button type="button" style="margin-top: 14px" (click)="restoreDefaults()">Restore defaults</button>
          </div>

          <div class="ngx-toon__section" *ngIf="showBackground && backgroundList.length > 0">
            <h3 class="ngx-toon__title">{{ steps.background }}Background</h3>
            <div class="ngx-toon__chips" style="margin-bottom: 14px">
              <button
                type="button"
                *ngFor="let type of backgroundList"
                [class.is-active]="service.state().config.background === type"
                (click)="setBackground(type)"
              >
                {{ type }}
              </button>
            </div>

            <div class="ngx-toon__row" style="margin-bottom: 14px" *ngIf="service.state().config.background === 'solid'">
              <input
                type="color"
                [value]="service.state().config.backgroundColor"
                (input)="onColor('backgroundColor', $event)"
              />
              <span class="ngx-toon__cap">Fill colour</span>
            </div>

            <div
              class="ngx-toon__row"
              style="margin-bottom: 14px"
              *ngIf="service.state().config.background === 'gradient'"
            >
              <input
                type="color"
                [value]="service.state().config.backgroundGradientFrom"
                (input)="onColor('backgroundGradientFrom', $event)"
              />
              <input
                type="color"
                [value]="service.state().config.backgroundGradientTo"
                (input)="onColor('backgroundGradientTo', $event)"
              />
              <span class="ngx-toon__cap">From → to</span>
            </div>

            <ng-container *ngIf="service.state().config.background !== 'original'">
              <p class="ngx-toon__hint">
                Without a segmentation driver the subject is a feathered ellipse — drag these to fit your photo.
              </p>
              <label class="ngx-toon__field" *ngFor="let slider of visibleBackgroundSliders()">
                <span class="ngx-toon__label">
                  {{ slider.label }}
                  <b>{{ formatValue(slider.key) }}</b>
                </span>
                <input
                  type="range"
                  [min]="slider.min"
                  [max]="slider.max"
                  [step]="slider.step"
                  [value]="valueOf(slider.key)"
                  (input)="onSlider(slider.key, $event)"
                />
              </label>
            </ng-container>
          </div>
        </div>

        <div class="ngx-toon__col ngx-toon__col--preview">
          <div class="ngx-toon__section" *ngIf="showPreview">
            <h3 class="ngx-toon__title">Live preview</h3>
            <div class="ngx-toon__previews">
              <figure>
                <figcaption class="ngx-toon__cap">Original</figcaption>
                <div class="ngx-toon__frame">
                  <img *ngIf="service.sourceUrl() as url; else noSource" [src]="url" alt="Original" />
                  <ng-template #noSource><span>No image loaded yet</span></ng-template>
                </div>
              </figure>
              <figure>
                <figcaption class="ngx-toon__cap">Caricature</figcaption>
                <div class="ngx-toon__frame">
                  <img *ngIf="service.resultUrl() as url; else noResult" [src]="url" alt="Caricature" />
                  <ng-template #noResult><span>Processed output appears here</span></ng-template>
                </div>
              </figure>
            </div>

            <div class="ngx-toon__progress" style="margin-top: 12px" *ngIf="service.state().isProcessing">
              <div class="ngx-toon__bar" [style.width.%]="service.state().progress * 100"></div>
            </div>

            <p class="ngx-toon__error" style="margin-top: 12px" *ngIf="service.state().error as error">
              <b>{{ error.code }}</b> — {{ error.message }}
            </p>

            <div class="ngx-toon__meta" style="margin-top: 12px">
              <ng-container *ngIf="service.state().result as result">
                <span>Size <b>{{ result.width }}×{{ result.height }}</b></span>
                <span>Style <b>{{ result.config.style }}</b></span>
                <span>Pipeline <b>{{ result.durationMs }} ms</b></span>
              </ng-container>
              <span>Status <b>{{ service.state().status }}</b></span>
            </div>

            <div class="ngx-toon__row" style="margin-top: 14px" *ngIf="showActions">
              <button
                type="button"
                (click)="process()"
                [disabled]="!service.state().source || service.state().isProcessing"
              >
                {{ service.state().isProcessing ? 'Processing…' : 'Process' }}
              </button>
              <button type="button" (click)="reset(fileInput)" [disabled]="!service.state().source">Reset</button>
              <select *ngIf="showFormatPicker && formatList.length > 1" (change)="onFormat($event)">
                <option *ngFor="let value of formatList" [value]="value" [selected]="exportFormat === value">
                  {{ value.toUpperCase() }}
                </option>
              </select>
              <button type="button" class="is-active" (click)="download()" [disabled]="!service.state().result">
                Download
              </button>
            </div>
          </div>

          <ng-content />
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        --itt-accent: #14b8a6;
        --itt-accent-2: #38bdf8;
        --itt-panel: rgba(127, 127, 127, 0.08);
        --itt-panel-2: rgba(127, 127, 127, 0.16);
        --itt-border: rgba(127, 127, 127, 0.32);
        --itt-muted: color-mix(in srgb, currentColor 62%, transparent);
        --itt-on-accent: #04231f;
        --itt-radius: 14px;
        display: block;
      }
      .ngx-toon {
        display: block;
        font-family: inherit;
        container-type: inline-size;
      }
      .ngx-toon__layout {
        display: grid;
        gap: 16px;
        align-items: start;
      }
      .ngx-toon__col {
        display: flex;
        flex-direction: column;
        gap: 16px;
        min-width: 0;
      }
      @container (min-width: 820px) {
        .ngx-toon__layout {
          grid-template-columns: minmax(300px, 380px) minmax(0, 1fr);
        }
        .ngx-toon__col--preview {
          position: sticky;
          top: 12px;
        }
      }
      .ngx-toon__drop {
        border: 2px dashed var(--itt-border);
        border-radius: var(--itt-radius);
        padding: 28px 16px;
        text-align: center;
        cursor: pointer;
        transition: border-color 150ms ease, background 150ms ease;
      }
      .ngx-toon__drop:hover,
      .ngx-toon__drop.is-dragging {
        border-color: var(--itt-accent);
        background: color-mix(in srgb, var(--itt-accent) 10%, transparent);
      }
      .ngx-toon__drop strong {
        display: block;
        margin-bottom: 4px;
      }
      .ngx-toon__drop small {
        color: var(--itt-muted);
      }
      .ngx-toon__previews {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 14px;
      }
      .ngx-toon__section {
        border: 1px solid var(--itt-border);
        border-radius: var(--itt-radius);
        background: var(--itt-panel);
        padding: 16px;
      }
      .ngx-toon__title {
        margin: 0 0 12px;
        font-size: 12px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: var(--itt-muted);
      }
      .ngx-toon__hint {
        margin: 0 0 12px;
        font-size: 12px;
        line-height: 1.5;
        color: var(--itt-muted);
      }
      .ngx-toon__cap {
        font-size: 12px;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: var(--itt-muted);
      }
      .ngx-toon__label {
        display: flex;
        justify-content: space-between;
        gap: 8px;
      }
      .ngx-toon__frame {
        border: 1px solid var(--itt-border);
        border-radius: 12px;
        background: var(--itt-panel-2);
        height: clamp(200px, 44vh, 420px);
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }
      .ngx-toon__frame span {
        font-size: 13px;
        color: var(--itt-muted);
        padding: 16px;
        text-align: center;
      }
      .ngx-toon__seg {
        display: inline-flex;
        align-self: flex-start;
        gap: 6px;
        padding: 4px;
        border-radius: 10px;
        background: var(--itt-panel-2);
      }
      .ngx-toon__seg button {
        border: 0;
        background: transparent;
        color: var(--itt-muted);
        padding: 7px 14px;
        font-size: 13px;
        text-transform: capitalize;
      }
      .ngx-toon__seg button:hover:not(.is-active) {
        color: inherit;
      }
      .ngx-toon__section .ngx-toon__field {
        margin-bottom: 14px;
      }
      .ngx-toon__section .ngx-toon__field:last-child {
        margin-bottom: 0;
      }
      .ngx-toon__meta {
        display: flex;
        gap: 16px;
        flex-wrap: wrap;
        font-size: 12px;
        color: var(--itt-muted);
      }
      .ngx-toon__previews figure {
        margin: 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .ngx-toon__previews figcaption {
        font-size: 12px;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: var(--itt-muted);
      }
      .ngx-toon__previews img {
        width: 100%;
        height: 100%;
        object-fit: contain;
        display: block;
      }
      .ngx-toon__controls {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
        gap: 14px;
        border: 1px solid var(--itt-border);
        border-radius: var(--itt-radius);
        background: var(--itt-panel);
        padding: 16px;
      }
      .ngx-toon__field {
        display: flex;
        flex-direction: column;
        gap: 6px;
        font-size: 13px;
        color: var(--itt-muted);
      }
      .ngx-toon__field b {
        color: inherit;
        font-variant-numeric: tabular-nums;
      }
      .ngx-toon__row {
        display: flex;
        gap: 10px;
        flex-wrap: wrap;
        align-items: center;
      }
      .ngx-toon__chips {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }
      .ngx-toon__chips button {
        border-radius: 999px;
        padding: 7px 12px;
        font-size: 13px;
        text-transform: capitalize;
        white-space: nowrap;
        color: var(--itt-muted);
        background: var(--itt-panel-2);
      }
      .ngx-toon__chips button:hover {
        border-color: var(--itt-accent-2);
      }
      button {
        padding: 9px 16px;
        border-radius: 10px;
        border: 1px solid var(--itt-border);
        background: var(--itt-panel-2);
        color: inherit;
        font: inherit;
        font-size: 14px;
        cursor: pointer;
      }
      button:hover:not([disabled]) {
        border-color: var(--itt-accent-2);
      }
      button[disabled] {
        opacity: 0.45;
        cursor: not-allowed;
      }
      select {
        -webkit-appearance: none;
        appearance: none;
        padding: 9px 34px 9px 12px;
        border-radius: 10px;
        border: 1px solid var(--itt-border);
        background-color: var(--itt-panel-2);
        color: inherit;
        font: inherit;
        font-size: 14px;
        cursor: pointer;
        background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'><path d='M1 1.5 6 6.5l5-5' fill='none' stroke='%23888' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/></svg>");
        background-repeat: no-repeat;
        background-position: right 12px center;
      }
      input[type='color'] {
        -webkit-appearance: none;
        appearance: none;
        width: 44px;
        height: 34px;
        padding: 2px;
        border: 1px solid var(--itt-border);
        border-radius: 8px;
        background: var(--itt-panel-2);
        cursor: pointer;
      }
      input[type='range'] {
        width: 100%;
        accent-color: var(--itt-accent);
      }
      input[type='checkbox'] {
        accent-color: var(--itt-accent);
      }
      .ngx-toon__progress {
        height: 6px;
        border-radius: 6px;
        background: var(--itt-panel-2);
        overflow: hidden;
      }
      .ngx-toon__bar {
        height: 100%;
        background: linear-gradient(90deg, var(--itt-accent), var(--itt-accent-2));
        transition: width 120ms linear;
      }
      .ngx-toon__error {
        padding: 10px 12px;
        border-radius: 10px;
        font-size: 13px;
        background: rgba(229, 72, 77, 0.12);
        border: 1px solid rgba(229, 72, 77, 0.4);
        color: #e5484d;
        margin: 0;
      }

      /* Angular's view encapsulation appends [_ngcontent] to every compound
         selector, so \`.ngx-toon__chips button\` outranks a bare \`button.is-active\`
         and the fill never lands — leaving a hollow outline. These are scoped to
         match, and come last so source order settles the tie. */
      .ngx-toon__chips button.is-active,
      .ngx-toon__seg button.is-active,
      .ngx-toon__row button.is-active,
      button.is-active {
        background: var(--itt-accent);
        border-color: var(--itt-accent);
        color: var(--itt-on-accent);
        font-weight: 600;
      }
      .ngx-toon__seg button.is-active {
        border: 0;
      }
    `,
  ],
})
export class NgxCaricatureGeneratorComponent implements OnInit, OnDestroy {
  readonly service = inject(CaricatureService);

  /** Initial pipeline configuration. */
  @Input() config?: CaricatureConfigInput;
  /** Upload validation rules. */
  @Input() validation?: ValidationOptionsInput;
  /** Optional external AI backend. */
  @Input() driver: AIDriver | null = null;
  /** Subject matte provider for background replacement. */
  @Input() segmentation: SegmentationDriver | null = null;
  /** Show the preset chips. Default `true`. */
  @Input() showPresets = true;
  /** Show the background controls. Default `true`. */
  @Input() showBackground = true;
  /** Re-render on every control change. Default `true`. */
  @Input() autoProcess = true;
  @Input() showControls = true;
  @Input() showActions = true;
  /** Render the before/after preview. Default `true`. */
  @Input() showPreview = true;
  /** Let the viewer pick the export format. Default `true`. */
  @Input() showFormatPicker = true;
  /**
   * The preset chips to offer, in the order given — a mix of built-in names and
   * your own definitions. Omit for all seven built-ins; `[]` hides the row.
   *
   * ```html
   * <ngx-caricature-generator
   *   [presets]="['cartoon', 'comic', { name: 'vintage', label: 'Vintage', config: { style: 'painting', saturation: 0.6 } }]"
   * />
   * ```
   */
  @Input() presets?: PresetOption[];
  /** Restrict which styles are offered, in the order given. Omit for all four. */
  @Input() styles?: CaricatureStyle[];
  /** Restrict which background treatments are offered. Omit for all five. */
  @Input() backgrounds?: BackgroundType[];
  /** Restrict the colour/grayscale choice. A single entry hides the toggle. */
  @Input() modes?: CaricatureMode[];
  /** Restrict which tuning sliders are shown, in the order given. */
  @Input() sliders?: string[];
  /** Restrict which export formats are offered. Omit for png / jpeg / webp. */
  @Input() formats?: ExportFormat[];
  /** Initial export format. Default `png`. */
  @Input() downloadFormat: ExportFormat = 'png';
  @Input() downloadFileName?: string;
  /** Debounce applied to auto-processing, in ms. */
  @Input() debounceMs = 250;

  @Output() readonly processed = new EventEmitter<CaricatureResult>();
  @Output() readonly failed = new EventEmitter<CaricatureError>();
  @Output() readonly cleared = new EventEmitter<void>();

  protected dragging = false;
  protected activePreset: string | null = null;
  private readonly allModes: CaricatureMode[] = ['color', 'grayscale'];
  // Everything the engine supports — used to validate what a caller asks for.
  private readonly allStyles: CaricatureStyle[] = ['cartoon', 'comic', 'painting', 'sketch'];
  private readonly allPresets = PRESET_NAMES;
  /**
   * What the widget offers when you do not narrow it. `sketch` and its presets
   * are supported but not surfaced by default; opt in with
   * `[styles]="['cartoon', 'comic', 'painting', 'sketch']"`.
   */
  private readonly defaultStyles: CaricatureStyle[] = ['cartoon', 'comic', 'painting'];
  private readonly defaultPresets: PresetName[] = ['cartoon', 'comic', 'painting', 'portrait'];
  private readonly allBackgrounds: BackgroundType[] = ['original', 'blur', 'solid', 'gradient', 'transparent'];
  private readonly allFormats: ExportFormat[] = ['png', 'jpeg', 'webp'];
  protected exportFormat: ExportFormat = 'png';
  private readonly allSliders = [
    { key: 'edgeStrength', label: 'Edge strength', min: 0, max: 1, step: 0.01 },
    { key: 'edgeThickness', label: 'Edge thickness', min: 0, max: 4, step: 0.05 },
    { key: 'posterizeLevels', label: 'Posterize levels', min: 2, max: 32, step: 0.1 },
    { key: 'sketchWash', label: 'Colour wash', min: 0, max: 1, step: 0.01 },
    { key: 'sketchHatching', label: 'Hatching', min: 0, max: 1, step: 0.01 },
    { key: 'smoothness', label: 'Smoothness', min: 0, max: 12, step: 0.1 },
    { key: 'contrast', label: 'Contrast', min: 0, max: 3, step: 0.05 },
    { key: 'saturation', label: 'Saturation', min: 0, max: 3, step: 0.05 },
    { key: 'exaggeration', label: 'Exaggeration', min: 0, max: 1, step: 0.01 },
    { key: 'supersample', label: 'Supersample', min: 1, max: 3, step: 0.05 },
  ] as const;

  private readonly allBackgroundSliders = [
    { key: 'backgroundBlur', label: 'Blur radius', min: 0, max: 40, step: 0.1, backgrounds: ['blur'] },
    { key: 'backgroundGradientAngle', label: 'Gradient angle', min: 0, max: 360, step: 0.1, backgrounds: ['gradient'] },
    { key: 'subjectX', label: 'Subject X', min: 0, max: 1, step: 0.01 },
    { key: 'subjectY', label: 'Subject Y', min: 0, max: 1, step: 0.01 },
    { key: 'subjectRadiusX', label: 'Subject width', min: 0.05, max: 1.5, step: 0.01 },
    { key: 'subjectRadiusY', label: 'Subject height', min: 0.05, max: 1.5, step: 0.01 },
    { key: 'subjectFeather', label: 'Edge softness', min: 0.01, max: 1, step: 0.01 },
  ] as ReadonlyArray<{ key: string; label: string; min: number; max: number; step: number; backgrounds?: string[] }>;

  private timer: ReturnType<typeof setTimeout> | null = null;
  private disposers: Array<() => void> = [];

  ngOnInit(): void {
    this.exportFormat = this.downloadFormat;
    this.service.configure({
      config: this.config,
      validation: this.validation,
      driver: this.driver,
      segmentation: this.segmentation,
    });
    this.disposers.push(
      this.service.instance.on('complete', ({ result }) => this.processed.emit(result)),
      this.service.instance.on('error', ({ error }) => this.failed.emit(error)),
    );
  }

  ngOnDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
    this.disposers.forEach((dispose) => dispose());
  }

  /**
   * Applies an allow-list: an omitted list means "everything", a supplied one is
   * filtered against what actually exists and keeps the caller's ordering, so a
   * typo can never smuggle an unsupported value into the UI.
   */
  private allow<T>(all: readonly T[], requested: T[] | undefined, fallback: readonly T[] = all): T[] {
    if (!requested) return [...fallback];
    // Validated against everything supported, so opting back into a style the
    // widget does not show by default still works.
    return requested.filter((item) => all.includes(item));
  }

  /** Normalizes built-in names and custom definitions into one list of chips. */
  protected get presetList(): ResolvedPreset[] {
    const source: PresetOption[] = this.presets ?? [...this.defaultPresets];
    return source
      .map((option): ResolvedPreset | null => {
        if (typeof option === 'string') {
          // Unknown names are dropped rather than rendered as a dead chip.
          return this.allPresets.includes(option) ? { name: option, label: option, config: PRESETS[option] } : null;
        }
        return { name: option.name, label: option.label ?? option.name, config: option.config };
      })
      .filter((option): option is ResolvedPreset => option !== null);
  }

  protected get styleList(): CaricatureStyle[] {
    return this.allow(this.allStyles, this.styles, this.defaultStyles);
  }

  protected get modeList(): CaricatureMode[] {
    return this.allow(this.allModes, this.modes);
  }

  protected get backgroundList(): BackgroundType[] {
    return this.allow(this.allBackgrounds, this.backgrounds);
  }

  protected get formatList(): ExportFormat[] {
    return this.allow(this.allFormats, this.formats);
  }

  /** Hides style-specific sliders that do not apply to the current style. */
  protected visibleSliders(): ReadonlyArray<{ key: string; label: string; min: number; max: number; step: number }> {
    const config = this.service.state().config;
    if (this.sliders) {
      const requested = this.sliders;
      return this.allSliders
        .filter((slider) => requested.includes(slider.key))
        .sort((a, b) => requested.indexOf(a.key) - requested.indexOf(b.key));
    }
    return this.allSliders.filter((slider) => {
      if (slider.key === 'sketchWash') return config.style === 'sketch' && config.mode === 'color';
      if (slider.key === 'sketchHatching') return config.style === 'sketch';
      if (slider.key === 'posterizeLevels') return config.style !== 'sketch';
      if (slider.key === 'saturation') return config.style !== 'sketch' && config.mode === 'color';
      return true;
    });
  }

  /** Background sliders that apply to the current background type. */
  protected visibleBackgroundSliders(): ReadonlyArray<{ key: string; label: string; min: number; max: number; step: number }> {
    const background = this.service.state().config.background;
    return this.allBackgroundSliders.filter((slider) => !slider.backgrounds || slider.backgrounds.includes(background));
  }

  protected setBackground(background: BackgroundType): void {
    this.service.setBackground(background);
    this.scheduleAutoProcess();
  }

  protected onAdaptive(event: Event): void {
    this.service.updateConfig({ adaptiveThreshold: (event.target as HTMLInputElement).checked });
    this.scheduleAutoProcess();
  }

  protected restoreDefaults(): void {
    this.activePreset = null;
    this.service.resetConfig();
    this.scheduleAutoProcess();
  }

  protected setStyle(style: CaricatureStyle): void {
    this.service.setStyle(style);
    this.scheduleAutoProcess();
  }

  protected applyPreset(option: ResolvedPreset): void {
    this.activePreset = option.name;
    this.service.updateConfig(option.config);
    this.scheduleAutoProcess();
  }

  protected onBackground(event: Event): void {
    this.service.setBackground((event.target as HTMLSelectElement).value as BackgroundType);
    this.scheduleAutoProcess();
  }

  protected onColor(key: string, event: Event): void {
    this.service.updateConfig({ [key]: (event.target as HTMLInputElement).value } as CaricatureConfigInput);
    this.scheduleAutoProcess();
  }

  /** Shows 2 decimals at most, without trailing zeros: 8, 8.4, 0.85. */
  protected formatValue(key: string): string {
    return String(Number(this.valueOf(key).toFixed(2)));
  }

  /** Step numbers follow what is actually rendered, so hiding a section never
   * leaves a gap in the sequence. */
  protected get steps(): { upload: string; look: string; tune: string; background: string } {
    let n = 0;
    const label = (): string => `${(n += 1)} · `;
    return {
      upload: label(),
      look: this.showPresets || this.showControls ? label() : '',
      tune: this.showControls ? label() : '',
      background: this.showBackground ? label() : '',
    };
  }

  protected onFormat(event: Event): void {
    this.exportFormat = (event.target as HTMLSelectElement).value as ExportFormat;
  }

  protected valueOf(key: string): number {
    return Number((this.service.state().config as unknown as Record<string, number>)[key]);
  }

  protected onSlider(key: string, event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.service.updateConfig({ [key]: value } as CaricatureConfigInput);
    this.scheduleAutoProcess();
  }

  protected setMode(mode: CaricatureMode): void {
    this.service.setMode(mode);
    this.scheduleAutoProcess();
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging = true;
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging = false;
    const file = event.dataTransfer?.files?.[0];
    if (file) void this.process(file);
  }

  protected onFileSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) void this.process(file);
  }

  protected async process(file?: File): Promise<void> {
    try {
      await this.service.process(file);
    } catch {
      // Surfaced through state + the `failed` output.
    }
  }

  protected reset(input?: HTMLInputElement): void {
    this.activePreset = null;
    this.service.reset();
    if (input) input.value = '';
    this.cleared.emit();
  }

  protected download(): void {
    void this.service.downloadImage({ format: this.exportFormat, fileName: this.downloadFileName });
  }

  private scheduleAutoProcess(): void {
    if (!this.autoProcess || !this.service.state().source) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.process(), this.debounceMs);
  }
}
