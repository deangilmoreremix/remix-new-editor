#!/usr/bin/env node
/**
 * When does each on-screen layer appear in an EXPORTED MP4, and how does it come in (the entrance animation)?
 *   node scripts/speech-live/layer-onsets.mjs <video.mp4> <regions.json> <out.json>
 * regions.json: { "headline": [x0, y0, x1, y1], ... } in 0..1 of the frame. The video is decoded at 24 fps (270x270 gray); each frame is compared with frame 0
 * inside each region (pixels that differ by more than 30 levels). Onset = first frame whose region has >= 12 changed pixels and stays changed for the next two
 * frames. Entrance = frames from onset until the region reaches 90% of its steady changed-pixel count (median over 0.6 s to 1.2 s after onset).
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [video, regionsFile, out, untilArg] = process.argv.slice(2); // untilArg: with 'auto', only the first <until> seconds are used to find the regions (the speech part, before any end card)
if (!video || !regionsFile || !out) { console.error('usage: layer-onsets.mjs <video> <regions.json> <out.json>'); process.exit(2); }
const FPS = 24, W = 270, H = 270, DIFF = 30, MIN = 12;
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', video, '-an', '-vf', `fps=${FPS},scale=${W}:${H}:flags=bilinear,format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
const frames = Math.floor(raw.length / (W * H));
const res = { video, fps: FPS, frames, seconds: +(frames / FPS).toFixed(3), layers: {} };
let regions;
if (regionsFile === 'auto') {
  // regions found from the picture itself: every pixel that differs from frame 0 at any time, grouped into horizontal bands (top to bottom)
  const rowHit = new Array(H).fill(0); const colHit = Array.from({ length: H }, () => new Array(W).fill(false));
  for (let f = 1; f < Math.min(frames, untilArg ? Math.round(Number(untilArg) * FPS) : frames); f++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.abs(raw[f * W * H + y * W + x] - raw[y * W + x]) > DIFF) { rowHit[y]++; colHit[y][x] = true; }
  const bands = []; let cur = null;
  for (let y = 0; y < H; y++) { if (rowHit[y] >= 3) { if (cur && y - cur.y1 <= 3) cur.y1 = y; else { cur = { y0: y, y1: y }; bands.push(cur); } } }
  regions = {};
  bands.filter((b) => b.y1 - b.y0 >= 3).forEach((b, i) => { let x0 = W, x1 = 0; for (let y = b.y0; y <= b.y1; y++) for (let x = 0; x < W; x++) if (colHit[y][x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); } regions[`band${i + 1}`] = [+(x0 / W).toFixed(3), +(b.y0 / H).toFixed(3), +((x1 + 1) / W).toFixed(3), +((b.y1 + 1) / H).toFixed(3)]; });
  res.autoRegions = regions;
} else regions = JSON.parse(fs.readFileSync(regionsFile, 'utf8'));
for (const [name, [x0, y0, x1, y1]] of Object.entries(regions)) {
  const px0 = Math.floor(x0 * W), px1 = Math.ceil(x1 * W), py0 = Math.floor(y0 * H), py1 = Math.ceil(y1 * H);
  const counts = [];
  for (let f = 0; f < frames; f++) {
    let n = 0; const base = f * W * H;
    for (let y = py0; y < py1; y++) for (let x = px0; x < px1; x++) if (Math.abs(raw[base + y * W + x] - raw[y * W + x]) > DIFF) n++;
    counts.push(n);
  }
  let onset = -1;
  for (let f = 1; f < frames - 2; f++) if (counts[f] >= MIN && counts[f + 1] >= MIN && counts[f + 2] >= MIN) { onset = f; break; }
  const L = { region: [x0, y0, x1, y1], onsetFrame: onset, onsetSec: onset < 0 ? null : +(onset / FPS).toFixed(3) };
  if (onset >= 0) {
    const win = counts.slice(Math.min(frames - 1, onset + Math.round(0.6 * FPS)), Math.min(frames, onset + Math.round(1.2 * FPS)) + 1).sort((a, b) => a - b);
    const plateau = win.length ? win[Math.floor(win.length / 2)] : counts[onset];
    let settle = onset; while (settle < frames && counts[settle] < 0.9 * plateau) settle++;
    Object.assign(L, { steadyPixels: plateau, settleFrame: settle, entranceFrames: settle - onset, entranceMs: Math.round(((settle - onset) / FPS) * 1000), curveAfterOnset: counts.slice(onset, onset + 14), firstFramePixels: counts[onset] });
  }
  res.layers[name] = L;
}
fs.writeFileSync(out, JSON.stringify(res, null, 2));
console.log(JSON.stringify(Object.fromEntries(Object.entries(res.layers).map(([k, v]) => [k, v.onsetSec]))));
