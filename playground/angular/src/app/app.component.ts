import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import {
  CaricatureService,
  NgxCaricatureGeneratorComponent,
  PRESETS,
  PRESET_NAMES,
  type BackgroundType,
  type CaricatureConfig,
  type CaricatureConfigInput,
  type CaricatureMode,
  type CaricatureResult,
  type CaricatureStyle,
  type ExportFormat,
  type PresetName,
  type PresetOption,
} from '@code_with_me/ngx-image-to-toon';

/**
 * A preset is only ever a partial config, so custom ones need no component
 * support — they work the same in the service, the hook and the engine.
 */
interface PresetChip {
  name: string;
  label: string;
  config: CaricatureConfigInput;
}

interface SliderDef {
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

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, NgxCaricatureGeneratorComponent],
  providers: [CaricatureService],
  template: `
    <div class="wrap">
      <header class="hero">
        <h1>image&#8209;to&#8209;<span>toon</span> · Angular playground</h1>
        <p>CaricatureService for full control, or the standalone &lt;ngx-caricature-generator&gt;.</p>
      </header>

      <div class="seg" style="width:fit-content;margin-bottom:20px">
        <button type="button" [class.active]="tab === 'service'" (click)="tab = 'service'">CaricatureService</button>
        <button type="button" [class.active]="tab === 'component'" (click)="tab = 'component'">
          &lt;ngx-caricature-generator&gt;
        </button>
      </div>

      <ng-container *ngIf="tab === 'service'; else componentDemo">
        <div class="grid">
          <div>
            <div class="card">
              <h2>1 · Upload</h2>
              <div
                class="dropzone"
                [class.dragging]="dragging"
                (click)="fileInput.click()"
                (dragover)="onDragOver($event)"
                (dragleave)="dragging = false"
                (drop)="onDrop($event)"
              >
                <strong>Drop an image</strong>
                <small>or click to browse — PNG, JPEG, WebP · max 10 MB</small>
              </div>
              <input #fileInput type="file" hidden accept="image/png,image/jpeg,image/webp" (change)="onFile($event)" />
            </div>

            <div class="card">
              <h2>2 · Look</h2>
              <p class="hint">
                Presets are tuned starting points — pick one, then keep tweaking. <b>Vintage</b> and <b>Noir</b> are
                defined in this playground: a preset is just a partial config, so no component support is needed.
              </p>
              <div class="chips" style="margin-bottom:16px">
                <button
                  type="button"
                  *ngFor="let chip of presetChips"
                  [class.active]="activePreset === chip.name"
                  (click)="applyPreset(chip)"
                >
                  {{ chip.label }}
                </button>
              </div>

              <div class="field">
                <span class="label"><span>Style</span></span>
                <div class="chips">
                  <button
                    type="button"
                    *ngFor="let option of styles"
                    [class.active]="toon.state().config.style === option"
                    (click)="setStyle(option)"
                  >
                    {{ option }}
                  </button>
                </div>
              </div>

              <div class="field">
                <span class="label"><span>Mode</span></span>
                <div class="seg">
                  <button
                    type="button"
                    *ngFor="let mode of modes"
                    [class.active]="toon.state().config.mode === mode"
                    (click)="setMode(mode)"
                  >
                    {{ mode }}
                  </button>
                </div>
              </div>

              <label class="field" style="margin-bottom:0">
                <span class="label"><span>Adaptive threshold</span></span>
                <span>
                  <input
                    type="checkbox"
                    [checked]="toon.state().config.adaptiveThreshold"
                    (change)="onAdaptive($event)"
                  />
                  cleaner ink on uneven lighting
                </span>
              </label>
            </div>

            <div class="card">
              <h2>3 · Tune</h2>
              <label class="field" *ngFor="let slider of visibleSliders()">
                <span class="label">
                  <span>{{ slider.label }}</span>
                  <b>{{ formatValue(slider) }}</b>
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
              <div class="row">
                <button class="btn" type="button" (click)="restoreDefaults()">Restore defaults</button>
              </div>
            </div>

            <div class="card">
              <h2>4 · Background</h2>
              <div class="chips" style="margin-bottom:14px">
                <button
                  type="button"
                  *ngFor="let type of backgrounds"
                  [class.active]="toon.state().config.background === type"
                  (click)="setBackground(type)"
                >
                  {{ type }}
                </button>
              </div>

              <div class="swatches" style="margin-bottom:14px" *ngIf="toon.state().config.background === 'solid'">
                <input type="color" [value]="toon.state().config.backgroundColor" (input)="onColor('backgroundColor', $event)" />
                <span>Fill colour</span>
              </div>

              <div class="swatches" style="margin-bottom:14px" *ngIf="toon.state().config.background === 'gradient'">
                <input
                  type="color"
                  [value]="toon.state().config.backgroundGradientFrom"
                  (input)="onColor('backgroundGradientFrom', $event)"
                />
                <input
                  type="color"
                  [value]="toon.state().config.backgroundGradientTo"
                  (input)="onColor('backgroundGradientTo', $event)"
                />
                <span>From → to</span>
              </div>

              <ng-container *ngIf="toon.state().config.background !== 'original'">
                <p class="hint">
                  No segmentation model is loaded, so the subject is a feathered ellipse — drag these to fit your photo.
                  Call <code>setSegmentation()</code> with the MediaPipe driver for a pixel-accurate cutout.
                </p>
                <label class="field" *ngFor="let slider of visibleBackgroundSliders()">
                  <span class="label">
                    <span>{{ slider.label }}</span>
                    <b>{{ formatValue(slider) }}</b>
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

          <div class="sticky">
            <div class="card">
              <h2>Live preview</h2>
              <div class="previews">
                <div class="preview">
                  <span class="cap">Original</span>
                  <div class="frame">
                    <img *ngIf="toon.sourceUrl() as url; else noSource" [src]="url" alt="Original" />
                    <ng-template #noSource><span class="empty">No image loaded yet</span></ng-template>
                  </div>
                </div>
                <div class="preview">
                  <span class="cap">Caricature</span>
                  <div class="frame">
                    <img *ngIf="toon.resultUrl() as url; else noResult" [src]="url" alt="Caricature" />
                    <ng-template #noResult><span class="empty">Processed output appears here</span></ng-template>
                  </div>
                </div>
              </div>

              <div class="progress" *ngIf="toon.state().isProcessing">
                <i [style.width.%]="toon.state().progress * 100"></i>
              </div>
              <div class="alert" *ngIf="toon.state().error as error">
                <b>{{ error.code }}</b> — {{ error.message }}
              </div>

              <div class="meta">
                <ng-container *ngIf="toon.state().result as result">
                  <span>Size <b>{{ result.width }}×{{ result.height }}</b></span>
                  <span>Style <b>{{ result.config.style }}</b></span>
                  <span>Mode <b>{{ result.mode }}</b></span>
                  <span>Pipeline <b>{{ result.durationMs }} ms</b></span>
                </ng-container>
                <span>Status <b [class.ok]="toon.state().status === 'success'">{{ toon.state().status }}</b></span>
              </div>

              <div class="row" style="margin-top:14px">
                <button
                  class="btn"
                  type="button"
                  [disabled]="!toon.state().source || toon.state().isProcessing"
                  (click)="process()"
                >
                  Process
                </button>
                <button class="btn" type="button" [disabled]="!toon.state().source" (click)="reset(fileInput)">
                  Reset
                </button>
                <select class="btn" [value]="format" (change)="onFormat($event)">
                  <option value="png">PNG</option>
                  <option value="jpeg">JPEG</option>
                  <option value="webp">WebP</option>
                </select>
                <button class="btn primary" type="button" [disabled]="!toon.state().result" (click)="download()">
                  Download
                </button>
              </div>
            </div>

            <div class="card">
              <h2>Export &amp; API simulator</h2>
              <div class="row" style="margin-bottom:12px">
                <button class="btn" type="button" [disabled]="!toon.state().result" (click)="showBase64()">
                  getBase64()
                </button>
                <button class="btn" type="button" [disabled]="!toon.state().result" (click)="showBlob()">
                  getBlob()
                </button>
                <button class="btn" type="button" [disabled]="!toon.state().result" (click)="showJson()">
                  toJSON()
                </button>
                <button class="btn" type="button" [disabled]="!toon.state().result" (click)="sendToApi()">
                  Send to API (mock)
                </button>
              </div>
              <pre class="payload">{{ payload }}</pre>
            </div>
          </div>
        </div>
      </ng-container>

      <ng-template #componentDemo>
        <div class="card">
          <h2>Drop-in component</h2>
          <p class="hint">
            Everything below is rendered by &lt;ngx-caricature-generator&gt; — upload, preview, controls, reset and
            download included. Every list is restrictable (<code>presets</code>, <code>styles</code>,
            <code>backgrounds</code>, <code>modes</code>, <code>sliders</code>, <code>formats</code>), and
            <code>presets</code> also accepts your own definitions — the <b>Vintage</b> and <b>Noir</b> chips below
            are defined in this playground, not in the package.
          </p>
          <ngx-caricature-generator
            [config]="{ mode: 'color', posterizeLevels: 6 }"
            [presets]="customPresets"
            (processed)="onComponentResult($event)"
          >
            <pre class="payload">{{ componentLog }}</pre>
          </ngx-caricature-generator>
        </div>
      </ng-template>
    </div>
  `,
})
export class AppComponent {
  protected readonly toon = inject(CaricatureService);

