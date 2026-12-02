# DD PROD VISUALS

A fast, browser-based music visualizer studio. Pick a template or build a scene from
scratch, drop in a logo / photos / track, assign sound reactions, preview in realtime,
then export video in the size and quality you need.

`developed by DJ ROTBART`

## Run

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173). For a production build:

```bash
npm run build
npm run preview
```

## What's inside

- **Templates** — Trap City Visualizer 1 (circular logo, two pumping spectrum rings,
  particles rushing toward camera), Neon Horizon, Reel Ready (9:16), Mono Wave,
  Chrome Bloom, and a blank canvas.
- **Studio** — layers panel, click-to-select and drag-to-move canvas, inspector with full
  per-layer controls (drag the X / Y values sideways to scrub position), undo/redo,
  autosave, and a built-in generated demo beat so you can preview instantly.
- **Assets** — upload logo, photos and audio (MP3 / WAV / OGG / M4A / FLAC) or reuse the
  demo track.
- **Reactions** — chain bass / mid / treble / volume / beat / spectrum band to scale,
  rotation, position, opacity, glow, intensity or hue, with per-reaction amount and smoothing.
- **Realtime preview** — WebGL2 renderer with bloom, particles, watermarked output and
  auto quality scaling to hold frame rate.
- **Export** — WebCodecs hardware encode (MP4 or WebM, with AAC / Opus audio), adaptive
  resolution presets for 16:9, 9:16 and 1:1, custom size, 30/60 fps, quality priority
  slider, trim range, turbo mode, and a realtime MediaRecorder fallback. The
  `developed by DJ ROTBART` watermark can be toggled per render.

## Tech

Vite + React + TypeScript, raw WebGL2, Web Audio API, a Web Worker FFT for offline
analysis, MP4/WebM muxers and WebCodecs for fast exports. State is handled with Zustand
and saved to `localStorage`.
