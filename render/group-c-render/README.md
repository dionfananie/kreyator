# group-c-render

Render a deterministic HTML motion piece (`piece.html` with `window.render(t)`) to MP4 **without keeping Chrome open per frame**.

- **Step 1 — export (Chrome, once):** replay `render(t)` over all frames to record an animation *timeline*, then export every animated element once as a transparent PNG layer. The draw plan (paint order, element kind, raster runs) is derived from the DOM — no hand-written layer lists.
- **Step 2 — compose (Node, no browser):** re-run the original `<script>` against a stub DOM, read back the styles `render(t)` sets, and composite every frame from the layers with `@napi-rs/canvas`, piping raw RGBA to ffmpeg x264.
- **Step 3 — mux (ffmpeg):** attach audio with `-c:v copy`.

## Install

```bash
npm install          # pulls @napi-rs/canvas and rustwright
```

Requires Node ≥ 22, a Chrome/Chromium binary, and `ffmpeg`/`ffprobe` on PATH.

## API

```js
import { exportLayers, composeVideo, muxAudio, renderGroupC } from './src/index.mjs';

// 1. Chrome, once. Writes *.png + manifest.json + timeline.json.
const exp = await exportLayers({
  pieceHtml: 'piece.html', outDir: 'layers',
  width: 1080, height: 1920, fps: 30, duration: 58,   // duration optional if piece defines window.DURATION
});

// 2. No browser.
const comp = await composeVideo({
  layersDir: 'layers', outFile: 'video.mp4',
  x264: { preset: 'medium', crf: 18, threads: 2, lookahead: 10 },
});

// 3. Audio.
await muxAudio('video.mp4', 'voice.wav', 'final.mp4');

// Or all in one, with optional QA:
const r = await renderGroupC({
  pieceHtml: 'piece.html', outFile: 'final.mp4', audio: 'voice.wav',
  reference: 'reference.mp4',    // full-video SSIM (same size/frames)
  stills: false,                 // or true / [0.5, 2.0, ...] for Chrome-vs-composite stills
});
console.log(r.pass, r.qa);       // pass is false when below the SSIM gate
```

`exportLayers` returns `{ manifest, layers, runs, frames, ms, warnings }`.
`composeVideo` returns `{ outFile, frames, ms, drawMsPerFrame, workers }`.
`renderGroupC` returns `{ outFile, layersDir, export, compose, qa, pass, warnings }`.

## CLI

```bash
node cli.mjs export  piece.html --out layers --duration 58 --fps 30
node cli.mjs compose layers video.mp4 --threads 2 --lookahead 10 --workers 1
node cli.mjs mux     video.mp4 voice.wav final.mp4
node cli.mjs qa      reference.mp4 video.mp4
node cli.mjs render  piece.html --out final.mp4 --audio voice.wav --reference reference.mp4
```

## Template contract (`piece.html`)

`window.render(t)` must be deterministic. Supported changes:

- `style.transform` as `translate(Xpx,Ypx) scale(S) rotate(Rdeg)` (origin = border-box centre)
- `style.opacity`, `style.clipPath` as `inset(P% 0 0 0)`, `style.display` / `visibility` of scene containers
- `textContent` of elements whose values are enumerable (counters, subtitle cues)
- SVG path `strokeDasharray` / `strokeDashoffset` / `opacity`, circle opacity
- an `<img>`: `style.transform = scale(S)` (object-fit cover/contain + object-position)

Anything else (colour tweens, layout changes, CSS `filter`, gradients) is detected and reported as a warning; it is not supported and must be added explicitly. Discrete text values are enumerated automatically — the exporter runs the timeline and collects each distinct `textContent` (cap `maxStates`, default 400).

## Benchmark — Video maker piece #21 "Rico Lubis" (58 s, 1080×1920, 30 fps, 1,740 frames)

Run with `bench-rico/bench.ps1` on the same laptop (Chrome 157, ffmpeg 9.0, Node 26):

| Step | Wall time | Peak RAM | Notes |
|---|---|---|---|
| export (Chrome) | 11.0 s | 1,041 MB (chrome 955 + node 143) | 115 layers from 55 raster runs |
| compose (no browser) | 34.5 s | 646 MB (node 332 + ffmpeg 331) | x264 `threads=2 rc-lookahead=10`, ~15.8 ms/frame |
| mux audio | 1.8 s | 82 MB | `-c:v copy -c:a aac` |
| full-video SSIM | 4.8 s | — | vs Chrome screenshot reference |

**SSIM (QA):** module output (`video_noaudio_gc.mp4`) vs the Chrome screenshot reference (`video_noaudio.mp4`): **avg 0.9923, worst 0.9889** (frame 620), full resolution.

`compareVideos` normalises colour range before SSIM: the Chrome screenshot reference is full/pc range (JPEG frames → x264) while the composite output is tv range, so without normalisation the Y planes are scaled differently and SSIM dropped to a misleading avg 0.9876 / worst 0.9804 — below the gate for an otherwise-good render. Both inputs are now converted to the same range + `yuv444p` first (`scale=out_range=tv,format=yuv444p`), the same idea as `compareImages`' `rgb24` normalisation. (At an optional 540×960 downscale the same files score avg 0.9969 / worst 0.9945, matching the hand-written prototype's 0.9967 / 0.9948.)

Gate (in `renderGroupC`): `avg ≥ 0.99` and `worst ≥ 0.985` — now passes. `DEFAULT_GATE` in `src/index.mjs`.

## Files

- `src/page-agent.js` — injected into the page; records the timeline (MutationObserver), builds the paint tree from the DOM, prepares raster runs for capture.
- `src/export.mjs` — step 1 driver (Rustwright + raw CDP for fixed viewport / transparent background / clipped PNG captures).
- `src/compose.mjs` — step 2 driver (stub DOM + `@napi-rs/canvas` + ffmpeg rawvideo), plus parallel-compose support via `compose-worker.mjs`.
- `src/qa.mjs` — SSIM vs reference video and Chrome reference stills.
- `src/index.mjs`, `cli.mjs` — public API and CLI.

## Known limitations

- Rounded `overflow`/`border-radius` clips are drawn as rectangles (warned). Card corners with content touching the radius will differ slightly.
- CSS `filter`, `mix-blend-mode`, gradients/patterns on animated SVG shapes, and background images on `html`/`body` are not captured (warned).
- Animated element that also creates/replaces child nodes is treated as discrete states of that element (warned).