  protected tab: 'service' | 'component' = 'service';
  protected dragging = false;
  protected format: ExportFormat = 'png';
  protected payload = 'Process an image to inspect the export payloads.';
  protected componentLog = 'Waiting for a result…';

  /** Built-in names and custom definitions, mixed freely. */
  protected readonly customPresets: PresetOption[] = [
    'cartoon',
    'comic',
    'painting',
    { name: 'vintage', label: 'Vintage', config: { style: 'painting', saturation: 0.55, contrast: 1.25, brightness: 0.05 } },
    { name: 'noir', label: 'Noir', config: { style: 'comic', mode: 'grayscale', contrast: 1.6, edgeStrength: 1 } },
  ];
  protected activePreset: string | null = null;
  protected readonly modes: CaricatureMode[] = ['color', 'grayscale'];
  // `sketch` is supported by the engine but parked for now.
  protected readonly styles: CaricatureStyle[] = ['cartoon', 'comic', 'painting'];
  private readonly hiddenPresets = new Set(['sketch', 'pencil', 'marker']);

  protected readonly presetChips: PresetChip[] = [
    ...PRESET_NAMES.filter((name) => !this.hiddenPresets.has(name)).map((name) => ({ name, label: name as string, config: PRESETS[name] })),
    { name: 'vintage', label: 'Vintage', config: { style: 'painting', saturation: 0.55, contrast: 1.25, brightness: 0.05 } },
    { name: 'noir', label: 'Noir', config: { style: 'comic', mode: 'grayscale', contrast: 1.6, edgeStrength: 1 } },
  ];
  protected readonly backgrounds: BackgroundType[] = ['original', 'blur', 'solid', 'gradient', 'transparent'];

