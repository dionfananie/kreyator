// Step 2 (no browser): replay the recorded timeline and composite every frame from the exported layers.
import { createCanvas, loadImage, Path2D } from '@napi-rs/canvas';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { parseTransform, parseCssMatrix, mul, translateM, IDENTITY } from './matrix.mjs';

export const ffmpegBin = (p) => p || process.env.FFMPEG || 'ffmpeg';

// ---------------------------------------------------------------- timeline
class Timeline {
  constructor(tl) {
    this.tracks = [];
    this.cur = {};
    this.stateTracks = [];
    this.state = {};
    for (const [key, d] of Object.entries(tl)) {
      this.cur[key] = {};
      for (const [prop, list] of Object.entries(d.cont)) this.tracks.push({ key, prop, list, i: 0 });
      if (d.stateTimeline) this.stateTracks.push({ key, list: d.stateTimeline, i: 0 });
    }
  }
  // value at frame f = last change at or before f (lists start at frame -1 = initial value)
  seek(f) {
    const adv = (t) => {
      if (t.list[t.i][0] > f) { let lo = 0, hi = t.list.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (t.list[m][0] <= f) lo = m; else hi = m - 1; } t.i = lo; }
      while (t.i + 1 < t.list.length && t.list[t.i + 1][0] <= f) t.i++;
      return t.list[t.i][0] <= f ? t.list[t.i][1] : undefined;
    };
    for (const t of this.tracks) this.cur[t.key][t.prop] = adv(t) ?? '';
    for (const t of this.stateTracks) this.state[t.key] = adv(t) ?? 0;
  }
  get(key, prop) { return this.cur[key]?.[prop] ?? ''; }
}

// ---------------------------------------------------------------- scene
export async function loadScene(layersDir) {
  const man = JSON.parse(fs.readFileSync(path.join(layersDir, 'manifest.json'), 'utf8'));
  const tl = JSON.parse(fs.readFileSync(path.join(layersDir, 'timeline.json'), 'utf8'));
  for (const r of man.rasters) for (const s of r.states) if (s) s.img = await loadImage(path.join(layersDir, s.file));
  const imgCache = new Map();
  const visit = async (n) => {
    if (n.kind === 'img') {
      if (!imgCache.has(n.img.src)) imgCache.set(n.img.src, await loadImage(n.img.src.startsWith('data:') ? Buffer.from(n.img.src.split(',')[1], 'base64') : n.img.src));
      n.img.el = imgCache.get(n.img.src);
    }
    if (n.kind === 'shape') n.shape.p2d = new Path2D(n.shape.d);
    if (n.css?.transform) n.cssM = parseCssMatrix(n.css.transform);
    for (const it of n.items || []) if (it.node) await visit(it.node);
  };
  await visit(man.root);
  return { man, timeline: new Timeline(tl) };
}

