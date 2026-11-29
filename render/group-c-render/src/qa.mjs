// QA: SSIM of the composited output against Chrome (stills) or a reference video.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { openPage } from './browser.mjs';
import { ffmpegBin, run, composeStills } from './compose.mjs';

/** Full-video SSIM (ffmpeg ssim filter). Both videos must have the same size and frame count. */
export async function compareVideos(reference, test, { ffmpegPath } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-ssim-'));
  const stats = path.join(tmp, 'ssim.log');
  // run inside tmp so the stats_file path needs no filtergraph escaping.
  // Normalise colour range on both inputs before SSIM: the Chrome screenshot reference is
  // full/pc range (JPEG->x264) while the composite output is tv range, so the Y values are
  // scaled differently and SSIM drops on an otherwise-identical render. Convert both to the
  // same range + yuv444p first (same idea as compareImages' rgb24 normalisation).
  await runIn(tmp, ffmpegBin(ffmpegPath), ['-v', 'error', '-i', path.resolve(test), '-i', path.resolve(reference), '-lavfi', '[0:v]scale=out_range=tv,format=yuv444p[a];[1:v]scale=out_range=tv,format=yuv444p[b];[a][b]ssim=stats_file=ssim.log', '-f', 'null', '-']);
  const lines = fs.readFileSync(stats, 'utf8').trim().split(/\r?\n/);
  let sum = 0, min = 1, minFrame = 0;
  for (const l of lines) {
    const n = +/n:(\d+)/.exec(l)[1], all = +/All:([\d.]+)/.exec(l)[1];
    sum += all;
    if (all < min) { min = all; minFrame = n - 1; }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  return { avg: sum / lines.length, min, minFrame, frames: lines.length };
}

export async function compareImages(a, b, { ffmpegPath } = {}) {
  const { err } = await run(ffmpegBin(ffmpegPath), ['-i', path.resolve(a), '-i', path.resolve(b), '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]ssim', '-f', 'null', '-']);
  return +/All:([\d.]+)/.exec(err)[1];
}

/** Chrome stills of the original piece: render(t) is replayed from frame 0 so inline state matches a real render. */
export async function referenceStills({ pieceHtml, times, outDir, width = 1080, height = 1920, fps = 30, renderExpr = 'window.render(t)', chromePath, prefix = 'ref' }) {
  fs.mkdirSync(outDir, { recursive: true });
  const url = pathToFileURL(path.resolve(pieceHtml)).href;
  const b = await openPage(url, { width, height, chromePath });
  const files = [];
  try {
    await b.evaluate(`window.__gcR = new Function('t', 'f', ${JSON.stringify(renderExpr + ';')}); window.__gcF = 0; true`);
    for (const t of [...times].sort((x, y) => x - y)) {
      const target = Math.round(t * fps);
      await b.evaluate(`(() => { for (; window.__gcF <= ${target}; window.__gcF++) window.__gcR(window.__gcF / ${fps}, window.__gcF); return true; })()`);
      const file = path.join(outDir, `${prefix}_${t.toFixed(2)}.png`);
      fs.writeFileSync(file, await b.capture({ x: 0, y: 0, width, height }));
      files.push(file);
    }
  } finally { await b.close(); }
  return files;
}

/** Composite vs Chrome at the given times. Returns per-still SSIM. */
export async function checkStills({ pieceHtml, layersDir, times, outDir, ffmpegPath, ...rest }) {
  const man = JSON.parse(fs.readFileSync(path.join(layersDir, 'manifest.json'), 'utf8'));
  const ref = await referenceStills({ pieceHtml, times, outDir, width: man.width, height: man.height, fps: man.fps, ...rest });
  const out = await composeStills({ layersDir, times, outDir });
  const res = [];
  for (let i = 0; i < times.length; i++) res.push({ t: times[i], ssim: await compareImages(ref[i], out[i], { ffmpegPath }), reference: ref[i], composite: out[i] });
  return res;
}

function runIn(cwd, bin, args) {
  const prev = process.cwd();
  process.chdir(cwd);
  return run(bin, args).finally(() => process.chdir(prev));
}