  private readonly sliders: SliderDef[] = [
    { key: 'edgeStrength', label: 'Edge strength', min: 0, max: 1, step: 0.01 },
    { key: 'edgeThickness', label: 'Edge thickness', min: 0, max: 4, step: 0.05 },
    { key: 'posterizeLevels', label: 'Posterize levels', min: 2, max: 32, step: 0.1, styles: ['cartoon', 'comic', 'painting'] },
    { key: 'paperTone', label: 'Paper tone', min: 180, max: 255, step: 0.1, styles: ['sketch'] },
    { key: 'sketchWash', label: 'Colour wash', min: 0, max: 1, step: 0.01, styles: ['sketch'] },
    { key: 'sketchHatching', label: 'Hatching', min: 0, max: 1, step: 0.01, styles: ['sketch'] },
    { key: 'smoothness', label: 'Smoothness', min: 0, max: 12, step: 0.1 },
    { key: 'contrast', label: 'Contrast', min: 0, max: 3, step: 0.05 },
    { key: 'saturation', label: 'Saturation', min: 0, max: 3, step: 0.05, styles: ['cartoon', 'comic', 'painting'] },
    { key: 'brightness', label: 'Brightness', min: -1, max: 1, step: 0.05 },
    { key: 'exaggeration', label: 'Exaggeration', min: 0, max: 1, step: 0.01 },
    { key: 'supersample', label: 'Supersample', min: 1, max: 3, step: 0.05 },
  ];

  private readonly backgroundSliders: SliderDef[] = [
    { key: 'backgroundBlur', label: 'Blur radius', min: 0, max: 40, step: 0.1, backgrounds: ['blur'] },
    { key: 'backgroundGradientAngle', label: 'Gradient angle', min: 0, max: 360, step: 0.1, backgrounds: ['gradient'] },
    { key: 'subjectX', label: 'Subject X', min: 0, max: 1, step: 0.01 },
    { key: 'subjectY', label: 'Subject Y', min: 0, max: 1, step: 0.01 },
    { key: 'subjectRadiusX', label: 'Subject width', min: 0.05, max: 1.5, step: 0.05 },
    { key: 'subjectRadiusY', label: 'Subject height', min: 0.05, max: 1.5, step: 0.05 },
    { key: 'subjectFeather', label: 'Edge softness', min: 0.01, max: 1, step: 0.01 },
  ];

  private timer: ReturnType<typeof setTimeout> | null = null;