export function makeRenderer(scene, { groupOpacity = true } = {}) {
  const { man, timeline: T } = scene;
  const W = man.width, H = man.height;
  const cv = createCanvas(W, H);
  const g = cv.getContext('2d');
  const pool = [];
  const off = (d) => (pool[d] ??= createCanvas(W, H));
  const tfCache = new Map();
  const rest = man.rest || {};

  const visible = (key) => {
    const r = rest[key] || {};
    const d = T.get(key, 'display') || r.display;
    if (d === 'none') return false;
    const v = T.get(key, 'visibility') || r.visibility;
    return v !== 'hidden' && v !== 'collapse';
  };
  const opacityOf = (n) => {
    if (!n.dynamic) return n.css?.opacity ?? 1;
    const v = T.get(n.key, 'opacity');
    return v === '' ? n.css.opacity : +v;
  };
  function matrixOf(n) {
    let m = n.cssM || IDENTITY;
    if (n.dynamic) {
      const v = T.get(n.key, 'transform');
      if (v !== '') {
        const ck = v + '|' + n.box.w + 'x' + n.box.h;
        m = tfCache.get(ck) || (tfCache.size > 50000 && tfCache.clear(), tfCache.set(ck, parseTransform(v, n.box)).get(ck));
      }
    }
    if (m === IDENTITY) return null;
    const [ox, oy] = n.origin;
    return mul(mul(translateM(ox, oy), m), translateM(-ox, -oy));
  }
  function clipPath(ctx, n) {
    if (!n.dynamic) return;
    const v = T.get(n.key, 'clip-path');
    if (!v || v === 'none') return;
    const m = /^inset\(([^)]*)\)/.exec(v);
    if (!m) return;
    const parts = m[1].split(/\s+round\s+/)[0].trim().split(/\s+/);
    const [t, r = t, b = t, l = r] = parts;
    const L = (s, base) => (s.endsWith('%') ? (parseFloat(s) / 100) * base : parseFloat(s) || 0);
    const bx = n.box;
    const top = L(t, bx.h), right = L(r, bx.w), bottom = L(b, bx.h), left = L(l, bx.w);
    ctx.beginPath();
    ctx.rect(bx.l + left, bx.t + top, Math.max(0, bx.w - left - right), Math.max(0, bx.h - top - bottom));
    ctx.clip();
  }
  function drawShape(ctx, n, alpha) {
    const p = n.shape.paint, k = n.key;
    const v = (prop, dflt) => (n.dynamic && T.get(k, prop)) || dflt;
    const [a, b, c, d, e, f] = n.shape.ctm;
    ctx.transform(a, b, c, d, e, f);
    const fill = v('fill', p.fill), stroke = v('stroke', p.stroke);
    if (fill && fill !== 'none') {
      ctx.globalAlpha = alpha * +v('fill-opacity', p.fillOpacity);
      ctx.fillStyle = fill;
      ctx.fill(n.shape.p2d, p.fillRule === 'evenodd' ? 'evenodd' : 'nonzero');
    }
    const width = parseFloat(v('stroke-width', p.strokeWidth));
    if (stroke && stroke !== 'none' && width > 0) {
      ctx.globalAlpha = alpha * +v('stroke-opacity', p.strokeOpacity);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.lineCap = v('stroke-linecap', p.lineCap);
      ctx.lineJoin = v('stroke-linejoin', p.lineJoin);
      ctx.miterLimit = +p.miter || 4;
      const dash = v('stroke-dasharray', p.dash);
      ctx.setLineDash(!dash || dash === 'none' ? [] : dash.split(/[\s,]+/).map(parseFloat).filter((x) => x >= 0));
      ctx.lineDashOffset = parseFloat(v('stroke-dashoffset', p.dashOffset)) || 0;
      ctx.stroke(n.shape.p2d);
    }
  }
  function drawImg(ctx, n, alpha) {
    const { el, fit, pos, content: c } = n.img;
    const nw = el.width, nh = el.height;
    let k = 1, dw = c.w, dh = c.h;
    if (fit !== 'fill') {
      if (fit === 'cover') k = Math.max(c.w / nw, c.h / nh);
      else if (fit === 'contain') k = Math.min(c.w / nw, c.h / nh);
      else if (fit === 'scale-down') k = Math.min(1, c.w / nw, c.h / nh);
      dw = nw * k; dh = nh * k;
    }
    const [px = '50%', py = '50%'] = pos.split(/\s+/);
    const at = (s, free) => (s.endsWith('%') ? (parseFloat(s) / 100) * free : parseFloat(s) || 0);
    ctx.beginPath(); ctx.rect(c.l, c.t, c.w, c.h); ctx.clip();
    ctx.globalAlpha = alpha;
    ctx.drawImage(el, c.l + at(px, c.w - dw), c.t + at(py, c.h - dh), dw, dh);
  }
  function drawNode(ctx, n, alpha, depth) {
    if (n.dynamic && !visible(n.key)) return;
    const op = opacityOf(n);
    if (op <= 0) return;
    ctx.save();
    const m = matrixOf(n);
    if (m) ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    clipPath(ctx, n);
    if (n.kind === 'shape') drawShape(ctx, n, alpha * op);
    else if (n.kind === 'img') drawImg(ctx, n, alpha * op);
    else if (op < 1 && groupOpacity && n.items.length > 1) {
      // group opacity: draw the subtree opaque into an offscreen canvas, then blend it once
      const O = off(depth), og = O.getContext('2d');
      og.setTransform(1, 0, 0, 1, 0, 0);
      og.clearRect(0, 0, W, H);
      const t = ctx.getTransform();
      og.setTransform(t.a, t.b, t.c, t.d, t.e, t.f);
      og.save(); clipPath(og, n);
      drawItems(og, n, 1, depth + 1);
      og.restore();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = alpha * op;
      ctx.drawImage(O, 0, 0);
    } else drawItems(ctx, n, alpha * op, depth);
    ctx.restore();
  }
  function drawItems(ctx, n, alpha, depth) {
    for (const it of n.items) {
      if (it.vis.length && !it.vis.every(visible)) continue;
      let L = null;
      if (it.raster !== undefined) {
        const r = man.rasters[it.raster];
        L = r.owner ? r.states[T.state[r.owner] ?? 0] : r.states[0];
        if (!L) continue;
      }
      const clipped = it.clips.length > 0;
      if (clipped) { ctx.save(); for (const c of it.clips) { ctx.beginPath(); ctx.rect(c.l, c.t, c.w, c.h); ctx.clip(); } }
      if (L) { ctx.globalAlpha = alpha; ctx.drawImage(L.img, L.left, L.top); }
      else drawNode(ctx, it.node, alpha, depth);
      if (clipped) ctx.restore();
    }
  }
  return {
    canvas: cv,
    frame(f) {
      T.seek(f);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.fillStyle = man.background;
      g.fillRect(0, 0, W, H);
      drawItems(g, man.root, 1, 0);
      return cv;
    },
  };
}

// ---------------------------------------------------------------- encode
function x264Args(x = {}) {
  return ['-c:v', 'libx264', '-preset', x.preset || 'medium', '-crf', String(x.crf ?? 18), '-pix_fmt', 'yuv420p',
    ...(x.threads ? ['-threads', String(x.threads)] : []),
    ...(x.lookahead !== undefined ? ['-x264-params', `rc-lookahead=${x.lookahead}`] : [])];
}

