#!/usr/bin/env node
// group-c-render CLI: render a deterministic HTML motion piece to MP4 without keeping Chrome open per frame.
//   export  piece.html  -> layers dir (manifest.json + timeline.json + *.png)
//   compose layersDir   -> H.264 video (no browser)
//   mux     video audio -> final MP4
//   qa      ref test    -> full-video SSIM
//   render  piece.html  -> export + compose + mux (+ QA)
import { exportLayers, composeVideo, muxAudio, compareVideos, renderGroupC } from './src/index.mjs';

const args = process.argv.slice(2);
const cmd = args.shift() || 'render';

function parse(argv) {
  const pos = [];
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const eq = k.indexOf('=');
      if (eq >= 0) { o[k.slice(0, eq)] = k.slice(eq + 1); continue; }
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) { o[k] = true; continue; }
      o[k] = v; i++;
    } else pos.push(a);
  }
  return { pos, o };
}
const num = (v) => (v === undefined ? undefined : Number(v));
const bool = (v) => v !== 'false' && v !== '0' && v !== undefined && v !== 'no';
const x264 = (o) => ({ ...(o.preset ? { preset: o.preset } : {}), ...(o.crf !== undefined ? { crf: num(o.crf) } : {}),
  ...(o.threads !== undefined ? { threads: num(o.threads) } : {}), ...(o.lookahead !== undefined ? { lookahead: num(o.lookahead) } : {}) });
const log = (m) => console.log(m);
const empty = (o) => Object.keys(o).length === 0;

try {
  if (cmd === 'export') {
    const { pos, o } = parse(args);
    const r = await exportLayers({ pieceHtml: pos[0] || o.piece, outDir: o.out || o.layers,
      width: num(o.width), height: num(o.height), fps: num(o.fps), duration: num(o.duration), chromePath: o.chrome, log });
    console.log(JSON.stringify(r, null, 2));
  } else if (cmd === 'compose') {
    const { pos, o } = parse(args);
    const r = await composeVideo({ layersDir: pos[0] || o.layers, outFile: pos[1] || o.out,
      x264: empty(x264(o)) ? undefined : x264(o), workers: num(o.workers), ffmpegPath: o.ffmpeg, log });
    console.log(JSON.stringify(r, null, 2));
  } else if (cmd === 'mux') {
    const { pos, o } = parse(args);
    const r = await muxAudio(pos[0], pos[1], pos[2] || o.out, o);
    console.log(r);
  } else if (cmd === 'qa') {
    const { pos, o } = parse(args);
    const r = await compareVideos(pos[0], pos[1], o);
    console.log(JSON.stringify(r, null, 2));
  } else if (cmd === 'render') {
    const { pos, o } = parse(args);
    const r = await renderGroupC({ pieceHtml: pos[0] || o.piece, outFile: pos[1] || o.out,
      layersDir: o.layers, width: num(o.width), height: num(o.height), fps: num(o.fps), duration: num(o.duration),
      audio: o.audio, reference: o.reference, stills: o.stills === undefined ? (o.noStills ? false : undefined) : bool(o.stills),
      chromePath: o.chrome, ffmpegPath: o.ffmpeg, workers: num(o.workers),
      x264: empty(x264(o)) ? undefined : x264(o), log });
    console.log(JSON.stringify(r, null, 2));
    process.exitCode = r.pass === false ? 2 : 0;
  } else {
    throw new Error(`unknown command "${cmd}" (use export | compose | mux | qa | render)`);
  }
} catch (e) {
  console.error('group-c-render:', e.message);
  process.exitCode = 1;
}
