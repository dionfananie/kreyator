// group-c-render: HTML motion piece -> MP4 without keeping Chrome open per frame.
//   exportLayers  (Chrome, once)  -> timeline.json + layer PNGs + manifest.json
//   composeVideo  (no browser)    -> H.264 video
//   muxAudio                      -> final MP4
import path from 'node:path';
import fs from 'node:fs';
import { exportLayers } from './export.mjs';
import { composeVideo, composeStills, ffmpegBin, run } from './compose.mjs';
import { compareVideos, compareImages, referenceStills, checkStills } from './qa.mjs';

export { exportLayers, composeVideo, composeStills, compareVideos, compareImages, referenceStills, checkStills };

/**
 * ffmpeg -c:v copy -c:a aac 192k, audio padded with silence (apad) and cut at
 * the video's end (-shortest): a voice shorter than the video never cuts the video.
 */
export async function muxAudio(video, audio, outFile, { ffmpegPath, bitrate = '192k' } = {}) {
  await run(ffmpegBin(ffmpegPath), ['-y', '-v', 'error', '-i', path.resolve(video), '-i', path.resolve(audio), '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy', '-af', 'apad', '-c:a', 'aac', '-b:a', bitrate, '-shortest', '-movflags', '+faststart', path.resolve(outFile)]);
  return path.resolve(outFile);
}

export const DEFAULT_GATE = { avg: 0.99, min: 0.985 };

/**
 * export -> compose -> (mux) -> (QA).
 * @param {object} o  exportLayers options + composeVideo options, plus:
 * @param {string} o.outFile         final MP4
 * @param {string} [o.layersDir]     default <outFile>.layers
 * @param {string} [o.audio]         audio file to mux
 * @param {string} [o.reference]     reference video for full-video SSIM (same size / frames)
 * @param {number[]|false} [o.stills] times (s) for a Chrome-vs-composite stills check; default 6 spread times; false = skip
 * @param {{avg:number,min:number}} [o.gate]
 */
export async function renderGroupC(o) {
  const log = o.log || (() => {});
  const outFile = path.resolve(o.outFile);
  const layersDir = path.resolve(o.layersDir || outFile.replace(/\.mp4$/i, '') + '.layers');
  const videoOnly = o.audio ? outFile.replace(/\.mp4$/i, '') + '.video.mp4' : outFile;
  const gate = { ...DEFAULT_GATE, ...(o.gate || {}) };

  const exp = await exportLayers({ ...o, outDir: layersDir });
  const comp = await composeVideo({ ...o, layersDir, outFile: videoOnly });
  if (o.audio) { await muxAudio(videoOnly, o.audio, outFile, o); fs.rmSync(videoOnly, { force: true }); }

  const qa = {};
  if (o.reference) {
    qa.video = await compareVideos(o.reference, o.audio ? outFile : videoOnly, o);
    qa.video.pass = qa.video.avg >= gate.avg && qa.video.min >= gate.min;
    log(`SSIM vs reference: avg ${qa.video.avg.toFixed(4)}, worst ${qa.video.min.toFixed(4)} (frame ${qa.video.minFrame}) -> ${qa.video.pass ? 'PASS' : 'FAIL'}`);
  }
  if (o.stills !== false) {
    const D = exp.frames / (o.fps || 30);
    const times = o.stills || [0.12, 0.27, 0.42, 0.58, 0.73, 0.9].map((k) => Math.round(D * k * 10) / 10);
    const res = await checkStills({ ...o, layersDir, times, outDir: path.join(layersDir, 'qa') });
    const min = Math.min(...res.map((r) => r.ssim));
    qa.stills = { results: res.map(({ t, ssim }) => ({ t, ssim })), min, pass: min >= gate.min };
    log(`stills vs Chrome: worst ${min.toFixed(4)} -> ${qa.stills.pass ? 'PASS' : 'FAIL'}`);
  }
  const pass = Object.values(qa).every((q) => q.pass);
  return { outFile, layersDir, export: exp, compose: comp, qa, pass, warnings: exp.warnings };
}