  protected visibleSliders(): SliderDef[] {
    const config = this.toon.state().config;
    return this.sliders.filter((slider) => {
      if (slider.styles && !slider.styles.includes(config.style)) return false;
      if (slider.key === 'saturation' && config.mode !== 'color') return false;
      if (slider.key === 'sketchWash' && config.mode !== 'color') return false;
      return true;
    });
  }

  protected visibleBackgroundSliders(): SliderDef[] {
    const background = this.toon.state().config.background;
    return this.backgroundSliders.filter((slider) => !slider.backgrounds || slider.backgrounds.includes(background));
  }

  protected setStyle(style: CaricatureStyle): void {
    this.toon.setStyle(style);
    this.schedule();
  }

  protected setBackground(background: BackgroundType): void {
    this.toon.setBackground(background);
    this.schedule();
  }

  protected applyPreset(chip: PresetChip): void {
    this.activePreset = chip.name;
    this.toon.updateConfig(chip.config);
    this.schedule();
  }

  protected onColor(key: string, event: Event): void {
    this.toon.updateConfig({ [key]: (event.target as HTMLInputElement).value });
    this.schedule();
  }

  /** Shows 2 decimals at most, without trailing zeros: 8, 8.4, 0.85. */
  protected formatValue(slider: SliderDef): string {
    return String(Number(this.valueOf(slider.key).toFixed(2)));
  }

  protected valueOf(key: keyof CaricatureConfig): number {
    return Number(this.toon.state().config[key]);
  }

  protected onSlider(key: keyof CaricatureConfig, event: Event): void {
    this.toon.updateConfig({ [key]: Number((event.target as HTMLInputElement).value) });
    this.schedule();
  }

  protected onAdaptive(event: Event): void {
    this.toon.updateConfig({ adaptiveThreshold: (event.target as HTMLInputElement).checked });
    this.schedule();
  }

  protected setMode(mode: CaricatureMode): void {
    this.toon.setMode(mode);
    this.schedule();
  }

  protected restoreDefaults(): void {
    this.activePreset = null;
    this.toon.resetConfig();
    this.schedule();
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

  protected onFile(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) void this.process(file);
  }

  protected onFormat(event: Event): void {
    this.format = (event.target as HTMLSelectElement).value as ExportFormat;
  }

  protected async process(file?: File): Promise<void> {
    try {
      await this.toon.process(file);
    } catch {
      // Rendered from state.
    }
  }

  protected reset(input: HTMLInputElement): void {
    this.activePreset = null;
    this.toon.reset();
    input.value = '';
    this.payload = 'Process an image to inspect the export payloads.';
  }

  protected download(): void {
    void this.toon.downloadImage({ format: this.format, fileName: 'my-caricature' });
  }

  protected async showBase64(): Promise<void> {
    const base64 = await this.toon.getBase64({ format: this.format });
    this.payload = `// getBase64({ format: '${this.format}' })\n${base64.slice(0, 900)}…\n\n[${base64.length} characters]`;
  }

  protected async showBlob(): Promise<void> {
    const blob = await this.toon.getBlob({ format: this.format });
    this.payload = `// getBlob({ format: '${this.format}' })\nBlob { type: "${blob.type}", size: ${blob.size} bytes }`;
  }

  protected async showJson(): Promise<void> {
    const json = await this.toon.toJSON({ format: this.format });
    this.payload = JSON.stringify(
      { ...json, base64: `${json.base64.slice(0, 80)}… (${json.base64.length} chars)` },
      null,
      2,
    );
  }

  protected async sendToApi(): Promise<void> {
    const form = await this.toon.toFormData({ format: this.format, fieldName: 'file', extraFields: { userId: 'demo-user' } });
    const lines = ['// POST /api/caricatures  (multipart/form-data)'];
    form.forEach((value, key) => {
      lines.push(
        value instanceof Blob
          ? `${key}: Blob { type: "${value.type}", size: ${value.size} }`
          : `${key}: ${String(value).slice(0, 400)}`,
      );
    });
    this.payload = [...lines, '', '// sending…'].join('\n');
    await new Promise((resolve) => setTimeout(resolve, 450));
    this.payload = [
      ...lines,
      '',
      '// mock response',
      JSON.stringify({ ok: true, id: crypto.randomUUID(), storedAt: new Date().toISOString() }, null, 2),
    ].join('\n');
  }

  protected onComponentResult(result: CaricatureResult): void {
    this.componentLog = `Result: ${result.width}×${result.height} · ${result.mode} · ${result.durationMs} ms`;
  }

  private schedule(): void {
    if (!this.toon.state().source) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.process(), 220);
  }
}
