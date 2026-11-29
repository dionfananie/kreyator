// Step 1 (needs Chrome, runs once): record the animation timeline and export every raster run as a PNG.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { openPage } from './browser.mjs';

const AGENT = fs.readFileSync(new URL('./page-agent.js', import.meta.url), 'utf8');

/**
 * @param {object} o
 * @param {string} o.pieceHtml   path to piece.html (deterministic render function)
 * @param {string} o.outDir      writes *.png, manifest.json, timeline.json
 * @param {number} [o.width=1080] @param {number} [o.height=1920] @param {number} [o.fps=30]
 * @param {number} [o.duration]  seconds; default window.DURATION, else window.FRAMES / fps
 * @param {string} [o.renderExpr='window.render(t)']  JS run per frame; `t` = seconds, `f` = frame index
 * @param {number} [o.maxStates=400]  limit of distinct text/colour states per element
 * @param {string} [o.chromePath]
 * @param {(msg:string)=>void} [o.log]
 */
export async function exportLayers(o) {
  const t0 = performance.now();
  const log = o.log || (() => {});
  const W = o.width || 1080, H = o.height || 1920, fps = o.fps || 30;
  const renderExpr = o.renderExpr || 'window.render(t)';
  const pieceHtml = path.resolve(o.pieceHtml);
  const outDir = path.resolve(o.outDir);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const url = pathToFileURL(pieceHtml).href;

  const b = await openPage(url, { width: W, height: H, chromePath: o.chromePath });
  try {
    await b.evaluate(AGENT);
    let duration = o.duration;
    if (!duration) {
      const d = await b.evaluate('({ D: window.DURATION, F: window.FRAMES })');
      duration = d.D || (d.F ? d.F / fps : undefined);
    }
    if (!duration) throw new Error('duration unknown: pass duration, or define window.DURATION in the piece');
    const frames = Math.round(duration * fps);

    // 1. timeline (fresh page, render(t) from frame 0, sequential like a real render)
    const sim = await b.evaluate(`window.__gc.simulate(${JSON.stringify({ frames, fps, renderExpr: renderExpr + ';', maxStates: o.maxStates || 400 })})`);
    log(`timeline: ${frames} frames, ${Object.keys(sim.dyn).length} animated elements (${(sim.simMs / 1000).toFixed(1)}s in page)`);

    // 2. reload for a pristine DOM, then build the paint tree at rest
    await b.page.goto(url, { waitUntil: 'load' });
    await b.cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await b.evaluate(`(async () => { await Promise.all([...document.fonts].map((f) => f.load().catch(() => {}))); await document.fonts.ready;
      await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); return true; })()`);
    await b.evaluate(AGENT);
    const an = await b.evaluate(`window.__gc.analyze(${JSON.stringify({ dyn: sim.dyn, width: W, height: H })})`);
    await b.cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });

    // 3. capture every raster run (once per discrete state of its owner)
    const rasters = [];
    let bytes = 0, captures = 0;
    for (const spec of an.specs) {
      const states = spec.owner ? sim.dyn[spec.owner].states.map((_, i) => i) : [null];
      const entry = { owner: spec.owner, parts: spec.parts.map((p) => p.key + (p.own ? ' (own)' : '')), states: [] };
      for (const s of states) {
        const r = await b.evaluate(`window.__gc.prepare(${spec.id}, ${s === null ? 'null' : s})`);
        let png = null;
        if (!r.empty) {
          const w = r.R - r.L, h = r.B - r.T;
          const tiles = [];
          if (r.L >= 0 && r.T >= 0 && r.R <= W && r.B <= H) {
            tiles.push({ x: 0, y: 0, buf: await b.capture({ x: r.L, y: r.T, width: w, height: h }) });
          } else {
            for (let ty = 0; ty < h; ty += H) for (let tx = 0; tx < w; tx += W) {
              await b.evaluate(`window.__gc.shift(${-(r.L + tx)}, ${-(r.T + ty)})`);
              tiles.push({ x: tx, y: ty, buf: await b.capture({ x: 0, y: 0, width: Math.min(W, w - tx), height: Math.min(H, h - ty) }) });
            }
          }
          captures += tiles.length;
          png = await stitchTrim(tiles, w, h);
          if (png) { png.left += r.L; png.top += r.T; }
        }
        await b.evaluate('window.__gc.unprepare()');
        if (png) {
          const file = `r${String(spec.id).padStart(3, '0')}${s === null ? '' : '-s' + s}.png`;
          fs.writeFileSync(path.join(outDir, file), png.buf);
          bytes += png.buf.length;
          entry.states.push({ file, left: png.left, top: png.top, w: png.w, h: png.h });
        } else entry.states.push(null);
      }
      rasters.push(entry);
    }
    await b.close();

    // image sources for natively drawn <img> nodes, relative to the piece
    const imgs = [];
    walk(an.root, (n) => { if (n.kind === 'img') imgs.push(n); });
    for (const n of imgs) if (n.img.src.startsWith('file:')) n.img.src = fileURLToPath(n.img.src);

    const timeline = {};
    for (const [k, d] of Object.entries(sim.dyn)) timeline[k] = { cont: d.cont, stateTimeline: d.stateTimeline || null };
    const manifest = { version: 1, width: W, height: H, fps, frames, duration, background: an.background, rest: an.rest, root: an.root, rasters, warnings: [...new Set([...sim.warnings, ...an.warnings])] };
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest));
    fs.writeFileSync(path.join(outDir, 'timeline.json'), JSON.stringify(timeline));
    const ms = performance.now() - t0;
    const layers = rasters.reduce((a, r) => a + r.states.filter(Boolean).length, 0);
    log(`exported ${layers} layers from ${an.specs.length} raster runs (${captures} captures), ${(bytes / 1048576).toFixed(1)} MB, ${(ms / 1000).toFixed(1)}s`);
    for (const w of manifest.warnings) log(`warning: ${w}`);
    return { manifest: path.join(outDir, 'manifest.json'), layers, runs: an.specs.length, frames, ms, warnings: manifest.warnings };
  } catch (e) {
    await b.close().catch(() => {});
    throw e;
  }
}

export function walk(node, fn) {
  fn(node);
  for (const it of node.items || []) if (it.node) walk(it.node, fn);
}

// Join tiles into one image and trim fully transparent borders. Returns null when nothing is painted.
async function stitchTrim(tiles, w, h) {
  const cv = createCanvas(w, h), g = cv.getContext('2d');
  for (const t of tiles) g.drawImage(await loadImage(t.buf), t.x, t.y);
  const d = g.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) if (d[row + x * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
  }
  if (x1 < 0) return null;
  const tw = x1 - x0 + 1, th = y1 - y0 + 1;
  const out = createCanvas(tw, th);
  out.getContext('2d').drawImage(cv, x0, y0, tw, th, 0, 0, tw, th);
  return { buf: await out.encode('png'), left: x0, top: y0, w: tw, h: th };
}
