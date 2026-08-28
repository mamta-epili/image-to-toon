/**
 * Styles for `<CaricatureGenerator />`, injected once as a real stylesheet
 * rather than inline styles — that buys hover/focus states and lets consumers
 * restyle everything by overriding the `--itt-*` variables on any ancestor.
 */
export const CARICATURE_STYLE_ID = 'itt-caricature-styles';

export const CARICATURE_CSS = `
.itt-root {
  --itt-accent: #14b8a6;
  --itt-accent-2: #38bdf8;
  --itt-panel: rgba(127, 127, 127, 0.08);
  --itt-panel-2: rgba(127, 127, 127, 0.16);
  --itt-border: rgba(127, 127, 127, 0.32);
  --itt-text: inherit;
  --itt-muted: color-mix(in srgb, currentColor 62%, transparent);
  --itt-on-accent: #04231f;
  --itt-radius: 14px;

  display: block;
  font-family: inherit;
  color: var(--itt-text);
  /* Container queries, not media queries: the widget adapts to the space it is
     given, so it lays out correctly inside a narrow sidebar too. */
  container-type: inline-size;
}

.itt-layout { display: grid; gap: 16px; align-items: start; }
.itt-col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }

@container (min-width: 820px) {
  .itt-layout { grid-template-columns: minmax(300px, 380px) minmax(0, 1fr); }
  /* The preview stays on screen while the controls column scrolls past it —
     no more scrolling back and forth to see what a slider did. */
  .itt-preview-col { position: sticky; top: 12px; }
}

.itt-section {
  border: 1px solid var(--itt-border);
  border-radius: var(--itt-radius);
  padding: 16px;
  background: var(--itt-panel);
}
.itt-title {
  margin: 0 0 12px;
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--itt-muted);
}

.itt-drop {
  border: 2px dashed var(--itt-border);
  border-radius: var(--itt-radius);
  padding: 28px 16px;
  text-align: center;
  cursor: pointer;
  transition: border-color 150ms ease, background 150ms ease;
}
.itt-drop:hover,
.itt-drop--drag { border-color: var(--itt-accent); background: color-mix(in srgb, var(--itt-accent) 10%, transparent); }
.itt-drop strong { display: block; margin-bottom: 4px; }
.itt-drop small { color: var(--itt-muted); }

.itt-previews { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; }
.itt-preview { display: flex; flex-direction: column; gap: 8px; }
.itt-cap { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--itt-muted); }
.itt-frame {
  border: 1px solid var(--itt-border);
  border-radius: 12px;
  background: var(--itt-panel-2);
  /* Bounded so a tall portrait cannot push the controls out of view. */
  height: clamp(200px, 44vh, 420px);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.itt-frame img { width: 100%; height: 100%; object-fit: contain; display: block; }
.itt-frame span { color: var(--itt-muted); font-size: 13px; padding: 16px; text-align: center; }

.itt-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 14px; }
.itt-stack { display: flex; flex-direction: column; gap: 14px; }
.itt-field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
.itt-field > span:first-child { display: flex; justify-content: space-between; gap: 8px; color: var(--itt-muted); }
.itt-field b { color: var(--itt-text); font-variant-numeric: tabular-nums; }
.itt-row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
.itt-section > .itt-field { margin-bottom: 14px; }
.itt-section > .itt-field:last-child { margin-bottom: 0; }
.itt-seg button:hover:not(.itt-seg--active) { color: var(--itt-text); }

.itt-chips { display: flex; gap: 8px; flex-wrap: wrap; }
.itt-chip {
  padding: 7px 12px;
  border-radius: 999px;
  border: 1px solid var(--itt-border);
  background: var(--itt-panel-2);
  color: var(--itt-muted);
  font: inherit;
  font-size: 13px;
  line-height: 1.2;
  cursor: pointer;
  text-transform: capitalize;
  white-space: nowrap;
}
.itt-chip:hover { border-color: var(--itt-accent-2); color: var(--itt-text); }
.itt-chip--active { background: var(--itt-accent); border-color: var(--itt-accent); color: var(--itt-on-accent); font-weight: 600; }

/* align-self keeps the pill hugging its buttons — inside a flex column it would
   otherwise stretch to the full grid cell and trail dead space. */
.itt-seg { display: inline-flex; align-self: flex-start; gap: 6px; background: var(--itt-panel-2); padding: 4px; border-radius: 10px; }
.itt-seg button {
  padding: 7px 14px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--itt-muted);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  text-transform: capitalize;
  white-space: nowrap;
}
.itt-seg button.itt-seg--active { background: var(--itt-accent); color: var(--itt-on-accent); font-weight: 600; }

.itt-root input[type='range'] { width: 100%; accent-color: var(--itt-accent); }
.itt-root input[type='checkbox'] { accent-color: var(--itt-accent); }

.itt-btn {
  padding: 9px 16px;
  border-radius: 10px;
  border: 1px solid var(--itt-border);
  background: var(--itt-panel-2);
  color: var(--itt-text);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
.itt-btn:hover:not(:disabled) { border-color: var(--itt-accent-2); }
.itt-btn--primary { background: var(--itt-accent); border-color: var(--itt-accent); color: var(--itt-on-accent); font-weight: 600; }
.itt-btn:disabled { opacity: 0.45; cursor: not-allowed; }

.itt-select {
  -webkit-appearance: none;
  appearance: none;
  padding: 9px 34px 9px 12px;
  border-radius: 10px;
  border: 1px solid var(--itt-border);
  background-color: var(--itt-panel-2);
  color: var(--itt-text);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'><path d='M1 1.5 6 6.5l5-5' fill='none' stroke='%23888' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/></svg>");
  background-repeat: no-repeat;
  background-position: right 12px center;
}

.itt-swatch {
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
.itt-swatch::-webkit-color-swatch-wrapper { padding: 2px; }
.itt-swatch::-webkit-color-swatch { border: 0; border-radius: 5px; }

.itt-progress { height: 6px; border-radius: 6px; background: var(--itt-panel-2); overflow: hidden; }
.itt-progress > i { display: block; height: 100%; background: linear-gradient(90deg, var(--itt-accent), var(--itt-accent-2)); transition: width 120ms linear; }

.itt-alert {
  padding: 10px 12px;
  border-radius: 10px;
  font-size: 13px;
  background: rgba(229, 72, 77, 0.12);
  border: 1px solid rgba(229, 72, 77, 0.4);
  color: #e5484d;
}
.itt-meta { display: flex; gap: 16px; flex-wrap: wrap; font-size: 12px; color: var(--itt-muted); }
.itt-meta b { color: var(--itt-text); }
.itt-hint { margin: 0 0 12px; font-size: 12px; line-height: 1.5; color: var(--itt-muted); }
`;

/** Adds the stylesheet to the document once. No-op during SSR. */
export function ensureStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(CARICATURE_STYLE_ID)) return;
  const tag = document.createElement('style');
  tag.id = CARICATURE_STYLE_ID;
  tag.textContent = CARICATURE_CSS;
  document.head.appendChild(tag);
}
