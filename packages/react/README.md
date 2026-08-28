# image-to-toon-react

[![npm](https://img.shields.io/npm/v/image-to-toon-react?color=14b8a6&label=npm)](https://www.npmjs.com/package/image-to-toon-react)
[![bundle](https://img.shields.io/bundlephobia/minzip/image-to-toon-react?color=14b8a6&label=minzipped)](https://bundlephobia.com/package/image-to-toon-react)
[![license](https://img.shields.io/npm/l/image-to-toon-react?color=14b8a6)](https://github.com/mamta-epili/image-to-toon/blob/main/LICENSE)

React bindings for [`image-to-toon`](https://www.npmjs.com/package/image-to-toon) —
a `useCaricature()` hook and a batteries-included `<CaricatureGenerator />` component.

### ▶︎ [Try it in the live playground →](https://mamta-epili.github.io/image-to-toon/)

Upload a photo, switch styles, drag the sliders, download the result. Everything runs in your
browser — no upload, no account, no key.


```bash
npm i image-to-toon-react
```

React 17, 18 and 19 are supported (peer dependency `react >= 17`).

## Drop-in component

```tsx
import { CaricatureGenerator } from 'image-to-toon-react';

<CaricatureGenerator
  config={{ mode: 'color', posterizeLevels: 6 }}
  onResult={(result) => console.log(result.durationMs)}
/>;
```

> The `sketch` style and its `sketch` / `pencil` / `marker` presets are supported by the engine but
> not shown by default. Opt in with `styles` and `presets` — the allow-lists validate against
> everything the engine supports, not just what is shown.

Props: `config`, `validation`, `driver`, `segmentation`, `autoProcess`, `showControls`, `showActions`,
`showPresets`, `showBackground`, `showPreview`, `showFormatPicker`, `downloadFormat`, `downloadFileName`,
`className`, `style`, `onResult`, `onError`, `onReset`, `children`.

### Restricting what the end user sees

`presets`, `styles`, `backgrounds`, `modes`, `sliders` and `formats` each take a subset. Omit a prop and
you get everything; supply one and only those render, in the order you give. Unknown values are dropped
rather than rendered, so a typo can't smuggle an unsupported option into the UI. A single-entry `modes`
or `styles` hides that control entirely, and `presets={[]}` removes the preset row.

```tsx
<CaricatureGenerator
  presets={['cartoon', 'sketch']}
  styles={['cartoon', 'sketch']}
  backgrounds={['original', 'blur']}
  modes={['color']}
  sliders={['edgeStrength', 'smoothness', 'posterizeLevels']}
  formats={['png']}
/>
```

### Your own presets

`presets` takes built-in names, your own definitions, or a mix. A custom preset is just a partial config
with a name — the same shape the built-ins use, so anything you can set in `updateConfig()` can be a chip:

```tsx
<CaricatureGenerator
  presets={[
    'cartoon',
    'comic',
    { name: 'vintage', label: 'Vintage', config: { style: 'painting', saturation: 0.55, contrast: 1.25 } },
    { name: 'noir', label: 'Noir', config: { style: 'comic', mode: 'grayscale', contrast: 1.6, edgeStrength: 1 } },
  ]}
/>
```

Import `PRESETS` from the core package to extend a built-in rather than start from scratch:

```tsx
import { PRESETS } from 'image-to-toon';

const bolder = { name: 'bold-comic', label: 'Bold comic', config: { ...PRESETS.comic, edgeThickness: 3 } };
```

For control beyond that — different markup, your own layout — use the hook and render whatever you like.

The layout is two columns on anything wider than 820px — numbered step cards (Upload, Look, Tune,
Background) on the left, a sticky live-preview card on the right holding the before/after frames,
progress bar, status line and the Process / Reset / format / Download row. Step numbers follow the
sections you actually enable, so hiding one never leaves a gap. Below 820px it stacks.

### Theming

The component injects one stylesheet and drives everything from custom properties, so you restyle it
by overriding them on any ancestor — no CSS import, no `!important` fights:

```css
.my-app {
  --itt-accent: #14b8a6;      /* active chips, sliders, primary button */
  --itt-accent-2: #38bdf8;    /* hover + progress gradient */
  --itt-panel: rgba(0, 0, 0, 0.04);
  --itt-border: rgba(0, 0, 0, 0.15);
  --itt-radius: 8px;
}
```

Text colour is inherited, so it sits correctly on light and dark pages alike.

## Hook

```tsx
const toon = useCaricature({ config: { mode: 'grayscale' }, autoProcess: true, debounceMs: 250 });
```

Returns state — `status`, `isProcessing`, `progress`, `error`, `result`, `config`, `mode`, `style`,
`sourceUrl`, `resultUrl`, `hasSource` — and actions:

```ts
toon.process(file);            // or toon.load(file) then toon.process()
toon.updateConfig({ edgeStrength: 0.6 });
toon.setMode('color');
toon.setStyle('sketch');       // cartoon | comic | painting | sketch
toon.applyPreset('marker');    // + cartoon | comic | painting | sketch | portrait
toon.setBackground('gradient', { backgroundGradientFrom: '#ffd8a8', backgroundGradientTo: '#d0bfff' });
toon.setSegmentation(createMediaPipeSegmentation());   // pixel-accurate cutouts
toon.reset();
toon.cancel();

await toon.downloadImage({ fileName: 'my-toon', format: 'png' });
await toon.getBlob({ format: 'webp', quality: 0.85 });
await toon.getBase64();
await toon.toFormData({ fieldName: 'file', extraFields: { userId } });
await toon.toJSON();
toon.engine;                   // the underlying CaricatureEngine
```

`sourceUrl` / `resultUrl` are object URLs managed (and revoked) for you — bind them straight to `<img src>`.
With `autoProcess`, every config change re-renders the image on a debounce.

Full API reference: <https://github.com/mamta-epili/image-to-toon#readme>

## License

MIT