/** Encode frames [start, end) to outFile. Used directly and by each parallel worker. */
export async function composeRange({ layersDir, outFile, start = 0, end, x264, ffmpegPath, groupOpacity, log = () => {} }) {
  const scene = await loadScene(layersDir);
  const { man } = scene;
  end ??= man.frames;
  const R = makeRenderer(scene, { groupOpacity });
  const ff = spawn(ffmpegBin(ffmpegPath), ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${man.width}x${man.height}`, '-framerate', String(man.fps), '-i', '-',
    ...x264Args(x264), '-r', String(man.fps), '-frames:v', String(end - start), '-movflags', '+faststart', outFile], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  ff.stderr.on('data', (d) => (err += d));
  const closed = new Promise((r) => ff.on('close', r));
  ff.stdin.on('error', () => {});
  let drawMs = 0;
  for (let f = start; f < end; f++) {
    const a = performance.now();
    const buf = Buffer.from(R.frame(f).data());
    drawMs += performance.now() - a;
    if (!ff.stdin.write(buf)) await Promise.race([new Promise((r) => ff.stdin.once('drain', r)), closed]);
    if ((f - start) % 300 === 0) log(`frame ${f}/${end}`);
  }
  ff.stdin.end();
  const code = await closed;
  if (code !== 0) throw new Error(`ffmpeg exited with ${code}: ${err.trim()}`);
  return { frames: end - start, drawMs };
}

/**
 * @param {object} o
 * @param {string} o.layersDir   output of exportLayers
 * @param {string} o.outFile     H.264 MP4, video only
 * @param {{preset?:string, crf?:number, threads?:number, lookahead?:number}} [o.x264]  default medium / 18
 * @param {number} [o.workers=1] parallel processes (each replays the timeline for its own segment)
 * @param {string} [o.ffmpegPath]
 */
export async function composeVideo(o) {
  const t0 = performance.now();
  const log = o.log || (() => {});
  const man = JSON.parse(fs.readFileSync(path.join(o.layersDir, 'manifest.json'), 'utf8'));
  const N = man.frames, workers = Math.max(1, Math.min(o.workers || 1, Math.floor(N / man.fps) || 1));
  const outFile = path.resolve(o.outFile);
  let drawMs = 0;
  if (workers === 1) {
    drawMs = (await composeRange({ ...o, outFile, start: 0, end: N, log })).drawMs;
  } else {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-seg-'));
    const worker = fileURLToPath(new URL('./compose-worker.mjs', import.meta.url));
    const segs = [];
    for (let i = 0; i < workers; i++) {
      const start = Math.round((N * i) / workers), end = Math.round((N * (i + 1)) / workers);
      segs.push({ layersDir: path.resolve(o.layersDir), outFile: path.join(tmp, `seg${i}.mp4`), start, end, x264: o.x264, ffmpegPath: o.ffmpegPath, groupOpacity: o.groupOpacity });
    }
    const results = await Promise.all(segs.map((s) => new Promise((ok, bad) => {
      const p = spawn(process.execPath, [worker, JSON.stringify(s)], { stdio: ['ignore', 'pipe', 'inherit'] });
      let out = '';
      p.stdout.on('data', (d) => (out += d));
      p.on('close', (c) => (c === 0 ? ok(JSON.parse(out.trim().split('\n').at(-1))) : bad(new Error(`worker ${s.start}-${s.end} exited ${c}`))));
    })));
    drawMs = results.reduce((a, r) => a + r.drawMs, 0);
    fs.writeFileSync(path.join(tmp, 'list.txt'), segs.map((s) => `file '${s.outFile.replace(/\\/g, '/')}'`).join('\n'));
    await run(ffmpegBin(o.ffmpegPath), ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'), '-c', 'copy', '-movflags', '+faststart', outFile]);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const ms = performance.now() - t0;
  log(`composed ${N} frames with ${workers} worker(s) in ${(ms / 1000).toFixed(1)}s, drawing ${(drawMs / N).toFixed(1)} ms/frame`);
  return { outFile, frames: N, ms, drawMsPerFrame: drawMs / N, workers };
}

/** Write PNG stills at the given times (seconds) from the composited output. */
export async function composeStills({ layersDir, times, outDir, prefix = 'c' }) {
  const scene = await loadScene(layersDir);
  const R = makeRenderer(scene);
  fs.mkdirSync(outDir, { recursive: true });
  const files = [];
  for (const t of times) {
    const f = Math.round(t * scene.man.fps);
    const file = path.join(outDir, `${prefix}_${t.toFixed(2)}.png`);
    fs.writeFileSync(file, await R.frame(f).encode('png'));
    files.push(file);
  }
  return files;
}

export function run(bin, args) {
  return new Promise((ok, bad) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', bad);
    p.on('close', (c) => (c === 0 ? ok({ out, err }) : bad(new Error(`${path.basename(bin)} exited ${c}: ${err.trim().slice(-800)}`))));
  });
}
