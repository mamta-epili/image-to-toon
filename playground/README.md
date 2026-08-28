# Playgrounds

Three interactive demos of the same engine. Each aliases the package **sources**, so edits under
`packages/*` hot-reload instantly — no rebuild needed.

| App | Command | URL | Demonstrates |
| --- | --- | --- | --- |
| `vanilla` | `pnpm dev:vanilla` | http://localhost:5170 | `CaricatureEngine` with no framework |
| `react` | `pnpm dev:react` | http://localhost:5171 | `useCaricature()` and `<CaricatureGenerator />` |
| `angular` | `pnpm dev:angular` | http://localhost:5172 | `CaricatureService` and `<ngx-caricature-generator>` |

Every app has:

- a drag-and-drop / click uploader with validation errors surfaced inline,
- a side-by-side original ↔ caricature preview with a live progress bar,
- preset chips (cartoon / comic / painting / sketch / marker / portrait) and a style selector,
- a colour / grayscale toggle, an adaptive-threshold switch and sliders for edge strength, edge
  thickness, posterization, smoothness, contrast, saturation, brightness and exaggeration,
- background controls — original / blur / solid / gradient / transparent, colour pickers, gradient
  angle, blur radius and subject-region sliders,
- Reset and Download (PNG / JPEG / WebP),
- an **Export & API simulator** showing the real `getBase64()`, `getBlob()`, `toJSON()` and
  `toFormData()` payloads, plus a mock `POST /api/caricatures` round-trip.

The vanilla demo also has a **Load sample image** button that generates a picture on the fly, so you
can try the pipeline without an upload.
